/**
 * The API's request schemas (generated from the public OpenAPI) turned into
 * MCP tool inputs. Two adjustments only, both mechanical:
 *  - amounts the API counts in cents (`*_cents`, integers) are offered in
 *    euros under the same name without the suffix, and converted back before
 *    the call: an agent that reads « 850 € » writes 850, not 85000;
 *  - the result goes through zod, which the MCP SDK uses to validate the
 *    arguments and to publish the JSON Schema in tools/list.
 */
import { z } from "zod";
import { API_SCHEMAS } from "../generated/api-schemas";

export type JsonSchema = Record<string, any>;

const CENTS = /_cents$/;

export function apiSchema(slug: string): JsonSchema {
  const s = API_SCHEMAS[slug];
  if (!s) throw new Error(`No API schema for ${slug}: run npm run sync:api`);
  return s;
}

function isInteger(t: unknown): boolean {
  return t === "integer" || (Array.isArray(t) && t.includes("integer"));
}

function isCentsField(name: string, node: JsonSchema | undefined): boolean {
  return CENTS.test(name) && !!node && isInteger(node.type);
}

/** Rewrites what a description says of cents for a field now read in euros. */
export function eurosDescription(d: string): string {
  return d
    .replace(/\s*\(\s*[\d\s  .,]+€\s*=\s*\d+\s*\)/g, "")
    .replace(/(des )?entiers en centimes d'euro/gi, "en euros")
    .replace(/en centimes d'euro( entiers)?/gi, "en euros")
    .replace(/centimes d'euro( entiers)?/gi, "euros")
    .replace(/\bEn centimes\b/g, "En euros")
    .replace(/\ben centimes\b/g, "en euros")
    .replace(/\bcentimes\b/gi, "euros");
}

function eurosField(node: JsonSchema): JsonSchema {
  const out = toEurosSchema(node);
  out.type = Array.isArray(node.type) ? node.type.map((t: string) => (t === "integer" ? "number" : t)) : "number";
  for (const bound of ["minimum", "maximum", "exclusiveMinimum", "exclusiveMaximum"]) {
    if (typeof node[bound] === "number") out[bound] = node[bound] / 100;
  }
  const d = typeof out.description === "string" ? out.description.trim() : "";
  if (!/euro/i.test(d)) out.description = `${d}${d && !/[.!?]$/.test(d) ? "." : ""} En euros.`.trim();
  return out;
}

/** The schema an agent fills: every `*_cents` integer becomes a euro amount. */
export function toEurosSchema(node: JsonSchema): JsonSchema {
  if (!node || typeof node !== "object" || Array.isArray(node)) return node;
  const out: JsonSchema = { ...node };
  if (typeof node.description === "string") out.description = eurosDescription(node.description);
  if (node.properties && typeof node.properties === "object") {
    const props: JsonSchema = {};
    for (const [k, v] of Object.entries<JsonSchema>(node.properties)) {
      if (isCentsField(k, v)) {
        const name = k.replace(CENTS, "");
        if (name in node.properties) throw new Error(`${k}: ${name} already exists`);
        props[name] = eurosField(v);
      } else {
        props[k] = toEurosSchema(v);
      }
    }
    out.properties = props;
    if (Array.isArray(node.required)) {
      out.required = node.required.map((r: string) => (isCentsField(r, node.properties[r]) ? r.replace(CENTS, "") : r));
    }
  }
  if (node.items) out.items = toEurosSchema(node.items);
  for (const key of ["anyOf", "oneOf", "allOf"]) {
    if (Array.isArray(node[key])) out[key] = node[key].map((n: JsonSchema) => toEurosSchema(n));
  }
  return out;
}

/** Arguments in euros -> the API's body in cents, guided by the API's own schema. */
export function eurosToCents(schema: JsonSchema | undefined, value: unknown): unknown {
  if (value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map((v) => eurosToCents(schema?.items, v));
  const props: JsonSchema = schema?.properties ?? {};
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value)) {
    const centsKey = `${k}_cents`;
    if (!(k in props) && isCentsField(centsKey, props[centsKey])) {
      out[centsKey] = typeof v === "number" ? Math.round(v * 100) : v;
    } else {
      out[k] = eurosToCents(props[k], v);
    }
  }
  return out;
}

/**
 * The API's name for a field (`current_rent_cents`, `parties[0].rent_cents`)
 * -> the tool's argument, which drops `_cents` where the schema counts in cents.
 */
export function eurosFieldName(schema: JsonSchema): (apiField: string) => string {
  return (apiField) => {
    let node: JsonSchema | undefined = schema;
    return apiField
      .split(".")
      .map((part) => {
        const [, name, index] = /^([^[]*)(.*)$/.exec(part)!;
        const child: JsonSchema | undefined = node?.properties?.[name];
        node = index ? child?.items : child;
        return isCentsField(name, child) ? name.replace(CENTS, "") + index : part;
      })
      .join(".");
  };
}

/** JSON Schema -> zod object, for `registerTool`'s inputSchema. */
export function zodObject(schema: JsonSchema): z.ZodObject<any> {
  const zs = z.fromJSONSchema(schema as any);
  if (!(zs instanceof z.ZodObject)) throw new Error("Tool input schemas must be objects");
  return zs;
}

/** The tool input for an API endpoint, amounts in euros. */
export function eurosInput(slug: string): z.ZodObject<any> {
  return zodObject(toEurosSchema(apiSchema(slug)));
}

/** The tool input for an API endpoint whose amounts are already in euros. */
export function apiInput(slug: string): z.ZodObject<any> {
  return zodObject(apiSchema(slug));
}
