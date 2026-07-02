/**
 * FairePlace — Public MCP server (agent-to-agent, free, no LLM).
 * -------------------------------------------------------------------
 * Exposes FairePlace's deterministic `/public/tools/*` endpoints as MCP tools
 * invocable by external LLMs (ChatGPT / Claude / Perplexity). The calling agent
 * pays for its own inference; this worker is a thin proxy -> marginal cost ~= 0.
 *
 * This file is the wiring only:
 *  - tool definitions  -> tools.ts (+ tools/pdf.ts)
 *  - HTTP routes        -> routes.ts (discovery, /r resume, /pdf render)
 *  - pure helpers       -> lib/ (api, mcp, links, encoding)
 *
 * Transport: Streamable HTTP on /mcp.
 */
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { McpAgent } from "agents/mcp";
import { VERSION } from "./config";
import type { Env } from "./env";
import { registerTools } from "./tools";
import { handleRoute } from "./routes";

export class FairePlaceMCP extends McpAgent<Env> {
  server = new McpServer({ name: "faireplace-public-tools", version: VERSION });

  async init() {
    registerTools(this.server, this.env);
  }
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);

    // Non-MCP routes (health, discovery, /r resume, /pdf render).
    const routed = handleRoute(url, env);
    if (routed) return routed;

    // Guardrail: per-IP rate limit (100 req / 60 s) — protects the upstream API
    // from floods without breaking legitimate agent sessions.
    const ip = request.headers.get("cf-connecting-ip") ?? "unknown";
    const { success } = await env.RATE_LIMITER.limit({ key: ip });
    if (!success) {
      return new Response(
        JSON.stringify({ error: "rate_limited", message: "Trop de requetes. Reessaie dans une minute." }),
        { status: 429, headers: { "content-type": "application/json", "retry-after": "60" } },
      );
    }

    return FairePlaceMCP.serve("/mcp", { binding: "MCP_OBJECT" }).fetch(request, env, ctx);
  },
};
