/** Discovery documents generated from the tool list: ai-plugin manifest and llms.txt. */
import type { Env } from "./env";
import { VERSION } from "./config";
import { TOOL_CATALOG } from "./tools";

/** Legacy ChatGPT plugin manifest, still read by some crawlers. */
export function aiPlugin(env: Env): Record<string, unknown> {
  return {
    schema_version: "v1",
    name_for_human: "FairePlace",
    name_for_model: "faireplace",
    description_for_human:
      "Free tools for renting in France: draft a lease to e-sign on FairePlace, rent control, IRL rent revision, deposit, rental yield, rent receipts.",
    description_for_model:
      "French residential rental tools (location, bail). Create a lease draft checked against French law and return a link to e-sign it on FairePlace (advanced eIDAS signature); check rent control; simulate an IRL rent revision; compute a security deposit or a rental yield; list an address's risks; generate rent documents (quittance, état des lieux, congé, avenant...) as PDF links. Amounts in euros, answers in French.",
    auth: { type: "none" },
    api: { type: "openapi", url: `${env.SELF_BASE}/openapi.json` },
    logo_url: `${env.WEB_BASE}/favicon-512.png`,
    contact_email: "contact@faireplace.com",
    legal_info_url: `${env.WEB_BASE}/mentions-legales/`,
  };
}

/** llms.txt of the MCP server. */
export function llmsTxt(env: Env): string {
  const tools = TOOL_CATALOG.map((t) => `- ${t.name}: ${t.summary}`).join("\n");
  return `# FairePlace: French rental tools for agents (v${VERSION})
> Free, no-auth tools for residential renting in France (location, bail), callable by AI agents. FairePlace runs no LLM server-side: the calling agent pays its own inference. Amounts in euros, answers in French. Nothing is stored except a lease draft, for 72 hours.

## Connect
- MCP server (Streamable HTTP): ${env.SELF_BASE}/mcp
- Server card: ${env.SELF_BASE}/mcp/server-card (AI catalog: ${env.SELF_BASE}/.well-known/ai-catalog.json)
- Same tools over HTTP, OpenAPI 3.1 (clients without MCP): ${env.SELF_BASE}/openapi.json
- Website (French): ${env.WEB_BASE}/ ; site guide for agents: ${env.WEB_BASE}/llms.txt

## Tools (${TOOL_CATALOG.length})
${tools}
`;
}
