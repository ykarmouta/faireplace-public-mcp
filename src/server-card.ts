/**
 * MCP Server Card (SEP-2127, extension io.modelcontextprotocol/server-card,
 * spec of modelcontextprotocol/ext-server-card, read on 14/12/2026).
 *
 * Served at `<streamable-http-url>/server-card`, i.e. /mcp/server-card, with
 * the media type, CORS and cache headers the spec asks for. The card carries
 * no tools: they stay listed at runtime (tools/list). Domain-level discovery
 * goes through /.well-known/ai-catalog.json, here and on faireplace.com.
 */
import { SUPPORTED_PROTOCOL_VERSIONS } from "@modelcontextprotocol/sdk/types.js";
import type { Env } from "./env";
import { VERSION, REGISTRY_NAME, SERVER_TITLE, SERVER_DESCRIPTION, REPOSITORY_URL, ICONS } from "./config";

export const SERVER_CARD_TYPE = "application/mcp-server-card+json";
export const AI_CATALOG_TYPE = "application/ai-catalog+json";
/** Exact value required by the card schema (the URL itself answered 404 on 14/12/2026). */
export const SERVER_CARD_SCHEMA = "https://static.modelcontextprotocol.io/schemas/v1/server-card.schema.json";

export function serverCard(env: Env): Record<string, unknown> {
  return {
    $schema: SERVER_CARD_SCHEMA,
    name: REGISTRY_NAME,
    version: VERSION,
    title: SERVER_TITLE,
    description: SERVER_DESCRIPTION,
    websiteUrl: env.WEB_BASE,
    repository: { url: REPOSITORY_URL, source: "github" },
    icons: ICONS,
    remotes: [
      {
        type: "streamable-http",
        url: `${env.SELF_BASE}/mcp`,
        supportedProtocolVersions: SUPPORTED_PROTOCOL_VERSIONS,
      },
    ],
    _meta: {
      "com.faireplace/docs": {
        llms: `${env.SELF_BASE}/llms.txt`,
        openapi: `${env.SELF_BASE}/openapi.json`,
        agents: `${env.WEB_BASE}/AGENTS.md`,
      },
    },
  };
}

export function aiCatalog(env: Env): Record<string, unknown> {
  return {
    specVersion: "1.0",
    entries: [
      {
        identifier: "urn:air:faireplace.com:mcp:public-tools",
        type: SERVER_CARD_TYPE,
        url: `${env.SELF_BASE}/mcp/server-card`,
      },
    ],
  };
}

/** CORS the spec requires on a hosted card. */
const CARD_CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET",
  "access-control-allow-headers": "Content-Type, If-None-Match",
  "access-control-expose-headers": "ETag",
};

async function etagOf(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  const hex = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
  return `"${hex.slice(0, 32)}"`;
}

/** A small public JSON document: GET/HEAD, OPTIONS, ETag and 304, one hour of cache. */
export async function serveDiscoveryJson(request: Request, body: unknown, type: string): Promise<Response> {
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: { ...CARD_CORS, "access-control-max-age": "86400" } });
  }
  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response(null, { status: 405, headers: { ...CARD_CORS, allow: "GET, HEAD, OPTIONS" } });
  }
  const text = JSON.stringify(body, null, 2);
  const etag = await etagOf(text);
  const headers = { ...CARD_CORS, "content-type": type, "cache-control": "public, max-age=3600", etag };
  const asked = (request.headers.get("if-none-match") ?? "").split(",").map((s) => s.trim().replace(/^W\//, ""));
  if (asked.includes(etag) || asked.includes("*")) return new Response(null, { status: 304, headers });
  return new Response(request.method === "HEAD" ? null : text, { status: 200, headers });
}
