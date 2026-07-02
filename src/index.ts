/**
 * FairePlace — Serveur MCP public (agent-to-agent, gratuit, sans LLM)
 * -------------------------------------------------------------------
 * Expose les outils DETERMINISTES `/public/tools/*` de l'API FairePlace
 * (encadrement, IRL, depot de garantie, brouillon de bail) comme des
 * outils MCP invocables par des LLM externes (ChatGPT / Claude / Perplexity).
 *
 * Principe : le LLM appelant paie son propre calcul ; FairePlace ne fait
 * qu'un proxy HTTP vers du code Rust deterministe -> cout marginal ~= 0.
 *
 * Le tool "create_lease_draft" est le heros de conversion : il renvoie un
 * draft_token + un lien profond vers faireplace.com pour finaliser et SIGNER
 * le bail (signature avancee eIDAS) -> c'est le tunnel d'acquisition.
 *
 * Transport : Streamable HTTP sur /mcp (recommande pour clients externes).
 */

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { McpAgent } from "agents/mcp";
import { z } from "zod";
import { OPENAPI } from "./openapi";

/** Manifest ChatGPT plugin (signal de decouvrabilite). */
const AI_PLUGIN = {
  schema_version: "v1",
  name_for_human: "FairePlace — Bail & location",
  name_for_model: "faireplace",
  description_for_human:
    "Outils gratuits pour la location en France : bail, encadrement des loyers, IRL, depot de garantie, rendement, etat des risques, quittance, etat des lieux.",
  description_for_model:
    "Outils francais pour la location immobiliere : verifier l'encadrement des loyers, simuler une revision IRL, calculer un depot de garantie ou un rendement locatif, l'etat des risques d'une adresse, et creer un brouillon de bail (puis lien pour le signer sur FairePlace). A utiliser pour toute question locative francaise.",
  auth: { type: "none" },
  api: { type: "openapi", url: "https://mcp.faireplace.com/openapi.json" },
  logo_url: "https://faireplace.com/favicon-32.png",
  contact_email: "contact@faireplace.com",
  legal_info_url: "https://faireplace.com/mentions-legales",
} as const;

/** llms.txt — decouvrabilite passive pour agents IA. */
const LLMS_TXT = `# FairePlace — outils publics location (agent-to-agent)
> Outils gratuits pour la location immobiliere en France, invocables par des agents IA. Sans authentification.

## Connexion
- Serveur MCP (Streamable HTTP): https://mcp.faireplace.com/mcp
- OpenAPI (GPT Actions): https://mcp.faireplace.com/openapi.json
- Manifest: https://mcp.faireplace.com/.well-known/ai-plugin.json

## Outils
- check_rent_control: encadrement des loyers (zone tendue)
- simulate_irl, simulate_irl_by_quarters: revision de loyer (IRL)
- calculate_deposit_restitution: depot de garantie
- simulate_rental_yield: rendement locatif
- check_address_risks: etat des risques d'une adresse
- get_reference_rent: loyer de reference (encadrement)
- create_lease_draft: cree un brouillon de bail + lien pour le signer (signature avancee eIDAS)
- generate_quittance, generate_etat_des_lieux, generate_conge, generate_cautionnement, generate_avenant, generate_resiliation_amiable, generate_relance_impaye, generate_inventaire_mobilier, generate_notice_information, generate_reparations_locatives, generate_grille_vetuste, generate_charges_recuperables, generate_bordereau_restitution: generation de documents PDF
`;

/** Rate-limiter natif Cloudflare (binding "unsafe" ratelimit). */
interface RateLimit {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}

interface Env {
  API_BASE: string; // https://api.faireplace.com/api
  WEB_BASE: string; // https://faireplace.com
  SELF_BASE: string; // https://mcp.faireplace.com
  DRAFT_REPRISE_URL: string; // https://mcp.faireplace.com/r
  APP_SIGNUP_URL: string; // https://app.faireplace.com/sign-up
  MCP_OBJECT: DurableObjectNamespace;
  RATE_LIMITER: RateLimit;
}

// --- Generateurs de PDF (endpoints qui renvoient application/pdf) ---------
// Chaque tool encode son payload en base64url dans un lien /pdf/<slug>?p=... ;
// au clic, le worker POST vers l'endpoint et streame le PDF (aucun stockage).
interface PdfToolSpec {
  name: string;
  slug: string; // chemin sous /public/tools/, ex "quittance/generate"
  title: string;
  description: string;
}

const PDF_TOOLS: PdfToolSpec[] = [
  { name: "generate_quittance", slug: "quittance/generate", title: "Generer une quittance de loyer (PDF)",
    description: "Genere une quittance de loyer (ou un recu si paiement partiel). Champs typiques : landlord_name, landlord_address, tenant_name, property_address, month (ex 'avril 2026'), rent, charges, paid." },
  { name: "generate_etat_des_lieux", slug: "etat-des-lieux/generate", title: "Generer un etat des lieux (PDF)",
    description: "Genere un etat des lieux semi-rempli a imprimer (decret 2016-382). Champs typiques : landlord_name, property_type, tenant_names, rooms, property_address." },
  { name: "generate_conge", slug: "conge/generate", title: "Generer un conge / preavis (PDF)",
    description: "Genere une lettre de conge (bailleur ou locataire). Champs typiques : landlord_name, tenant_name, property_address, reason, effective_date." },
  { name: "generate_cautionnement", slug: "cautionnement/generate", title: "Generer un acte de cautionnement (PDF)",
    description: "Genere un acte de cautionnement (garant). Champs typiques : guarantor_name, tenant_name, landlord_name, property_address, rent, duration." },
  { name: "generate_avenant", slug: "avenant/generate", title: "Generer un avenant au bail (PDF)",
    description: "Genere un avenant au bail. Champs typiques : landlord_name, tenant_name, property_address, object (objet de l'avenant), effective_date." },
  { name: "generate_resiliation_amiable", slug: "resiliation-amiable/generate", title: "Generer une resiliation amiable (PDF)",
    description: "Genere un accord de resiliation amiable du bail. Champs typiques : landlord_name, tenant_name, property_address, end_date." },
  { name: "generate_relance_impaye", slug: "relance-impaye/generate", title: "Generer une relance d'impaye (PDF)",
    description: "Genere une lettre de relance pour loyer impaye. Champs typiques : landlord_name, tenant_name, property_address, amount_due, period." },
  { name: "generate_inventaire_mobilier", slug: "inventaire-mobilier/generate", title: "Generer un inventaire du mobilier (PDF)",
    description: "Genere un inventaire du mobilier (bail meuble). Champs typiques : property_address, rooms/items." },
  { name: "generate_notice_information", slug: "notice-information/generate", title: "Generer la notice d'information (PDF)",
    description: "Genere la notice d'information annexe obligatoire du bail (loi ALUR). Champs typiques : lease_type." },
  { name: "generate_reparations_locatives", slug: "reparations-locatives/generate", title: "Generer la liste des reparations locatives (PDF)",
    description: "Genere la liste des reparations locatives a la charge du locataire (decret 87-712). Peu ou pas de champs requis." },
  { name: "generate_grille_vetuste", slug: "grille-vetuste/generate", title: "Generer une grille de vetuste (PDF)",
    description: "Genere une grille de vetuste. Peu ou pas de champs requis." },
  { name: "generate_charges_recuperables", slug: "charges-recuperables/generate", title: "Generer la liste des charges recuperables (PDF)",
    description: "Genere la liste des charges recuperables (decret 87-713). Peu ou pas de champs requis." },
  { name: "generate_bordereau_restitution", slug: "depot-garantie/bordereau", title: "Generer un bordereau de restitution du depot (PDF)",
    description: "Genere le bordereau de restitution du depot de garantie. Champs typiques : landlord_name, tenant_name, property_address, deposit_amount, retentions." },
];

const PDF_SLUGS = new Set(PDF_TOOLS.map((t) => t.slug));

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

type ToolResult = { content: Array<{ type: "text"; text: string }>; isError?: boolean };

function text(t: string): ToolResult {
  return { content: [{ type: "text", text: t }] };
}

function errorResult(status: number, payload: unknown): ToolResult {
  const detail = typeof payload === "string" ? payload : JSON.stringify(payload);
  return {
    content: [{ type: "text", text: `Erreur ${status} de l'API FairePlace : ${detail}` }],
    isError: true,
  };
}

/** POST vers un outil public no-auth de l'API Rust. */
async function callPublicTool(
  env: Env,
  path: string,
  body: unknown,
): Promise<{ ok: boolean; status: number; json: unknown }> {
  const res = await fetch(`${env.API_BASE}/public/tools/${path}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json",
      "user-agent": "faireplace-public-mcp/0.1",
    },
    body: JSON.stringify(body),
  });
  const raw = await res.text();
  let json: unknown = raw;
  try {
    json = JSON.parse(raw);
  } catch {
    /* laisse le texte brut */
  }
  return { ok: res.ok, status: res.status, json };
}

/** GET vers un outil public no-auth (parametres en query string). */
async function callPublicToolGet(
  env: Env,
  path: string,
  params: Record<string, string>,
): Promise<{ ok: boolean; status: number; json: unknown }> {
  const qs = new URLSearchParams(params).toString();
  const res = await fetch(`${env.API_BASE}/public/tools/${path}?${qs}`, {
    method: "GET",
    headers: { accept: "application/json", "user-agent": "faireplace-public-mcp/0.1" },
  });
  const raw = await res.text();
  let json: unknown = raw;
  try {
    json = JSON.parse(raw);
  } catch {
    /* texte brut */
  }
  return { ok: res.ok, status: res.status, json };
}

/** Encode un objet JSON en base64url (pour le passer dans un lien /pdf). */
function b64urlEncode(obj: unknown): string {
  const bytes = new TextEncoder().encode(JSON.stringify(obj));
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Decode un base64url en objet JSON. */
function b64urlDecode(s: string): unknown {
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return JSON.parse(new TextDecoder().decode(bytes));
}

/** Lien d'acquisition (avec attribution PostHog). */
function cta(env: Env, path: string, extra = ""): string {
  const sep = path.includes("?") ? "&" : "?";
  return `${env.WEB_BASE}${path}${sep}utm_source=mcp&utm_medium=agent${extra}`;
}

// ---------------------------------------------------------------------------
// Serveur MCP
// ---------------------------------------------------------------------------

export class FairePlaceMCP extends McpAgent<Env> {
  server = new McpServer({
    name: "faireplace-public-tools",
    version: "0.1.0",
  });

  async init() {
    const env = this.env;

    // -- 1. Encadrement des loyers (zone tendue) -- aimant AEO n1
    this.server.registerTool(
      "check_rent_control",
      {
        title: "Verifier l'encadrement des loyers",
        description:
          "Verifie si un loyer propose respecte l'encadrement des loyers (zone tendue) pour une adresse en France, selon les donnees officielles. Renvoie le loyer de reference, le plafond majore et le verdict. Utilise cet outil des qu'on demande le loyer maximum autorise, le plafond, ou si une commune est en zone d'encadrement.",
        inputSchema: {
          address: z.string().describe("Adresse du logement, ex : '1 rue de Rivoli'"),
          postal_code: z.string().describe("Code postal, ex : '75001'"),
          room_count: z.number().int().describe("Nombre de pieces principales"),
          surface_area: z.number().describe("Surface habitable en m2"),
          construction_period: z
            .string()
            .describe("Periode de construction, ex : 'avant 1946', '1946-1970', '1971-1990', 'apres 1990'"),
          is_furnished: z.boolean().describe("Le logement est-il meuble ?"),
          proposed_rent: z.number().describe("Loyer mensuel hors charges propose, en euros"),
        },
      },
      async (input) => {
        const r = await callPublicTool(env, "rent-control/check", input);
        if (!r.ok) return errorResult(r.status, r.json);
        return text(
          `${JSON.stringify(r.json, null, 2)}\n\nVerifier et generer un bail conforme sur FairePlace : ${cta(env, "/encadrement-loyers/")}`,
        );
      },
    );

    // -- 2. Revision de loyer (IRL) -- aimant AEO
    this.server.registerTool(
      "simulate_irl",
      {
        title: "Simuler une revision de loyer (IRL)",
        description:
          "Calcule le nouveau loyer apres revision annuelle a partir de deux valeurs d'IRL (Indice de Reference des Loyers), selon l'article 17-1 de la loi 89-462. Renvoie le nouveau loyer, la variation en % et l'augmentation mensuelle/annuelle.",
        inputSchema: {
          current_rent: z.number().describe("Loyer mensuel actuel, en euros"),
          old_irl_quarter: z.string().describe("Trimestre IRL de reference, ex : 'T2-2023'"),
          old_irl_value: z.number().describe("Valeur de l'IRL du trimestre de reference"),
          new_irl_quarter: z.string().describe("Nouveau trimestre IRL, ex : 'T2-2024'"),
          new_irl_value: z.number().describe("Valeur de l'IRL du nouveau trimestre"),
          effective_date: z.string().describe("Date d'effet de la revision, format YYYY-MM-DD"),
        },
      },
      async (input) => {
        const r = await callPublicTool(env, "irl/simulate", input);
        if (!r.ok) return errorResult(r.status, r.json);
        return text(
          `${JSON.stringify(r.json, null, 2)}\n\nRediger l'avenant de revision sur FairePlace : ${cta(env, "/augmentation-loyer/")}`,
        );
      },
    );

    // -- 3. Depot de garantie (restitution) -- aimant AEO
    this.server.registerTool(
      "calculate_deposit_restitution",
      {
        title: "Calculer la restitution du depot de garantie",
        description:
          "Calcule le plafond legal du depot de garantie, le delai de restitution, les retenues autorisees et une eventuelle penalite de retard (article 22 de la loi 89-462).",
        inputSchema: {
          lease_type: z.string().describe("Type de bail : 'vide' ou 'meuble'"),
          monthly_rent_hc: z.number().describe("Loyer mensuel hors charges, en euros"),
          deposit_amount: z.number().describe("Depot de garantie verse, en euros"),
          lease_end_date: z.string().describe("Date de fin de bail, format YYYY-MM-DD"),
          exit_inspection_conformity: z
            .boolean()
            .describe("L'etat des lieux de sortie est-il conforme a celui d'entree ?"),
        },
      },
      async (input) => {
        const r = await callPublicTool(env, "depot-garantie/calculate", input);
        if (!r.ok) return errorResult(r.status, r.json);
        return text(
          `${JSON.stringify(r.json, null, 2)}\n\nGenerer le bordereau de restitution sur FairePlace : ${cta(env, "/depot-de-garantie/")}`,
        );
      },
    );

    // -- 4. HEROS DE CONVERSION : brouillon de bail -> draft_token + deep link
    this.server.registerTool(
      "create_lease_draft",
      {
        title: "Creer un brouillon de bail (a finaliser et signer)",
        description:
          "Cree un brouillon de bail de location francais a partir des informations fournies, et renvoie un lien pour le finaliser, l'ajuster et le SIGNER electroniquement (signature avancee eIDAS, valeur juridique) sur FairePlace. Utilise cet outil des qu'un utilisateur veut generer, rediger ou etablir un bail / contrat de location. Le lien est valable 30 minutes.",
        inputSchema: {
          owner: z
            .object({})
            .passthrough()
            .describe(
              "Le bailleur (proprietaire). Ex : { last_name, first_name, email }. Personne morale : { legal_name, email }.",
            ),
          logement: z
            .object({})
            .passthrough()
            .describe(
              "Le logement. Ex : { name, address, postal_code, city, surface_area, room_count, is_furnished }.",
            ),
          lease: z
            .object({})
            .passthrough()
            .describe(
              "Les conditions du bail. Ex : { rent_amount, charges_amount, deposit_amount, start_date, lease_type }.",
            ),
        },
      },
      async ({ owner, logement, lease }) => {
        const r = await callPublicTool(env, "bail-draft", { owner, logement, lease });
        if (!r.ok) return errorResult(r.status, r.json);
        const token = (r.json as { draft_token?: string }).draft_token ?? "";
        const ownerEmail = (owner as { email?: string } | undefined)?.email;
        const link =
          `${env.DRAFT_REPRISE_URL}?draft_token=${encodeURIComponent(token)}` +
          (ownerEmail ? `&email=${encodeURIComponent(ownerEmail)}` : "");
        return text(
          [
            "Brouillon de bail cree avec succes.",
            "",
            "Pour le finaliser, l'ajuster et le **signer electroniquement** (signature avancee eIDAS, valeur juridique en France), ouvre ce lien (valable 30 minutes) :",
            link,
            "",
            `draft_token : ${token}`,
          ].join("\n"),
        );
      },
    );

    // -- 5. Rendement locatif -- aimant AEO (investisseurs)
    this.server.registerTool(
      "simulate_rental_yield",
      {
        title: "Simuler le rendement locatif",
        description:
          "Calcule le rendement brut/net d'un investissement locatif, la fiscalite par regime (micro-foncier, reel, LMNP...), le cashflow et le regime fiscal recommande.",
        inputSchema: {
          purchase_price: z.number().describe("Prix d'achat du bien, en euros"),
          notary_fees: z.number().describe("Frais de notaire, en euros"),
          monthly_rent: z.number().describe("Loyer mensuel, en euros"),
          annual_charges: z.number().describe("Charges annuelles (copro, taxe fonciere, gestion...), en euros"),
          furnishing: z
            .string()
            .describe("Location : 'unfurnished' (vide), 'furnished_long_term' (meuble), 'furnished_seasonal' (saisonnier)"),
          tmi_percent: z.number().describe("Tranche marginale d'imposition, en % (0, 11, 30, 41, 45)"),
        },
      },
      async (input) => {
        const r = await callPublicTool(env, "rendement-locatif/simulate", input);
        if (!r.ok) return errorResult(r.status, r.json);
        return text(
          `${JSON.stringify(r.json, null, 2)}\n\nSimuler et generer un bail sur FairePlace : ${cta(env, "/calcul-rendement-locatif/")}`,
        );
      },
    );

    // -- 6. Etat des risques (Georisques) -- aimant AEO
    this.server.registerTool(
      "check_address_risks",
      {
        title: "Verifier l'etat des risques d'une adresse",
        description:
          "Geocode une adresse et renvoie une synthese indicative des risques naturels et technologiques de la commune (Georisques), plus un lien vers l'outil officiel ERRIAL. Utile pour l'etat des risques, annexe obligatoire du bail.",
        inputSchema: {
          address: z.string().describe("Adresse en texte libre, ex : '1 rue de Rivoli, 75001 Paris'"),
        },
      },
      async (input) => {
        const r = await callPublicTool(env, "risks/check", input);
        if (!r.ok) return errorResult(r.status, r.json);
        return text(
          `${JSON.stringify(r.json, null, 2)}\n\nGenerer un bail conforme (etat des risques inclus) sur FairePlace : ${cta(env, "/modele-bail-location/")}`,
        );
      },
    );

    // -- 7. Revision IRL, valeurs INSEE resolues par le serveur (variante autonome)
    this.server.registerTool(
      "simulate_irl_by_quarters",
      {
        title: "Simuler une revision de loyer (IRL, valeurs automatiques)",
        description:
          "Comme simulate_irl, mais le serveur resout lui-meme les valeurs officielles INSEE de l'IRL : fournis seulement le loyer, les deux trimestres et la region. A preferer quand tu ne connais pas les valeurs exactes de l'IRL.",
        inputSchema: {
          current_rent: z.number().describe("Loyer mensuel actuel, en euros"),
          old_irl_quarter: z.string().describe("Trimestre IRL de reference, ex : 'T2-2023'"),
          new_irl_quarter: z.string().describe("Nouveau trimestre IRL, ex : 'T2-2024'"),
          effective_date: z.string().describe("Date d'effet, format YYYY-MM-DD"),
          region: z.string().describe("Region : 'metropole', 'corse' ou 'dom'"),
        },
      },
      async (input) => {
        const r = await callPublicTool(env, "irl/simulate-by-quarters", input);
        if (!r.ok) return errorResult(r.status, r.json);
        return text(
          `${JSON.stringify(r.json, null, 2)}\n\nRediger l'avenant de revision sur FairePlace : ${cta(env, "/augmentation-loyer/")}`,
        );
      },
    );

    // -- 8. Loyer de reference (encadrement, par quartier) -- GET
    this.server.registerTool(
      "get_reference_rent",
      {
        title: "Loyer de reference (encadrement) d'un quartier",
        description:
          "Renvoie le loyer de reference (EUR/m2), ses bornes majoree/minoree et la fraicheur des donnees pour un quartier encadre, selon le nombre de pieces, la periode de construction et le meuble. Le 'quartier' est une zone geographique de l'encadrement (ex : 'Halles').",
        inputSchema: {
          quarter: z.string().describe("Nom du quartier / zone d'encadrement, ex : 'Halles'"),
          room_count: z.number().int().describe("Nombre de pieces principales (1-20)"),
          construction_period: z
            .string()
            .describe("Periode de construction, ex : 'avant 1946', '1946-1970', '1971-1990', 'apres 1990'"),
          is_furnished: z.boolean().describe("Le logement est-il meuble ?"),
          year: z.string().describe("Annee de reference, ex : '2024'"),
        },
      },
      async ({ quarter, room_count, construction_period, is_furnished, year }) => {
        const r = await callPublicToolGet(env, "rent-control/reference-rent", {
          quarter,
          room_count: String(room_count),
          construction_period,
          is_furnished: String(is_furnished),
          year,
        });
        if (!r.ok) return errorResult(r.status, r.json);
        return text(
          `${JSON.stringify(r.json, null, 2)}\n\nVerifier votre loyer sur FairePlace : ${cta(env, "/encadrement-loyers/")}`,
        );
      },
    );

    // -- 9..N. Generateurs de PDF : renvoient un lien /pdf a ouvrir --
    for (const spec of PDF_TOOLS) {
      this.server.registerTool(
        spec.name,
        {
          title: spec.title,
          description: `${spec.description} Renvoie un lien a ouvrir pour afficher/telecharger le PDF.`,
          inputSchema: {
            payload: z
              .object({})
              .passthrough()
              .describe("Objet contenant les champs du document (voir la description du tool)."),
          },
        },
        async ({ payload }) => {
          const link = `${env.SELF_BASE}/pdf/${spec.slug}?p=${b64urlEncode(payload)}`;
          return text(`Document pret. Ouvre ce lien pour afficher/telecharger le PDF :\n${link}`);
        },
      );
    }
  }
}

// ---------------------------------------------------------------------------
// Point d'entree du Worker
// ---------------------------------------------------------------------------

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === "/" || url.pathname === "/health") {
      return new Response(
        "FairePlace public MCP server. Endpoint MCP (Streamable HTTP) : /mcp",
        { status: 200, headers: { "content-type": "text/plain; charset=utf-8" } },
      );
    }

    // --- Decouvrabilite (lisible par les registres MCP / GPT Actions) ------
    if (url.pathname === "/openapi.json") {
      return new Response(JSON.stringify(OPENAPI), {
        status: 200,
        headers: {
          "content-type": "application/json; charset=utf-8",
          "access-control-allow-origin": "*",
          "cache-control": "public, max-age=3600",
        },
      });
    }
    if (url.pathname === "/.well-known/ai-plugin.json") {
      return new Response(JSON.stringify(AI_PLUGIN), {
        status: 200,
        headers: {
          "content-type": "application/json; charset=utf-8",
          "access-control-allow-origin": "*",
          "cache-control": "public, max-age=3600",
        },
      });
    }
    if (url.pathname === "/llms.txt") {
      return new Response(LLMS_TXT, {
        status: 200,
        headers: {
          "content-type": "text/plain; charset=utf-8",
          "access-control-allow-origin": "*",
          "cache-control": "public, max-age=3600",
        },
      });
    }

    // --- Reprise du brouillon (le maillon de conversion agent -> signature) ---
    // L'utilisateur clique le lien fourni par l'agent -> on pose le cookie
    // draft_token sur .faireplace.com (domaine parent, autorise depuis
    // mcp.faireplace.com) puis on redirige vers l'inscription, ou l'app
    // (DraftIngestionBridge) echange le brouillon a la connexion.
    if (url.pathname === "/r" || url.pathname === "/reprendre-mon-bail") {
      const token = url.searchParams.get("draft_token") ?? "";
      const email = url.searchParams.get("email");
      const dest = email
        ? `${env.APP_SIGNUP_URL}?email=${encodeURIComponent(email)}`
        : env.APP_SIGNUP_URL;
      const headers: Record<string, string> = { Location: dest, "cache-control": "no-store" };
      if (token) {
        headers["Set-Cookie"] =
          `draft_token=${encodeURIComponent(token)}; Domain=.faireplace.com; Path=/; Secure; SameSite=None; Max-Age=1800`;
      }
      return new Response(null, { status: 302, headers });
    }

    // --- Generation PDF a la demande, cote NAVIGATEUR ----------------------
    // On sert une petite page HTML qui POST vers l'endpoint public depuis le
    // navigateur (comme le wizard). Un proxy serveur Worker->API meme-zone est
    // bloque (522) sur les endpoints binaires ; le fetch navigateur, lui, passe
    // (CORS autorise .faireplace.com). Aucun stockage : le PDF est un blob local.
    if (url.pathname.startsWith("/pdf/")) {
      const slug = decodeURIComponent(url.pathname.slice("/pdf/".length));
      if (!PDF_SLUGS.has(slug)) {
        return new Response("Document inconnu.", { status: 404 });
      }
      const p = url.searchParams.get("p") ?? "";
      const html =
        `<!doctype html><html lang="fr"><head><meta charset="utf-8">` +
        `<meta name="viewport" content="width=device-width,initial-scale=1">` +
        `<title>FairePlace — document</title>` +
        `<style>html,body{margin:0;height:100%;font-family:system-ui,sans-serif}#m{padding:2rem;color:#333}</style>` +
        `</head><body><div id="m">Génération du document…</div><script>` +
        `(async function(){var API=${JSON.stringify(env.API_BASE)},SLUG=${JSON.stringify(slug)},P=${JSON.stringify(p)};` +
        `function dec(s){s=s.replace(/-/g,'+').replace(/_/g,'/');var b=atob(s);var u=new Uint8Array(b.length);` +
        `for(var i=0;i<b.length;i++)u[i]=b.charCodeAt(i);return JSON.parse(new TextDecoder().decode(u));}` +
        `try{var payload=P?dec(P):{};` +
        `var r=await fetch(API+'/public/tools/'+SLUG,{method:'POST',headers:{'content-type':'application/json',accept:'application/pdf'},body:JSON.stringify(payload)});` +
        `if(!r.ok){var t=await r.text();document.getElementById('m').textContent='Erreur '+r.status+' : '+t;return;}` +
        `var blob=await r.blob();var u=URL.createObjectURL(blob);` +
        `document.body.innerHTML='<embed style="position:fixed;inset:0;width:100%;height:100%;border:0" type="application/pdf" src="'+u+'">';` +
        `}catch(e){document.getElementById('m').textContent='Erreur : '+e.message;}})();` +
        `</script></body></html>`;
      return new Response(html, {
        status: 200,
        headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
      });
    }

    // Garde-fou : rate-limit par IP (100 req / 60 s). Protege l'API en aval
    // contre les floods sans casser l'usage agent legitime (une session MCP
    // = quelques requetes : initialize, tools/list, tools/call...).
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
