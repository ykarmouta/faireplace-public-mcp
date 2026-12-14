import { vi } from "vitest";
import type { Env } from "../src/env";
import { clearCache } from "../src/lib/cache";

export const env = {
  API_BASE: "https://api.test/api/v1",
  WEB_BASE: "https://faireplace.com",
  SELF_BASE: "https://mcp.faireplace.com",
  DRAFT_REPRISE_URL: "https://mcp.faireplace.com/r",
  APP_SIGNUP_URL: "https://app.faireplace.com/sign-up",
  MCP_OBJECT: {} as never,
  RATE_LIMITER: { limit: async () => ({ success: true }) },
} as unknown as Env;

/** The live referentials of 14/12/2026, trimmed, in their real shape (lease type codes in `name`). */
export const REFS = {
  lease_types: [
    { id: "e0000001-89ab-cdef-0123-456789abcdef", name: "COMMERCIAL", is_furnished: false },
    { id: "e0000002-89ab-cdef-0123-456789abcdef", name: "RESIDENTIAL_EMPTY", is_furnished: false },
    { id: "e0000003-89ab-cdef-0123-456789abcdef", name: "RESIDENTIAL_FURNISHED", is_furnished: true },
    { id: "e0000004-89ab-cdef-0123-456789abcdef", name: "MOBILITY", is_furnished: true },
    { id: "e0000005-89ab-cdef-0123-456789abcdef", name: "STUDENT", is_furnished: true },
    { id: "e0000006-89ab-cdef-0123-456789abcdef", name: "SEASONAL", is_furnished: true },
  ],
  estate_types: [
    { id: "a0000001-89ab-cdef-0123-456789abcdef", name: "Appartement" },
    { id: "a0000002-89ab-cdef-0123-456789abcdef", name: "Maison individuelle" },
    { id: "a0000003-89ab-cdef-0123-456789abcdef", name: "Maison jumelée" },
    { id: "a0000004-89ab-cdef-0123-456789abcdef", name: "Maison sur toit" },
    { id: "a0000010-89ab-cdef-0123-456789abcdef", name: "Chambre meublée" },
    { id: "a000000f-89ab-cdef-0123-456789abcdef", name: "Loge" },
  ],
  place_types: [{ id: "01234567-89ab-cdef-0123-456789abcdef", name: "Maison individuelle" }],
  default_place_type_id: "01234567-89ab-cdef-0123-456789abcdef",
  default_country_id: "0bd44a11-4a38-4c97-876b-8ea17b4d2a7e",
};

export const TERRITORIES = { data: [{ code: "paris", label: "Paris", postal_codes: ["75011"] }] };

type Route = { match: RegExp; method?: string; status?: number; body: unknown; headers?: Record<string, string> };

/** Replaces fetch with canned answers; returns the calls made. */
export function mockApi(routes: Route[]) {
  clearCache();
  const calls: Array<{ url: string; method: string; body: unknown }> = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const method = init?.method ?? "GET";
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;
      calls.push({ url, method, body });
      const r = routes.find((x) => x.match.test(url) && (!x.method || x.method === method));
      if (!r) return new Response(JSON.stringify({ error: { message: `no mock for ${method} ${url}` } }), { status: 500 });
      const payload = r.body instanceof Uint8Array ? r.body : JSON.stringify(r.body);
      return new Response(payload, { status: r.status ?? 200, headers: r.headers ?? { "content-type": "application/json" } });
    }),
  );
  return calls;
}
