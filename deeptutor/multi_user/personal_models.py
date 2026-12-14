"""Per-account API profiles and owner-bound sign-ins.

Personal catalogs are edited by their owner and merged into runtime configuration;
shared deployment models remain available through existing assignments.
"""

from __future__ import annotations

from typing import Any

from deeptutor.services.config.model_catalog import ModelCatalogService

from .paths import get_owner_path_service

_CODEX_MANAGED_BY = "openai_codex_oauth"


def _codex_profile_is_current(profile: dict[str, Any]) -> bool:
    try:
        from deeptutor.services.codex_auth import get_codex_oauth_service

        return get_codex_oauth_service().profile_matches_current_account(profile)
    except Exception:
        return False


def owner_catalog_service() -> ModelCatalogService:
    """Model catalog of the account that owns the current scope.

    For an administrator — and for any scope with no request context, i.e.
    CLI runs and background jobs — this is the shared deployment catalog, so
    administrator behaviour is exactly what it was. For an ordinary user it
    is their own file; for a partner, its owner's.
    """
    return ModelCatalogService.get_instance(
        get_owner_path_service().get_settings_file("model_catalog")
    )



def editable_catalog_service() -> ModelCatalogService:
    """The caller edits their own API configuration; admins keep the shared catalog."""
    from .context import get_current_user
    service = owner_catalog_service()
    if not get_current_user().is_admin:
        import json
        services = ("llm", "embedding", "search", "tts", "stt", "imagegen", "videogen")
        stored = json.loads(service.path.read_text()) if service.path.exists() else {}
        missing = set(services) - set(stored.get("services", {}))
        if missing or not stored:
            catalog = {"version": 1, **stored}
            catalog["services"] = {name: {"profiles": [], "active_profile_id": None, "active_model_id": None} for name in services}
            catalog["services"].update(stored.get("services", {}))
            service.save(catalog)
    return service

def _personal_catalog_profiles() -> list[dict[str, Any]]:
    """LLM API profiles and current owner-bound sign-ins from the owner catalog.

    Empty for an administrator: their owner-bound profiles already live in
    the shared catalog they manage, and overlaying them would duplicate
    every model in their own option list.
    """
    from .context import get_current_user_or_none

    user = get_current_user_or_none()
    if user is None or user.is_admin:
        return []
    service = owner_catalog_service()
    # Checked rather than loaded blind: ``load()`` writes a default catalog
    # when the file is absent, and a user who never touched Codex should not
    # get a settings file created on every options request.
    if not service.path.exists():
        return []
    profiles = service.load().get("services", {}).get("llm", {}).get("profiles", []) or []
    return [
        profile
        for profile in profiles
        if isinstance(profile, dict)
        and (profile.get("managed_by") != _CODEX_MANAGED_BY or _codex_profile_is_current(profile))
    ]


def personal_llm_rows() -> list[dict[str, Any]]:
    """Personal models in the row shape ``redacted_model_access`` returns.

    ``source="personal"`` is what tells the frontend these came from the
    user's own sign-in rather than an administrator's grant, so it can offer
    them a connect/disconnect card instead of a read-only assignment.
    """
    from deeptutor.services.llm.capabilities import supports_vision

    rows: list[dict[str, Any]] = []
    for profile in _personal_catalog_profiles():
        profile_id = str(profile.get("id") or "")
        for model in profile.get("models", []) or []:
            if not isinstance(model, dict):
                continue
            model_id = str(model.get("id") or "")
            if not model_id:
                continue
            rows.append(
                {
                    "profile_id": profile_id,
                    "model_id": model_id,
                    "name": model.get("name") or model_id,
                    "model": model.get("model") or "",
                    "source": "personal",
                    "available": True,
                    "supports_vision": supports_vision(
                        str(profile.get("binding") or ""),
                        str(model.get("model") or ""),
                    ),
                }
            )
    return rows


def merge_personal_llm_profiles(catalog: dict[str, Any]) -> dict[str, Any]:
    """``catalog`` plus the current owner's personal LLM profiles.

    Used on the resolution path so a personal selection resolves to a real
    profile: the runtime otherwise looks the selection up in the shared
    catalog, where a per-user profile deliberately does not exist. Returns
    the input untouched when there is nothing to add, and never mutates it.

    A personal profile *replaces* a shared one of the same id rather than
    being skipped. Managed profile ids are per-provider constants, so an
    administrator who also signed in to Codex holds a profile under the same
    id — and that one lists the administrator's models, which the user's plan
    may not include. The owner's own profile is the authority inside their
    own scope; the token is resolved per owner regardless.
    """
    personal = _personal_catalog_profiles()
    if not personal:
        return catalog
    personal_ids = {str(profile.get("id") or "") for profile in personal}
    merged = dict(catalog)
    services = dict(merged.get("services") or {})
    llm = dict(services.get("llm") or {})
    shared = [
        profile
        for profile in llm.get("profiles") or []
        if not (isinstance(profile, dict) and str(profile.get("id") or "") in personal_ids)
    ]
    llm["profiles"] = shared + personal
    own_llm = owner_catalog_service().load().get("services", {}).get("llm", {})
    if own_llm.get("active_profile_id") in personal_ids:
        llm["active_profile_id"] = own_llm.get("active_profile_id")
        llm["active_model_id"] = own_llm.get("active_model_id")
    services["llm"] = llm
    merged["services"] = services
    return merged


def merge_personal_catalog(catalog: dict[str, Any]) -> dict[str, Any]:
    """Use personally configured services while retaining existing shared assignments."""
    from .context import get_current_user_or_none
    user = get_current_user_or_none()
    if user is None or user.is_admin:
        return catalog
    from .grants import load_grant
    from .model_access import is_owner_bound
    from copy import deepcopy
    # Shared LLMs retain their existing assignments; personal services need no grant.
    grant = load_grant(user.id)
    allowed = {str(row.get("profile_id") or row.get("id") or ""): set(row.get("model_ids") or []) for row in grant.get("models", {}).get("llm", [])}
    scoped = deepcopy(catalog)
    llm = scoped.setdefault("services", {}).setdefault("llm", {})
    profiles = []
    for profile in llm.get("profiles", []):
        if profile.get("id") not in allowed or is_owner_bound(profile):
            continue
        profile["models"] = [m for m in profile.get("models", []) if m.get("id") in allowed[profile["id"]]]
        if profile["models"]:
            profiles.append(profile)
    llm["profiles"] = profiles
    active = next((p for p in profiles if p["id"] == llm.get("active_profile_id")), None)
    if active is None or llm.get("active_model_id") not in {m["id"] for m in active["models"]}:
        llm["active_profile_id"] = profiles[0]["id"] if profiles else None
        llm["active_model_id"] = profiles[0]["models"][0]["id"] if profiles else None
    service = owner_catalog_service()
    if not service.path.exists():
        return scoped
    merged = merge_personal_llm_profiles(scoped)
    services = dict(merged.get("services") or {})
    for name, state in service.load().get("services", {}).items():
        if name != "llm" and state.get("profiles"):
            services[name] = state
    return {**merged, "services": services}


__all__ = [
    "editable_catalog_service",
    "merge_personal_catalog",
    "merge_personal_llm_profiles",
    "owner_catalog_service",
    "personal_llm_rows",
]
