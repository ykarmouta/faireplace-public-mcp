/** Shared runtime types (Cloudflare Worker bindings + env vars). */
import type { FairePlaceMCP } from "./index";

/** Native Cloudflare rate-limiter binding ("unsafe" ratelimit). */
export interface RateLimit {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}

export interface Env {
  API_BASE: string; // https://api.faireplace.com/api/v1
  WEB_BASE: string; // https://faireplace.com
  SELF_BASE: string; // https://mcp.faireplace.com
  DRAFT_REPRISE_URL: string; // https://mcp.faireplace.com/r
  APP_SIGNUP_URL: string; // https://app.faireplace.com/sign-up
  OPENAI_APPS_CHALLENGE?: string; // domain token from OpenAI's plugin portal, public by design; empty until issued
  MCP_OBJECT: DurableObjectNamespace<FairePlaceMCP>;
  RATE_LIMITER: RateLimit;
}
