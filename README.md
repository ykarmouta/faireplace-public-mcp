# FairePlace — Public MCP Server

Serveur **MCP public (agent-to-agent, gratuit, sans LLM)** qui expose les outils
déterministes `/public/tools/*` de l'API FairePlace comme des outils invocables
par des agents IA externes (ChatGPT, Claude, Perplexity…).

**Principe** : le LLM appelant paie son propre calcul ; FairePlace ne fait qu'un
proxy HTTP vers du code Rust déterministe → **coût marginal ≈ 0**. Chaque outil
ramène l'utilisateur vers `faireplace.com` (acquisition), et `create_lease_draft`
renvoie un lien pour finaliser + **signer** le bail (le tunnel de conversion).

## Outils exposés (v1)

| Tool MCP | API | Rôle |
|---|---|---|
| `check_rent_control` | `/public/tools/rent-control/check` | Encadrement des loyers (aimant AEO n°1) |
| `simulate_irl` | `/public/tools/irl/simulate` | Révision de loyer (IRL) |
| `calculate_deposit_restitution` | `/public/tools/depot-garantie/calculate` | Restitution du dépôt de garantie |
| `create_lease_draft` | `/public/tools/bail-draft` | **Héros de conversion** → `draft_token` + deep link signature |

> Roadmap v2 : `check_address_risks`, `simulate_rental_yield`, générateurs PDF
> (quittance, EDL, congé…) renvoyant un lien vers l'outil web.

## Dévelopement

```bash
npm install
npm run typecheck
npm run dev          # wrangler dev (local)
npm run inspect      # MCP Inspector pour tester les tools
```

Endpoint MCP local : `http://localhost:8787/mcp` (Streamable HTTP).

## Déploiement (Cloudflare)

```bash
npx wrangler login   # une fois
npm run deploy
```

Après déploiement, l'endpoint est `https://faireplace-public-mcp.<compte>.workers.dev/mcp`
(ou un domaine custom, ex. `https://mcp.faireplace.com/mcp` via une route Cloudflare).

## Configuration (`wrangler.jsonc` → `vars`)

| Var | Défaut | Rôle |
|---|---|---|
| `API_BASE` | `https://api.faireplace.com/api` | Base de l'API Rust (outils publics) |
| `WEB_BASE` | `https://faireplace.com` | Base des liens d'acquisition |
| `WEB_DRAFT_PATH` | `/creer-un-bail` | **⚠️ À confirmer** : route landing qui échange le `draft_token` |

Les CTA des outils d'info pointent vers `/encadrement-loyers/`, `/revision-loyer/`,
`/depot-de-garantie/` — **à vérifier** que ces routes existent (sinon ajuster).

## Découvrabilité (AEO — à faire après déploiement)

1. Inscrire l'endpoint sur les **registres MCP** (mcp.so, Smithery, registre Anthropic…).
2. Publier un `ai-plugin.json` + une tranche OpenAPI curée (GPT Actions) sur le repo landing.
3. Ajouter l'entrée MCP dans `llms.txt` / `.well-known/` (repo landing).
4. Suivre l'attribution via `utm_source=mcp` dans PostHog.

## Garde-fous

- 100 % **sans LLM** → coût marginal ~0 (l'appelant paie son inférence).
- Rate-limit / Turnstile à ajouter sur la conversion humaine (pas encore en place).
- La **signature** reste derrière l'authentification FairePlace (jamais exposée ici).
