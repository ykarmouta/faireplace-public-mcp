/** Pure builders for the outbound links (acquisition CTAs + conversion tunnel). */

/** PostHog attribution carried by every link the MCP hands out. */
export const MCP_UTM = { utm_source: "mcp", utm_medium: "agent" } as const;

/** Acquisition CTA link with PostHog attribution (MCP_UTM). */
export function cta(webBase: string, path: string, extra = ""): string {
  const sep = path.includes("?") ? "&" : "?";
  return `${webBase}${path}${sep}${new URLSearchParams(MCP_UTM).toString()}${extra}`;
}

/**
 * Draft-resume link: the agent → signature conversion link. Points at the
 * worker's /r endpoint, which hands the token to the app (address + cookie).
 * No e-mail in it: an address in a URL ends up in logs and analytics.
 */
export function buildRepriseLink(repriseUrl: string, token: string): string {
  return `${repriseUrl}?draft_token=${encodeURIComponent(token)}`;
}

/**
 * On-demand PDF link served by the worker's /pdf/<slug> route. The payload
 * rides in the FRAGMENT: browsers never send it, so names and addresses stay
 * out of every server log, ours included.
 */
export function buildPdfLink(selfBase: string, slug: string, encodedPayload: string): string {
  return `${selfBase}/pdf/${slug}${encodedPayload ? `#p=${encodedPayload}` : ""}`;
}
