"""Read-only compatibility for pre-cleanup synthetic identities and archives.

No IM runtime is loaded or started. Keep these guards while old data remains.
"""

PARTNER_USER_PREFIX = "partner_"


def is_partner_user_id(user_id: str) -> bool:
    return user_id.startswith(PARTNER_USER_PREFIX)


def assigned_partner_ids(user_id: str | None = None) -> set[str]:
    from .context import get_current_user
    from .grants import load_grant
    uid = user_id or get_current_user().id
    return {
        str(item.get("partner_id") or item.get("id") or "").strip()
        for item in load_grant(uid).get("partners", []) or []
        if str(item.get("partner_id") or item.get("id") or "").strip()
    }
