# Découvrabilité du MCP public FairePlace

> But : faire trouver et invoquer `mcp.faireplace.com` par les agents IA (ChatGPT, Claude, Perplexity, Cursor…). Le serveur est complet ; sans référencement, personne ne l'appelle.

## Assets déjà en ligne (servis par le worker)
- Serveur MCP (Streamable HTTP) : `https://mcp.faireplace.com/mcp`
- OpenAPI (GPT Actions / Custom GPT) : `https://mcp.faireplace.com/openapi.json`
- Manifest plugin : `https://mcp.faireplace.com/.well-known/ai-plugin.json`
- Server card (SEP-2127, extension `io.modelcontextprotocol/server-card`, depuis la v0.4.0 du 14/12/2026) : `https://mcp.faireplace.com/mcp/server-card`, type `application/mcp-server-card+json`, CORS et ETag comme le demande la spécification. Découverte par domaine : `https://faireplace.com/.well-known/ai-catalog.json` et `https://mcp.faireplace.com/.well-known/ai-catalog.json` (`application/ai-catalog+json`). Le `$schema` de la carte pointe vers `static.modelcontextprotocol.io/schemas/v1/server-card.schema.json`, valeur exigée par la spécification même si l'adresse répondait 404 le 14/12/2026 (problème connu, ouvert).
- Index : `https://mcp.faireplace.com/llms.txt`
- Mentionné dans le `llms.txt` de la landing (à déployer côté faireplace-landing).

## 1. Registres MCP (le canal principal)
Soumettre le serveur (nom : `faireplace-public-tools`, URL : `https://mcp.faireplace.com/mcp`, transport : Streamable HTTP, auth : none).

- [x] **Registre officiel MCP** — PUBLIÉ 2026-07-02 (com.faireplace/public-tools v0.1.0) — https://registry.modelcontextprotocol.io — publier via la CLI `mcp-publisher` + un `server.json` (schéma officiel). Le plus important.
- [ ] **Smithery** — n'ingère PAS le registre officiel ; publication = compte + smithery.yaml + build. Fit faible (serveur remote déjà hébergé). Basse priorité.
- [ ] **mcp.so** — https://mcp.so/submit — annuaire le plus fréquenté.
- [x] **Glama** — LISTÉ (auto depuis registre officiel) : connector Healthy, 21 tools introspectés (24 depuis la v0.4.0) — https://glama.ai/mcp/connectors/com.faireplace/public-tools
- [ ] **PulseMCP** — https://www.pulsemcp.com — crawl auto + soumission manuelle.
- [x] **Awesome MCP Servers** — PR ouverte 2026-07-02 : https://github.com/punkpeye/awesome-mcp-servers/pull/9093
- [ ] **Cursor Directory** — https://cursor.directory/mcp — soumission.
- [ ] **Cline MCP Marketplace** — issue/PR sur https://github.com/cline/mcp-marketplace
- [ ] **mcpservers.org** — liste communautaire.

## 2. ChatGPT / GPT Actions (canal grand public)
- [ ] Créer un **Custom GPT** « Assistant Bail & Location France » qui importe l'OpenAPI `https://mcp.faireplace.com/openapi.json` en **Actions** (auth : none). Le publier dans le GPT Store.
- [ ] (Quand ChatGPT active les connecteurs MCP) ajouter `https://mcp.faireplace.com/mcp` comme connecteur.

## 3. Claude
- [ ] Ajouter `https://mcp.faireplace.com/mcp` comme **connecteur MCP custom** (Claude Desktop / claude.ai → Settings → Connectors) pour tester en conditions réelles.

## 4. Optimisation des descriptions (le « SEO pour agents »)
- [ ] Vérifier que chaque `description` de tool contient les mots-clés d'intention (« encadrement des loyers », « réviser un loyer », « créer un bail », « quittance »…) en FR — c'est ce sur quoi l'agent matche.
- [ ] `name_for_model` / `description_for_model` du manifest : orientés intention, pas marketing.

## 5. Mesure (fermer la boucle)
- [ ] Suivre dans PostHog les drafts/visites avec `utm_source=mcp` (chaque CTA et le lien `/r` le portent).
- [ ] Re-auditer la présence LLM à J+30/60 via une requête réelle sur Perplexity (« quel outil pour générer un bail et le signer ? ») — l'API DataForSEO LLM-mentions FR n'est pas fiable, utiliser une requête live.

## Ordre de priorité
1. Registre officiel MCP + mcp.so + Smithery + Glama (couvre l'essentiel du trafic agent).
2. Custom GPT (ChatGPT Store = large audience).
3. Le reste + optimisation descriptions + mesure.
