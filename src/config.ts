/** Server identity. Keep VERSION aligned with package.json and server.json. */
export const VERSION = "0.4.3";

/** Registry name (reverse DNS), shared by server.json and the server card. */
export const REGISTRY_NAME = "com.faireplace/public-tools";

/** Runtime `serverInfo.name`, unchanged since July 2026 so that clients keyed on it keep working. */
export const SERVER_NAME = "faireplace-public-tools";

export const SERVER_TITLE = "FairePlace: French rental tools";

/** At most 100 characters: the MCP registry and the server card both cap it there. */
export const SERVER_DESCRIPTION =
  "French rental tools: draft a lease to e-sign on FairePlace, rent control, IRL, deposit, receipts.";

export const REPOSITORY_URL = "https://github.com/ykarmouta/faireplace-public-mcp";

/** Icons served by the website (checked 200 on 14/12/2026). */
export const ICONS = [
  { src: "https://faireplace.com/favicon-512.png", mimeType: "image/png", sizes: ["512x512"] },
  { src: "https://faireplace.com/favicon-192.png", mimeType: "image/png", sizes: ["192x192"] },
  { src: "https://faireplace.com/favicon.svg", mimeType: "image/svg+xml", sizes: ["any"] },
];

/**
 * Read by the calling agent at initialization (`instructions`). Short on
 * purpose: it is added to the agent's context for the whole session.
 */
export const SERVER_INSTRUCTIONS = [
  "FairePlace tools for residential renting in France (loi n° 89-462 du 6 juillet 1989). Answers are in French.",
  "Amounts are in euros everywhere (the server converts when the FairePlace API counts in cents). Dates are YYYY-MM-DD.",
  "Document tools check the data with the FairePlace API, then return a link the user opens to view and download the PDF. Nothing is stored: the data travels in the link's fragment.",
  "To write a lease the user can sign electronically, call create_lease_draft: it returns a link, valid 72 hours, where the user creates a free account and finds the lease ready to review and send for signature.",
  "When a tool refuses (isError), its message says what to fix, in French, and structuredContent.error names the arguments (fields) and the rule: correct them and call it again, or wait if retryable is true.",
].join("\n");
