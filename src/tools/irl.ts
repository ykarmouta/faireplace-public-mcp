/** Rent revision with the IRL (indice de référence des loyers, INSEE). */
import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { Env } from "../env";
import { callPublicTool, callPublicToolGet } from "../lib/api";
import { result, errorResult, centsToEuros } from "../lib/mcp";
import { cta } from "../lib/links";
import { apiSchema, eurosFieldName, eurosInput, eurosToCents } from "../lib/schemas";
import { READ_ONLY, PAGES, frDate, frNumber } from "./common";

const REGIONS = ["metropole", "corse", "outre_mer"] as const;

type Simulation = {
  previous_rent_cents?: number;
  new_rent_cents?: number;
  old_irl_quarter?: string;
  old_irl_value?: number;
  new_irl_quarter?: string;
  new_irl_value?: number;
  variation_percentage?: number;
  effective_date?: string;
  monthly_increase_cents?: number;
  annual_increase_cents?: number;
};

function summarize(s: Simulation, env: Env): string {
  return [
    `Nouveau loyer hors charges : ${centsToEuros(s.new_rent_cents)} au lieu de ${centsToEuros(s.previous_rent_cents)}, à compter du ${frDate(s.effective_date)}.`,
    `Hausse : ${centsToEuros(s.monthly_increase_cents)} par mois, ${centsToEuros(s.annual_increase_cents)} par an (${frNumber(s.variation_percentage)} %).`,
    `IRL : ${s.old_irl_quarter} = ${frNumber(s.old_irl_value)}, puis ${s.new_irl_quarter} = ${frNumber(s.new_irl_value)}.`,
    "La révision n'est due que si le bail la prévoit. Elle prend effet à la date de la demande du bailleur, sans rétroactivité, et elle est exclue pour un logement classé F ou G (art. 17-1).",
    `\nCalculer et notifier la révision sur FairePlace : ${cta(env.WEB_BASE, PAGES.rentIncrease)}`,
  ].join("\n");
}

export function registerIrlTools(server: McpServer, env: Env): void {
  for (const [name, slug, title, description] of [
    [
      "simulate_irl",
      "irl/simulate",
      "Rent revision with given IRL values (révision de loyer)",
      "Compute the revised rent from two IRL index values given as numbers, the old one and the new one (art. 17-1 loi 89-462): new rent, monthly and yearly increase. Amounts in euros. FR : révision de loyer, augmentation de loyer, IRL.",
    ],
    [
      "simulate_irl_by_quarters",
      "irl/simulate-by-quarters",
      "Rent revision, official IRL values looked up (révision de loyer)",
      "Compute the revised rent with the official INSEE IRL values, looked up by quarter (art. 17-1 loi 89-462): new rent, monthly and yearly increase. Takes the rent in euros, the lease's reference quarter one year apart (e.g. 'T3-2025' and 'T3-2026'), the effective date and the region. FR : révision de loyer IRL, valeurs INSEE automatiques.",
    ],
  ] as const) {
    server.registerTool(
      name,
      { title, description, inputSchema: eurosInput(slug), annotations: READ_ONLY },
      async (input) => {
        const r = await callPublicTool(env, slug, eurosToCents(apiSchema(slug), input));
        if (!r.ok) return errorResult(r, { fieldName: eurosFieldName(apiSchema(slug)) });
        return result(summarize(r.json as Simulation, env), r.json);
      },
    );
  }

  server.registerTool(
    "get_latest_irl",
    {
      title: "Latest IRL index published by INSEE",
      description:
        "Return the latest IRL (indice de référence des loyers) published by INSEE, with its quarter and yearly change. Corsica and overseas have their own index. FR : dernier IRL, indice de référence des loyers.",
      inputSchema: {
        region: z.enum(REGIONS).optional().describe("metropole (défaut), corse ou outre_mer"),
      },
      annotations: READ_ONLY,
    },
    async ({ region }) => {
      const r = await callPublicToolGet(env, "irl/latest", { region });
      if (!r.ok) return errorResult(r);
      const j = r.json as { quarter?: string; value?: number; region_label?: string; published_at?: string; annual_variation_percentage?: number; source_url?: string };
      return result(
        `Dernier IRL publié (${j.region_label ?? "Métropole"}) : ${j.quarter} = ${frNumber(j.value)}, publié le ${frDate(j.published_at)}, ${frNumber(j.annual_variation_percentage)} % sur un an. Source : INSEE${j.source_url ? `, ${j.source_url}` : ""}.\n\nCalculer une révision de loyer sur FairePlace : ${cta(env.WEB_BASE, PAGES.irl)}`,
        j,
      );
    },
  );

  server.registerTool(
    "get_irl_history",
    {
      title: "IRL values by quarter (history)",
      description:
        "Return the IRL values (indice de référence des loyers, INSEE) by quarter, most recent first, to find the value of a lease's reference quarter. FR : historique de l'IRL, valeurs par trimestre.",
      inputSchema: {
        region: z.enum(REGIONS).optional().describe("metropole (défaut), corse ou outre_mer"),
        from: z.number().int().min(2000).max(2100).optional().describe("Année de début (incluse)"),
        to: z.number().int().min(2000).max(2100).optional().describe("Année de fin (incluse)"),
        limit: z.number().int().min(1).max(100).optional().describe("Ne garder que les N trimestres les plus récents (défaut 12)"),
      },
      annotations: READ_ONLY,
    },
    async ({ region, from, to, limit }) => {
      const r = await callPublicToolGet(env, "irl/values", { region, from, to, limit: limit ?? (from || to ? undefined : 12) });
      if (!r.ok) return errorResult(r);
      const j = r.json as { region_label?: string; values?: Array<{ quarter: string; value: number; annual_variation_percentage?: number; published_at?: string }> };
      const lines = (j.values ?? []).map(
        (v) => `- ${v.quarter} : ${frNumber(v.value)}${v.annual_variation_percentage != null ? ` (${frNumber(v.annual_variation_percentage)} % sur un an)` : ""}, publié le ${frDate(v.published_at)}`,
      );
      return result(`IRL ${j.region_label ?? ""}, du plus récent au plus ancien :\n${lines.join("\n")}`, j);
    },
  );
}
