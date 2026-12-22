/**
 * The same tools over plain HTTP, for clients that speak OpenAPI rather than
 * MCP (ChatGPT GPT Actions): POST /api/tools/<name> with the tool's arguments
 * as the JSON body. The schema, the validation and the handler are the MCP
 * tool's own, so the two can never drift apart.
 */
import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { Env } from "./env";
import type { ToolError, ToolResult } from "./lib/mcp";
import { VERSION, SERVER_TITLE } from "./config";
import { registerTools } from "./tools";

type Handler = (...args: unknown[]) => Promise<ToolResult>;
export interface ToolDef {
  name: string;
  config: { title?: string; description?: string; inputSchema?: z.ZodObject<any>; annotations?: { title?: string; readOnlyHint?: boolean } };
  handler: Handler;
}

let defs: ToolDef[] | null = null;

/** Every tool as registerTools declares it, recorded once per isolate. */
export function toolDefs(env: Env): ToolDef[] {
  if (defs) return defs;
  const found: ToolDef[] = [];
  const recorder = {
    registerTool(name: string, config: Omit<ToolDef["config"], "inputSchema"> & { inputSchema?: unknown }, handler: Handler) {
      // The SDK takes a zod object or a raw shape ({ field: z.string() }): keep one form here.
      const raw = config.inputSchema;
      const inputSchema = raw === undefined ? undefined : raw instanceof z.ZodType ? (raw as z.ZodObject<any>) : z.object(raw as z.ZodRawShape);
      found.push({ name, config: { ...config, inputSchema }, handler });
    },
  };
  registerTools(recorder as unknown as McpServer, env);
  defs = found;
  return found;
}

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "POST, OPTIONS",
  "access-control-allow-headers": "Content-Type",
};

function json(status: number, body: unknown, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...CORS, ...extra },
  });
}

/** The API's own status; a gateway error when the API failed or did not answer. */
function httpStatus(error: ToolError | undefined): number {
  if (!error) return 422;
  if (error.status === 0) return 504;
  return error.status >= 500 ? 502 : error.status;
}

export async function handleRest(request: Request, env: Env, name: string): Promise<Response> {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: { ...CORS, "access-control-max-age": "86400" } });
  if (request.method !== "POST") return json(405, { ok: false, message: "POST attendu." });
  const def = toolDefs(env).find((d) => d.name === name);
  if (!def) return json(404, { ok: false, message: `Outil inconnu : ${name}.` });
  let body: unknown = {};
  try {
    const raw = await request.text();
    body = raw.trim() ? JSON.parse(raw) : {};
  } catch {
    return json(400, { ok: false, message: "Corps JSON illisible." });
  }
  let out: ToolResult;
  if (def.config.inputSchema) {
    const parsed = def.config.inputSchema.safeParse(body);
    if (!parsed.success) {
      const message = `Arguments invalides :\n${z.prettifyError(parsed.error)}`;
      const fields = parsed.error.issues.map((i) => ({ field: z.core.toDotPath(i.path), message: i.message }));
      const error: ToolError = { code: "INVALID_ARGUMENTS", message, status: 400, retryable: false, fields };
      return json(400, { ok: false, message, data: null, error });
    }
    out = await def.handler(parsed.data, {});
  } else {
    out = await def.handler({});
  }
  const message = out.content[0]?.text ?? "";
  if (out.isError) {
    const error = out.structuredContent?.error as ToolError | undefined;
    const wait = error?.retry_after_seconds;
    return json(httpStatus(error), { ok: false, message, data: null, error: error ?? null }, wait ? { "retry-after": String(wait) } : {});
  }
  return json(200, { ok: true, message, data: out.structuredContent ?? null });
}

const RESULT_SCHEMA = {
  type: "object",
  properties: {
    ok: { type: "boolean" },
    message: { type: "string", description: "Résumé en français, à montrer à l'utilisateur (liens compris)." },
    data: { type: ["object", "null"], description: "Les données de l'API FairePlace." },
    error: {
      type: ["object", "null"],
      description: "En cas de refus : de quoi corriger les arguments, ou savoir qu'il faut réessayer.",
      properties: {
        code: { type: "string" },
        message: { type: "string" },
        status: { type: "integer", description: "Statut de l'API, 0 si elle n'a pas répondu." },
        retryable: { type: "boolean", description: "Vrai : réessayer plus tard. Faux : corriger les arguments." },
        retry_after_seconds: { type: "integer" },
        rule: { type: "string", description: "Règle refusée, nom stable." },
        reason: { type: "string" },
        fields: {
          type: "array",
          items: {
            type: "object",
            properties: {
              field: { type: "string", description: "Argument à corriger." },
              api_field: { type: "string", description: "Nom du champ dans l'API, s'il diffère." },
              message: { type: "string" },
            },
          },
        },
        annex_id: { type: "string" },
        details: { type: "object" },
      },
    },
  },
};

function answer(description: string) {
  return { description, content: { "application/json": { schema: RESULT_SCHEMA } } };
}

function shorten(s: string | undefined, max: number): string {
  if (!s) return "";
  if (s.length <= max) return s;
  const cut = s.slice(0, max - 1);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(". "), cut.lastIndexOf(" ")))}…`;
}

/** OpenAPI 3.1 of the REST mirror, for a ChatGPT GPT Action (one domain, one action). */
export function buildOpenApi(env: Env): Record<string, unknown> {
  const paths: Record<string, unknown> = {};
  for (const d of toolDefs(env)) {
    const schema = d.config.inputSchema
      ? (({ $schema, ...rest }) => rest)(z.toJSONSchema(d.config.inputSchema, { io: "input" }) as Record<string, unknown>)
      : { type: "object", properties: {} };
    paths[`/api/tools/${d.name}`] = {
      post: {
        operationId: d.name,
        summary: d.config.title,
        // GPT Actions cut operation descriptions at 300 characters.
        description: shorten(d.config.description, 300),
        "x-openai-isConsequential": !d.config.annotations?.readOnlyHint,
        requestBody: { required: true, content: { "application/json": { schema } } },
        responses: {
          "200": answer("Résultat"),
          "400": answer("Arguments invalides : error.fields dit lesquels"),
          "404": answer("Rien trouvé pour ces arguments"),
          "422": answer("Refus de l'API ou du droit : le message dit quoi corriger"),
          "429": answer("Trop de demandes : réessayer après le délai de Retry-After"),
          "502": answer("L'API FairePlace est en erreur : réessayer plus tard"),
          "504": answer("L'API FairePlace n'a pas répondu : réessayer plus tard"),
        },
      },
    };
  }
  return {
    openapi: "3.1.0",
    info: {
      title: SERVER_TITLE,
      version: VERSION,
      description:
        "Free tools for residential renting in France, the same as the MCP server https://mcp.faireplace.com/mcp: create a lease to e-sign (advanced eIDAS signature), rent control, IRL rent revision, security deposit, rental yield, address risks, and rent documents as PDF links. Amounts in euros. Answers in French.",
    },
    servers: [{ url: env.SELF_BASE }],
    paths,
  };
}
