# Fiches des annuaires MCP (état au 18/12/2026)

> Rien ne part tout seul. Chaque envoi se fait depuis ton compte, après relecture.
> Sources : pages des annuaires, API du registre et dépôts GitHub lus le 18/12/2026.

## Où on en est

| Annuaire | État au 18/12 | Action |
|---|---|---|
| Registre officiel | 0.1.0, 0.2.0 et 0.3.0, toutes publiées le 02/07 ; « latest » = 0.3.0. Ni titre ni icône. | Publier la 0.4.2 (section 1) |
| PulseMCP | Fiche créée depuis le registre, affiche la 0.3.0. Soumissions fermées depuis le 03/09. | Rien : suit le registre |
| Glama | Fiche « connector » créée depuis le registre. | Rien : suit le registre |
| Grok Build (ex-Cursor) | Pas de fiche connue. Annuaire communautaire gratuit. | Formulaire (section 2) |
| Cline | Pas de fiche. Aucune contribution extérieure intégrée depuis mars 2026. | Facultatif (section 3) |
| mcp.so | Pas de fiche. Inscription payante uniquement : 69 $ ou 99 $. | À décider (section 4) |
| awesome-mcp-servers | PR #9093 fermée sans fusion le 08/10 (inactivité). Le mainteneur demande une fiche Glama « Server » avec badge de score. | Plus tard |

## Champs communs (en anglais)

| Champ | Valeur |
|---|---|
| Nom | `FairePlace: French rental tools` |
| Identifiant du registre | `com.faireplace/public-tools` |
| URL MCP (Streamable HTTP) | `https://mcp.faireplace.com/mcp` |
| Authentification | aucune |
| Description courte (97 car.) | `French rental tools: draft a lease to e-sign on FairePlace, rent control, IRL, deposit, receipts.` |
| Dépôt | `https://github.com/ykarmouta/faireplace-public-mcp` |
| Site | `https://faireplace.com` |
| Logo | `https://faireplace.com/favicon-512.png` (PNG 512×512, 18 Ko) |
| Mots-clés | `france, real-estate, rental, lease, rent-control, legal, documents, e-signature` |
| Licence | MIT |

Description longue (679 car.) :

```
Public, no-auth remote MCP server for residential renting in France (location, bail). 24 tools. Draft a lease checked against French rental law (deposit caps, allowed charges, rent control) and hand the landlord a 72-hour link to sign it electronically on FairePlace (advanced eIDAS signature). Check rent control for an address, revise a rent with the INSEE IRL, compute a deposit return or a rental yield, list an address's natural and technological risks, and generate 13 rental documents as PDF links (rent receipt, condition report, notice, lease amendment, unpaid rent letter...). Answers in French, amounts in euros. Nothing is stored except the lease draft, for 72 hours.
```

## 1. Registre officiel

C'est la source de PulseMCP, de Glama et des robots d'annuaires. La clé privée DNS de juillet n'est plus sur le Mac, et le jeton de connexion a expiré le 02/07.

1. Mettre la CLI à jour : `brew upgrade mcp-publisher` (1.7.9 installée, 1.8.37 publiée le 18/12).
2. Créer une nouvelle clé (OpenSSL 3 de Homebrew, déjà installé) :
   ```bash
   cd ~/.config/mcp-publisher
   openssl genpkey -algorithm Ed25519 -out mcp-key.pem && chmod 600 mcp-key.pem
   echo "v=MCPv1; k=ed25519; p=$(openssl pkey -in mcp-key.pem -pubout -outform DER | tail -c 32 | base64)"
   ```
3. Cloudflare, zone `faireplace.com`, DNS : remplacer la valeur du TXT `v=MCPv1; k=ed25519; p=ebpiaU1J…` par la ligne affichée. L'ancienne clé ne sert plus à rien sans sa clé privée.
4. Se connecter, quelques minutes après :
   ```bash
   MCP_PRIVATE_KEY="$(openssl pkey -in ~/.config/mcp-publisher/mcp-key.pem -noout -text | sed -n '/priv:/,/pub:/p' | sed '1d;$d' | tr -d ' :\n')" \
     mcp-publisher login dns --domain faireplace.com
   ```
5. Une fois le worker déployé en 0.4.2 : `mcp-publisher publish` depuis le dépôt.
6. Vérifier : https://registry.modelcontextprotocol.io/v0.1/servers/com.faireplace%2Fpublic-tools/versions/latest

Commandes reprises de la doc du registre (`docs/modelcontextprotocol-io/authentication.mdx`).

## 2. Grok Build (ex-Cursor)

Cursor s'appelle désormais Grok Build. `cursor.directory` redirige vers `grok-build.directory`.

**Annuaire communautaire** (gratuit) : https://grok-build.directory/plugins/new?type=mcp_server

- Connexion : GitHub, Google ou X.
- Mode « Manual » :
  - Logo : `favicon-512.png` (1 Mo au plus)
  - Name : `FairePlace: French rental tools`
  - Description : la description longue
  - Repository URL, Homepage, Keywords : champs communs
  - Component : type « MCP Server », nom `faireplace`, contenu `{ "url": "https://mcp.faireplace.com/mcp" }`
- Ensuite : analyse automatique, publication si elle ne signale rien.

**Marketplace officielle** (cursor.com/marketplace) : plugins open source choisis par l'éditeur, avec un manifeste dans le dépôt. Formulaire illisible sans compte. Plus tard.

**Installation en un clic**, pour la doc ou le README :

```
cursor://anysphere.cursor-deeplink/mcp/install?name=faireplace&config=eyJ1cmwiOiJodHRwczovL21jcC5mYWlyZXBsYWNlLmNvbS9tY3AifQ==
```

## 3. Cline (facultatif)

- Ancien dépôt `cline/mcp-marketplace` : formulaire d'issue, logo 400×400 PNG exigé. Le catalogue n'a rien ajouté depuis le 27/03/2026.
- Nouveau dépôt `cline/marketplace` : une PR par fiche, `registry/mcps/faireplace/entry.json`. 681 PR ouvertes, aucune venue de l'extérieur intégrée.

Fiche prête si on tente le nouveau dépôt (les `install.args` sont à vérifier sur un exemple du dépôt) :

```json
{
  "id": "faireplace",
  "type": "mcp",
  "name": "FairePlace",
  "tagline": "French rental tools: draft a lease to e-sign on FairePlace, rent control, IRL rent revision, deposit, receipts.",
  "description": "Voir la description longue.",
  "tags": ["business", "productivity"],
  "install": { "args": ["faireplace", "--transport", "http", "https://mcp.faireplace.com/mcp"] },
  "author": { "name": "FairePlace", "url": "https://faireplace.com" },
  "homepage": "https://faireplace.com",
  "repo": "https://github.com/ykarmouta/faireplace-public-mcp",
  "license": "MIT",
  "icon": "https://faireplace.com/favicon-512.png"
}
```

## 4. mcp.so

- Formulaire « Remote Server » : https://mcp.so/submit?type=remote-server
- Champs : URL du serveur et nom. Pas de description, de logo ni de catégorie.
- Prix : 69 $ (« Standard Listing ») ou 99 $ (« Launch Boost »), paiement unique. Connexion par e-mail.
- L'ancienne voie gratuite (issues GitHub `chatmcp/mcpso`) ne reçoit plus de réponse.

## Usage constaté le 18/12/2026

- Grafana, 23 derniers jours : plus de 25 000 requêtes POST sur `/mcp`, presque toutes venues de robots d'annuaires et de sondes de disponibilité (SentinelOracle, mcpbeat, HostedMCPBot, Glama, musedirectory…). Aucun client Claude, ChatGPT, Cursor ou VS Code identifié par son user-agent.
- PostHog : aucune visite marquée `utm_source=mcp` depuis juillet. Soit personne n'a ouvert un lien du MCP, soit le marquage se perd à l'arrivée sur le site : à vérifier.
