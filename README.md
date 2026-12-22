# FairePlace public MCP server: French rental tools for AI agents

[![MCP Registry](https://img.shields.io/badge/MCP%20Registry-com.faireplace%2Fpublic--tools-blue)](https://registry.modelcontextprotocol.io/v0/servers?search=faireplace)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](./LICENSE)
[![Transport: Streamable HTTP](https://img.shields.io/badge/transport-Streamable%20HTTP-orange)](https://mcp.faireplace.com/mcp)
[![Auth: none](https://img.shields.io/badge/auth-none-lightgrey)](https://mcp.faireplace.com/mcp)

A **public, no-auth, remote MCP server** that gives AI agents (Claude, ChatGPT, Perplexity, Cursor...) the free **French residential rental** tools of [FairePlace](https://faireplace.com): create a **lease** (bail) checked against French law and hand the landlord a link to **e-sign** it, check **rent control**, revise a rent with the **IRL**, compute a **security deposit** or a **rental yield**, list an **address's risks**, and produce **rental documents** (rent receipt, condition report, notices...) as PDF links.

> **No LLM server-side.** The server is a thin, deterministic layer over FairePlace's public API: the *calling* agent pays for its own inference, FairePlace only runs Rust and Typst. Amounts are in **euros**, answers in **French**.

**Endpoint:** `https://mcp.faireplace.com/mcp` · **Server card:** `https://mcp.faireplace.com/mcp/server-card` · **Registry:** `com.faireplace/public-tools`

---

## Quick start

| Client | How |
|---|---|
| **Claude** (Desktop, claude.ai) | Settings → Connectors → Add custom connector → `https://mcp.faireplace.com/mcp` |
| **Cursor** | Settings → MCP → Add → Streamable HTTP → `https://mcp.faireplace.com/mcp` |
| **Any HTTP client** (no MCP) | `POST https://mcp.faireplace.com/api/tools/<name>`, described in `https://mcp.faireplace.com/openapi.json` (auth: none) |
| **MCP Inspector** | `npx @modelcontextprotocol/inspector@latest` → connect to the URL |

No API key, no account. Ask things like *"Is a 1 500 € rent legal for 40 m² in Paris 11e, 2 rooms, built before 1946?"* or *"Prepare a furnished lease for my studio in Lyon at 650 € a month"*.

## Tools (24)

Every tool has a title, annotations (`readOnlyHint`, `idempotentHint`...) and returns a French summary **plus** `structuredContent` with the API's data. Inputs are the API's own schemas, generated from its OpenAPI (see *Keeping in step with the API*), with amounts in euros instead of cents.

**Lease** (the only tool that writes anything: a draft, kept 72 hours)

| Tool | Purpose |
|---|---|
| `create_lease_draft` | Builds the lease the way faireplace.com's generator does, checks it against the law (`bail-data`: deposit caps, charges allowed per lease type, rent control with base rent and complement, decence, relocation ceiling in tight areas), stores it, and returns a link valid 72 hours. The landlord opens it, creates a free account or signs in, finds the lease ready, and sends it for advanced (eIDAS) electronic signature from the app. |

**Rent and money** (read-only)

| Tool | Purpose |
|---|---|
| `check_rent_control` | Rent-control verdict for an address: reference rents, ceiling, overage |
| `get_reference_rent` | Reference rent (€/m²) of a quarter, or of an address |
| `list_rent_control_territories` | The 7 rent-controlled territories and their postal codes |
| `check_address_risks` | Natural and technological risks of an address (Géorisques) |
| `simulate_irl` / `simulate_irl_by_quarters` | Annual rent revision with the IRL, values given or looked up (metropole, Corse, outre-mer) |
| `get_latest_irl` / `get_irl_history` | INSEE rent reference index, latest value or series |
| `calculate_deposit_restitution` | Deposit cap, restitution deadline, retentions, late penalty |
| `simulate_rental_yield` | Gross, net and net-net yield, per tax regime (micro-BIC, LMNP...) |

**Documents** (read-only): each tool first has the API compile the document (so a refusal comes back at once, in French, saying what to fix), then returns a link whose **fragment** carries the data: the browser asks the API for the PDF, nothing is stored. `generate_quittance`, `generate_etat_des_lieux`, `generate_conge`, `generate_relance_impaye`, `generate_avenant`, `generate_resiliation_amiable`, `generate_inventaire_mobilier`, `generate_cautionnement`, `generate_bordereau_restitution`, and four fixed documents: `generate_notice_information`, `generate_reparations_locatives`, `generate_grille_vetuste`, `generate_charges_recuperables`.

## The lease → signature flow

```
agent → create_lease_draft(...)
      → bail-data: the law's refusals, before anything is stored
      → bail-draft: anonymous draft, 72 hours → draft_token
      → link https://mcp.faireplace.com/r?draft_token=…
landlord opens the link
      → /r: 302 to the app's sign-up page WITH the token in the address
        (plus a SameSite=Lax cookie on .faireplace.com, 72 hours, as a fallback)
      → the app keeps the token, removes it from the address before analytics start,
        and, once signed in, ingests the draft and opens the lease
```

Nothing signable is handed back: the signature stays behind FairePlace's login. Every link to the site carries `utm_source=mcp`.

## Discovery

| Path | What |
|---|---|
| `/mcp` | MCP server, Streamable HTTP |
| `/mcp/server-card` | [MCP Server Card](https://github.com/modelcontextprotocol/ext-server-card) (SEP-2127), `application/mcp-server-card+json`, CORS, ETag |
| `/.well-known/ai-catalog.json` | AI catalog pointing at the card (also on `faireplace.com`) |
| `/openapi.json` | OpenAPI 3.1 of the same tools over plain HTTP (`POST /api/tools/<name>`), for clients without MCP |
| `/llms.txt` | Tool list for agents |
| `/.well-known/ai-plugin.json` | Legacy plugin manifest |
| `/r` | Draft resume link |
| `/pdf/<document>` | Document page (PDF compiled browser-side) |

## Keeping in step with the API

`src/generated/api-schemas.ts` is generated from the API's OpenAPI (`https://faireplace.com/.well-known/openapi.yaml`):

```bash
npm run sync:api    # regenerate after an API change
npm run check:api   # fails when the API has moved (run by the CI)
```

The lease draft mirrors the app's `LeaseDraftV1` contract key for key (`T1` in `src/tools/lease-draft.ts`, strict), and the tests build every lease type against it.

## Development

```bash
npm install
npm run typecheck
npm test
npm run dev            # wrangler dev
npm run inspect        # MCP Inspector
npm run deploy         # wrangler deploy (Cloudflare auth)
```

Layout: `src/tools/` (one module per domain), `src/lib/` (API calls, euro conversion, cache, links), `src/routes.ts` (HTTP routes), `src/server-card.ts`, `src/rest.ts` (HTTP mirror and OpenAPI). Settings in `wrangler.jsonc` (`API_BASE`, `WEB_BASE`, `SELF_BASE`, `DRAFT_REPRISE_URL`, `APP_SIGNUP_URL`).

## License

[MIT](./LICENSE) © 2026 FairePlace (Thinkylab SAS). Not legal advice: an aid for French rental paperwork.
