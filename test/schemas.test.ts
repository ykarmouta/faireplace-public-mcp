import { describe, it, expect } from "vitest";
import { z } from "zod";
import { API_SCHEMAS } from "../src/generated/api-schemas";
import { toEurosSchema, eurosToCents, eurosDescription, apiSchema, zodObject } from "../src/lib/schemas";

describe("generated API schemas", () => {
  it("every request schema converts to zod and back without losing fields", () => {
    for (const [slug, schema] of Object.entries(API_SCHEMAS)) {
      const back = z.toJSONSchema(zodObject(schema), { io: "input" }) as { properties?: object; required?: string[] };
      expect(Object.keys(back.properties ?? {}).sort(), slug).toEqual(Object.keys((schema as any).properties ?? {}).sort());
      expect([...(back.required ?? [])].sort(), slug).toEqual([...((schema as any).required ?? [])].sort());
    }
  });

  it("offers the flat variant of the receipt and the condition report", () => {
    expect(apiSchema("quittance/generate").properties).toHaveProperty("landlord_name");
    expect(apiSchema("etat-des-lieux/generate").properties).toHaveProperty("landlord_name");
  });
});

describe("euros view", () => {
  it("turns every *_cents integer into a euro number, required list included", () => {
    const e = toEurosSchema(apiSchema("depot-garantie/calculate"));
    expect(e.properties).not.toHaveProperty("monthly_rent_hc_cents");
    expect(e.properties.monthly_rent_hc.type).toBe("number");
    expect(e.required).toContain("monthly_rent_hc");
    expect(JSON.stringify(e)).not.toMatch(/centime/i);
  });

  it("converts nested amounts back to cents, rounding to the cent", () => {
    const body = eurosToCents(apiSchema("rendement-locatif/simulate"), {
      purchase_price: 180000,
      monthly_rent: 850.55,
      financing: { loan_amount: 150000.004, annual_rate_percent: 3.5, duration_years: 20 },
      furnishing: "unfurnished",
    }) as Record<string, any>;
    expect(body.purchase_price_cents).toBe(18000000);
    expect(body.monthly_rent_cents).toBe(85055);
    expect(body.financing).toEqual({ loan_amount_cents: 15000000, annual_rate_percent: 3.5, duration_years: 20 });
    expect(body.furnishing).toBe("unfurnished");
  });

  it("covers every amount in cents of the API (none left for the agent to multiply)", () => {
    for (const slug of ["irl/simulate", "irl/simulate-by-quarters", "depot-garantie/calculate", "rendement-locatif/simulate", "depot-garantie/bordereau"]) {
      expect(JSON.stringify(toEurosSchema(apiSchema(slug))), slug).not.toMatch(/_cents"/);
    }
  });

  it("rewrites what descriptions say about cents", () => {
    expect(eurosDescription("Loyer, en centimes (850,00 € = 85000).")).toBe("Loyer, en euros.");
    expect(eurosDescription("Montants en centimes d'euro entiers (180 000 € = 18000000), taux en %.")).toBe("Montants en euros, taux en %.");
  });
});
