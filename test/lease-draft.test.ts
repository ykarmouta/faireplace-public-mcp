import { describe, it, expect, afterEach, vi } from "vitest";
import { buildLeaseDraft, checkRules, splitStreet, mainTenantShare, T1, DraftRefusal, leaseDraftInput, type LeaseDraftInput } from "../src/tools/lease-draft";
import { toolDefs } from "../src/rest";
import { env, REFS, TERRITORIES, mockApi } from "./helpers";

const base = (over: Partial<LeaseDraftInput> = {}): LeaseDraftInput =>
  leaseDraftInput.parse({
    lease_kind: "vide",
    start_date: "2027-01-01",
    rent: 900,
    charges: 60,
    deposit: 900,
    owner: { title: "Mme", first_name: "Camille", last_name: "Berthier", email: "camille@example.org", phone: "0612345678", street: "8 quai Saint-Antoine", postal_code: "69002", city: "Lyon" },
    property: { type: "Appartement", street: "12 bis rue de la Paix", postal_code: "35000", city: "Rennes", area: 48, rooms: 2, construction_period: "1971-1990", dpe_class: "D" },
    tenants: [{ title: "M.", first_name: "Thomas", last_name: "Renard", email: "thomas@example.org", phone: "0698765432" }],
    ...over,
  });

const ctx = { refs: REFS, irl: { quarter: "T3-2026", value: 148.06 }, rentCheck: null };

describe("buildLeaseDraft", () => {
  it("writes a draft the app's contract accepts, key for key", () => {
    const d = buildLeaseDraft(base(), ctx);
    const parsed = T1.safeParse(d);
    expect(parsed.success, JSON.stringify(!parsed.success && parsed.error.issues)).toBe(true);
    expect(d.schema_version).toBe(1);
  });

  it("mirrors the website's choices", () => {
    const d = buildLeaseDraft(base(), ctx) as any;
    expect(d.owner).toMatchObject({ owner_category: "individual", title: "Mme", legal_name: null });
    expect(d.logement).toMatchObject({
      estate_type_id: "a0000001-89ab-cdef-0123-456789abcdef",
      place_type_id: REFS.default_place_type_id,
      country_id: REFS.default_country_id,
      place_legal_regime: "copropriete",
      address: { street_number: "12 bis", street_name: "rue de la Paix", postal_code: "35000", city: "Rennes", ban_id: null },
    });
    expect(d.lease).toMatchObject({
      lease_type_id: "e0000002-89ab-cdef-0123-456789abcdef",
      rent_frequency: "MONTHLY",
      payment_terms: "TERME_A_ECHOIR",
      usage_type: "RESIDENTIAL_ONLY",
      charges_amount: 60,
      charge_settlement_mode: "PROVISION",
      revision_index_type: "IRL",
      irl_reference_quarter: "T3-2026",
      irl_reference_value: 148.06,
    });
    expect(d.lessee).toMatchObject({ first_name: "Thomas", role_type: "PRIMARY", rent_share: 100 });
    expect(d.tenants).toHaveLength(1);
    expect(d.dpe).toEqual({ classe_energetique: "D", depenses_min: null, depenses_max: null, annee_de_reference: null });
    expect(d.lease).not.toHaveProperty("base_rent_amount");
  });

  it("says « no separate charges » when there are none", () => {
    const d = buildLeaseDraft(base({ charges: 0 }), ctx) as any;
    expect(d.lease.charge_settlement_mode).toBe("NO_SEPARATE_RECOVERY");
    expect(d.lease).not.toHaveProperty("charges_amount");
  });

  it("mobility lease: flat-rate charges, no revision, duration and reason", () => {
    const d = buildLeaseDraft(base({ lease_kind: "mobilite", deposit: undefined, duration_months: 6, mobility_reason: "stage" }), { ...ctx, irl: null }) as any;
    expect(d.lease).toMatchObject({ lease_type_id: "e0000004-89ab-cdef-0123-456789abcdef", charge_settlement_mode: "FLAT_RATE", revision_index_type: "NONE", initial_duration_months: 6, mobility_reason: "stage" });
    expect(T1.safeParse(d).success).toBe(true);
  });

  it("student lease names the school", () => {
    const d = buildLeaseDraft(base({ lease_kind: "etudiant", charges_mode: "forfait", deposit: 1800, student_school: "Université Rennes 2" }), ctx) as any;
    expect(d.lease).toMatchObject({ student_school_name: "Université Rennes 2", charge_settlement_mode: "FLAT_RATE" });
    expect(T1.safeParse(d).success).toBe(true);
  });

  it("shares the rent in whole points, the remainder to the main tenant", () => {
    expect([1, 2, 3, 6].map(mainTenantShare)).toEqual([100, 50, 34, 20]);
    const t = { first_name: "A", last_name: "B" };
    const d = buildLeaseDraft(base({ tenants: [t, t, t] }), ctx) as any;
    expect(d.lessee.rent_share).toBe(34);
    expect(d.tenants).toHaveLength(3);
  });

  it("a private landlord must give a title, a company need not", () => {
    const owner = { last_name: "Berthier", first_name: "Camille", email: "camille@example.org" };
    expect(() => checkRules(base({ owner }))).toThrow(/owner\.title/);
    expect(() => checkRules(base({ owner: { ...owner, title: "Mme" } }))).not.toThrow();
    expect(() => checkRules(base({ owner: { ...owner, kind: "sci", company_name: "SCI des Quais" } }))).not.toThrow();
  });

  it("a company landlord carries its name, and a guarantor is passed on", () => {
    const d = buildLeaseDraft(
      base({
        owner: { kind: "sci", last_name: "Berthier", company_name: "SCI des Quais", family_sci: true, email: "sci@example.org" },
        guarantee: { type: "garant", guarantor: { first_name: "Paul", last_name: "Renard", max_amount: 20000 } },
      }),
      ctx,
    ) as any;
    expect(d.owner).toMatchObject({ owner_category: "sc/sci", title: "", legal_name: "SCI des Quais", societe_civile_familiale: true });
    expect(d.guarantee).toMatchObject({ guarantee_type: "garant", garant: { first_name: "Paul", engagement: "solidaire", duration: "indeterminee", max_amount: 20000 } });
    expect(T1.safeParse(d).success).toBe(true);
  });

  describe("rent control", () => {
    const paris = { property: { type: "Appartement" as const, street: "12 rue de la Roquette", postal_code: "75011", city: "Paris", area: 40, rooms: 2, construction_period: "avant 1946" as const } };
    const rc = { regulated: true, territory_label: "Paris", reference_rent: { reference_rent: 27.3, reference_rent_increased: 32.8, year: "2026" }, max_legal_rent: 1312 };

    it("under the ceiling: mentions, and base rent equal to the rent with a zero complement", () => {
      const d = buildLeaseDraft(base({ ...paris, rent: 1200, deposit: 1200 }), { ...ctx, rentCheck: rc }) as any;
      expect(d.lease).toMatchObject({
        is_subject_to_rent_evolution_decree: true,
        is_subject_to_reference_rent_cap: true,
        reference_rent_per_m2: 27.3,
        reference_rent_increased_per_m2: 32.8,
        reference_rent_grid_year: "2026",
        base_rent_amount: 1200,
        rent_complement_amount: 0,
      });
    });

    it("above the ceiling without a justification: refused, with the ceiling", () => {
      expect(() => buildLeaseDraft(base({ ...paris, rent: 1500, deposit: 1500 }), { ...ctx, rentCheck: rc })).toThrow(/1 312,00 €/);
    });

    it("above the ceiling with a justification: base at the ceiling, the rest as a complement", () => {
      const d = buildLeaseDraft(base({ ...paris, rent: 1500, deposit: 1500, rent_complement_justification: "Terrasse de 30 m² avec vue" }), { ...ctx, rentCheck: rc }) as any;
      expect(d.lease).toMatchObject({ base_rent_amount: 1312, rent_complement_amount: 188, rent_complement_justification: "Terrasse de 30 m² avec vue" });
    });

    it("never a complement for a home rated F or G", () => {
      const p = { ...paris.property, dpe_class: "G" as const };
      expect(() => buildLeaseDraft(base({ property: p, rent: 1500, deposit: 1500, rent_complement_justification: "Vue" }), { ...ctx, rentCheck: rc })).toThrow(/F ou G/);
    });
  });
});

describe("checkRules", () => {
  const refused = (i: LeaseDraftInput, re: RegExp) => {
    expect(() => checkRules(i)).toThrow(DraftRefusal);
    expect(() => checkRules(i)).toThrow(re);
  };
  it("mobility lease needs a duration and a reason, and takes no deposit", () => {
    refused(base({ lease_kind: "mobilite", deposit: undefined, mobility_reason: "stage" }), /duration_months/);
    refused(base({ lease_kind: "mobilite", deposit: undefined, duration_months: 3 }), /mobility_reason/);
    refused(base({ lease_kind: "mobilite", deposit: 500, duration_months: 3, mobility_reason: "stage" }), /25-17/);
  });
  it("furnished lease with charges: the landlord's choice is asked, not guessed", () => {
    refused(base({ lease_kind: "meuble", deposit: 1800 }), /art\. 25-10/);
  });
  it("empty lease: no flat-rate charges outside a flatshare", () => {
    refused(base({ charges_mode: "forfait" }), /art\. 23/);
    const t = { first_name: "A", last_name: "B" };
    expect(() => checkRules(base({ charges_mode: "forfait", tenants: [t, t] }))).not.toThrow();
  });
  it("deposit caps: one month empty, two furnished", () => {
    refused(base({ deposit: 1000 }), /900,00 €/);
    expect(() => checkRules(base({ lease_kind: "meuble", charges_mode: "provision", deposit: 1800 }))).not.toThrow();
  });
});

describe("splitStreet", () => {
  it("separates the number, its suffix included", () => {
    expect(splitStreet("12 bis rue de la Paix")).toEqual({ number: "12 bis", name: "rue de la Paix" });
    expect(splitStreet("3B, avenue Foch")).toEqual({ number: "3B", name: "avenue Foch" });
    expect(splitStreet("Lieu-dit Les Granges")).toEqual({ number: null, name: "Lieu-dit Les Granges" });
  });
});

describe("create_lease_draft, end to end against a mocked API", () => {
  afterEach(() => vi.unstubAllGlobals());
  const tool = () => toolDefs(env).find((d) => d.name === "create_lease_draft")!;
  const TOKEN = "0123456789abcdef0123456789abcdef";

  it("checks with bail-data, stores, and returns the 72-hour link", async () => {
    const calls = mockApi([
      { match: /referentials$/, body: REFS },
      { match: /rent-control\/territories$/, body: TERRITORIES },
      { match: /irl\/latest/, body: { quarter: "T3-2026", value: 148.06 } },
      { match: /bail-data$/, method: "POST", body: { donnees: {}, decence: {} } },
      { match: /bail-draft$/, method: "POST", status: 201, body: { draft_token: TOKEN, expires_at: "2027-01-04T10:00:00Z" } },
    ]);
    const out = await tool().handler(base(), {});
    expect(out.isError).toBeFalsy();
    const stored = calls.find((c) => c.url.endsWith("/bail-draft"))!.body;
    expect(T1.safeParse(stored).success).toBe(true);
    expect(calls.find((c) => c.url.endsWith("/bail-data"))!.body).toEqual(stored);
    expect(out.content[0].text).toContain(`https://mcp.faireplace.com/r?draft_token=${TOKEN}`);
    expect(out.content[0].text).toContain("72 heures");
    expect(out.structuredContent).toMatchObject({ link: `https://mcp.faireplace.com/r?draft_token=${TOKEN}`, irl_reference_quarter: "T3-2026" });
  });

  it("stores nothing when the law refuses (bail-data)", async () => {
    const calls = mockApi([
      { match: /referentials$/, body: REFS },
      { match: /rent-control\/territories$/, body: TERRITORIES },
      { match: /irl\/latest/, body: { quarter: "T3-2026", value: 148.06 } },
      { match: /bail-data$/, method: "POST", status: 422, body: { error: { code: "DROIT", message: "Un logement classé G ne peut plus être loué." } } },
    ]);
    const out = await tool().handler(base(), {});
    expect(out.isError).toBe(true);
    expect(out.content[0].text).toContain("classé G");
    expect(calls.some((c) => c.url.endsWith("/bail-draft"))).toBe(false);
  });

  it("asks for the construction period in a rent-controlled city, before any check", async () => {
    mockApi([
      { match: /referentials$/, body: REFS },
      { match: /rent-control\/territories$/, body: TERRITORIES },
      { match: /irl\/latest/, body: { quarter: "T3-2026", value: 148.06 } },
    ]);
    const out = await tool().handler(base({ property: { type: "Appartement", street: "12 rue de la Roquette", postal_code: "75011", city: "Paris", area: 40 } }), {});
    expect(out.isError).toBe(true);
    expect(out.content[0].text).toContain("construction_period");
  });
});

describe("findings of bail-data", () => {
  it("relays the decence verdict and the relocation ceiling as the website does", async () => {
    const { findings } = await import("../src/tools/lease-draft");
    expect(findings({ decence: { a_demander: true, verdict: "indetermine", message: null } })[0].text).toContain("main_room_area");
    const nc = findings({ decence: { a_demander: false, verdict: "non_conforme", message: "La pièce principale déclarée n'atteint pas le minimum." } });
    expect(nc).toEqual([{ alert: true, text: "La pièce principale déclarée n'atteint pas le minimum." }]);
    const dd = findings({ donnees: { precedent_locataire: { verdict: "DECRET_DEPASSE", plafond_reactualise: "809,22 €" } } });
    expect(dd[0]).toMatchObject({ alert: true });
    expect(dd[0].text).toContain("809,22 €");
    expect(findings({ decence: { a_demander: false, verdict: "conforme", message: null }, donnees: { precedent_locataire: { verdict: "NON_PLAFONNE" } } })).toEqual([]);
  });

  it("passes the main room measures to the draft", () => {
    const i = base({ property: { type: "Appartement", street: "3 rue Neuve", postal_code: "35000", city: "Rennes", area: 16, main_room_area: 12.5, main_room_ceiling_height: 2.4 } });
    const d = buildLeaseDraft(i, ctx) as any;
    expect(d.logement).toMatchObject({ main_room_surface: 12.5, main_room_ceiling_height: 2.4 });
    expect(T1.safeParse(d).success).toBe(true);
  });
});

describe("what the app's sending page would ask", () => {
  it("passes the fiscal identifier, written the way landlords copy it", async () => {
    const { fiscalDigits } = await import("../src/tools/lease-draft");
    expect(fiscalDigits("12 34 56 78 90 12")).toBe("123456789012");
    expect(fiscalDigits("1234.5678-9012")).toBe("123456789012");
    expect(fiscalDigits("12345")).toBeNull();
    const p = { type: "Appartement" as const, street: "12 rue de la Monnaie", postal_code: "35000", city: "Rennes", area: 42, fiscal_identifier: "1234 5678 9012" };
    const d = buildLeaseDraft(base({ property: p }), ctx) as any;
    expect(d.logement.fiscal_identifier).toBe("123456789012");
    expect(T1.safeParse(d).success).toBe(true);
  });

  it("refuses a fiscal identifier that is not 12 digits, instead of printing a wrong one", () => {
    const p = { type: "Appartement" as const, street: "12 rue de la Monnaie", postal_code: "35000", city: "Rennes", area: 42, fiscal_identifier: "12345" };
    expect(() => checkRules(base({ property: p }))).toThrow(/12 chiffres/);
  });

  it("a first rental answers the 18-month question, whatever the energy class", () => {
    const p = { type: "Appartement" as const, street: "12 rue de la Monnaie", postal_code: "35000", city: "Rennes", area: 42, dpe_class: "C" as const, first_rental: true };
    const d = buildLeaseDraft(base({ property: p }), ctx) as any;
    expect(d.lease.premiere_location).toBe(true);
  });

  it("lists what is left, tenant without mobile and fiscal identifier included", async () => {
    const { stillToGive } = await import("../src/tools/lease-draft");
    const left = stillToGive(base({ tenants: [{ first_name: "Thomas", last_name: "Renard", email: "t@example.org" }] }));
    expect(left[0]).toContain("identifiant fiscal");
    expect(left.join(" ; ")).toContain("le mobile de Thomas Renard (sans eux, sa fiche de locataire reste à créer dans l'app)");
    expect(left.join(" ; ")).toContain("18 derniers mois");
    const done = stillToGive(base({ previous_rent: 700, property: { type: "Appartement", street: "1 rue A", postal_code: "35000", city: "Rennes", area: 42, fiscal_identifier: "123456789012", dpe_class: "D" } }));
    expect(done.join(" ; ")).not.toMatch(/identifiant fiscal|18 derniers mois/);
  });
});
