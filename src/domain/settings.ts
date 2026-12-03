/**
 * Application settings.
 *
 * Values are stored as TEXT in the `settings` table and coerced on read:
 * 'true'/'false' become booleans, all-digit strings become integers, otherwise a
 * float is attempted, otherwise the string stays.
 *
 * There is one user, so the repository layer queries directly and TanStack
 * Query caches for the UI.
 */

export type SettingValue = string | number | boolean;

/** The shipped defaults. */
export const DEFAULT_SETTINGS: Record<string, SettingValue> = {
  base_currency: "EUR",
  show_converted_amounts: true,
  items_per_page: "20",
  date_format: "%Y-%m-%d",
  llm_timeout: "120",
  /**
   * Follow the OS appearance. The shipped default for a fresh install: light is
   * wrong on a Mac in dark mode, dark is wrong on one in light mode, and the app
   * already re-applies on every system change (`watchSystemTheme`).
   */
  theme: "auto",
  enable_animations: true,
  /**
   * Deliberate opt-in. Chat stays off until the user turns it on here, because
   * using it sends portfolio data to a provider.
   */
  ai_enabled: false,
  /** Stream answers token by token; off shows a spinner then the whole reply. */
  chat_streaming: true,
  /**
   * Standing preferences appended to the system prompt. Empty means absent, not
   * an empty heading: an unset field must add nothing to the prompt.
   */
  custom_instructions: "",
  /**
   * Opt-in: fetch reference rates from the European Central Bank. Off by default
   * because it is the only outbound request besides the LLM provider.
   */
  rates_source_enabled: false,
  /**
   * The app lock. Off by default: the feature is inert until the user turns it on
   * in Settings → Security, and a fresh install must not ask for a password it
   * never set.
   *
   * The password itself is never here. It is an Argon2id hash in the Keychain, so
   * that a backup — which exports every settings row verbatim — cannot carry it.
   */
  lock_enabled: false,
  /**
   * Minutes of inactivity before the lock returns; `"0"` never auto-locks but a
   * cold start still asks. Five is long enough to read a page and short enough to
   * cover a walk to the coffee machine.
   */
  lock_idle_minutes: "5",
  /** Publication date of the last fetched rates, `YYYY-MM-DD`. Empty: never. */
  rates_as_of: "",
  /**
   * Local date of the last fetch attempt, `YYYY-MM-DD`. Keyed on the attempt
   * rather than the publication date: the ECB publishes around 16:00 CET, so a
   * morning launch receives the previous day's file and would otherwise fetch
   * again on every launch until the afternoon.
   */
  rates_fetched_on: "",
  /** The pairs the last ECB fetch produced, as JSON. Empty: never fetched. */
  rates_last_fetch: "",
};

/**
 * How long the standing instructions may be.
 *
 * The prompt is shared with the profile and the memories, and a 4B local model
 * has a small window; instructions are the one part the user controls directly,
 * so they are the one part that could crowd everything else out.
 */
export const MAX_CUSTOM_INSTRUCTIONS = 1000;

/** Coerce one stored TEXT value to its typed form. */
export function parseSettingValue(raw: string): SettingValue {
  const lowered = raw.toLowerCase();
  if (lowered === "true") return true;
  if (lowered === "false") return false;
  if (/^\d+$/.test(raw)) return Number.parseInt(raw, 10);

  // An empty string stays a string rather than becoming 0.
  if (raw.trim() === "") return raw;

  const asFloat = Number(raw);
  return Number.isNaN(asFloat) ? raw : asFloat;
}

/** Booleans serialize as lowercase strings. */
export function serializeSettingValue(value: SettingValue): string {
  return typeof value === "boolean" ? String(value).toLowerCase() : String(value);
}

/** Merge stored rows over the defaults. */
export function mergeSettings(
  rows: readonly { key: string; value: string }[],
): Record<string, SettingValue> {
  const merged: Record<string, SettingValue> = { ...DEFAULT_SETTINGS };
  for (const row of rows) {
    merged[row.key] = parseSettingValue(row.value);
  }
  return merged;
}

/** Read one setting: the stored row, else the shipped default. */
export function settingValue<K extends keyof typeof DEFAULT_SETTINGS & string>(
  settings: Record<string, SettingValue>,
  key: K,
): (typeof DEFAULT_SETTINGS)[K] {
  return (settings[key] ?? DEFAULT_SETTINGS[key]) as (typeof DEFAULT_SETTINGS)[K];
}

// --- settings screen ---------------------------------------------------------

export const CURRENCY_CHOICES = [
  { value: "EUR", label: "Euro (EUR)" },
  { value: "USD", label: "US Dollar (USD)" },
  { value: "CHF", label: "Swiss Franc (CHF)" },
] as const;

export const ITEMS_PER_PAGE_CHOICES = [
  { value: "10", label: "10 items" },
  { value: "20", label: "20 items" },
  { value: "50", label: "50 items" },
  { value: "100", label: "100 items" },
] as const;

export const DATE_FORMAT_CHOICES = [
  { value: "%Y-%m-%d", label: "YYYY-MM-DD (2025-01-10)" },
  { value: "%d/%m/%Y", label: "DD/MM/YYYY (10/01/2025)" },
  { value: "%m/%d/%Y", label: "MM/DD/YYYY (01/10/2025)" },
  { value: "%d.%m.%Y", label: "DD.MM.YYYY (10.01.2025)" },
] as const;

export const THEME_CHOICES = [
  { value: "light", label: "Light Theme" },
  { value: "dark", label: "Dark Theme" },
  { value: "auto", label: "Auto (System Preference)" },
] as const;

/**
 * The auto-lock delays offered in Settings → Security, in minutes.
 *
 * Declared here rather than in `domain/lock.ts` because `validateSetting` has to
 * reject anything else, and the two must not drift.
 */
export const LOCK_IDLE_CHOICES = [
  { value: "0", label: "Never" },
  { value: "1", label: "After 1 minute" },
  { value: "5", label: "After 5 minutes" },
  { value: "15", label: "After 15 minutes" },
  { value: "30", label: "After 30 minutes" },
] as const;

/** The six fields `SettingsForm` edits, in template order. */
export const EDITABLE_SETTINGS = [
  "base_currency",
  "show_converted_amounts",
  "items_per_page",
  "date_format",
  "theme",
  "enable_animations",
] as const;

/** Whether a key is known and its value one of the allowed choices. */
export function validateSetting(key: string, value: SettingValue): boolean {
  if (!(key in DEFAULT_SETTINGS)) return false;
  const text = String(value);
  if (key === "base_currency") return CURRENCY_CHOICES.some((c) => c.value === text);
  if (key === "items_per_page") return ITEMS_PER_PAGE_CHOICES.some((c) => c.value === text);
  if (key === "theme") return THEME_CHOICES.some((c) => c.value === text);
  if (key === "lock_enabled") return text === "true" || text === "false";
  if (key === "lock_idle_minutes") return LOCK_IDLE_CHOICES.some((c) => c.value === text);
  if (key === "custom_instructions") return text.length <= MAX_CUSTOM_INSTRUCTIONS;
  return true;
}

/** `export_settings`: the merged settings as indented JSON. */
export function exportSettingsJson(settings: Record<string, SettingValue>): string {
  return JSON.stringify(settings, null, 2);
}

export interface SettingsImport {
  /** Keys this app knows, with their values coerced. */
  values: Record<string, SettingValue>;
  /** Keys dropped because this app has no default for them. */
  ignored: string[];
  error: string | null;
}

/**
 * `import_settings`: keep the keys this app knows, ignore the rest, and fail
 * with a readable message on anything that is not a JSON object.
 */
export function parseSettingsImport(raw: string): SettingsImport {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { values: {}, ignored: [], error: "That is not valid JSON." };
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    return { values: {}, ignored: [], error: "Expected a JSON object of setting names to values." };
  }

  const values: Record<string, SettingValue> = {};
  const ignored: string[] = [];
  for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
    if (!(key in DEFAULT_SETTINGS)) {
      ignored.push(key);
      continue;
    }
    values[key] = typeof value === "boolean" ? value : typeof value === "number" ? value : String(value ?? "");
  }
  return { values, ignored, error: null };
}
