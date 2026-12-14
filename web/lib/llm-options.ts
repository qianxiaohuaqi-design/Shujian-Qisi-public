import { apiFetch, apiUrl } from "@/lib/api";
import { invalidateClientCache, withClientCache } from "@/lib/client-cache";
import type { LLMSelection } from "@/lib/unified-ws";

const LLM_OPTIONS_CACHE_KEY = "llm-options:list";
const DEFAULT_LLM_OPTIONS_TIMEOUT_MS = 30_000;

export interface LLMOption extends LLMSelection {
  source?: "admin" | "personal";
  profile_name: string;
  model_name: string;
  model: string;
  provider: string;
  /** Human-readable provider name from the registry ("OpenRouter"). */
  provider_label?: string;
  context_window?: number;
  supports_vision?: boolean;
  is_active_default: boolean;
  is_preset?: boolean;
  tag?: string;
}

export function isPresetLLMOption(
  option: LLMOption | null | undefined,
): boolean {
  if (!option || option.source === "personal") return false;
  if (typeof option.is_preset === "boolean") return option.is_preset;
  const p = (option.provider || "").toLowerCase();
  const id = (option.profile_id || "").toLowerCase();
  const name = (option.profile_name || "").toLowerCase();
  const m = (option.model || "").toLowerCase();
  return (
    p.includes("dashscope") ||
    p.includes("deepseek") ||
    name.includes("dashscope") ||
    name.includes("deepseek") ||
    name.includes("千问") ||
    m.includes("qwen") ||
    m.includes("deepseek") ||
    id.includes("1788273163895") ||
    id.includes("1788273227429")
  );
}

export function getLLMOptionBadge(
  option: LLMOption | null | undefined,
): string | null {
  if (!option || !isPresetLLMOption(option)) return null;
  return "系统托管";
}

export interface LLMOptionsResponse {
  active: LLMSelection | null;
  options: LLMOption[];
}

export function llmSelectionKey(selection: LLMSelection | null | undefined) {
  if (!selection?.profile_id || !selection.model_id) return "";
  return `${selection.profile_id}:${selection.model_id}`;
}

export function sameLLMSelection(
  a: LLMSelection | null | undefined,
  b: LLMSelection | null | undefined,
) {
  return llmSelectionKey(a) === llmSelectionKey(b);
}

/** List the configured model profiles.
 *
 *  Cached so the many consumers that need the model list (composer, model
 *  picker, capability gate, partner forms) share one round-trip instead of
 *  each firing their own on mount. Editing a profile calls
 *  ``invalidateLLMOptionsCache``; pass ``force`` to bypass the cache. */
export async function listLLMOptions(options?: {
  force?: boolean;
  timeoutMs?: number;
}): Promise<LLMOptionsResponse> {
  return withClientCache<LLMOptionsResponse>(
    LLM_OPTIONS_CACHE_KEY,
    async () => {
      const controller = new AbortController();
      const timeout = setTimeout(
        () => controller.abort(),
        options?.timeoutMs ?? DEFAULT_LLM_OPTIONS_TIMEOUT_MS,
      );
      try {
        const response = await apiFetch(
          apiUrl("/api/v1/settings/llm-options"),
          {
            cache: "no-store",
            signal: controller.signal,
          },
        );
        if (!response.ok) {
          throw new Error(`Failed to load LLM options: ${response.status}`);
        }
        const data = (await response.json()) as LLMOptionsResponse;
        return {
          active: data.active ?? null,
          options: Array.isArray(data.options) ? data.options : [],
        };
      } finally {
        clearTimeout(timeout);
      }
    },
    { force: options?.force },
  );
}

export function invalidateLLMOptionsCache(): void {
  invalidateClientCache(LLM_OPTIONS_CACHE_KEY);
}
