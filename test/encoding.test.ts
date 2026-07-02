import { describe, it, expect } from "vitest";
import { b64urlEncode, b64urlDecode } from "../src/lib/encoding";

describe("base64url encoding", () => {
  it("round-trips a JSON object", () => {
    const obj = { landlord_name: "Jean Dupont", rent: 850, month: "avril 2026" };
    expect(b64urlDecode(b64urlEncode(obj))).toEqual(obj);
  });

  it("round-trips UTF-8 / accents correctly", () => {
    const obj = { city: "Nîmes", note: "Résiliation à l'amiable — €120" };
    expect(b64urlDecode(b64urlEncode(obj))).toEqual(obj);
  });

  it("produces URL-safe output (no +, /, or = padding)", () => {
    const encoded = b64urlEncode({ a: "??>>>>", b: Array(20).fill("ç") });
    expect(encoded).not.toMatch(/[+/=]/);
  });

  it("handles empty and nested payloads", () => {
    expect(b64urlDecode(b64urlEncode({}))).toEqual({});
    const nested = { owner: { email: "a@b.fr" }, items: [1, 2, { x: true }] };
    expect(b64urlDecode(b64urlEncode(nested))).toEqual(nested);
  });
});
