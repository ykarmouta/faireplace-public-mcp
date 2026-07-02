/** Pure builders for the outbound links (acquisition CTAs + conversion tunnel). */

/** Acquisition CTA link with PostHog attribution (utm_source=mcp). */
export function cta(webBase: string, path: string, extra = ""): string {
  const sep = path.includes("?") ? "&" : "?";
  return `${webBase}${path}${sep}utm_source=mcp&utm_medium=agent${extra}`;
}

/**
 * Draft-resume link: the agent → signature conversion link.
 * Points at the worker's /r endpoint, which sets the draft_token cookie and
 * redirects to sign-up.
 */
export function buildRepriseLink(repriseUrl: string, token: string, email?: string): string {
  return (
    `${repriseUrl}?draft_token=${encodeURIComponent(token)}` +
    (email ? `&email=${encodeURIComponent(email)}` : "")
  );
}

/** On-demand PDF link served by the worker's /pdf/<slug> route. */
export function buildPdfLink(selfBase: string, slug: string, encodedPayload: string): string {
  return `${selfBase}/pdf/${slug}?p=${encodedPayload}`;
}
