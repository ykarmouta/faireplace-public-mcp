# Découvrabilité du MCP public FairePlace

> But : faire trouver et invoquer `mcp.faireplace.com` par les agents IA (ChatGPT, Claude, Perplexity, Cursor…). Le serveur est complet ; sans référencement, personne ne l'appelle.

## Assets déjà en ligne (servis par le worker)
- Serveur MCP (Streamable HTTP) : `https://mcp.faireplace.com/mcp`
- OpenAPI (les mêmes outils en HTTP simple, pour un client sans MCP) : `https://mcp.faireplace.com/openapi.json`
- Manifest plugin : `https://mcp.faireplace.com/.well-known/ai-plugin.json`
- Server card (SEP-2127, extension `io.modelcontextprotocol/server-card`, depuis la v0.4.0 du 14/12/2026) : `https://mcp.faireplace.com/mcp/server-card`, type `application/mcp-server-card+json`, CORS et ETag comme le demande la spécification. Découverte par domaine : `https://faireplace.com/.well-known/ai-catalog.json` et `https://mcp.faireplace.com/.well-known/ai-catalog.json` (`application/ai-catalog+json`). Le `$schema` de la carte pointe vers `static.modelcontextprotocol.io/schemas/v1/server-card.schema.json`, valeur exigée par la spécification même si l'adresse répondait 404 le 14/12/2026 (problème connu, ouvert).
- Index : `https://mcp.faireplace.com/llms.txt`
- Mentionné dans le `llms.txt` de la landing (à déployer côté faireplace-landing).

## 1. Registres MCP (le canal principal)
Soumettre le serveur (nom : `faireplace-public-tools`, URL : `https://mcp.faireplace.com/mcp`, transport : Streamable HTTP, auth : none).

État vérifié le 19/12/2026. Détail et champs prêts à coller : `docs/SUBMISSIONS.md`.

- [x] **Registre officiel MCP** : 0.4.2 publiée le 19/12/2026 (titre, icônes, description corrigée), version « latest ». Les 0.1.0 à 0.3.0 datent du 02/07/2026. https://registry.modelcontextprotocol.io
- [ ] **Smithery** : n'ingère pas le registre officiel ; publication = compte + smithery.yaml + build. Basse priorité.
- [ ] **mcp.so** : inscription payante uniquement depuis 2026 (69 $ ou 99 $). À décider.
- [x] **Glama** : fiche « connector » créée depuis le registre. https://glama.ai/mcp/connectors/com.faireplace/public-tools
- [x] **PulseMCP** : fiche créée depuis le registre (affiche la 0.3.0) ; soumissions manuelles fermées depuis le 03/09/2026. https://www.pulsemcp.com/servers/faireplace
- [ ] **Awesome MCP Servers** : PR #9093 fermée sans fusion le 08/10/2026 (inactivité). Le mainteneur demande une fiche Glama « Server » avec badge de score.
- [x] **Grok Build Directory** (ex-Cursor Directory) : fiche publiée le 19/12/2026, catégorie Finance & Legal. https://grok-build.directory/plugins/faireplace-french-rental-tools
- [ ] **Cline** : ancien dépôt `cline/mcp-marketplace` inactif depuis mars 2026 ; nouveau dépôt `cline/marketplace` sans contribution extérieure intégrée. Facultatif.
- [ ] **mcpservers.org** : liste communautaire.

## 2. ChatGPT (canal grand public)
- [ ] **Plugin** (annuaire commun à ChatGPT et Codex) : brouillon importé le 20/12/2026, domaine et organisation vérifiés, 24 outils trouvés. Restent la vidéo de démo et l'envoi. Détail : `docs/SUBMISSIONS.md`, section 6.
- Custom GPT : abandonné. OpenAI a retiré les GPT personnalisés le 11/12/2026 (https://help.openai.com/en/articles/20001519-custom-gpt-retirement-and-migration-faq).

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
2. Plugin ChatGPT (large audience).
3. Le reste + optimisation descriptions + mesure.
