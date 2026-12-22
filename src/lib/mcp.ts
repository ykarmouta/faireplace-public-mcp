/** MCP tool-result helpers. */

export type ToolResult = {
  content: Array<{ type: "text"; text: string }>;
  structuredContent?: Record<string, unknown>;
  isError?: boolean;
};

export function text(t: string): ToolResult {
  return { content: [{ type: "text", text: t }] };
}

/**
 * A readable French summary for the agent, plus the API's JSON as
 * `structuredContent` (and serialized, for clients that only read text).
 */
export function result(summary: string, data?: unknown): ToolResult {
  const out: ToolResult = { content: [{ type: "text", text: summary }] };
  if (data && typeof data === "object" && !Array.isArray(data)) {
    out.structuredContent = data as Record<string, unknown>;
    out.content.push({ type: "text", text: JSON.stringify(data) });
  }
  return out;
}

/** One argument to correct. `api_field` is the API's own name for it, when it differs. */
export interface FieldError {
  /** The tool's argument. Absent when the API's field has no counterpart in the tool. */
  field?: string;
  api_field?: string;
  message?: string;
}

/** What an agent needs to correct itself, in `structuredContent.error`. */
export interface ToolError {
  /** The API's code, or this server's: UNREACHABLE, INVALID_ARGUMENTS, NOT_FOUND, INTERNAL_ERROR. */
  code: string;
  message: string;
  /** HTTP status of the refusal; 0 when the API did not answer. */
  status: number;
  /** True when the same call may succeed later; false when the arguments must change. */
  retryable: boolean;
  retry_after_seconds?: number;
  rule?: string;
  reason?: string;
  fields?: FieldError[];
  annex_id?: string;
  details?: unknown;
}

/** The API's field name -> the tool's argument; null when the tool has no such argument. */
export type FieldName = (apiField: string) => string | null;

/** No answer, too many requests or a server error: nothing wrong with the arguments. */
export function isRetryable(status: number): boolean {
  return status === 0 || status === 429 || status >= 500;
}

function failure(error: ToolError, lines: string[]): ToolResult {
  return {
    content: [
      { type: "text", text: lines.join("\n") },
      { type: "text", text: JSON.stringify({ error }) },
    ],
    structuredContent: { error },
    isError: true,
  };
}

/** The French sentence inside an API error (`{ error: { code, message } }`), whatever its shape. */
function apiErrorMessage(payload: unknown): string {
  if (typeof payload === "string") return payload.slice(0, 2000);
  const p = payload as { error?: unknown; message?: unknown } | null;
  const e = p?.error as { message?: unknown } | string | undefined;
  if (e && typeof e === "object" && typeof e.message === "string") return e.message;
  if (p && typeof p.message === "string") return p.message;
  if (typeof e === "string") return e;
  return (JSON.stringify(payload) ?? "").slice(0, 2000);
}

const str = (v: unknown): string | undefined => (typeof v === "string" && v ? v : undefined);

/** `field` (malformed body) and `fields` (several refusals) in one list, under the tool's names. */
function fieldErrors(e: Record<string, unknown>, fieldName: FieldName): FieldError[] {
  const raw = Array.isArray(e.fields) ? [...e.fields] : [];
  if (str(e.field) && !raw.some((f) => (f as { field?: unknown } | null)?.field === e.field)) raw.push({ field: e.field });
  return raw.flatMap((f): FieldError[] => {
    const api = typeof f === "string" ? f : str((f as { field?: unknown } | null)?.field);
    const message = str((f as { message?: unknown } | null)?.message);
    // An empty name is a rule on the whole body: only its message counts.
    if (!api) return message ? [{ message }] : [];
    const own = fieldName(api);
    return [{ ...(own ? { field: own } : {}), ...(own === api ? {} : { api_field: api }), ...(message ? { message } : {}) }];
  });
}

/** Whole names only: `rent` is not found in `rent_amount`. */
function nameIn(name: string): RegExp {
  return new RegExp(`(?<![\\w.])${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?!\\w)`, "g");
}

/**
 * An API refusal: a French sentence for the user, and the API's structured
 * reasons (code, rule, fields) for the agent. The API names its own fields,
 * which are not always the tool's arguments: `fieldName` translates them.
 */
export function errorResult(
  r: { status: number; json: unknown; retryAfter?: number },
  { hint, fieldName = (f) => f }: { hint?: string; fieldName?: FieldName } = {},
): ToolResult {
  const { status, json } = r;
  const raw = (json as { error?: unknown } | null)?.error;
  const e = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const fields = fieldErrors(e, fieldName);

  let message = apiErrorMessage(json);
  for (const f of fields) {
    if (f.field && f.api_field) message = message.replace(nameIn(f.api_field), () => f.field!);
  }

  const error: ToolError = { code: str(e.code) ?? `HTTP_${status}`, message, status, retryable: isRetryable(status) };
  if (r.retryAfter) error.retry_after_seconds = r.retryAfter;
  if (str(e.rule)) error.rule = str(e.rule);
  if (str(e.reason)) error.reason = str(e.reason);
  if (fields.length) error.fields = fields;
  if (str(e.annex_id)) error.annex_id = str(e.annex_id);
  if (e.details != null) error.details = e.details;

  const head =
    status === 0 ? "L'API FairePlace n'a pas répondu" : status >= 500 ? `L'API FairePlace est en erreur (${status})` : `L'API FairePlace a refusé (${status})`;
  const lines = [`${head} : ${message}`];
  const unnamed = fields.flatMap((f) => (f.field && !nameIn(f.field).test(message) ? [f.field] : []));
  if (unnamed.length) lines.push(`À corriger : ${unnamed.join(", ")}.`);
  if (status === 429) {
    lines.push(`Trop de demandes en peu de temps : réessayer dans ${r.retryAfter ? `${r.retryAfter} s` : "une minute"}.`);
  }
  if (hint) lines.push(hint);
  return failure(error, lines);
}

/** A refusal decided by this server, not by the API. By default the arguments are at fault. */
export function refuse(message: string, { code = "INVALID_ARGUMENTS", status = 422 }: { code?: string; status?: number } = {}): ToolResult {
  return failure({ code, message, status, retryable: isRetryable(status) }, [message]);
}

/** Reference data the API did not give: nothing wrong with the arguments. */
export const UNREACHABLE = { code: "UNREACHABLE", status: 0 } as const;

/** 1234.5 -> "1 234,50 €" (French format, narrow no-break spaces replaced by plain spaces). */
export function euros(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return "?";
  return `${value.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).replace(/ | /g, " ")} €`;
}

/** Cents from the API -> "1 234,50 €". */
export function centsToEuros(cents: unknown): string {
  return typeof cents === "number" ? euros(cents / 100) : "?";
}
