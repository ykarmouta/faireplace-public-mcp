# Distribution du MCP FairePlace — playbook (wedge IA, couche 2)

But : rendre le serveur MCP **découvrable et invocable** par les agents IA (ChatGPT, Claude, Perplexity, Cursor…). C'est le canal où l'autorité de domaine ne protège pas les concurrents : personne d'autre en location FR n'a de serveur MCP public.

## Mise à jour du 14/12/2026 (v0.4.0)
- 24 outils (ajouts : `list_rent_control_territories`, `get_latest_irl`, `get_irl_history`), schémas générés depuis l'OpenAPI de l'API (`npm run check:api` en CI), montants en euros, annotations et `structuredContent` partout.
- Corrigés : révision IRL, dépôt de garantie, rendement et 8 générateurs de documents (tous en 400 en v0.3.0), et le pont du bail (`create_lease_draft` sans `schema_version`, jeton perdu par `/r`, « 30 minutes » annoncé pour un brouillon de 72 heures).
- Server card (SEP-2127) : `https://mcp.faireplace.com/mcp/server-card` ; catalogue : `/.well-known/ai-catalog.json` (ici et sur faireplace.com).
- `/openapi.json` décrit désormais les 24 outils en HTTP simple (`POST /api/tools/<outil>`, même domaine), prêt pour un GPT.
- Registre officiel : `server.json` en 0.4.0, republication à faire avec la clé du domaine (voir `PUBLISH-MCP-REGISTRY.md`).

## État vérifié (2026-07-05)
- ✅ Serveur **live** : `https://mcp.faireplace.com/mcp` (Streamable HTTP, auth: none, v0.3.0, handshake OK)
- ✅ **21 outils** exposés (checkers + 13 générateurs de docs + `create_lease_draft`)
- ✅ **OpenAPI live** : `https://mcp.faireplace.com/openapi.json` (HTTP 200) → prêt pour ChatGPT Actions
- ✅ `server.json` au format registre officiel (v0.3.0)
- ⚠️ **Registre MCP officiel** : publié mais **périmé** (v0.1.0, desc FR, repo GitLab) vs live v0.3.0. Drift cosmétique (les annuaires se connectent au serveur live), à rafraîchir quand même.
- ❌ **Absent des annuaires à fort trafic** (Smithery, mcp.so) et **pas de GPT ChatGPT** → c'est LE gap.

## Bloc copier-coller (réutilisable pour toutes les soumissions)
```
Name:        FairePlace — French Rental Tools
Namespace:   com.faireplace/public-tools
Endpoint:    https://mcp.faireplace.com/mcp   (Streamable HTTP, auth: none)
OpenAPI:     https://mcp.faireplace.com/openapi.json
Repo:        https://github.com/ykarmouta/faireplace-public-mcp
Website:     https://faireplace.com
License:     MIT

One-liner:
Public, no-auth MCP server exposing FairePlace's free French residential-rental
tools to AI agents: create & e-sign a lease (eIDAS), check rent control
(encadrement), revise rent (IRL), compute deposit & rental yield, address-risk
report, and 13 rental-document generators (quittance, état des lieux, congé…).

Tags: real-estate, legal, france, documents, pdf, e-signature, productivity

Example prompts:
- "Check if 1500 €/month is legal at 75001 Paris for a 45 m² 2-room"
- "Create a furnished lease for a flat in Paris at 850 €"
- "Generate a rent receipt (quittance) for June for my tenant"
```

## P1 — Annuaires à fort trafic (là où les users découvrent) 
Priorité, car c'est le trafic de découverte ChatGPT/Claude/Cursor.

- [ ] **Smithery** (smithery.ai) — le plus gros. Sign in GitHub → `smithery.ai/new` → référencer le remote `https://mcp.faireplace.com/mcp` (ou connecter le repo GitHub public). Renseigner le bloc copier-coller.
- [ ] **mcp.so** — `mcp.so/submit` (formulaire : name, endpoint, github, description). Coller le bloc.
- [ ] **Glama** (glama.ai/mcp/servers) — indexe auto les repos GitHub MCP publics + le registre. Vérifier que `github.com/ykarmouta/faireplace-public-mcp` est **public**, puis « claim/submit » la fiche.
- [ ] **PulseMCP** (pulsemcp.com/submit) — ingère le registre officiel ; soumettre pour accélérer.
- [ ] **Awesome MCP Servers** (github.com/punkpeye/awesome-mcp-servers) — PR ajoutant une ligne sous une catégorie pertinente (ex. « 🏠 Real Estate » ou « 🛠️ Other Tools »).

## P2 — GPT ChatGPT (énorme surface de découverte)
L'OpenAPI est déjà live → un Custom GPT public dans le GPT Store expose tes outils aux users ChatGPT.

- [ ] chatgpt.com → **Explore GPTs → Create → Configure → Actions → Import from URL** : `https://mcp.faireplace.com/openapi.json` (auth: **None**)
- [ ] Nom : **FairePlace — Bail & Outils Location (France)**
- [ ] Description (FR) : « Crée et fais signer un bail (signature avancée eIDAS), vérifie l'encadrement des loyers, révise un loyer à l'IRL, génère quittances, états des lieux et autres documents de location française. Gratuit, sans inscription. »
- [ ] Instructions : assistant pour bailleurs FR ; toujours proposer l'outil adapté ; pour un bail, utiliser `create_lease_draft` et renvoyer le lien de finalisation/signature.
- [ ] **Publier public** (GPT Store) → catégorie Productivity/Lifestyle.
- [ ] Bonus : ajouter aussi le serveur comme **connecteur MCP** natif (ChatGPT → Settings → Connectors → custom → `https://mcp.faireplace.com/mcp`).

## P3 — Rafraîchir le registre officiel (v0.1.0 → v0.3.0)
Cosmétique (le live sert déjà 21 outils) mais aligne desc EN + repo + version, et re-déclenche l'ingestion downstream.

```bash
# depuis le repo public-mcp (server.json = v0.3.0 déjà prêt)
# 1. installer le CLI
brew install mcp-publisher   # ou télécharger la release GitHub modelcontextprotocol/registry
# 2. auth namespace com.faireplace = DNS (TXT sur faireplace.com)
mcp-publisher login dns --domain faireplace.com
#    → ajouter le TXT retourné dans Cloudflare DNS (peut être fait via l'API Cloudflare)
# 3. publier
mcp-publisher publish
```
Note : réconcilier le repo (server.json = GitHub `ykarmouta`, registre v0.1.0 = GitLab `thinky1`). Garder GitHub comme canonique.

## Mesure (KPI du wedge)
Ré-exécuter mensuellement l'audit de citation IA (DataForSEO ChatGPT scraper) sur ~20 requêtes « quel outil / meilleur générateur de X » + tester l'invocation MCP depuis Claude/ChatGPT. Suivre : (a) taux de citation par outil, (b) présence dans les annuaires, (c) appels entrants sur `mcp.faireplace.com` (logs Worker / PostHog `$mcp_*`).
