import type { Catalog } from "@/components/settings/SettingsContext";

type Result =
  | { catalog: Catalog }
  | { problem: "permission" | "invalid" | "unavailable" };

// Never show an untrusted upstream response body. It can contain request values.
export async function readSavedCatalog(response: Response, draft: Catalog): Promise<Result> {
  if (response.status === 401 || response.status === 403) return { problem: "permission" };
  if (response.status === 400 || response.status === 422) return { problem: "invalid" };
  if (!response.ok) return { problem: "unavailable" };

  const body = await response.json().catch(() => null);
  const saved = body?.catalog;
  if (!saved || !Object.entries(draft.services).every(([name, service]) => {
    const profiles = saved.services?.[name]?.profiles;
    if (!Array.isArray(profiles) || profiles.length !== service.profiles.length) return false;
    const ids = new Set(profiles.map((profile) => profile?.id));
    return service.profiles.every((submitted) => ids.has(submitted.id)) &&
      profiles.every((profile) =>
        typeof profile?.id === "string" && (name === "search" || Array.isArray(profile.models))
      );
  })) return { problem: "unavailable" };
  return { catalog: saved };
}
