/** Security deposit and rental yield calculators (amounts in euros for the agent, cents for the API). */
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { Env } from "../env";
import { callPublicTool } from "../lib/api";
import { result, errorResult, centsToEuros } from "../lib/mcp";
import { cta } from "../lib/links";
import { apiSchema, eurosFieldName, eurosInput, eurosToCents } from "../lib/schemas";
import { READ_ONLY, PAGES, frDate, frNumber } from "./common";

type Deposit = {
  legal_deposit_cap_cents?: number;
  deposit_amount_cents?: number;
  deposit_exceeds_cap?: boolean;
  restitution_deadline_months?: number;
  restitution_due_date?: string;
  max_charge_retention_cents?: number;
  total_retained_cents?: number;
  late_penalty_cents?: number;
  late_penalty_waived?: boolean;
  net_to_return_to_tenant_cents?: number;
  remaining_due_by_tenant_cents?: number;
  legal_basis?: string;
  warnings?: unknown[];
};

type Yield = {
  total_investment_cents?: number;
  gross_yield_percent?: number;
  net_yield_percent?: number;
  loan_monthly_payment_cents?: number | null;
  recommended_regime_label?: string;
  is_likely_lmp?: boolean;
  regimes?: Array<{
    regime_label?: string;
    annual_tax_cents?: number;
    monthly_cashflow_cents?: number;
    net_net_yield_percent?: number;
    is_eligible?: boolean;
    ineligibility_reason?: string | null;
  }>;
};

function warningText(w: unknown): string {
  if (typeof w === "string") return w;
  const o = w as { message?: string } | null;
  return o?.message ?? JSON.stringify(w);
}

export function registerMoneyTools(server: McpServer, env: Env): void {
  const depositSlug = "depot-garantie/calculate";
  server.registerTool(
    "calculate_deposit_restitution",
    {
      title: "Security deposit: cap, return deadline, deductions (dépôt de garantie)",
      description:
        "French security deposit (art. 22 loi 89-462): legal cap by lease type, return deadline counted from the handover of the keys (1 or 2 months), allowed deductions and late penalty, amount to return. Amounts in euros. FR : dépôt de garantie, caution, restitution, retenues, délai.",
      inputSchema: eurosInput(depositSlug),
      annotations: READ_ONLY,
    },
    async (input) => {
      const r = await callPublicTool(env, depositSlug, eurosToCents(apiSchema(depositSlug), input));
      if (!r.ok) return errorResult(r, { fieldName: eurosFieldName(apiSchema(depositSlug)) });
      const d = r.json as Deposit;
      const lines = [
        `Plafond légal du dépôt : ${centsToEuros(d.legal_deposit_cap_cents)}${d.deposit_exceeds_cap ? ` ; le dépôt versé (${centsToEuros(d.deposit_amount_cents)}) le dépasse, l'excédent est à rendre` : " (respecté)"}.`,
        `Restitution au plus tard le ${frDate(d.restitution_due_date)} (${d.restitution_deadline_months ?? "?"} mois après la remise des clés).`,
        `Retenues : ${centsToEuros(d.total_retained_cents)} (provision pour charges : ${centsToEuros(d.max_charge_retention_cents)} au plus).`,
        `Majoration de retard : ${centsToEuros(d.late_penalty_cents)}${d.late_penalty_waived ? " (écartée)" : ""}.`,
        `À rendre au locataire : ${centsToEuros(d.net_to_return_to_tenant_cents)}.`,
      ];
      if ((d.remaining_due_by_tenant_cents ?? 0) > 0) lines.push(`Reste dû par le locataire : ${centsToEuros(d.remaining_due_by_tenant_cents)}.`);
      for (const w of d.warnings ?? []) lines.push(`Attention : ${warningText(w)}`);
      if (d.legal_basis) lines.push(`Base légale : ${d.legal_basis}.`);
      lines.push(`\nPréparer le courrier de restitution : outil generate_bordereau_restitution, ou ${cta(env.WEB_BASE, PAGES.deposit)}`);
      return result(lines.join("\n"), d);
    },
  );

  const yieldSlug = "rendement-locatif/simulate";
  server.registerTool(
    "simulate_rental_yield",
    {
      title: "Rental yield and tax regimes (rendement locatif)",
      description:
        "Gross and net rental yield of a French rental investment, tax and cash flow under each regime (micro-foncier, réel, micro-BIC, LMNP réel), and the recommended regime. Amounts in euros. FR : rendement locatif, rentabilité, fiscalité, LMNP.",
      inputSchema: eurosInput(yieldSlug),
      annotations: READ_ONLY,
    },
    async (input) => {
      const r = await callPublicTool(env, yieldSlug, eurosToCents(apiSchema(yieldSlug), input));
      if (!r.ok) return errorResult(r, { fieldName: eurosFieldName(apiSchema(yieldSlug)) });
      const y = r.json as Yield;
      const lines = [
        `Investissement total : ${centsToEuros(y.total_investment_cents)}. Rendement brut ${frNumber(y.gross_yield_percent)} %, net de charges ${frNumber(y.net_yield_percent)} %.`,
      ];
      if (y.loan_monthly_payment_cents) lines.push(`Mensualité du crédit : ${centsToEuros(y.loan_monthly_payment_cents)}.`);
      for (const g of y.regimes ?? []) {
        lines.push(
          g.is_eligible === false
            ? `- ${g.regime_label} : non éligible (${g.ineligibility_reason ?? "?"})`
            : `- ${g.regime_label} : impôt ${centsToEuros(g.annual_tax_cents)} par an, cash-flow ${centsToEuros(g.monthly_cashflow_cents)} par mois, rendement net-net ${frNumber(g.net_net_yield_percent)} %`,
        );
      }
      if (y.recommended_regime_label) lines.push(`Régime le plus favorable ici : ${y.recommended_regime_label}.`);
      if (y.is_likely_lmp) lines.push("Attention : les recettes pourraient relever de la location meublée professionnelle (LMP).");
      lines.push("Estimation indicative, à confirmer avec un conseiller fiscal.");
      lines.push(`\nSimuler d'autres hypothèses sur FairePlace : ${cta(env.WEB_BASE, PAGES.yield)}`);
      return result(lines.join("\n"), y);
    },
  );
}
