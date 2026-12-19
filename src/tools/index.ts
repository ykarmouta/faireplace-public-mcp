/** Registers every MCP tool, and lists them for the discovery documents. */
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { Env } from "../env";
import { registerRentTools } from "./rent";
import { registerIrlTools } from "./irl";
import { registerMoneyTools } from "./money";
import { registerDocumentTools, DOC_TOOLS } from "./documents";
import { registerLeaseDraftTool } from "./lease-draft";

export function registerTools(server: McpServer, env: Env): void {
  const titled = withAnnotationTitles(server);
  registerLeaseDraftTool(titled, env);
  registerRentTools(titled, env);
  registerIrlTools(titled, env);
  registerMoneyTools(titled, env);
  registerDocumentTools(titled, env);
}

/**
 * Claude's connector directory reads a tool's display name from annotations.title
 * (ToolAnnotations), not from the top-level title of MCP 2025-06-18. Every tool
 * declares one title; this copies it into its annotations so both places carry it.
 * The tool modules call nothing on the server but registerTool.
 */
function withAnnotationTitles(server: McpServer): McpServer {
  const register = server.registerTool as (...args: unknown[]) => unknown;
  const titled = {
    registerTool: (name: string, config: { title?: string; annotations?: object }, handler: unknown) =>
      register.call(server, name, { ...config, annotations: { title: config.title, ...config.annotations } }, handler),
  };
  return titled as unknown as McpServer;
}

/** One line per tool, for llms.txt and the README. A test keeps it equal to what is registered. */
export const TOOL_CATALOG: Array<{ name: string; summary: string }> = [
  { name: "create_lease_draft", summary: "write a French lease (empty, furnished, student, mobility), checked against the law, and return a 72-hour link to sign it electronically on FairePlace (advanced eIDAS signature)" },
  { name: "check_rent_control", summary: "rent control verdict for an address and a rent (encadrement des loyers, zone tendue)" },
  { name: "get_reference_rent", summary: "reference rents of a rent-controlled area (loyer de référence, majoré, minoré)" },
  { name: "list_rent_control_territories", summary: "territories where rents are capped, with their postal codes" },
  { name: "check_address_risks", summary: "natural and technological risks of an address (état des risques, Géorisques)" },
  { name: "simulate_irl", summary: "rent revision from two IRL values (révision de loyer)" },
  { name: "simulate_irl_by_quarters", summary: "rent revision, official INSEE IRL values looked up by quarter" },
  { name: "get_latest_irl", summary: "latest IRL published by INSEE (metropole, Corse, outre-mer)" },
  { name: "get_irl_history", summary: "IRL values by quarter" },
  { name: "calculate_deposit_restitution", summary: "security deposit cap, return deadline, deductions, late penalty (dépôt de garantie)" },
  { name: "simulate_rental_yield", summary: "rental yield and taxation by regime (micro-foncier, réel, LMNP)" },
  ...DOC_TOOLS.map((t) => ({ name: t.name, summary: `${t.title}` })),
];
