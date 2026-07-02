# FairePlace — Public MCP Server

Serveur **MCP public (agent-to-agent, gratuit, sans LLM)** qui expose les outils
déterministes `/public/tools/*` de l'API FairePlace comme des outils invocables
par des agents IA externes (ChatGPT, Claude, Perplexity…).

**Principe** : le LLM appelant paie son propre calcul ; FairePlace ne fait qu'un
proxy HTTP vers du code Rust déterministe → **coût marginal ≈ 0**. Chaque outil
ramène l'utilisateur vers `faireplace.com` (acquisition), et `create_lease_draft`
renvoie un lien pour finaliser + **signer** le bail (le tunnel de conversion).

## Outils exposés

| Tool MCP | API | Rôle |
|---|---|---|
| `check_rent_control` | `/public/tools/rent-control/check` | Encadrement des loyers (aimant AEO n°1) |
| `simulate_irl` | `/public/tools/irl/simulate` | Révision de loyer (IRL, valeurs fournies) |
| `simulate_irl_by_quarters` | `/public/tools/irl/simulate-by-quarters` | Révision IRL (valeurs INSEE résolues serveur, autonome) |
| `calculate_deposit_restitution` | `/public/tools/depot-garantie/calculate` | Restitution du dépôt de garantie |
| `simulate_rental_yield` | `/public/tools/rendement-locatif/simulate` | Rendement locatif (investisseurs) |
| `check_address_risks` | `/public/tools/risks/check` | État des risques (Géorisques) |
| `get_reference_rent` | `/public/tools/rent-control/reference-rent` (GET) | Loyer de référence d'un quartier encadré |
| `create_lease_draft` | `/public/tools/bail-draft` | **Héros de conversion** → `draft_token` + lien `/r` (pose cookie → signup) |

**+13 générateurs de PDF** (documents) : `generate_quittance`, `generate_etat_des_lieux`,
`generate_conge`, `generate_cautionnement`, `generate_avenant`, `generate_resiliation_amiable`,
`generate_relance_impaye`, `generate_inventaire_mobilier`, `generate_notice_information`,
`generate_reparations_locatives`, `generate_grille_vetuste`, `generate_charges_recuperables`,
`generate_bordereau_restitution`. **21 tools au total.**

## Endpoints du worker

- `GET /r?draft_token=&email=` → pose le cookie `draft_token` sur `.faireplace.com` puis
  redirige vers `app.faireplace.com/sign-up` (le maillon de conversion agent → signature).
- `GET /pdf/<slug>?p=<payload base64url>` → sert une page HTML qui **génère le PDF côté
  navigateur** (fetch vers l'API, CORS `.faireplace.com`). Un proxy serveur Worker→API
  même-zone est bloqué en 522 sur les endpoints binaires ; le fetch navigateur passe.
  Aucun stockage (le PDF est un blob local).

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
