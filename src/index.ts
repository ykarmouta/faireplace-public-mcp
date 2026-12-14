/**
 * FairePlace: public MCP server (agent-to-agent, free, no LLM).
 * -------------------------------------------------------------------
 * Exposes FairePlace's deterministic `/public/tools/*` endpoints as MCP tools
 * invocable by external LLMs (ChatGPT, Claude, Perplexity...). The calling
 * agent pays for its own inference; this worker is a thin layer over the API.
 *
 * Wiring only:
 *  - tools            -> tools/ (one module per domain, registered in tools/index.ts)
 *  - HTTP routes      -> routes.ts (discovery, server card, REST mirror, /r, /pdf)
 *  - helpers          -> lib/ (api, schemas, cache, mcp, links, encoding)
 *  - API schemas      -> generated/ (npm run sync:api, checked by npm run check:api)
 *
 * Transport: Streamable HTTP on /mcp.
 */
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { McpAgent } from "agents/mcp";
import { VERSION, SERVER_NAME, SERVER_TITLE, SERVER_DESCRIPTION, ICONS, SERVER_INSTRUCTIONS } from "./config";
import type { Env } from "./env";
import { registerTools } from "./tools";
import { handleRoute } from "./routes";

export class FairePlaceMCP extends McpAgent<Env> {
  server = new McpServer(
    {
      name: SERVER_NAME,
      title: SERVER_TITLE,
      version: VERSION,
      description: SERVER_DESCRIPTION,
      websiteUrl: "https://faireplace.com",
      icons: ICONS,
    },
    { instructions: SERVER_INSTRUCTIONS },
  );

  async init() {
    registerTools(this.server, this.env);
  }
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const { pathname } = new URL(request.url);

    // Guardrail: per-IP rate limit (100 req / 60 s) on everything but the
    // health check. It protects the API without breaking real agent sessions.
    if (pathname !== "/" && pathname !== "/health") {
      const ip = request.headers.get("cf-connecting-ip") ?? "unknown";
      const { success } = await env.RATE_LIMITER.limit({ key: ip });
      if (!success) {
        return new Response(
          JSON.stringify({ error: "rate_limited", message: "Trop de requêtes. Réessayer dans une minute." }),
          { status: 429, headers: { "content-type": "application/json", "retry-after": "60" } },
        );
      }
    }

    const routed = await handleRoute(request, env);
    if (routed) return routed;

    return FairePlaceMCP.serve("/mcp", { binding: "MCP_OBJECT" }).fetch(request, env, ctx);
  },
};
