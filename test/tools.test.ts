import { describe, it, expect, afterEach, vi } from "vitest";
import { z } from "zod";
import { toolDefs, buildOpenApi, handleRest } from "../src/rest";
import { TOOL_CATALOG } from "../src/tools";
import { DOC_TOOLS } from "../src/tools/documents";
import { env, mockApi } from "./helpers";

afterEach(() => vi.unstubAllGlobals());

describe("tool list", () => {
  const defs = toolDefs(env);

  it("registers exactly the catalogued tools, once each", () => {
    expect(defs.map((d) => d.name).sort()).toEqual(TOOL_CATALOG.map((t) => t.name).sort());
    expect(new Set(defs.map((d) => d.name)).size).toBe(defs.length);
    expect(defs.length).toBe(24);
  });

  it("every tool has a title, a description and annotations", () => {
    for (const d of defs) {
      expect(d.config.title, d.name).toBeTruthy();
      expect(d.config.description!.length, d.name).toBeLessThanOrEqual(700);
      expect(d.config.annotations, d.name).toBeTruthy();
      // Claude's connector directory reads the display name from annotations.title.
      expect(d.config.annotations?.title, d.name).toBe(d.config.title);
      expect(d.config.description, d.name).not.toMatch(/[–—]/);
    }
  });

  it("no description names another tool", () => {
    // Claude's connector directory asks the publisher to attest that tool descriptions
    // hold no instructions about other tools; parameter descriptions are read too.
    const names = defs.map((d) => d.name);
    for (const d of defs) {
      const js = d.config.inputSchema ? z.toJSONSchema(d.config.inputSchema, { io: "input" }) : {};
      const text = `${d.config.description} ${JSON.stringify(js)}`;
      const named = names.filter((n) => n !== d.name && new RegExp(`\\b${n}\\b`).test(text));
      expect(named, d.name).toEqual([]);
    }
  });

  it("only create_lease_draft writes anything", () => {
    const writers = defs.filter((d) => !d.config.annotations?.readOnlyHint).map((d) => d.name);
    expect(writers).toEqual(["create_lease_draft"]);
  });

  it("every input schema becomes JSON Schema, and the whole list stays reasonable", () => {
    let size = 0;
    for (const d of defs) {
      const js = d.config.inputSchema ? z.toJSONSchema(d.config.inputSchema, { io: "input" }) : {};
      size += JSON.stringify(js).length + (d.config.description?.length ?? 0);
    }
    expect(size).toBeLessThan(90_000);
  });

  it("no amount in cents is left for the agent", () => {
    for (const d of defs) {
      if (!d.config.inputSchema) continue;
      expect(JSON.stringify(z.toJSONSchema(d.config.inputSchema, { io: "input" })), d.name).not.toMatch(/_cents"/);
    }
  });
});

describe("document tools", () => {
  const quittance = () => toolDefs(env).find((d) => d.name === "generate_quittance")!;
  const args = { landlord_name: "Camille Berthier", landlord_address: "8 quai Saint-Antoine, 69002 Lyon", tenant_name: "Thomas Renard", property_address: "12 rue de la Paix, 35000 Rennes", rent: 800, paid: 800, month: "novembre 2026" };

  it("returns a verified link whose fragment carries the data", async () => {
    mockApi([{ match: /quittance\/generate$/, method: "POST", body: new TextEncoder().encode("%PDF-1.7 test"), headers: { "content-type": "application/pdf", "content-disposition": 'attachment; filename="quittance-loyer-2026-11.pdf"' } }]);
    const out = await quittance().handler(args, {});
    expect(out.isError).toBeFalsy();
    const url = (out.structuredContent as any).url as string;
    expect(url).toMatch(/^https:\/\/mcp\.faireplace\.com\/pdf\/quittance\/generate#p=/);
    expect(out.structuredContent).toMatchObject({ verified: true, filename: "quittance-loyer-2026-11.pdf" });
    expect(out.content[0].text).toContain("La quittance est prête");
  });

  it("passes the API's refusal back to the agent", async () => {
    mockApi([{ match: /quittance\/generate$/, method: "POST", status: 400, body: { error: { code: "VALIDATION_ERROR", message: "Période manquante : fournissez « month »." } } }]);
    const out = await quittance().handler({ ...args, month: undefined }, {});
    expect(out.isError).toBe(true);
    expect(out.content[0].text).toContain("Période manquante");
  });

  it("still gives the link when the API cannot be reached", async () => {
    mockApi([{ match: /quittance\/generate$/, method: "POST", status: 503, body: {} }]);
    const out = await quittance().handler(args, {});
    expect(out.isError).toBeFalsy();
    expect(out.structuredContent).toMatchObject({ verified: false });
  });

  it("sends the deposit letter's amounts in cents", async () => {
    const calls = mockApi([{ match: /bordereau$/, method: "POST", body: new TextEncoder().encode("%PDF-1.7"), headers: { "content-type": "application/pdf" } }]);
    const tool = toolDefs(env).find((d) => d.name === "generate_bordereau_restitution")!;
    const parsed = tool.config.inputSchema!.parse({
      lease_type: "vide",
      monthly_rent_hc: 750,
      deposit_amount: 750,
      cles_remises_le: "2026-11-30",
      retained_for_damages: 120.5,
      bailleur: { nom_prenom: "Camille Berthier", adresse: "8 quai Saint-Antoine", code_postal: "69002", ville: "Lyon" },
      locataire: { nom_prenom: "Thomas Renard", adresse: "1 rue Neuve", code_postal: "69001", ville: "Lyon" },
      logement: { adresse: "12 rue de la Paix", code_postal: "35000", ville: "Rennes" },
      lieu_signature: "Lyon",
    });
    await tool.handler(parsed, {});
    expect(calls[0].body).toMatchObject({ monthly_rent_hc_cents: 75000, deposit_amount_cents: 75000, retained_for_damages_cents: 12050 });
  });

  it("every document points at a page of the site", () => {
    for (const t of DOC_TOOLS) expect(t.page, t.name).toMatch(/^\/[a-z-]+\/$/);
  });
});

describe("REST mirror and OpenAPI", () => {
  it("one operation per tool, on the MCP server's own domain", () => {
    const spec = buildOpenApi(env) as any;
    expect(spec.servers).toEqual([{ url: "https://mcp.faireplace.com" }]);
    expect(Object.keys(spec.paths)).toHaveLength(24);
    for (const op of Object.values<any>(spec.paths)) expect(op.post.description.length).toBeLessThanOrEqual(300);
    expect(spec.paths["/api/tools/create_lease_draft"].post["x-openai-isConsequential"]).toBe(true);
    expect(spec.paths["/api/tools/check_rent_control"].post["x-openai-isConsequential"]).toBe(false);
  });

  it("validates like the MCP tool and answers in JSON", async () => {
    mockApi([{ match: /irl\/simulate-by-quarters$/, method: "POST", body: { previous_rent_cents: 85000, new_rent_cents: 86335, monthly_increase_cents: 1335, annual_increase_cents: 16020, variation_percentage: 1.57, old_irl_quarter: "T3-2025", new_irl_quarter: "T3-2026", old_irl_value: 145.77, new_irl_value: 148.06, effective_date: "2026-12-01" } }]);
    const ok = await handleRest(
      new Request("https://mcp.faireplace.com/api/tools/simulate_irl_by_quarters", { method: "POST", body: JSON.stringify({ current_rent: 850, old_irl_quarter: "T3-2025", new_irl_quarter: "T3-2026", effective_date: "2026-12-01", region: "metropole" }) }),
      env,
      "simulate_irl_by_quarters",
    );
    expect(ok.status).toBe(200);
    const j = (await ok.json()) as any;
    expect(j.message).toContain("863,35 €");
    const bad = await handleRest(new Request("https://mcp.faireplace.com/api/tools/simulate_irl_by_quarters", { method: "POST", body: "{}" }), env, "simulate_irl_by_quarters");
    expect(bad.status).toBe(400);
  });
});
