import { apiFetch } from "@/lib/api";

export type AccountEmailOptions =
  | { mode: "legacy" | "closed" | "unavailable" }
  | { mode: "preview" | "ses"; sitekey: string; widget_host: string };

export function emailEnabled(options: AccountEmailOptions | null): options is Extract<AccountEmailOptions, { sitekey: string }> {
  return options?.mode === "preview" || options?.mode === "ses";
}

export async function getAccountEmailOptions(): Promise<AccountEmailOptions> {
  try {
    const response = await apiFetch("/api/v1/auth/email/options", { skipAuthRedirect: true });
    if (response.ok) {
      const options = await response.json();
      if (options?.mode === "legacy" || options?.mode === "closed") return options;
      if (
        (options?.mode === "preview" || options?.mode === "ses") &&
        typeof options.sitekey === "string" &&
        typeof options.widget_host === "string" &&
        (options.mode === "preview" || options.sitekey.trim())
      ) return options;
    }
  } catch {
    // The server determines whether registration is open.
  }
  return { mode: "unavailable" };
}

export async function accountEmailAction(path: string, payload: object): Promise<string> {
  try {
    const response = await apiFetch("/api/v1/auth/email/" + path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      skipAuthRedirect: true,
    });
    if (response.ok) return "";
    const error = await response.json().catch(() => ({}));
    if (typeof error.detail === "string") return error.detail;
    return "Check the information you entered";
  } catch {
    return "Could not reach the server";
  }
}
