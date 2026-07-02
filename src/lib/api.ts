/** Thin HTTP client for FairePlace's public, no-auth `/public/tools/*` endpoints. */
import type { Env } from "../env";
import { VERSION } from "../config";

export interface ApiResult {
  ok: boolean;
  status: number;
  json: unknown;
}

const UA = `faireplace-public-mcp/${VERSION}`;

function parse(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return raw;
  }
}

/** POST to a public tool endpoint. */
export async function callPublicTool(env: Env, path: string, body: unknown): Promise<ApiResult> {
  const res = await fetch(`${env.API_BASE}/public/tools/${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json", "user-agent": UA },
    body: JSON.stringify(body),
  });
  return { ok: res.ok, status: res.status, json: parse(await res.text()) };
}

/** GET a public tool endpoint (query-string parameters). */
export async function callPublicToolGet(
  env: Env,
  path: string,
  params: Record<string, string>,
): Promise<ApiResult> {
  const qs = new URLSearchParams(params).toString();
  const res = await fetch(`${env.API_BASE}/public/tools/${path}?${qs}`, {
    method: "GET",
    headers: { accept: "application/json", "user-agent": UA },
  });
  return { ok: res.ok, status: res.status, json: parse(await res.text()) };
}
