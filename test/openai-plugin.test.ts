import { describe, it, expect } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { VERSION } from "../src/config";
import { TOOL_CATALOG } from "../src/tools";

// The package uploaded to OpenAI's plugin portal (npm run plugin:zip). The limits
// below are the portal's: https://developers.openai.com/plugins/deploy/submission
const DIR = join(__dirname, "..", "openai-plugin");
const plugin = JSON.parse(readFileSync(join(DIR, "plugin.json"), "utf8"));
const mcp = JSON.parse(readFileSync(join(DIR, "mcp.json"), "utf8"));
const openai = plugin.extensions["com.openai"];
const ui = openai.interface;
const toolNames = new Set(TOOL_CATALOG.map((t) => t.name));

describe("OpenAI plugin package", () => {
  it("follows the Agent Plugins manifest and the server's version", () => {
    expect(plugin.$schema).toBe("https://agent-plugins.org/schemas/1.0.0/plugin.schema.json");
    expect(plugin.name).toMatch(/^(?!.*(?:--|\.\.))[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/);
    const allowed = ["$schema", "name", "version", "description", "author", "homepage", "repository", "license", "keywords", "extensions"];
    expect(Object.keys(plugin).filter((k) => !allowed.includes(k))).toEqual([]);
    expect(Object.keys(plugin.author).filter((k) => !["name", "email", "url"].includes(k))).toEqual([]);
    expect(plugin.version).toBe(VERSION);
  });

  it("keeps the listing within the portal's limits", () => {
    expect(ui.displayName.length).toBeLessThanOrEqual(30);
    expect(ui.shortDescription.length).toBeLessThanOrEqual(30);
    expect(ui.longDescription.length).toBeLessThanOrEqual(4000);
    expect(ui.developerName.length).toBeLessThanOrEqual(80);
    for (const key of ["websiteURL", "supportURL", "privacyPolicyURL", "termsOfServiceURL"]) {
      expect(ui[key], key).toMatch(/^https:\/\//);
      expect(ui[key].length, key).toBeLessThanOrEqual(1024);
    }
    expect(ui.defaultPrompt.length).toBeLessThanOrEqual(3);
    expect(new Set(ui.defaultPrompt).size).toBe(ui.defaultPrompt.length);
    for (const p of ui.defaultPrompt) expect(p.length, p).toBeLessThanOrEqual(128);
    for (const key of ["logo", "composerIcon"]) {
      expect(ui[key], key).toMatch(/^\.\//);
      expect(existsSync(join(DIR, ui[key])), key).toBe(true);
    }
    const fr = openai.publication.translations["fr-FR"];
    expect(fr.subtitle.length).toBeLessThanOrEqual(30);
    expect(fr.subtitle).not.toContain("\n");
    expect(fr.description.length).toBeLessThanOrEqual(4000);
  });

  it("does not advertise prices or offers, and keeps the house style", () => {
    // OpenAI's guidelines forbid advertising pricing, free trials or promotions in the listing.
    const texts = [ui.shortDescription, ui.longDescription, ...ui.defaultPrompt, ...Object.values(openai.publication.translations["fr-FR"])] as string[];
    for (const t of texts) {
      expect(t).not.toMatch(/\b(free|gratuit\w*|trial|essai gratuit|discount|promo\w*|prix|price|€\s*\/\s*mois)\b/i);
      expect(t).not.toMatch(/[–—!]/);
    }
  });

  it("has exactly 5 positive and 3 negative review cases, on real tools", () => {
    const { positive, negative } = openai.review.test_cases;
    expect(positive).toHaveLength(5);
    expect(negative).toHaveLength(3);
    for (const c of positive) {
      expect(c.description && c.prompt && c.expected_behavior, c.description).toBeTruthy();
      for (const name of c.tools_triggered.split(/[\s,]+/).filter(Boolean)) expect(toolNames.has(name), name).toBe(true);
    }
    for (const c of negative) expect(c.description && c.prompt, c.description).toBeTruthy();
  });

  it("declares one public server, without sign-in", () => {
    expect(mcp.$schema).toBe("https://agent-plugins.org/schemas/1.0.0/mcp.schema.json");
    const servers = Object.values(mcp.mcpServers) as any[];
    expect(servers).toHaveLength(1);
    expect(servers[0]).toMatchObject({ type: "streamable-http", url: "https://mcp.faireplace.com/mcp" });
    expect(servers[0].extensions["com.openai"].auth).toEqual({ type: "none" });
  });
});
