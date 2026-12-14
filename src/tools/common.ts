/** Shared tool metadata: annotations and the website pages the tools point to. */

/** Computes or reads, changes nothing anywhere. */
export const READ_ONLY = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
} as const;

/** Stores a lease draft (72 h) and returns its link: a write, never a destructive one. */
export const CREATES_DRAFT = {
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: false,
  openWorldHint: false,
} as const;

/** Pages of faireplace.com (all checked 200 on 14/12/2026). */
export const PAGES = {
  rentControl: "/encadrement-loyers/",
  irl: "/calcul-irl/",
  rentIncrease: "/augmentation-loyer/",
  deposit: "/depot-de-garantie/",
  yield: "/calcul-rendement-locatif/",
  lease: "/modele-bail-location/",
  pricing: "/tarifs/",
} as const;

/** Today in Paris, YYYY-MM-DD. */
export function todayInParis(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date());
}

/** "2026-12-30" -> "30/12/2026" (left as is when not a date). */
export function frDate(iso: unknown): string {
  if (typeof iso !== "string") return "?";
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : iso;
}

/** 1.5 -> "1,5". */
export function frNumber(n: unknown, digits = 2): string {
  return typeof n === "number" ? n.toLocaleString("fr-FR", { maximumFractionDigits: digits }) : "?";
}
