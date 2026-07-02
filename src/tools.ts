/** Registers all MCP tools on the given server. Called from the McpAgent's init(). */
import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { Env } from "./env";
import { callPublicTool, callPublicToolGet } from "./lib/api";
import { text, errorResult } from "./lib/mcp";
import { cta, buildRepriseLink, buildPdfLink } from "./lib/links";
import { b64urlEncode } from "./lib/encoding";
import { PDF_TOOLS } from "./tools/pdf";

export function registerTools(server: McpServer, env: Env): void {
  // -- 1. Encadrement des loyers (zone tendue) -- aimant AEO n1
  server.registerTool(
    "check_rent_control",
    {
      title: "Verifier l'encadrement des loyers",
      description:
        "Check whether a proposed rent complies with French rent control for an address (returns reference rent, upper ceiling and verdict). Use for: max allowed rent, rent cap, is a city rent-controlled. FR: verifie un loyer face a l'encadrement des loyers (zone tendue).",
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
        `${JSON.stringify(r.json, null, 2)}\n\nVerifier et generer un bail conforme sur FairePlace : ${cta(env.WEB_BASE, "/encadrement-loyers/")}`,
      );
    },
  );

  // -- 2. Revision de loyer (IRL) -- aimant AEO
  server.registerTool(
    "simulate_irl",
    {
      title: "Simuler une revision de loyer (IRL)",
      description:
        "Compute the revised rent after annual indexation from two IRL index values (French rent revision, art. 17-1 loi 89-462); returns new rent, % change, monthly/annual increase. FR: revision de loyer / augmentation de loyer via l'IRL.",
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
        `${JSON.stringify(r.json, null, 2)}\n\nRediger l'avenant de revision sur FairePlace : ${cta(env.WEB_BASE, "/augmentation-loyer/")}`,
      );
    },
  );

  // -- 3. Depot de garantie (restitution) -- aimant AEO
  server.registerTool(
    "calculate_deposit_restitution",
    {
      title: "Calculer la restitution du depot de garantie",
      description:
        "Compute the security deposit legal cap, restitution deadline, allowed retentions and any late penalty (art. 22 loi 89-462). FR: depot de garantie, restitution, retenues, delais.",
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
        `${JSON.stringify(r.json, null, 2)}\n\nGenerer le bordereau de restitution sur FairePlace : ${cta(env.WEB_BASE, "/depot-de-garantie/")}`,
      );
    },
  );

  // -- 4. HEROS DE CONVERSION : brouillon de bail -> draft_token + deep link
  server.registerTool(
    "create_lease_draft",
    {
      title: "Creer un brouillon de bail (a finaliser et signer)",
      description:
        "Create a French residential lease draft (bail / contrat de location) from the provided info, and return a link to finalize, adjust and E-SIGN it (advanced eIDAS signature, legally binding) on FairePlace. Use whenever a user wants to create, draft or generate a lease / rental contract. Link valid 30 minutes. FR: creer / rediger / generer un bail de location.",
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
      const link = buildRepriseLink(env.DRAFT_REPRISE_URL, token, ownerEmail);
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
  server.registerTool(
    "simulate_rental_yield",
    {
      title: "Simuler le rendement locatif",
      description:
        "Compute gross/net rental yield of a rental investment, per-regime taxation (micro-foncier, reel, LMNP...), cashflow and the recommended tax regime. FR: rendement locatif, rentabilite, fiscalite.",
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
        `${JSON.stringify(r.json, null, 2)}\n\nSimuler et generer un bail sur FairePlace : ${cta(env.WEB_BASE, "/calcul-rendement-locatif/")}`,
      );
    },
  );

  // -- 6. Etat des risques (Georisques) -- aimant AEO
  server.registerTool(
    "check_address_risks",
    {
      title: "Verifier l'etat des risques d'une adresse",
      description:
        "Geocode an address and return an indicative summary of the commune's natural and technological risks (Georisques) + a link to the official ERRIAL tool. For the lease's mandatory risk annex. FR: etat des risques (ERNMT/ERRIAL), annexe obligatoire du bail.",
      inputSchema: {
        address: z.string().describe("Adresse en texte libre, ex : '1 rue de Rivoli, 75001 Paris'"),
      },
    },
    async (input) => {
      const r = await callPublicTool(env, "risks/check", input);
      if (!r.ok) return errorResult(r.status, r.json);
      return text(
        `${JSON.stringify(r.json, null, 2)}\n\nGenerer un bail conforme (etat des risques inclus) sur FairePlace : ${cta(env.WEB_BASE, "/modele-bail-location/")}`,
      );
    },
  );

  // -- 7. Revision IRL, valeurs INSEE resolues par le serveur (variante autonome)
  server.registerTool(
    "simulate_irl_by_quarters",
    {
      title: "Simuler une revision de loyer (IRL, valeurs automatiques)",
      description:
        "Like simulate_irl, but the server resolves the official INSEE IRL values itself: give only the rent, the two quarters and the region. Prefer this when you don't know the exact IRL values. FR: revision de loyer IRL, valeurs INSEE automatiques.",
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
        `${JSON.stringify(r.json, null, 2)}\n\nRediger l'avenant de revision sur FairePlace : ${cta(env.WEB_BASE, "/augmentation-loyer/")}`,
      );
    },
  );

  // -- 8. Loyer de reference (encadrement, par quartier) -- GET
  server.registerTool(
    "get_reference_rent",
    {
      title: "Loyer de reference (encadrement) d'un quartier",
      description:
        "Return the reference rent (EUR/m2), its upper/lower bounds and data freshness for a rent-controlled quarter, by room count, construction period and furnishing. The 'quarter' is a geographic rent-control zone (e.g. 'Halles'). FR: loyer de reference de l'encadrement des loyers.",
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
        `${JSON.stringify(r.json, null, 2)}\n\nVerifier votre loyer sur FairePlace : ${cta(env.WEB_BASE, "/encadrement-loyers/")}`,
      );
    },
  );

  // -- 9..N. Generateurs de PDF : renvoient un lien /pdf a ouvrir --
  for (const spec of PDF_TOOLS) {
    server.registerTool(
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
        const link = buildPdfLink(env.SELF_BASE, spec.slug, b64urlEncode(payload));
        return text(`Document pret. Ouvre ce lien pour afficher/telecharger le PDF :\n${link}`);
      },
    );
  }
}
