import { describe, it, expect, afterEach, vi } from "vitest";
import { z } from "zod";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerTools } from "../src/tools";
import { errorResult, refuse, UNREACHABLE } from "../src/lib/mcp";
import { eurosFieldName } from "../src/lib/schemas";
import { toolDefs, handleRest, buildOpenApi } from "../src/rest";
import { draftFieldName, leaseDraftInput, T1 } from "../src/tools/lease-draft";
import { env, mockApi } from "./helpers";

afterEach(() => vi.unstubAllGlobals());

const errorOf = (out: { structuredContent?: Record<string, unknown> }) => out.structuredContent!.error as any;
const irl = { current_rent: 800, old_irl_quarter: "T3-2025", new_irl_quarter: "T3-2026", effective_date: "2026-12-01" };
const post = (name: string, body: unknown) =>
  handleRest(new Request(`https://mcp.faireplace.com/api/tools/${name}`, { method: "POST", body: JSON.stringify(body) }), env, name);

describe("errorResult", () => {
  it("keeps every structured reason of the API, in structuredContent and in text", () => {
    const out = errorResult({
      status: 422,
      json: { error: { code: "BUSINESS_ERROR", message: "Refus.", status: 422, rule: "r", reason: "x", annex_id: "a1", details: { owner_id: "o1" }, fields: [{ field: "end_date", message: "Trop tôt." }] } },
    });
    expect(out.isError).toBe(true);
    expect(errorOf(out)).toEqual({
      code: "BUSINESS_ERROR", message: "Refus.", status: 422, retryable: false, rule: "r", reason: "x", annex_id: "a1", details: { owner_id: "o1" },
      fields: [{ field: "end_date", message: "Trop tôt." }],
    });
    expect(out.content[0].text).toContain("À corriger : end_date.");
    expect(JSON.parse(out.content[1].text)).toEqual(out.structuredContent);
  });

  it("reads the singular `field` too, without listing it twice", () => {
    const e = { code: "VALIDATION_ERROR", message: "Le champ address est manquant.", field: "address" };
    expect(errorOf(errorResult({ status: 400, json: { error: e } })).fields).toEqual([{ field: "address" }]);
    const both = { ...e, fields: [{ field: "address", message: "manquant" }] };
    expect(errorOf(errorResult({ status: 400, json: { error: both } })).fields).toEqual([{ field: "address", message: "manquant" }]);
  });

  it("gives the delay of a 429, and says the call can be retried", () => {
    const out = errorResult({ status: 429, json: { error: { code: "RATE_LIMITED", message: "Trop." } }, retryAfter: 7 });
    expect(errorOf(out)).toMatchObject({ retryable: true, retry_after_seconds: 7 });
    expect(out.content[0].text).toContain("7 s");
  });

  it("survives answers that are not the API's envelope", () => {
    expect(errorOf(errorResult({ status: 502, json: "<html>bad gateway</html>" }))).toMatchObject({ code: "HTTP_502", retryable: true });
    for (const json of [null, undefined, "", [], { error: "texte" }, { error: { fields: [null, 3, {}] } }]) {
      expect(errorResult({ status: 500, json }).isError).toBe(true);
    }
  });

  it("gives a code to this server's own refusals", () => {
    expect(errorOf(refuse("Non."))).toMatchObject({ code: "INVALID_ARGUMENTS", retryable: false });
    expect(errorOf(refuse("Panne.", UNREACHABLE))).toMatchObject({ code: "UNREACHABLE", status: 0, retryable: true });
  });
});

describe("the API's field names become the tool's arguments", () => {
  it("drops _cents only where the schema counts in cents, nested or in a list", () => {
    const name = eurosFieldName({
      properties: {
        rent_cents: { type: "integer" },
        label_cents: { type: "string" },
        lines: { type: "array", items: { properties: { amount_cents: { type: "integer" } } } },
      },
    });
    expect(["rent_cents", "label_cents", "lines[2].amount_cents", "unknown_cents"].map(name)).toEqual(["rent", "label_cents", "lines[2].amount", "unknown_cents"]);
  });

  it("renames in the sentence and keeps the API's name aside", async () => {
    mockApi([{ match: /simulate-by-quarters$/, status: 400, body: { error: { code: "VALIDATION_ERROR", message: "current_rent_cents : trop élevé", fields: [{ field: "current_rent_cents", message: "trop élevé" }] } } }]);
    const out = await toolDefs(env).find((d) => d.name === "simulate_irl_by_quarters")!.handler(irl, {});
    expect(out.content[0].text).toContain("current_rent : trop élevé");
    expect(out.content[0].text).not.toContain("_cents");
    expect(errorOf(out).fields).toEqual([{ field: "current_rent", api_field: "current_rent_cents", message: "trop élevé" }]);
  });

  it("maps the draft back to the lease form, and never guesses", () => {
    expect(draftFieldName("lease.rent_amount")).toBe("rent");
    expect(draftFieldName("rent_amount")).toBe("rent");
    expect(draftFieldName("tenants[1].mobile_phone")).toBe("tenants[1].phone");
    expect(draftFieldName("lessee.email")).toBe("tenants[0].email");
    for (const f of ["email", "postal_code", "lease.irl_reference_value", "schema_version", "constructor", "lessee.constructor"]) expect(draftFieldName(f), f).toBeNull();
    const out = errorResult({ status: 422, json: { error: { code: "X", message: "Non.", field: "email" } } }, { fieldName: draftFieldName });
    expect(errorOf(out).fields).toEqual([{ api_field: "email" }]);
  });

  it("every mapped name exists in the form, for every field of the draft", () => {
    const has = (schema: any, path: string): boolean =>
      path.split(".").every((part) => {
        const name = part.replace(/\[\d+\]$/, "");
        schema = schema?.properties?.[name];
        if (schema && part !== name) schema = schema.items;
        return !!schema;
      });
    const form = z.toJSONSchema(leaseDraftInput, { io: "input" });
    const draft = z.toJSONSchema(T1, { io: "input" });
    const paths: string[] = [];
    const walk = (node: any, prefix: string) => {
      const n = node?.properties ? node : node?.anyOf?.find((x: any) => x.properties) ?? node;
      for (const [k, v] of Object.entries<any>(n?.properties ?? {})) {
        paths.push(prefix + k);
        walk(v, `${prefix}${k}.`);
        if (v.items) walk(v.items, `${prefix}${k}[0].`);
      }
    };
    walk(draft, "");
    const mapped = paths.map((p) => [p, draftFieldName(p)] as const).filter(([, f]) => f);
    expect(mapped.length).toBeGreaterThan(60);
    expect(mapped.filter(([, f]) => !has(form, f!))).toEqual([]);
  });
});

describe("over MCP", () => {
  it("a real client receives the structured error", async () => {
    mockApi([{ match: /rent-control\/check$/, status: 400, body: { error: { code: "VALIDATION_ERROR", message: "Adresse inconnue.", field: "address", rule: "adresse" } } }]);
    const server = new McpServer({ name: "t", version: "0" });
    registerTools(server, env);
    const client = new Client({ name: "c", version: "0" });
    const [a, b] = InMemoryTransport.createLinkedPair();
    await Promise.all([server.connect(a), client.connect(b)]);
    const out = await client.callTool({
      name: "check_rent_control",
      arguments: { address: "12 rue X", postal_code: "75011", room_count: 2, surface_area: 30, construction_period: "avant 1946", is_furnished: false, proposed_rent: 800 },
    });
    expect(out.isError).toBe(true);
    expect(out.structuredContent).toMatchObject({ error: { code: "VALIDATION_ERROR", rule: "adresse", fields: [{ field: "address" }] } });
    await client.close();
  });
});

describe("REST mirror", () => {
  const api = (status: number, headers?: Record<string, string>) =>
    mockApi([{ match: /simulate-by-quarters$/, status, body: { error: { code: "C", message: "M", rule: "R" } }, headers }]);

  it.each([[400, 400], [404, 404], [422, 422], [500, 502], [503, 502]])("API %i -> HTTP %i", async (from, to) => {
    api(from);
    const r = await post("simulate_irl_by_quarters", irl);
    expect(r.status).toBe(to);
    expect(await r.json()).toMatchObject({ ok: false, data: null, error: { code: "C", rule: "R", status: from } });
  });

  it("passes a 429 on with its Retry-After, in seconds or as a date", async () => {
    api(429, { "retry-after": "12" });
    expect((await post("simulate_irl_by_quarters", irl)).headers.get("retry-after")).toBe("12");
    api(429, { "retry-after": new Date(Date.now() + 30_000).toUTCString() });
    const r = await post("simulate_irl_by_quarters", irl);
    expect(r.status).toBe(429);
    expect(Number(r.headers.get("retry-after"))).toBeGreaterThan(25);
    api(429, { "retry-after": "0" });
    expect((await post("simulate_irl_by_quarters", irl)).headers.get("retry-after")).toBeNull();
  });

  it("answers 504 when the API does not", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("network"); }));
    const r = await post("simulate_irl_by_quarters", irl);
    expect(r.status).toBe(504);
    expect(await r.json()).toMatchObject({ error: { code: "UNREACHABLE", status: 0, retryable: true } });
  });

  it("names the invalid arguments of a 400, and leaves a success unchanged", async () => {
    const r = await post("simulate_irl_by_quarters", { ...irl, old_irl_quarter: "T9-2025" });
    expect(r.status).toBe(400);
    expect(((await r.json()) as any).error.fields).toEqual([{ field: "old_irl_quarter", message: expect.any(String) }]);
    mockApi([{ match: /simulate-by-quarters$/, body: { new_rent_cents: 81000 } }]);
    const ok = await post("simulate_irl_by_quarters", irl);
    expect(ok.status).toBe(200);
    expect(Object.keys((await ok.json()) as object)).toEqual(["ok", "message", "data"]);
  });

  it("documents these statuses", () => {
    const paths = buildOpenApi(env).paths as any;
    expect(Object.keys(paths["/api/tools/simulate_irl"].post.responses)).toEqual(["200", "400", "404", "422", "429", "502", "504"]);
  });
});
