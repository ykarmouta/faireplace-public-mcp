/** Rent control (encadrement des loyers) and address risks. */
import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { Env } from "../env";
import { callPublicTool, callPublicToolGet } from "../lib/api";
import { result, errorResult, refuse, euros } from "../lib/mcp";
import { cta } from "../lib/links";
import { apiInput } from "../lib/schemas";
import { READ_ONLY, PAGES, frNumber, todayInParis } from "./common";

/** The only values the API accepts. */
export const PERIODES = ["avant 1946", "1946-1970", "1971-1990", "1991-2005", "après 2005"] as const;

type Check = {
  regulated?: boolean;
  territory_label?: string;
  administrative_quarter?: string;
  reference_rent?: { reference_rent?: number; reference_rent_increased?: number; reference_rent_decreased?: number; year?: string };
  proposed_rent_per_sqm?: number;
  is_compliant?: boolean;
  compliance_status?: string;
  overage_amount?: number;
  overage_percentage?: number;
  max_legal_rent?: number;
  data_source?: string;
  data_freshness?: { is_stale?: boolean; reason?: string; data_year?: string };
  message?: string;
  zone_tendue?: boolean;
  decret_de_relocation?: boolean;
};

export function summarizeRentCheck(c: Check, proposed: number, area: number): string {
  if (c.regulated === false || !c.reference_rent) {
    const lines = [c.message ?? "Pas d'encadrement du niveau des loyers dans cette commune."];
    if (c.zone_tendue) {
      lines.push(
        "Zone tendue : à la relocation, le loyer ne peut pas dépasser celui du précédent locataire, révisé selon l'IRL (décret n° 2017-1198), sauf exceptions.",
      );
    } else if (c.zone_tendue === false) {
      lines.push("Hors zone tendue : le loyer est libre à la signature.");
    }
    return lines.join("\n");
  }
  const r = c.reference_rent;
  const lines = [
    `Encadrement des loyers : ${c.territory_label ?? "?"}, quartier ${c.administrative_quarter ?? "?"} (barème ${r.year ?? "?"}).`,
    `Loyer de référence ${frNumber(r.reference_rent)} €/m², majoré ${frNumber(r.reference_rent_increased)} €/m², minoré ${frNumber(r.reference_rent_decreased)} €/m².`,
    `Plafond du loyer hors charges pour ${frNumber(area)} m² : ${euros(c.max_legal_rent)}.`,
  ];
  const perSqm = c.proposed_rent_per_sqm != null ? ` (${frNumber(c.proposed_rent_per_sqm)} €/m²)` : "";
  if (c.is_compliant) {
    lines.push(`Loyer proposé ${euros(proposed)}${perSqm} : conforme au plafond.`);
  } else {
    lines.push(
      `Loyer proposé ${euros(proposed)}${perSqm} : au-dessus du plafond de ${euros(c.overage_amount)} (${frNumber(c.overage_percentage, 1)} %). Seul un complément de loyer justifié par des caractéristiques exceptionnelles peut s'ajouter à un loyer de base égal au plafond (art. 140 loi ELAN), jamais pour un logement classé F ou G.`,
    );
  }
  if (c.data_freshness?.is_stale) lines.push("Attention : le barème n'est pas celui de l'année en cours.");
  if (c.data_source) lines.push(`Source : ${c.data_source}.`);
  return lines.join("\n");
}

export function registerRentTools(server: McpServer, env: Env): void {
  server.registerTool(
    "check_rent_control",
    {
      title: "Check rent control (encadrement des loyers)",
      description:
        "Check a proposed rent against French rent control for an address: reference rents (EUR/m²), the legal ceiling for the surface, and the verdict. Says whether the commune is rent-controlled and whether it is in a « zone tendue ». FR : encadrement des loyers, loyer maximum, plafond, zone tendue.",
      inputSchema: apiInput("rent-control/check"),
      annotations: READ_ONLY,
    },
    async (input) => {
      const r = await callPublicTool(env, "rent-control/check", input);
      if (!r.ok) return errorResult(r.status, r.json);
      const c = r.json as Check;
      return result(
        `${summarizeRentCheck(c, Number(input.proposed_rent), Number(input.surface_area))}\n\nVérifier un loyer et rédiger un bail conforme sur FairePlace : ${cta(env.WEB_BASE, PAGES.rentControl)}`,
        c,
      );
    },
  );

  server.registerTool(
    "get_reference_rent",
    {
      title: "Reference rent of a rent-controlled area (loyer de référence)",
      description:
        "Reference rent, upper and lower bounds (EUR/m²) of a rent-controlled area, by room count, construction period and furnishing. Give the area name (as check_rent_control returns it) or an address. FR : loyer de référence, loyer de référence majoré, encadrement des loyers.",
      inputSchema: {
        quarter: z
          .string()
          .optional()
          .describe("Nom du quartier ou de la zone, tel que check_rent_control le rend (administrative_quarter), ex. 'Roquette' (Paris). Sans lui, donner address et postal_code."),
        address: z.string().optional().describe("Adresse du logement, ex. '12 rue de la Roquette' (si le quartier n'est pas connu)"),
        postal_code: z.string().regex(/^\d{5}$/).optional().describe("Code postal, avec address"),
        room_count: z.number().int().min(1).max(20).describe("Nombre de pièces principales"),
        construction_period: z.enum(PERIODES).describe("Période de construction"),
        is_furnished: z.boolean().describe("Logement meublé ?"),
        year: z
          .string()
          .regex(/^\d{4}$/)
          .optional()
          .describe("Millésime du barème, ex. '2026'. Défaut : celui de l'année en cours, ou le précédent s'il n'est pas encore publié."),
      },
      annotations: READ_ONLY,
    },
    async ({ quarter, address, postal_code, room_count, construction_period, is_furnished, year }) => {
      let zone = quarter?.trim();
      if (!zone) {
        if (!address || !postal_code) return refuse("Donner le quartier (quarter), ou l'adresse et le code postal du logement.");
        const q = await callPublicToolGet(env, "rent-control/quarter", { address, postal_code });
        if (!q.ok) return errorResult(q.status, q.json, "Vérifier d'abord avec check_rent_control que la commune est encadrée.");
        zone = (q.json as { quarter_name?: string }).quarter_name;
        if (!zone) return refuse("Aucun quartier d'encadrement trouvé pour cette adresse : la commune n'est sans doute pas encadrée.");
      }
      const thisYear = Number(todayInParis().slice(0, 4));
      const years = year ? [year] : [String(thisYear), String(thisYear - 1)];
      let last: Awaited<ReturnType<typeof callPublicToolGet>> | null = null;
      for (const y of years) {
        last = await callPublicToolGet(env, "rent-control/reference-rent", {
          quarter: zone,
          room_count,
          construction_period,
          is_furnished,
          year: y,
        });
        if (last.ok || last.status !== 404) break;
      }
      if (!last || !last.ok) return errorResult(last?.status ?? 0, last?.json ?? null);
      const j = last.json as { reference_rent?: number; reference_rent_increased?: number; reference_rent_decreased?: number; year?: string; data_freshness?: { is_stale?: boolean } };
      const lines = [
        `Loyer de référence, ${zone} (barème ${j.year ?? "?"}), ${room_count} pièce${room_count > 1 ? "s" : ""}, ${construction_period}, ${is_furnished ? "meublé" : "vide"} :`,
        `référence ${frNumber(j.reference_rent)} €/m², majoré ${frNumber(j.reference_rent_increased)} €/m² (le plafond du loyer hors charges), minoré ${frNumber(j.reference_rent_decreased)} €/m².`,
      ];
      if (j.data_freshness?.is_stale) lines.push("Attention : barème d'une année antérieure.");
      lines.push(`\nVérifier un loyer précis sur FairePlace : ${cta(env.WEB_BASE, PAGES.rentControl)}`);
      return result(lines.join("\n"), { quarter: zone, ...j });
    },
  );

  server.registerTool(
    "list_rent_control_territories",
    {
      title: "List rent-controlled territories (encadrement des loyers)",
      description:
        "List the French territories where rent levels are capped (encadrement des loyers) and their postal codes. FR : villes à loyers encadrés, territoires de l'encadrement.",
      annotations: READ_ONLY,
    },
    async () => {
      const r = await callPublicToolGet(env, "rent-control/territories");
      if (!r.ok) return errorResult(r.status, r.json);
      const list = ((r.json as { data?: Array<{ label: string; postal_codes?: string[] }> }).data ?? []);
      const lines = list.map((t) => `- ${t.label} : ${(t.postal_codes ?? []).join(", ")}`);
      return result(
        `Territoires à loyers encadrés (${list.length}) :\n${lines.join("\n")}\n\nUne commune peut n'être encadrée qu'en partie : vérifier l'adresse avec check_rent_control.`,
        r.json,
      );
    },
  );

  server.registerTool(
    "check_address_risks",
    {
      title: "Natural and technological risks of an address (état des risques)",
      description:
        "Geocode a French address and list the natural and technological risks known for the commune (Géorisques), as an indication for the lease's mandatory risk annex (état des risques, ERRIAL). FR : état des risques, Géorisques, annexe du bail.",
      inputSchema: {
        address: z.string().min(5).describe("Adresse complète, ex. '12 rue de la Roquette, 75011 Paris'"),
      },
      annotations: READ_ONLY,
    },
    async (input) => {
      const r = await callPublicTool(env, "risks/check", input);
      if (!r.ok) return errorResult(r.status, r.json);
      const j = r.json as { commune?: string; code_insee?: string; address_label?: string; seismic_zone?: unknown; risks?: Array<{ label?: string }>; errial_url?: string };
      const risks = (j.risks ?? []).map((x) => x.label).filter(Boolean);
      return result(
        [
          `Adresse reconnue : ${j.address_label ?? "?"} (commune ${j.commune ?? "?"}, INSEE ${j.code_insee ?? "?"}).`,
          risks.length ? `Risques recensés dans la commune : ${risks.join(", ")}.` : "Aucun risque recensé dans la commune.",
          `Zone sismique : ${j.seismic_zone ?? "non renseignée"}.`,
          `Indicatif : l'état des risques à annexer au bail s'établit sur ${j.errial_url ?? "https://errial.georisques.gouv.fr/"}.`,
          `\nRédiger un bail avec ses annexes sur FairePlace : ${cta(env.WEB_BASE, PAGES.lease)}`,
        ].join("\n"),
        j,
      );
    },
  );
}

