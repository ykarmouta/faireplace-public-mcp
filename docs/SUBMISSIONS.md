# Pack de soumission — copier-coller

> Ces annuaires exigent une connexion à **ton** compte (web ou GitHub). Je ne peux
> pas soumettre à ta place. Ci-dessous, tout est prêt à coller. Compte ~15 min.
> Le **registre officiel MCP** (déjà publié) alimente déjà une partie de ces annuaires
> automatiquement — certains apparaîtront seuls.

## Champs réutilisables (copier une fois)
| Champ | Valeur |
|---|---|
| Nom | `FairePlace — French Rental Tools` |
| Description (EN) | `French rental tools: create & e-sign a lease, check rent control, IRL, deposit, yield, receipts (France).` |
| Serveur MCP (Streamable HTTP) | `https://mcp.faireplace.com/mcp` |
| OpenAPI | `https://mcp.faireplace.com/openapi.json` |
| Repo | `https://gitlab.com/thinky1/public-mcp` |
| Site | `https://faireplace.com` |
| Auth | `none` (aucune) |
| Catégories / tags | `real-estate, legal, france, rental, documents, e-signature` |
| Logo | `https://faireplace.com/apple-touch-icon.png` |
| Nom canonique registre | `com.faireplace/public-tools` |

## Ordre de priorité (ROI décroissant)

### 1. Smithery — https://smithery.ai
- Se connecter (GitHub) → **Add Server** / **Deploy** → choisir un serveur **remote / hosted**.
- Coller l'URL `https://mcp.faireplace.com/mcp`, transport **Streamable HTTP**, auth **none**.
- Description + tags ci-dessus.

### 2. Glama — https://glama.ai/mcp/servers
- **Add server** (connexion GitHub). Glama indexe aussi depuis le registre officiel :
  cherche d'abord `com.faireplace/public-tools`, sinon soumets l'URL du serveur.

### 3. mcp.so — https://mcp.so/submit
- Formulaire : nom, description, URL serveur, repo, tags. Coller les champs.

### 4. Cursor Directory — https://cursor.directory/mcp
- **Submit MCP** : nom, description, URL, repo.

### 5. Awesome MCP Servers (PR GitHub) — https://github.com/punkpeye/awesome-mcp-servers
- Fork → ajoute cette ligne dans une catégorie pertinente (ex. *Finance / Legal* ou *Other*),
  en respectant l'ordre alpha :
```
- [FairePlace](https://mcp.faireplace.com/mcp) 🌐 - French rental tools: create & e-sign a lease (bail), rent control, IRL, deposit, receipts (France).
```
  (🌐 = service hébergé/remote). Ouvre la PR.

### 6. Cline MCP Marketplace (issue GitHub) — https://github.com/cline/mcp-marketplace
- Ouvre une **issue** au format demandé : nom, `mcp.faireplace.com/mcp`, repo GitLab,
  logo (URL ci-dessus), courte description. Suivre le template du repo.

### 7. PulseMCP — https://www.pulsemcp.com
- Crawl automatique + soumission manuelle possible via leur formulaire.

### 8. mcpservers.org / autres listes communautaires
- Même contenu, via PR/formulaire selon le site.

## Note GitHub
Pour les soumissions par PR (5, 6), réauthentifie d'abord :
```bash
gh auth login -h github.com
```
(Ton token actuel est expiré.) Ensuite tu peux ouvrir les PR/issues — ou me redemander
de les préparer une fois `gh` reconnecté.

## Vérifier la propagation (J+3 à J+7)
- Recherche « faireplace » sur mcp.so / glama.ai / smithery.ai.
- Le registre officiel : https://registry.modelcontextprotocol.io/v0/servers?search=faireplace
