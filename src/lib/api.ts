/** Thin HTTP client for FairePlace's public, no-auth `/public/tools/*` endpoints. */
import type { Env } from "../env";
import { VERSION } from "../config";

export interface ApiResult {
  ok: boolean;
  status: number;
  json: unknown;
  /** Seconds to wait before trying again, from `Retry-After`. */
  retryAfter?: number;
}

const UA = `faireplace-public-mcp/${VERSION}`;

/** Past this delay the agent gets a clear error instead of a hung tool call. */
const TIMEOUT_MS = 20_000;

function parse(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return raw;
  }
}

/** `Retry-After` in seconds, whether the API writes a delay or a date. */
function retryAfter(res: Response): number | undefined {
  const raw = res.headers.get("retry-after")?.trim();
  if (!raw) return undefined;
  const seconds = /^\d+$/.test(raw) ? Number(raw) : Math.ceil((Date.parse(raw) - Date.now()) / 1000);
  return Number.isFinite(seconds) && seconds > 0 ? seconds : undefined;
}

async function toResult(res: Response): Promise<ApiResult> {
  return { ok: res.ok, status: res.status, json: parse(await res.text()), retryAfter: retryAfter(res) };
}

/** A network failure or timeout, reported like an HTTP error (status 0). */
function unreachable(e: unknown): ApiResult {
  const reason = e instanceof Error && e.name === "TimeoutError" ? "délai dépassé" : "service injoignable";
  return { ok: false, status: 0, json: { error: { code: "UNREACHABLE", message: `API FairePlace : ${reason}.` } } };
}

/** POST to a public tool endpoint. */
export async function callPublicTool(env: Env, path: string, body: unknown): Promise<ApiResult> {
  try {
    const res = await fetch(`${env.API_BASE}/public/tools/${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json", "user-agent": UA },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    return await toResult(res);
  } catch (e) {
    return unreachable(e);
  }
}

/** GET a public tool endpoint. Undefined parameters are left out of the query string. */
export async function callPublicToolGet(
  env: Env,
  path: string,
  params: Record<string, string | number | boolean | undefined> = {},
): Promise<ApiResult> {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== "") qs.set(k, String(v));
  const query = qs.toString();
  try {
    const res = await fetch(`${env.API_BASE}/public/tools/${path}${query ? `?${query}` : ""}`, {
      method: "GET",
      headers: { accept: "application/json", "user-agent": UA },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    return await toResult(res);
  } catch (e) {
    return unreachable(e);
  }
}

export type DocumentCheck =
  /** The API compiled the PDF: the link will work. */
  | { kind: "pdf"; filename?: string; bytes: number }
  /** The API refused the data (4xx): its message says what to fix. */
  | { kind: "refused"; status: number; json: unknown }
  /** Could not tell (network, 429, 5xx): the browser will try again from the link. */
  | { kind: "unknown"; status: number };

/**
 * Asks the API for the PDF once, so that a refusal reaches the agent, who can
 * fix the data, instead of the user, who would only see an error page. The
 * bytes are dropped: the link compiles the document again in the browser.
 */
export async function checkDocument(env: Env, slug: string, body: unknown): Promise<DocumentCheck> {
  let res: Response;
  try {
    res = await fetch(`${env.API_BASE}/public/tools/${slug}`, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/pdf", "user-agent": UA },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    return { kind: "unknown", status: 0 };
  }
  if (res.ok) {
    const buf = new Uint8Array(await res.arrayBuffer());
    const isPdf = buf.length > 4 && String.fromCharCode(buf[0], buf[1], buf[2], buf[3]) === "%PDF";
    if (!isPdf) return { kind: "unknown", status: res.status };
    const cd = res.headers.get("content-disposition") ?? "";
    const filename = /filename="?([^";]+)"?/i.exec(cd)?.[1];
    return { kind: "pdf", filename, bytes: buf.length };
  }
  if (res.status >= 400 && res.status < 500 && res.status !== 429) {
    return { kind: "refused", status: res.status, json: parse(await res.text()) };
  }
  await res.body?.cancel();
  return { kind: "unknown", status: res.status };
}
