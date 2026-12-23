/**
 * create_lease_draft: a lease the user finishes, then sends for electronic
 * signature, in the FairePlace app.
 *
 * The agent fills a short, flat form. This module turns it into the draft
 * contract the app ingests (FP2-T1, `LeaseDraftV1` in the backend, which
 * refuses unknown fields), with the same choices as the lease generator of
 * faireplace.com (`buildDraft` in BailWizard.astro): identical drafts, one
 * ingestion path. Before storing it, the draft goes through `bail-data`, the
 * endpoint that applies the law's refusals, so that a refusal reaches the
 * agent instead of the user, after sign-up, in front of an empty app.
 *
 * Until 0.4.0 this tool took free-form objects and stored them unchecked:
 * none of the drafts it produced could be ingested (no schema_version, wrong
 * field names), and the resume link lost the token. See the 14/12/2026 audit.
 */
import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { Env } from "../env";
import { callPublicTool } from "../lib/api";
import { result, errorResult, refuse, isRetryable, UNREACHABLE, euros } from "../lib/mcp";
import { buildRepriseLink, cta } from "../lib/links";
import { getReferentials, getTerritories, getLatestIrl, irlRegion, type Referentials, type IrlValue } from "../lib/cache";
import { CREATES_DRAFT, PAGES, frDate, frNumber } from "./common";
import { PERIODES } from "./rent";

export const LEASE_KINDS = ["vide", "meuble", "etudiant", "mobilite"] as const;
type LeaseKind = (typeof LEASE_KINDS)[number];

const LEASE_CODES: Record<LeaseKind, string> = {
  vide: "RESIDENTIAL_EMPTY",
  meuble: "RESIDENTIAL_FURNISHED",
  etudiant: "STUDENT",
  mobilite: "MOBILITY",
};

const KIND_LABELS: Record<LeaseKind, string> = {
  vide: "bail de location vide",
  meuble: "bail de location meublée",
  etudiant: "bail étudiant (meublé, 9 mois)",
  mobilite: "bail mobilité",
};

/** The dwelling types of the referentials, minus premises that are not homes (as the website does). */
export const DWELLINGS = [
  "Appartement",
  "Maison individuelle",
  "Maison jumelée",
  "Maison sur toit",
  "Chambre meublée",
  "Loge",
] as const;

/** `MobilityReason` of the backend (src/domain/models/lease/types.rs). */
export const MOBILITY_REASONS = [
  "formation_professionnelle",
  "etudes_superieures",
  "contrat_apprentissage",
  "stage",
  "service_civique",
  "mutation_professionnelle",
  "mission_temporaire",
] as const;

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date au format AAAA-MM-JJ");
const postalCode = z.string().regex(/^\d{5}$/, "Code postal français à 5 chiffres");
const mobile = z.string().max(20).describe("Mobile, ex. '06 12 34 56 78' : il reçoit le code de signature");
const money = (max: number) => z.number().min(0).max(max);

const person = {
  title: z.enum(["Mme", "M."]).optional().describe("Civilité"),
  first_name: z.string().min(1).max(100).describe("Prénom"),
  last_name: z.string().min(1).max(100).describe("Nom"),
  email: z.string().email().optional().describe("E-mail"),
  phone: mobile.optional(),
};

export const leaseDraftInput = z.object({
  lease_kind: z
    .enum(LEASE_KINDS)
    .describe(
      "vide : location vide, 3 ans (6 si le bailleur est une société). meuble : location meublée, 1 an. etudiant : meublé de 9 mois pour un étudiant. mobilite : meublé de 1 à 10 mois (formation, stage, mutation...). Location saisonnière et bail commercial : dans l'app.",
    ),
  start_date: isoDate.describe("Date d'entrée dans les lieux, AAAA-MM-JJ"),
  rent: z.number().positive().max(100000).describe("Loyer mensuel hors charges, en euros"),
  charges: money(100000)
    .optional()
    .describe("Charges mensuelles payées en plus du loyer, en euros. 0 ou absent : aucune charge en sus, le loyer couvre tout."),
  charges_mode: z
    .enum(["provision", "forfait"])
    .optional()
    .describe(
      "Avec des charges : provision (régularisée chaque année sur justificatifs) ou forfait (ni complément ni remboursement). Vide : provision, le forfait n'est permis qu'en colocation. Mobilité : forfait imposé. Meublé et étudiant : choix du bailleur, à lui demander.",
    ),
  deposit: money(1000000)
    .optional()
    .describe("Dépôt de garantie, en euros. Au plus 1 mois de loyer hors charges en vide, 2 en meublé et étudiant ; interdit en bail mobilité."),
  payment_day: z.number().int().min(1).max(31).optional().describe("Jour du mois où le loyer est dû (défaut : 1)"),
  payment_terms: z
    .enum(["a_echoir", "echu"])
    .optional()
    .describe("a_echoir (défaut) : payé d'avance, en début de mois. echu : payé une fois le mois écoulé."),
  mixed_use: z.boolean().optional().describe("Usage mixte, habitation et activité professionnelle (défaut : habitation seule)"),
  duration_months: z.number().int().min(1).max(10).optional().describe("Bail mobilité seulement, obligatoire : durée de 1 à 10 mois"),
  mobility_reason: z.enum(MOBILITY_REASONS).optional().describe("Bail mobilité seulement, obligatoire : situation du locataire à l'entrée"),
  student_school: z.string().max(200).optional().describe("Bail étudiant : établissement où le locataire est inscrit"),
  rent_complement_justification: z
    .string()
    .max(1000)
    .optional()
    .describe(
      "Commune à loyers encadrés, loyer au-dessus du plafond : les caractéristiques exceptionnelles du logement (localisation, confort) qui justifient un complément de loyer. Sans elle, le dépassement est refusé.",
    ),
  previous_rent: money(100000)
    .optional()
    .describe("Dernier loyer hors charges du précédent locataire, en euros, s'il est parti depuis moins de 18 mois (mention obligatoire)"),
  previous_rent_paid_on: isoDate.optional().describe("Date du dernier versement de ce loyer"),
  previous_rent_revised_on: isoDate.optional().describe("Date de sa dernière révision"),
  owner: z
    .object({
      kind: z.enum(["particulier", "sci", "societe"]).optional().describe("particulier (défaut), sci ou societe"),
      title: z.enum(["Mme", "M.", "M. et Mme"]).optional().describe("Civilité du bailleur, obligatoire pour un particulier : à lui demander, ne pas la déduire du prénom"),
      first_name: z.string().max(100).optional().describe("Prénom du bailleur, ou de son représentant"),
      last_name: z.string().min(1).max(100).describe("Nom du bailleur, ou de son représentant pour une SCI ou une société"),
      company_name: z.string().max(200).optional().describe("SCI ou société, obligatoire : raison sociale"),
      registration_number: z.string().max(50).optional().describe("SCI ou société : SIREN ou numéro RCS"),
      family_sci: z.boolean().optional().describe("SCI familiale (entre parents jusqu'au quatrième degré inclus)"),
      email: z.string().email().describe("E-mail du bailleur : son compte FairePlace s'ouvre avec"),
      phone: mobile.optional(),
      street: z.string().max(200).optional().describe("Domicile du bailleur : numéro et voie"),
      postal_code: postalCode.optional(),
      city: z.string().max(100).optional(),
    })
    .describe("Le bailleur"),
  property: z
    .object({
      type: z.enum(DWELLINGS).describe("Type de logement"),
      street: z.string().min(2).max(200).describe("Numéro et voie, ex. '12 rue de la Roquette'"),
      postal_code: postalCode,
      city: z.string().min(1).max(100),
      address_complement: z.string().max(200).optional().describe("Bâtiment, étage, porte"),
      fiscal_identifier: z
        .string()
        .max(30)
        .optional()
        .describe(
          "Identifiant fiscal du logement, 12 chiffres : mention obligatoire du bail (art. 3 de la loi du 6 juillet 1989), l'app le demande avant l'envoi. Le bailleur le trouve sur impots.gouv.fr, espace particulier, rubrique « Biens immobiliers ».",
        ),
      area: z.number().positive().max(10000).describe("Surface habitable en m²"),
      main_room_area: z
        .number()
        .positive()
        .max(1000)
        .optional()
        .describe(
          "Surface en m² de la pièce principale (la plus grande pièce de vie : séjour ou chambre, hors cuisine, salle d'eau, WC et couloir). À demander pour un logement de moins de 20 m², avec main_room_ceiling_height : la décence exige une pièce de 9 m² sous 2,20 m de plafond, ou de 20 m³ (décret n° 2002-120, art. 4).",
        ),
      main_room_ceiling_height: z
        .number()
        .positive()
        .lt(10)
        .optional()
        .describe("Hauteur sous plafond de cette pièce, en mètres (ex. 2.5)."),
      rooms: z.number().int().min(1).max(30).optional().describe("Nombre de pièces principales"),
      construction_period: z
        .enum(PERIODES)
        .optional()
        .describe("Période de construction. Obligatoire dans une commune à loyers encadrés."),
      heating: z.enum(["individuel", "collectif"]).optional().describe("Chauffage"),
      hot_water: z.enum(["individuel", "collectif"]).optional().describe("Eau chaude"),
      copropriete: z.boolean().optional().describe("Lot de copropriété (défaut : oui pour un appartement, non sinon)"),
      name: z.string().max(100).optional().describe("Nom court du logement dans l'app, ex. 'Studio Bastille'"),
      dpe_class: z.enum(["A", "B", "C", "D", "E", "F", "G"]).optional().describe("Classe énergie du DPE"),
      energy_cost_min: money(100000).optional().describe("DPE : dépenses annuelles d'énergie estimées, fourchette basse, en euros"),
      energy_cost_max: money(100000).optional().describe("DPE : fourchette haute, en euros"),
      energy_cost_year: z.number().int().min(2000).max(2100).optional().describe("DPE : année de référence des prix de l'énergie"),
      first_rental: z
        .boolean()
        .optional()
        .describe(
          "Le logement n'a jamais été loué. Vrai, l'app ne demande plus s'il a été loué dans les 18 derniers mois ; pour un logement classé F ou G, c'est le seul cas qui dispense du dernier loyer du précédent locataire (art. 17, II). S'il a été loué dans les 18 derniers mois, donner plutôt previous_rent.",
        ),
    })
    .describe("Le logement loué"),
  tenants: z
    .array(z.object(person))
    .min(1)
    .max(6)
    .describe(
      "Les locataires, le principal en premier. Avec prénom, e-mail ET mobile, chacun est créé directement dans l'app ; sinon l'app les redemandera avant la signature.",
    ),
  guarantee: z
    .object({
      type: z.enum(["aucune", "garant", "visale", "gli"]).describe("aucune, garant (personne physique), visale, ou gli (assurance loyers impayés)"),
      guarantor: z
        .object({
          ...person,
          street: z.string().max(200).optional().describe("Domicile du garant : numéro et voie"),
          postal_code: postalCode.optional(),
          city: z.string().max(100).optional(),
          max_amount: money(10000000).optional().describe("Montant maximal garanti, en euros"),
          engagement: z.enum(["solidaire", "simple"]).optional().describe("Caution solidaire (défaut) ou simple"),
          duration: z.enum(["indeterminee", "determinee"]).optional().describe("Engagement à durée indéterminée (défaut) ou déterminée"),
        })
        .optional()
        .describe("Avec type garant, obligatoire"),
    })
    .optional()
    .describe("Garantie du paiement du loyer"),
});

export type LeaseDraftInput = z.infer<typeof leaseDraftInput>;

/** What `rent-control/check` says, as far as the draft needs it. */
export interface RentCheck {
  regulated?: boolean;
  territory_label?: string;
  reference_rent?: { reference_rent?: number; reference_rent_increased?: number; year?: string } | null;
  max_legal_rent?: number;
  data_freshness?: { reason?: string };
}

export interface DraftContext {
  refs: Referentials;
  irl: IrlValue | null;
  rentCheck: RentCheck | null;
}

/** A refusal the agent can act on: the message says what to change. */
export class DraftRefusal extends Error {}

/** « 12 bis rue X » -> { number: "12 bis", name: "rue X" }. */
export function splitStreet(street: string): { number: string | null; name: string } {
  const m = /^\s*(\d+\s?(?:bis|ter|quater|[a-z])?)\b[\s,]+(.+)$/i.exec(street);
  return m ? { number: m[1].trim(), name: m[2].trim() } : { number: null, name: street.trim() };
}

/** Points shared out in whole numbers, the remainder to the main tenant: 34 + 33 + 33. */
export function mainTenantShare(count: number): number {
  return 100 - Math.floor(100 / count) * (count - 1);
}

function isOver(c: RentCheck | null): c is RentCheck & { reference_rent: NonNullable<RentCheck["reference_rent"]> } {
  return !!c && c.regulated !== false && !!c.reference_rent && c.data_freshness?.reason !== "EXPERIMENTATION_ETEINTE";
}

/** The law's refusals that need no API call. */
/** The 12 digits of a fiscal identifier, spaces, dots and dashes removed (as the website does); null otherwise. */
export function fiscalDigits(v: string | undefined): string | null {
  const c = String(v ?? "").replace(/[\s.\-\u00A0\u202F]/g, "");
  return /^\d{12}$/.test(c) ? c : null;
}

export function checkRules(i: LeaseDraftInput): void {
  const charges = i.charges ?? 0;
  if (i.property.fiscal_identifier && !fiscalDigits(i.property.fiscal_identifier)) {
    throw new DraftRefusal(
      "property.fiscal_identifier : l'identifiant fiscal du logement compte 12 chiffres (impots.gouv.fr, espace particulier, « Biens immobiliers »). Le corriger, ou le retirer : l'app le demandera.",
    );
  }
  if (i.lease_kind === "mobilite") {
    if (!i.duration_months) throw new DraftRefusal("Bail mobilité : donner duration_months, la durée du bail, de 1 à 10 mois (art. 25-14).");
    if (!i.mobility_reason) throw new DraftRefusal(`Bail mobilité : donner mobility_reason, la situation du locataire (${MOBILITY_REASONS.join(", ")}) (art. 25-12).`);
    if ((i.deposit ?? 0) > 0) throw new DraftRefusal("Bail mobilité : aucun dépôt de garantie ne peut être demandé (art. 25-17). Retirer deposit.");
    if (charges > 0 && i.charges_mode === "provision") {
      throw new DraftRefusal("Bail mobilité : les charges sont forcément un forfait, sans régularisation (art. 25-18). Mettre charges_mode à forfait.");
    }
  }
  if (charges > 0) {
    if (i.lease_kind === "vide" && i.charges_mode === "forfait" && i.tenants.length < 2) {
      throw new DraftRefusal("Location vide : les charges ne peuvent pas être au forfait hors colocation (art. 23) : mettre charges_mode à provision.");
    }
    if ((i.lease_kind === "meuble" || i.lease_kind === "etudiant") && !i.charges_mode) {
      throw new DraftRefusal(
        "Location meublée : le bailleur choisit entre provision (régularisée chaque année sur justificatifs) et forfait (ni complément ni remboursement, pour toute la durée du bail) (art. 25-10). Lui demander, puis donner charges_mode.",
      );
    }
  }
  const cap = i.lease_kind === "vide" ? 1 : i.lease_kind === "mobilite" ? 0 : 2;
  if (i.deposit != null && i.lease_kind !== "mobilite" && i.deposit > cap * i.rent + 0.005) {
    throw new DraftRefusal(
      `Dépôt de garantie trop élevé : au plus ${cap} mois de loyer hors charges, soit ${euros(cap * i.rent)} (art. ${cap === 1 ? "22" : "25-6"}).`,
    );
  }
  const kind = i.owner.kind ?? "particulier";
  if (kind !== "particulier" && !i.owner.company_name?.trim()) {
    throw new DraftRefusal("Bailleur SCI ou société : donner owner.company_name, la raison sociale.");
  }
  // Without it the draft is accepted, then the app cannot create the landlord.
  if (kind === "particulier" && !i.owner.title) {
    throw new DraftRefusal("Bailleur particulier : donner owner.title, sa civilité (Mme, M. ou M. et Mme). La demander à la personne, ne pas la déduire du prénom.");
  }
  if (i.guarantee?.type === "garant" && !i.guarantee.guarantor) {
    throw new DraftRefusal("Garantie par un garant : donner guarantee.guarantor (au moins prénom et nom).");
  }
  if (Number.isNaN(Date.parse(i.start_date))) throw new DraftRefusal("start_date n'est pas une date valide (AAAA-MM-JJ).");
}

function byName(list: Array<{ id: string; name?: string; code?: string }>, key: string, field: "name" | "code"): string {
  const hit = list.find((x) => (x[field] ?? "").trim().toLowerCase() === key.toLowerCase());
  if (!hit) throw new Error(`Référentiel : « ${key} » introuvable`);
  return hit.id;
}

const MODE: Record<string, string> = { individuel: "individual", collectif: "collective" };

/**
 * The FP2-T1 draft, as the website's lease generator writes it. Pure: the
 * caller fetches the referentials, the IRL and the rent-control verdict.
 */
export function buildLeaseDraft(i: LeaseDraftInput, ctx: DraftContext): Record<string, unknown> {
  checkRules(i);
  const kind = i.lease_kind;
  const ownerKind = i.owner.kind ?? "particulier";
  const category = ownerKind === "particulier" ? "individual" : ownerKind === "sci" ? "sc/sci" : "company";
  const legalPerson = category !== "individual";
  const p = i.property;
  const street = splitStreet(p.street);
  const charges = i.charges ?? 0;

  const owner = {
    owner_category: category,
    // A string, never null: the representative of a legal person may have none.
    title: i.owner.title ?? "",
    first_name: i.owner.first_name ?? null,
    last_name: i.owner.last_name,
    email: i.owner.email,
    mobile_phone: i.owner.phone ?? null,
    legal_name: legalPerson ? i.owner.company_name ?? null : null,
    registration_number: legalPerson ? i.owner.registration_number ?? null : null,
    societe_civile_familiale: category === "sc/sci" && i.owner.family_sci != null ? i.owner.family_sci : null,
    street_name: i.owner.street ?? null,
    postal_code: i.owner.postal_code ?? null,
    city: i.owner.city ?? null,
  };

  const logement: Record<string, unknown> = {
    name: p.name?.trim() || `${p.type}, ${p.street.trim()}`.slice(0, 100),
    estate_type_id: byName(ctx.refs.estate_types, p.type, "name"),
    place_type_id: ctx.refs.default_place_type_id,
    country_id: ctx.refs.default_country_id,
    place_category: null,
    place_legal_regime: (p.copropriete ?? p.type === "Appartement") ? "copropriete" : "monopropriete",
    area: p.area,
    fiscal_identifier: fiscalDigits(p.fiscal_identifier),
    address: {
      street_name: street.name,
      street_number: street.number,
      postal_code: p.postal_code,
      city: p.city,
      address_complement: p.address_complement ?? null,
      ban_id: null,
    },
    number_of_room: p.rooms ?? null,
    main_room_surface: p.main_room_area ?? null,
    main_room_ceiling_height: p.main_room_ceiling_height ?? null,
    construction_period: p.construction_period ?? null,
    estate_type_name: p.type,
  };
  if (p.heating) logement.heating_mode = MODE[p.heating];
  if (p.hot_water) logement.hot_water_mode = MODE[p.hot_water];

  const lease: Record<string, unknown> = {
    lease_type_id: byName(ctx.refs.lease_types, LEASE_CODES[kind], "name"), // the API writes the code in `name`
    start_date: i.start_date,
    payment_day: i.payment_day ?? 1,
    rent_amount: i.rent,
    rent_frequency: "MONTHLY",
    payment_terms: i.payment_terms === "echu" ? "TERME_ECHU" : "TERME_A_ECHOIR",
    payment_method: null,
    usage_type: i.mixed_use ? "MIXED_PROFESSIONAL" : "RESIDENTIAL_ONLY",
    deposit_amount: i.deposit ?? null,
    end_date: null,
  };

  // Charges: the legal matrix (backend charges/regime_legal.rs).
  if (charges > 0) {
    lease.charges_amount = charges;
    lease.charge_settlement_mode =
      kind === "mobilite" ? "FLAT_RATE" : i.charges_mode === "forfait" ? "FLAT_RATE" : "PROVISION";
  } else {
    lease.charge_settlement_mode = "NO_SEPARATE_RECOVERY";
  }

  // Revision: none for a mobility lease (RB-43), the IRL otherwise, with the latest published quarter.
  if (kind === "mobilite") {
    lease.revision_index_type = "NONE";
  } else {
    lease.revision_index_type = "IRL";
    if (ctx.irl) {
      lease.irl_reference_quarter = ctx.irl.quarter;
      lease.irl_reference_value = ctx.irl.value;
    }
  }

  // Rent control (art. 140 loi ELAN): mandatory mentions, and the split of a rent above the ceiling.
  const rc = ctx.rentCheck;
  if (isOver(rc)) {
    lease.is_subject_to_rent_evolution_decree = true;
    lease.is_subject_to_reference_rent_cap = true;
    if (rc.reference_rent.reference_rent != null) lease.reference_rent_per_m2 = rc.reference_rent.reference_rent;
    if (rc.reference_rent.reference_rent_increased != null) lease.reference_rent_increased_per_m2 = rc.reference_rent.reference_rent_increased;
    if (rc.reference_rent.year != null) lease.reference_rent_grid_year = String(rc.reference_rent.year);
    const ceiling = Number(rc.max_legal_rent);
    if (Number.isFinite(ceiling) && ceiling > 0 && i.rent > ceiling + 0.005) {
      if (p.dpe_class === "F" || p.dpe_class === "G") {
        throw new DraftRefusal(
          `Loyer au-dessus du plafond de l'encadrement (${euros(ceiling)} hors charges pour ${frNumber(p.area)} m²), et aucun complément de loyer n'est permis pour un logement classé F ou G. Ramener rent à ${euros(ceiling)} au plus.`,
        );
      }
      const why = i.rent_complement_justification?.trim();
      if (!why) {
        throw new DraftRefusal(
          `Loyer au-dessus du plafond de l'encadrement : ${euros(ceiling)} hors charges au plus pour ${frNumber(p.area)} m² (loyer de référence majoré ${frNumber(rc.reference_rent.reference_rent_increased)} €/m²). Ramener rent à ce plafond, ou, si le logement a des caractéristiques exceptionnelles, les décrire dans rent_complement_justification : la part au-dessus devient un complément de loyer.`,
        );
      }
      const base = Math.round(ceiling * 100) / 100;
      lease.base_rent_amount = base;
      lease.rent_complement_amount = Math.round((i.rent - base) * 100) / 100;
      lease.rent_complement_justification = why;
    } else {
      // Both or neither (database constraint check_total_rent_composition).
      lease.base_rent_amount = i.rent;
      lease.rent_complement_amount = 0;
    }
  }

  if (i.previous_rent != null) lease.previous_tenant_last_rent = i.previous_rent;
  if (i.previous_rent_paid_on) lease.previous_tenant_last_payment_date = i.previous_rent_paid_on;
  if (i.previous_rent_revised_on) lease.previous_tenant_last_revision_date = i.previous_rent_revised_on;
  // Unlike the website (which asks it in F and G only), sent for any class: the
  // server reads `true` as "not rented in the last 18 months" (V5.161.0), the
  // question the app would otherwise ask before the sending.
  if (p.first_rental != null) lease.premiere_location = p.first_rental;

  if (kind === "mobilite") {
    lease.mobility_reason = i.mobility_reason ?? null;
    lease.initial_duration_months = i.duration_months ?? null;
  }
  if (kind === "etudiant") {
    lease.student_school_name = i.student_school?.trim() || null;
    lease.student_enrollment_year = null;
    lease.student_certificate_provided = null;
  }

  const tenants = i.tenants.map((t) => ({
    title: t.title ?? null,
    first_name: t.first_name,
    last_name: t.last_name,
    email: t.email ?? null,
    mobile_phone: t.phone ?? null,
  }));
  const main = tenants[0];
  const draft: Record<string, unknown> = {
    schema_version: 1,
    owner,
    logement,
    lease,
    lessee: { ...main, role_type: "PRIMARY", rent_share: mainTenantShare(tenants.length) },
    tenants,
    dpe: p.dpe_class
      ? {
          classe_energetique: p.dpe_class,
          depenses_min: p.energy_cost_min ?? null,
          depenses_max: p.energy_cost_max ?? null,
          annee_de_reference: p.energy_cost_year ?? null,
        }
      : null,
  };

  const g = i.guarantee;
  if (g && g.type !== "aucune") {
    const guarantee: Record<string, unknown> = { guarantee_type: g.type };
    if (g.type === "garant" && g.guarantor) {
      const x = g.guarantor;
      guarantee.garant = {
        title: x.title ?? null,
        first_name: x.first_name,
        last_name: x.last_name,
        email: x.email ?? null,
        mobile_phone: x.phone ?? null,
        street_name: x.street ?? null,
        postal_code: x.postal_code ?? null,
        city: x.city ?? null,
        max_amount: x.max_amount ?? null,
        engagement: x.engagement ?? "solidaire",
        duration: x.duration ?? "indeterminee",
      };
    }
    draft.guarantee = guarantee;
  }
  return draft;
}

// ── The contract the app ingests, key for key (`deny_unknown_fields`) ───────

const s = z.string();
const n = z.number();
/**
 * An id as the API's referentials write it. Not `z.string().uuid()`: zod
 * checks the RFC 9562 version digit, and the referential ids (a0000001-89ab-
 * cdef-…) do not carry one. Rust's `Uuid` accepts any 32 hex digits.
 */
const id = s.regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
const b = z.boolean();
const opt = <T extends z.ZodTypeAny>(t: T) => t.nullable().optional();

const T1_PERSON = { title: opt(s), first_name: opt(s), last_name: opt(s), email: opt(s), mobile_phone: opt(s) };

/** Mirror of `LeaseDraftV1` (backend src/domain/models/lease_draft.rs), for the keys this tool writes. */
export const T1 = z
  .object({
    schema_version: z.literal(1),
    owner: z
      .object({
        owner_category: z.enum(["individual", "sc/sci", "company"]),
        title: s,
        first_name: opt(s),
        last_name: s.min(1),
        email: s.min(3),
        mobile_phone: opt(s),
        legal_name: opt(s),
        registration_number: opt(s),
        societe_civile_familiale: opt(b),
        street_name: opt(s),
        postal_code: opt(s),
        city: opt(s),
      })
      .strict(),
    logement: z
      .object({
        name: s.min(1),
        estate_type_id: id,
        place_type_id: id,
        country_id: id,
        place_category: opt(s),
        place_legal_regime: opt(z.enum(["copropriete", "monopropriete"])),
        area: n.positive(),
        fiscal_identifier: opt(s.regex(/^\d{12}$/)),
        number_of_room: opt(n.int()),
        main_room_surface: opt(n.positive()),
        main_room_ceiling_height: opt(n.positive().lt(10)),
        address: z
          .object({
            street_name: s.min(1),
            street_number: opt(s),
            postal_code: s.regex(/^\d{5}$/),
            city: s.min(1),
            address_complement: opt(s),
            ban_id: opt(s),
          })
          .strict(),
        construction_period: opt(s),
        estate_type_name: opt(s),
        heating_mode: opt(z.enum(["individual", "collective"])),
        hot_water_mode: opt(z.enum(["individual", "collective"])),
      })
      .strict(),
    lease: z
      .object({
        lease_type_id: id,
        start_date: s.regex(/^\d{4}-\d{2}-\d{2}$/),
        payment_day: n.int(),
        rent_amount: n.positive(),
        rent_frequency: z.literal("MONTHLY"),
        payment_terms: z.enum(["TERME_A_ECHOIR", "TERME_ECHU"]),
        payment_method: z.null(),
        usage_type: z.enum(["RESIDENTIAL_ONLY", "MIXED_PROFESSIONAL"]),
        deposit_amount: opt(n.min(0)),
        end_date: z.null(),
        charges_amount: opt(n.min(0)),
        charge_settlement_mode: z.enum(["PROVISION", "FLAT_RATE", "NO_SEPARATE_RECOVERY"]),
        revision_index_type: z.enum(["IRL", "NONE"]),
        irl_reference_quarter: opt(s.regex(/^T[1-4]-\d{4}$/)),
        irl_reference_value: opt(n.positive()),
        is_subject_to_rent_evolution_decree: opt(b),
        is_subject_to_reference_rent_cap: opt(b),
        reference_rent_per_m2: opt(n),
        reference_rent_increased_per_m2: opt(n),
        reference_rent_grid_year: opt(s),
        base_rent_amount: opt(n),
        rent_complement_amount: opt(n),
        rent_complement_justification: opt(s),
        previous_tenant_last_rent: opt(n),
        previous_tenant_last_payment_date: opt(s),
        previous_tenant_last_revision_date: opt(s),
        premiere_location: opt(b),
        mobility_reason: opt(z.enum(MOBILITY_REASONS)),
        initial_duration_months: opt(n.int().min(1).max(10)),
        student_school_name: opt(s),
        student_enrollment_year: opt(s),
        student_certificate_provided: opt(b),
      })
      .strict(),
    lessee: z.object({ ...T1_PERSON, role_type: z.literal("PRIMARY"), rent_share: n.min(0).max(100) }).strict(),
    tenants: z.array(z.object(T1_PERSON).strict()).min(1),
    dpe: z
      .object({
        classe_energetique: opt(s),
        depenses_min: opt(n),
        depenses_max: opt(n),
        annee_de_reference: opt(n.int()),
      })
      .strict()
      .nullable(),
    guarantee: z
      .object({
        guarantee_type: z.enum(["garant", "visale", "gli"]),
        garant: z
          .object({
            ...T1_PERSON,
            street_name: opt(s),
            postal_code: opt(s),
            city: opt(s),
            max_amount: opt(n),
            engagement: opt(s),
            duration: opt(s),
          })
          .strict()
          .optional(),
      })
      .strict()
      .optional(),
  })
  .strict();

// ── The API's field names, back to the form's ───────────────────────────────

/** Path in the draft that `buildLeaseDraft` writes -> argument of the form. */
const DRAFT_FIELDS: Record<string, string> = {
  "owner.owner_category": "owner.kind",
  "owner.title": "owner.title",
  "owner.first_name": "owner.first_name",
  "owner.last_name": "owner.last_name",
  "owner.email": "owner.email",
  "owner.mobile_phone": "owner.phone",
  "owner.legal_name": "owner.company_name",
  "owner.registration_number": "owner.registration_number",
  "owner.societe_civile_familiale": "owner.family_sci",
  "owner.street_name": "owner.street",
  "owner.postal_code": "owner.postal_code",
  "owner.city": "owner.city",
  "logement.name": "property.name",
  "logement.estate_type_id": "property.type",
  "logement.estate_type_name": "property.type",
  "logement.place_legal_regime": "property.copropriete",
  "logement.area": "property.area",
  "logement.fiscal_identifier": "property.fiscal_identifier",
  "logement.address.street_name": "property.street",
  "logement.address.street_number": "property.street",
  "logement.address.postal_code": "property.postal_code",
  "logement.address.city": "property.city",
  "logement.address.address_complement": "property.address_complement",
  "logement.number_of_room": "property.rooms",
  "logement.main_room_surface": "property.main_room_area",
  "logement.main_room_ceiling_height": "property.main_room_ceiling_height",
  "logement.construction_period": "property.construction_period",
  "logement.heating_mode": "property.heating",
  "logement.hot_water_mode": "property.hot_water",
  "lease.lease_type_id": "lease_kind",
  "lease.start_date": "start_date",
  "lease.payment_day": "payment_day",
  "lease.payment_terms": "payment_terms",
  "lease.usage_type": "mixed_use",
  "lease.rent_amount": "rent",
  "lease.base_rent_amount": "rent",
  "lease.rent_complement_amount": "rent",
  "lease.rent_complement_justification": "rent_complement_justification",
  "lease.deposit_amount": "deposit",
  "lease.charges_amount": "charges",
  "lease.charge_settlement_mode": "charges_mode",
  "lease.previous_tenant_last_rent": "previous_rent",
  "lease.previous_tenant_last_payment_date": "previous_rent_paid_on",
  "lease.previous_tenant_last_revision_date": "previous_rent_revised_on",
  "lease.premiere_location": "property.first_rental",
  "lease.mobility_reason": "mobility_reason",
  "lease.initial_duration_months": "duration_months",
  "lease.student_school_name": "student_school",
  "dpe.classe_energetique": "property.dpe_class",
  "dpe.depenses_min": "property.energy_cost_min",
  "dpe.depenses_max": "property.energy_cost_max",
  "dpe.annee_de_reference": "property.energy_cost_year",
  "guarantee.guarantee_type": "guarantee.type",
  "guarantee.garant": "guarantee.guarantor",
  "guarantee.garant.street_name": "guarantee.guarantor.street",
  "guarantee.garant.mobile_phone": "guarantee.guarantor.phone",
  ...Object.fromEntries(
    ["title", "first_name", "last_name", "email", "postal_code", "city", "max_amount", "engagement", "duration"].map((k) => [
      `guarantee.garant.${k}`,
      `guarantee.guarantor.${k}`,
    ]),
  ),
};

const TENANT_FIELDS: Record<string, string> = {
  title: "title",
  first_name: "first_name",
  last_name: "last_name",
  email: "email",
  mobile_phone: "phone",
};

/**
 * A field of the draft -> the form's argument. The API sometimes gives the last
 * segment only (`rent_amount`): it is resolved when a single argument can be
 * meant. Null otherwise (`email` could be anyone's): better no name than a wrong one.
 */
export function draftFieldName(apiField: string): string | null {
  if (Object.hasOwn(DRAFT_FIELDS, apiField)) return DRAFT_FIELDS[apiField];
  const tenant = /^(?:lessee|tenants\[(\d+)\])\.(\w+)$/.exec(apiField);
  if (tenant) return Object.hasOwn(TENANT_FIELDS, tenant[2]) ? `tenants[${tenant[1] ?? 0}].${TENANT_FIELDS[tenant[2]]}` : null;
  if (apiField === "tenants" || apiField === "lessee") return "tenants";
  if (apiField.includes(".") || Object.hasOwn(TENANT_FIELDS, apiField)) return null;
  const meant = new Set(Object.entries(DRAFT_FIELDS).flatMap(([k, v]) => (k.endsWith(`.${apiField}`) ? [v] : [])));
  return meant.size === 1 ? [...meant][0] : null;
}

/** Same thing for the body this tool sends to `rent-control/check`. */
const RENT_CHECK_FIELDS: Record<string, string> = {
  address: "property.street",
  postal_code: "property.postal_code",
  room_count: "property.rooms",
  surface_area: "property.area",
  construction_period: "property.construction_period",
  is_furnished: "lease_kind",
  is_house: "property.type",
  proposed_rent: "rent",
};
const rentCheckFieldName = (apiField: string): string | null =>
  Object.hasOwn(RENT_CHECK_FIELDS, apiField) ? RENT_CHECK_FIELDS[apiField] : null;

// ── The tool ────────────────────────────────────────────────────────────────

type Decence = { a_demander?: boolean; verdict?: string; message?: string | null };
type PrecedentLocataire = { verdict?: string; classe_energetique?: string | null; plafond_reactualise?: string | null; sous_condition_de_revision?: boolean };
type BailData = {
  donnees?: { precedent_locataire?: PrecedentLocataire | null };
  decence?: Decence | null;
  avertissements?: Array<{ code?: string; message?: string }>;
};

/**
 * What `bail-data` says without refusing, in the words of the website's
 * generator (BailWizard renderDecence and renderRelocation): never blocking,
 * the server decides. `alert` marks what makes the lease unlawful as it stands.
 */
export function findings(j: BailData): Array<{ alert: boolean; text: string }> {
  const out: Array<{ alert: boolean; text: string }> = [];
  for (const a of j.avertissements ?? []) if (a?.message) out.push({ alert: false, text: a.message });

  const d = j.decence;
  if (d?.message) out.push({ alert: d.verdict === "non_conforme", text: d.message });
  else if (d?.a_demander)
    out.push({
      alert: false,
      text: "Logement de moins de 20 m² : donner main_room_area et main_room_ceiling_height (la pièce principale doit faire 9 m² sous 2,20 m de plafond, ou 20 m³ ; décret n° 2002-120, art. 4).",
    });

  const pl = j.donnees?.precedent_locataire;
  switch (pl?.verdict) {
    case "DECRET_DEPASSE":
      out.push({
        alert: true,
        text: pl.plafond_reactualise
          ? `Ce loyer dépasse le plafond de la relocation en zone tendue : au plus ${pl.plafond_reactualise}, le dernier loyer du locataire précédent réactualisé selon l'IRL. Seuls des travaux importants ou un loyer manifestement sous-évalué permettent de le dépasser (décret n° 2017-1198).`
          : "Ce loyer dépasse celui du locataire précédent. En zone tendue, à la relocation, il ne peut pas le dépasser, sauf dans trois cas : sa réactualisation selon l'IRL s'il n'a pas été révisé dans les douze derniers mois, des travaux importants, ou un loyer manifestement sous-évalué (décret n° 2017-1198).",
      });
      break;
    case "GEL_ENERGETIQUE_DEPASSE":
      out.push({
        alert: true,
        text: `Logement classé ${pl.classe_energetique || "F ou G"} : le loyer ne peut pas dépasser celui du locataire précédent (article 17 de la loi du 6 juillet 1989), sans exception.`,
      });
      break;
    case "DANS_LE_LOYER_REACTUALISE":
      out.push({
        alert: false,
        text:
          `Ce loyer reste dans le dernier loyer réactualisé selon l'IRL${pl.plafond_reactualise ? ` (au plus ${pl.plafond_reactualise})` : ""}` +
          (pl.sous_condition_de_revision
            ? ", à condition que ce loyer n'ait pas été révisé dans les douze derniers mois : donner previous_rent_revised_on."
            : "."),
      });
      break;
  }
  return out;
}

/** What the app will still ask before the signature. */
export function stillToGive(i: LeaseDraftInput): string[] {
  const out: string[] = [];
  if (!fiscalDigits(i.property.fiscal_identifier)) out.push("l'identifiant fiscal du logement (12 chiffres, sur impots.gouv.fr)");
  if (!i.owner.phone) out.push("le mobile du bailleur (code de signature)");
  if (!i.owner.street) out.push("le domicile du bailleur");
  for (const t of i.tenants) {
    const missing = [!t.email && "l'e-mail", !t.phone && "le mobile"].filter(Boolean);
    if (missing.length) out.push(`${missing.join(" et ")} de ${t.first_name} ${t.last_name} (sans eux, sa fiche de locataire reste à créer dans l'app)`);
  }
  if (i.previous_rent == null && i.property.first_rental !== true) {
    out.push("si le logement a été loué dans les 18 derniers mois (et alors le dernier loyer)");
  }
  out.push(i.property.dpe_class ? "le DPE en PDF, avec sa date" : "le diagnostic de performance énergétique (DPE)");
  out.push("l'état des risques (ERP) s'il concerne la commune");
  return out;
}

export function registerLeaseDraftTool(server: McpServer, env: Env): void {
  server.registerTool(
    "create_lease_draft",
    {
      title: "Create a French lease to e-sign (bail de location)",
      description:
        "Write a French residential lease (empty, furnished, student or mobility) from the landlord's, the dwelling's and the tenants' details, checked against the law (rent control, deposit cap, charges), and return a link valid 72 hours. The landlord opens it, creates a free FairePlace account and finds the lease ready to review and send for advanced electronic signature (eIDAS). Use whenever someone wants to draft, write or sign a lease. FR : créer, rédiger, faire signer un bail de location, contrat de location.",
      inputSchema: leaseDraftInput,
      annotations: CREATES_DRAFT,
    },
    async (raw) => {
      const input = raw as LeaseDraftInput;
      try {
        checkRules(input);
      } catch (e) {
        if (e instanceof DraftRefusal) return refuse(e.message);
        throw e;
      }

      const [refs, territories, irl] = await Promise.all([
        getReferentials(env),
        getTerritories(env),
        input.lease_kind === "mobilite" ? Promise.resolve(null) : getLatestIrl(env, irlRegion(input.property.postal_code)),
      ]);
      if (!refs) return refuse("L'API FairePlace n'a pas répondu (référentiels) : réessayer dans un instant.", UNREACHABLE);
      if (!territories) return refuse("L'API FairePlace n'a pas répondu (encadrement des loyers) : réessayer dans un instant.", UNREACHABLE);

      // Rent control: a draft never leaves with the ceiling unknown.
      let rentCheck: RentCheck | null = null;
      const territory = territories.find((t) => (t.postal_codes ?? []).includes(input.property.postal_code));
      if (territory) {
        const p = input.property;
        if (!p.construction_period || !p.rooms) {
          return refuse(
            `${p.city} (${territory.label}) applique l'encadrement des loyers : donner property.construction_period et property.rooms, qui fixent le plafond du loyer.`,
          );
        }
        const r = await callPublicTool(env, "rent-control/check", {
          address: p.street,
          postal_code: p.postal_code,
          room_count: p.rooms,
          surface_area: p.area,
          construction_period: p.construction_period,
          is_furnished: input.lease_kind !== "vide",
          // « Maison » des arrêtés (Plaine Commune, Est Ensemble, Bordeaux) : un bâtiment d'un seul logement.
          is_house: p.type === "Maison individuelle" || p.type === "Maison jumelée",
          proposed_rent: input.rent,
        });
        if (!r.ok) return errorResult(r, { hint: "Sans le plafond de l'encadrement, le bail ne peut pas être préparé.", fieldName: rentCheckFieldName });
        rentCheck = r.json as RentCheck;
      }

      let draft: Record<string, unknown>;
      try {
        draft = buildLeaseDraft(input, { refs, irl, rentCheck });
      } catch (e) {
        if (e instanceof DraftRefusal) return refuse(e.message);
        throw e;
      }
      const shape = T1.safeParse(draft);
      if (!shape.success) {
        console.error("create_lease_draft: T1 drift", JSON.stringify(shape.error.issues));
        return refuse("Erreur interne du serveur MCP FairePlace (brouillon mal formé). Utiliser le générateur du site : " + cta(env.WEB_BASE, PAGES.lease), { code: "INTERNAL_ERROR", status: 500 });
      }

      // The law's refusals (bail-data), before anything is stored.
      const check = await callPublicTool(env, "bail-data", draft);
      if (!check.ok) {
        const hint = isRetryable(check.status) ? undefined : "Corriger les arguments, puis rappeler l'outil.";
        return errorResult(check, { hint, fieldName: draftFieldName });
      }
      const notes = findings(check.json as BailData);

      const deposit = await callPublicTool(env, "bail-draft", draft);
      if (!deposit.ok) return errorResult(deposit, { fieldName: draftFieldName });
      const { draft_token: token, expires_at: expiresAt } = deposit.json as { draft_token?: string; expires_at?: string };
      if (!token) return refuse("L'API FairePlace n'a pas rendu de jeton de brouillon : réessayer.", { code: "INTERNAL_ERROR", status: 502 });
      const link = buildRepriseLink(env.DRAFT_REPRISE_URL, token);

      const lease = draft.lease as Record<string, unknown>;
      const charges = input.charges ?? 0;
      const lines = [
        `Brouillon de bail prêt : ${KIND_LABELS[input.lease_kind]}, ${input.property.type.toLowerCase()} de ${frNumber(input.property.area)} m², ${input.property.street}, ${input.property.postal_code} ${input.property.city}, à partir du ${frDate(input.start_date)}.`,
        `Loyer ${euros(input.rent)} hors charges${charges > 0 ? `, charges ${euros(charges)} (${lease.charge_settlement_mode === "FLAT_RATE" ? "forfait" : "provision régularisée chaque année"})` : ", sans charges en sus"}${input.deposit ? `, dépôt de garantie ${euros(input.deposit)}` : ""}.`,
      ];
      if (rentCheck && lease.is_subject_to_reference_rent_cap) {
        lines.push(
          lease.rent_complement_amount
            ? `Encadrement (${rentCheck.territory_label}) : loyer de base au plafond, ${euros(lease.base_rent_amount as number)}, et complément de loyer de ${euros(lease.rent_complement_amount as number)}.`
            : `Encadrement (${rentCheck.territory_label}) : loyer sous le plafond de ${euros(rentCheck.max_legal_rent)} ; loyers de référence portés au bail.`,
        );
      }
      if (lease.irl_reference_quarter) lines.push(`Révision annuelle selon l'IRL, trimestre de référence ${lease.irl_reference_quarter} (${frNumber(lease.irl_reference_value)}).`);
      for (const note of notes) lines.push(note.alert ? `Attention : ${note.text}` : `À noter : ${note.text}`);
      lines.push(
        "",
        `Lien à donner au bailleur, valable 72 heures${expiresAt ? ` (jusqu'au ${frDate(expiresAt)})` : ""} :`,
        link,
        "",
        `En l'ouvrant, il crée son compte FairePlace (gratuit) avec ${input.owner.email}, ou se connecte, et retrouve le bail prêt à relire. L'envoi en signature électronique avancée se fait depuis l'app ; tarifs : ${cta(env.WEB_BASE, PAGES.pricing)}`,
      );
      const missing = stillToGive(input);
      if (missing.length) lines.push(`L'app demandera encore : ${missing.join(" ; ")}.`);
      return result(lines.join("\n"), {
        link,
        expires_at: expiresAt ?? null,
        lease_kind: input.lease_kind,
        rent_control: rentCheck && lease.is_subject_to_reference_rent_cap ? { territory: rentCheck.territory_label, max_legal_rent: rentCheck.max_legal_rent, base_rent: lease.base_rent_amount, rent_complement: lease.rent_complement_amount } : null,
        irl_reference_quarter: lease.irl_reference_quarter ?? null,
        notes: notes.map((n) => n.text),
        alerts: notes.filter((n) => n.alert).map((n) => n.text),
        still_to_give: missing,
      });
    },
  );
}
