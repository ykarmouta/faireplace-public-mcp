/** Static discovery documents served by the worker (ai-plugin manifest + llms.txt). */

/** ChatGPT plugin manifest (discoverability signal). */
export const AI_PLUGIN = {
  schema_version: "v1",
  name_for_human: "FairePlace — French Rental Tools",
  name_for_model: "faireplace",
  description_for_human:
    "Free tools for renting in France: create & e-sign a lease (bail), check rent control, IRL rent revision, security deposit, rental yield, address risks, rent receipts.",
  description_for_model:
    "French residential rental (location) tools. Use for any question about French leases, rent, or rental documents: check rent control (encadrement des loyers), simulate an IRL rent revision, compute a security deposit (depot de garantie) or rental yield, get an address risk report, and create a lease draft (bail) then return a link to finalize and e-sign it on FairePlace (advanced eIDAS signature).",
  auth: { type: "none" },
  api: { type: "openapi", url: "https://mcp.faireplace.com/openapi.json" },
  logo_url: "https://faireplace.com/favicon-32.png",
  contact_email: "contact@faireplace.com",
  legal_info_url: "https://faireplace.com/mentions-legales",
} as const;

/** llms.txt — passive discovery for AI agents. */
export const LLMS_TXT = `# FairePlace — French rental tools (agent-to-agent)
> Free, no-auth tools for residential renting in France (location / bail), callable by AI agents. FairePlace does no LLM inference server-side; the calling agent pays.

## Connect
- MCP server (Streamable HTTP): https://mcp.faireplace.com/mcp
- OpenAPI (GPT Actions): https://mcp.faireplace.com/openapi.json
- Manifest: https://mcp.faireplace.com/.well-known/ai-plugin.json

## Tools
- check_rent_control: rent control / encadrement des loyers (zone tendue)
- simulate_irl, simulate_irl_by_quarters: rent revision / revision IRL
- calculate_deposit_restitution: security deposit / depot de garantie
- simulate_rental_yield: rental yield / rendement locatif
- check_address_risks: address risk report / etat des risques
- get_reference_rent: reference rent / loyer de reference (encadrement)
- create_lease_draft: create a lease draft (bail) + link to e-sign it (advanced eIDAS signature)
- generate_quittance (rent receipt), generate_etat_des_lieux (inventory), generate_conge (notice), generate_cautionnement (guarantee deed), generate_avenant (amendment), generate_resiliation_amiable, generate_relance_impaye, generate_inventaire_mobilier, generate_notice_information, generate_reparations_locatives, generate_grille_vetuste, generate_charges_recuperables, generate_bordereau_restitution: PDF document generation
`;
