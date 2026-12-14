import { describe, it, expect } from "vitest";
import { cta, buildRepriseLink, buildPdfLink } from "../src/lib/links";

describe("cta", () => {
  it("appends utm attribution with ? when the path has no query", () => {
    expect(cta("https://faireplace.com", "/encadrement-loyers/")).toBe(
      "https://faireplace.com/encadrement-loyers/?utm_source=mcp&utm_medium=agent",
    );
  });

  it("uses & when the path already has a query string", () => {
    expect(cta("https://faireplace.com", "/x?type=meuble")).toContain("/x?type=meuble&utm_source=mcp");
  });
});

describe("buildRepriseLink", () => {
  it("builds the /r conversion link with an encoded token, and no e-mail", () => {
    expect(buildRepriseLink("https://mcp.faireplace.com/r", "abc123")).toBe("https://mcp.faireplace.com/r?draft_token=abc123");
  });

  it("URL-encodes special characters in the token", () => {
    expect(buildRepriseLink("https://x/r", "a b/c")).toBe("https://x/r?draft_token=a%20b%2Fc");
  });
});

describe("buildPdfLink", () => {
  it("puts the payload in the fragment, never in the query string", () => {
    const link = buildPdfLink("https://mcp.faireplace.com", "quittance/generate", "PAYLOAD");
    expect(link).toBe("https://mcp.faireplace.com/pdf/quittance/generate#p=PAYLOAD");
    expect(new URL(link).search).toBe("");
  });

  it("has no fragment when there is no payload", () => {
    expect(buildPdfLink("https://mcp.faireplace.com", "grille-vetuste/generate", "")).toBe(
      "https://mcp.faireplace.com/pdf/grille-vetuste/generate",
    );
  });
});
