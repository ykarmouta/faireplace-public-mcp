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

/** The French sentence inside an API error (`{ error: { code, message } }`), whatever its shape. */
export function apiErrorMessage(payload: unknown): string {
  if (typeof payload === "string") return payload.slice(0, 2000);
  const p = payload as { error?: unknown; message?: unknown; errors?: unknown } | null;
  if (p && typeof p.error === "object" && p.error) {
    const e = p.error as { message?: unknown; field?: unknown };
    if (typeof e.message === "string") {
      return typeof e.field === "string" && !e.message.includes(e.field) ? `${e.message} (champ : ${e.field})` : e.message;
    }
  }
  if (p && typeof p.message === "string") return p.message;
  if (p && typeof p.error === "string") return p.error;
  return JSON.stringify(payload).slice(0, 2000);
}

/** An API refusal, readable by the agent so that it can fix the arguments and retry. */
export function errorResult(status: number, payload: unknown, hint?: string): ToolResult {
  const head = status === 0 ? "L'API FairePlace n'a pas répondu" : `L'API FairePlace a refusé (${status})`;
  const lines = [`${head} : ${apiErrorMessage(payload)}`];
  if (status === 429) lines.push("Trop de demandes en peu de temps : réessayer dans une minute.");
  if (hint) lines.push(hint);
  return { content: [{ type: "text", text: lines.join("\n") }], isError: true };
}

/** A refusal decided by this server, before any API call. */
export function refuse(message: string): ToolResult {
  return { content: [{ type: "text", text: message }], isError: true };
}

/** 1234.5 -> "1 234,50 €" (French format, narrow no-break spaces replaced by plain spaces). */
export function euros(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return "?";
  return `${value.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).replace(/ | /g, " ")} €`;
}

/** Cents from the API -> "1 234,50 €". */
export function centsToEuros(cents: unknown): string {
  return typeof cents === "number" ? euros(cents / 100) : "?";
}
