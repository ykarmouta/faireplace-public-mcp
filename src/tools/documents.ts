/**
 * PDF documents. Each tool:
 *  1. takes the API's own request schema (generated from the public OpenAPI);
 *  2. asks the API for the PDF once, so that a refusal comes back to the agent
 *     with its French message, while the agent can still fix the data;
 *  3. returns a /pdf/<slug> link whose FRAGMENT carries the data: the page
 *     compiles the PDF in the user's browser, nothing is stored anywhere.
 */
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { Env } from "../env";
import { checkDocument } from "../lib/api";
import { result, errorResult } from "../lib/mcp";
import { cta, buildPdfLink } from "../lib/links";
import { b64urlEncode } from "../lib/encoding";
import { apiSchema, apiInput, eurosFieldName, eurosToCents, toEurosSchema, zodObject, type JsonSchema } from "../lib/schemas";
import { READ_ONLY, PAGES } from "./common";

export interface DocTool {
  name: string;
  /** Path under /public/tools/. */
  slug: string;
  title: string;
  description: string;
  /** Page of faireplace.com for the same document. */
  page: string;
  /** api: the API's schema as is; euros: `*_cents` offered in euros; none: no input. */
  input: "api" | "euros" | "none";
  /** What the summary calls the document. */
  label: string;
  /** Feminine label: the summary's adjectives agree with it. */
  fem: boolean;
}

/** prêt -> prête when the label is feminine. */
function agree(t: DocTool, masc: string): string {
  return t.fem ? `${masc}e` : masc;
}

export const DOC_TOOLS: DocTool[] = [
  {
    name: "generate_quittance",
    slug: "quittance/generate",
    title: "Rent receipt PDF (quittance de loyer)",
    description:
      "Rent receipt for a rent already paid (art. 21 loi 89-462), one per period. When the amount received is lower than rent plus charges, the PDF is a receipt for a partial payment, not a quittance. FR : quittance de loyer, reçu de loyer.",
    page: "/quittance-de-loyer/",
    input: "api",
    label: "La quittance",
    fem: true,
  },
  {
    name: "generate_etat_des_lieux",
    slug: "etat-des-lieux/generate",
    title: "Move-in / move-out condition report PDF (état des lieux)",
    description:
      "Condition report (état des lieux, décret 2016-382) to print and fill in during the joint visit: parties, rooms and keys come from the data, meter readings stay blank and no condition is presumed. edl_type: entry or exit. FR : état des lieux d'entrée ou de sortie, EDL.",
    page: "/etat-des-lieux/",
    input: "api",
    label: "L'état des lieux",
    fem: false,
  },
  {
    name: "generate_conge",
    slug: "conge/generate",
    title: "Notice letter to end a lease PDF (lettre de congé)",
    description:
      "Notice letter ending a lease, from the tenant or the landlord. The server computes the notice period (1, 3 or 6 months) and the end date, and checks the landlord's grounds (sale, own use, legitimate reason; never on a mobility lease). FR : lettre de congé, préavis, résilier un bail.",
    page: "/lettre-conge-location/",
    input: "api",
    label: "La lettre de congé",
    fem: true,
  },
  {
    name: "generate_relance_impaye",
    slug: "relance-impaye/generate",
    title: "Unpaid rent letter PDF (relance, mise en demeure)",
    description:
      "Unpaid rent letter: friendly reminder (FRIENDLY), formal notice to pay within 8 days to send by registered letter (FORMAL_NOTICE), or a draft payment order for a bailiff (PAYMENT_ORDER). FR : relance de loyer impayé, mise en demeure de payer.",
    page: "/loyer-impaye/",
    input: "api",
    label: "La lettre",
    fem: true,
  },
  {
    name: "generate_avenant",
    slug: "avenant/generate",
    title: "Lease amendment PDF (avenant au bail)",
    description:
      "Lease amendment (art. 1193 C. civ.): a modified clause (GENERIC), the rent (RENT: IRL revision, agreed decrease, improvement works), the duration, or the tenants. Refuses what the law forbids, such as a rent increase on a home rated F or G. FR : avenant au bail.",
    page: "/avenant-bail/",
    input: "api",
    label: "L'avenant",
    fem: false,
  },
  {
    name: "generate_resiliation_amiable",
    slug: "resiliation-amiable/generate",
    title: "Mutual lease termination agreement PDF (résiliation amiable)",
    description:
      "Agreement ending a lease by mutual consent (art. 1193 C. civ.), with no notice period and no grounds; recalls the move-out obligations (condition report, deposit, charges). FR : résiliation amiable du bail, fin de bail d'un commun accord.",
    page: "/resiliation-amiable/",
    input: "api",
    label: "La convention",
    fem: true,
  },
  {
    name: "generate_inventaire_mobilier",
    slug: "inventaire-mobilier/generate",
    title: "Furniture inventory PDF (inventaire du mobilier)",
    description:
      "Furniture inventory of a furnished let (art. 25-5 loi 89-462), counting the 11 items required by décret 2015-981. FR : inventaire du mobilier, location meublée.",
    page: "/inventaire-mobilier/",
    input: "api",
    label: "L'inventaire",
    fem: false,
  },
  {
    name: "generate_cautionnement",
    slug: "cautionnement/generate",
    title: "Guarantor deed PDF (acte de cautionnement)",
    description:
      "Guarantor deed (art. 22-1 loi 89-462): a paper deed on which the guarantor writes the art. 2297 C. civ. statement by hand; the server writes the amounts in words. FR : acte de cautionnement, garant, caution solidaire.",
    page: "/acte-de-cautionnement/",
    input: "api",
    label: "L'acte de cautionnement",
    fem: false,
  },
  {
    name: "generate_bordereau_restitution",
    slug: "depot-garantie/bordereau",
    title: "Security deposit return letter PDF (restitution du dépôt)",
    description:
      "Letter returning the security deposit to the tenant, with the parties and the legal rules of art. 22 loi 89-462 (cap, deadline, justified deductions, late penalty). Amounts in euros. FR : restitution du dépôt de garantie, bordereau.",
    page: PAGES.deposit,
    input: "euros",
    label: "Le courrier de restitution",
    fem: false,
  },
  {
    name: "generate_notice_information",
    slug: "notice-information/generate",
    title: "Lease information notice PDF (notice d'information)",
    description:
      "The official information notice (arrêté du 29 mai 2015) to attach to a residential lease (empty or furnished). No input. FR : notice d'information, annexe du bail.",
    page: PAGES.lease,
    input: "none",
    label: "La notice d'information",
    fem: true,
  },
  {
    name: "generate_reparations_locatives",
    slug: "reparations-locatives/generate",
    title: "Tenant repairs list PDF (réparations locatives)",
    description: "List of the repairs payable by the tenant (décret 87-712). No input. FR : réparations locatives.",
    page: "/reparations-locatives/",
    input: "none",
    label: "La liste des réparations locatives",
    fem: true,
  },
  {
    name: "generate_grille_vetuste",
    slug: "grille-vetuste/generate",
    title: "Wear and tear grid PDF (grille de vétusté)",
    description: "Wear and tear grid (grille de vétusté) to annex to a lease, for the deposit deductions. No input. FR : grille de vétusté.",
    page: "/grille-vetuste/",
    input: "none",
    label: "La grille de vétusté",
    fem: true,
  },
  {
    name: "generate_charges_recuperables",
    slug: "charges-recuperables/generate",
    title: "Recoverable charges list PDF (charges récupérables)",
    description: "List of the charges a landlord may recover from the tenant (décret 87-713). No input. FR : charges récupérables, charges locatives.",
    page: "/charges-recuperables/",
    input: "none",
    label: "La liste des charges récupérables",
    fem: true,
  },
];

export const DOC_SLUGS = new Map(DOC_TOOLS.map((t) => [t.slug, t]));

/** The bordereau's amounts carry no description in the spec: borrow the calculator's. */
function withDescriptionsFrom(target: JsonSchema, source: JsonSchema): JsonSchema {
  const props: JsonSchema = { ...target.properties };
  for (const [k, v] of Object.entries<JsonSchema>(props)) {
    const s = source.properties?.[k];
    if (s?.description && (!v.description || v.description === "En euros.")) props[k] = { ...v, description: s.description };
  }
  return { ...target, properties: props };
}

function inputFor(t: DocTool) {
  if (t.input === "api") return apiInput(t.slug);
  if (t.input === "euros") {
    const own = toEurosSchema(apiSchema(t.slug));
    return zodObject(withDescriptionsFrom(own, toEurosSchema(apiSchema("depot-garantie/calculate"))));
  }
  return undefined;
}

export function registerDocumentTools(server: McpServer, env: Env): void {
  for (const t of DOC_TOOLS) {
    const page = cta(env.WEB_BASE, t.page);
    const description = `${t.description} Returns a link to view and download the PDF; nothing is stored.`;
    if (t.input === "none") {
      server.registerTool(t.name, { title: t.title, description, annotations: READ_ONLY }, async () => {
        const url = buildPdfLink(env.SELF_BASE, t.slug, "");
        return result(`${t.label} est ${agree(t, "prêt")} à télécharger :\n${url}\n\nSur le site : ${page}`, { url, document: t.slug, static: true });
      });
      continue;
    }
    server.registerTool(
      t.name,
      { title: t.title, description, inputSchema: inputFor(t), annotations: READ_ONLY },
      async (input) => {
        const body = t.input === "euros" ? eurosToCents(apiSchema(t.slug), input) : input;
        const check = await checkDocument(env, t.slug, body);
        if (check.kind === "refused") {
          return errorResult(check, {
            hint: "Corriger les arguments, puis rappeler l'outil.",
            fieldName: t.input === "euros" ? eurosFieldName(apiSchema(t.slug)) : undefined,
          });
        }
        const url = buildPdfLink(env.SELF_BASE, t.slug, b64urlEncode(body));
        const verified = check.kind === "pdf";
        const lines = [
          verified
            ? `${t.label} est ${agree(t, "prêt")} : l'API FairePlace ${t.fem ? "l'a compilée" : "l'a compilé"} sans erreur.`
            : `${t.label} n'a pas pu être ${agree(t, "vérifié")} à l'instant (API ${check.status || "injoignable"}) : le lien réessaiera à l'ouverture.`,
          "Lien à donner à l'utilisateur pour l'afficher et le télécharger (les données voyagent dans le lien, rien n'est stocké) :",
          url,
          `\nLa même chose sur le site : ${page}`,
        ];
        return result(lines.join("\n"), {
          url,
          document: t.slug,
          verified,
          ...(check.kind === "pdf" && check.filename ? { filename: check.filename } : {}),
        });
      },
    );
  }
}
