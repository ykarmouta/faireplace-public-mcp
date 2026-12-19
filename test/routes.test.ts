import { describe, it, expect } from "vitest";
import { handleRoute } from "../src/routes";
import { serverCard, SERVER_CARD_SCHEMA } from "../src/server-card";
import { VERSION } from "../src/config";
import { env } from "./helpers";

const get = (path: string, init?: RequestInit) => handleRoute(new Request(`https://mcp.faireplace.com${path}`, init), env);

describe("server card", () => {
  it("follows the card schema: name, version, description of 100 characters at most, remote", () => {
    const c = serverCard(env) as any;
    expect(c.$schema).toBe(SERVER_CARD_SCHEMA);
    expect(c.name).toMatch(/^[a-zA-Z0-9.-]+\/[a-zA-Z0-9._-]+$/);
    expect(c.version).toBe(VERSION);
    expect(c.description.length).toBeLessThanOrEqual(100);
    expect(c.title.length).toBeLessThanOrEqual(100);
    expect(c.remotes).toEqual([expect.objectContaining({ type: "streamable-http", url: "https://mcp.faireplace.com/mcp" })]);
    expect(c).not.toHaveProperty("tools");
  });

  it("is served at /mcp/server-card with its media type, CORS, cache and ETag", async () => {
    const r = (await get("/mcp/server-card"))!;
    expect(r.status).toBe(200);
    expect(r.headers.get("content-type")).toBe("application/mcp-server-card+json");
    expect(r.headers.get("access-control-allow-origin")).toBe("*");
    expect(r.headers.get("access-control-allow-methods")).toBe("GET");
    expect(r.headers.get("access-control-allow-headers")).toBe("Content-Type, If-None-Match");
    expect(r.headers.get("access-control-expose-headers")).toBe("ETag");
    expect(r.headers.get("cache-control")).toBe("public, max-age=3600");
    const etag = r.headers.get("etag")!;
    expect(etag).toMatch(/^"[0-9a-f]{32}"$/);
    expect((await r.json()).name).toBe("com.faireplace/public-tools");
    const again = (await get("/mcp/server-card", { headers: { "if-none-match": etag } }))!;
    expect(again.status).toBe(304);
    expect((await get("/mcp/server-card", { method: "OPTIONS" }))!.status).toBe(204);
  });

  it("is listed in the AI catalog", async () => {
    const r = (await get("/.well-known/ai-catalog.json"))!;
    expect(r.headers.get("content-type")).toBe("application/ai-catalog+json");
    expect(await r.json()).toEqual({
      specVersion: "1.0",
      entries: [{ identifier: "urn:air:faireplace.com:mcp:public-tools", type: "application/mcp-server-card+json", url: "https://mcp.faireplace.com/mcp/server-card" }],
    });
  });
});

describe("/r, the draft resume link", () => {
  const TOKEN = "0123456789abcdef0123456789abcdef";
  it("hands the token to the app in the address, tagged for PostHog, with a Lax cookie that lives 72 hours", async () => {
    const r = (await get(`/r?draft_token=${TOKEN}&email=a%40b.fr`))!;
    expect(r.status).toBe(302);
    expect(r.headers.get("location")).toBe(`https://app.faireplace.com/sign-up?draft_token=${TOKEN}&utm_source=mcp&utm_medium=agent`);
    const cookie = r.headers.get("set-cookie")!;
    expect(cookie).toContain(`draft_token=${TOKEN}`);
    expect(cookie).toContain("SameSite=Lax");
    expect(cookie).toContain("Max-Age=259200");
    expect(cookie).toContain("Domain=.faireplace.com");
  });

  it("ignores anything that is not a draft token, and still tags the visit", async () => {
    const r = (await get("/r?draft_token=%3Cscript%3E"))!;
    expect(r.headers.get("location")).toBe("https://app.faireplace.com/sign-up?utm_source=mcp&utm_medium=agent");
    expect(r.headers.get("set-cookie")).toBeNull();
  });
});

describe("/pdf page", () => {
  it("reads the data from the fragment and keeps it off the server", async () => {
    const r = (await get("/pdf/quittance/generate"))!;
    const html = await r.text();
    expect(r.headers.get("content-security-policy")).toContain("connect-src https://api.test");
    expect(html).toContain("location.hash");
    expect(html).toContain('"slug":"quittance/generate"');
    expect(html).toContain("https://faireplace.com/quittance-de-loyer/?utm_source=mcp");
  });

  it("knows only the document slugs", async () => {
    expect((await get("/pdf/admin/generate"))!.status).toBe(404);
  });
});

describe("discovery documents", () => {
  it("llms.txt lists every tool", async () => {
    const t = await (await get("/llms.txt"))!.text();
    expect(t).toContain("create_lease_draft");
    expect(t).toContain("/mcp/server-card");
    expect(t).not.toMatch(/[–—]/);
  });

  it("the plugin manifest points at a logo that exists", async () => {
    const j = (await (await get("/.well-known/ai-plugin.json"))!.json()) as any;
    expect(j.logo_url).toBe("https://faireplace.com/favicon-512.png");
  });
});

describe("OpenAI domain verification", () => {
  it("serves the portal's token as plain text, and nothing until it is set", async () => {
    expect((await get("/.well-known/openai-apps-challenge"))!.status).toBe(404);
    const withToken = { ...env, OPENAI_APPS_CHALLENGE: " abc123 " };
    const r = (await handleRoute(new Request("https://mcp.faireplace.com/.well-known/openai-apps-challenge"), withToken))!;
    expect(r.status).toBe(200);
    expect(r.headers.get("content-type")).toBe("text/plain; charset=utf-8");
    expect(await r.text()).toBe("abc123");
  });
});
