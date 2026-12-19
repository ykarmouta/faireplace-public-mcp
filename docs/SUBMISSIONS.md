# Fiches des annuaires MCP (état au 19/12/2026)

> Rien ne part tout seul. Chaque envoi se fait depuis ton compte, après relecture.
> Sources : pages des annuaires, API du registre et dépôts GitHub lus le 18/12/2026.

## Où on en est

| Annuaire | État au 18/12 | Action |
|---|---|---|
| Registre officiel | 0.4.2 publiée le 19/12, avec titre et icônes ; c'est la version « latest ». | Fait. Prochaines versions : section 1 |
| PulseMCP | Fiche créée depuis le registre, affiche la 0.3.0. Soumissions fermées depuis le 03/09. | Rien : suit le registre |
| Glama | Fiche « connector » créée depuis le registre. | Rien : suit le registre |
| Grok Build (ex-Cursor) | Fiche publiée le 19/12 : https://grok-build.directory/plugins/faireplace-french-rental-tools | Fait |
| Annuaire des connecteurs Claude | Soumis le 19/12, en cours d'examen. | Attendre l'e-mail d'Anthropic (section 5) |
| ChatGPT (plugins OpenAI) | Paquet prêt le 19/12 (`openai-plugin/`), pas encore envoyé. | Vérification sur platform.openai.com et vidéo de démo (section 6) |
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

C'est la source de PulseMCP, de Glama et des robots d'annuaires. Depuis le 19/12/2026, la clé privée DNS est dans `~/.config/mcp-publisher/mcp-key.pem`, et sa clé publique dans le TXT `v=MCPv1` de `faireplace.com`.

Pour une nouvelle version :

1. Aligner `version` dans `package.json`, `src/config.ts`, `server.json` et `openai-plugin/plugin.json`, puis déployer le worker (`npm run deploy`).
2. Se connecter. La connexion ne dure que 5 minutes :
   ```bash
   mcp-publisher login dns --domain faireplace.com --private-key "$(openssl pkey -in ~/.config/mcp-publisher/mcp-key.pem -noout -text | sed -n '/priv:/,/pub:/p' | sed '1d;$d' | tr -d ' :\n')"
   ```
3. Publier aussitôt, depuis le dépôt : `mcp-publisher publish`.
4. Vérifier : https://registry.modelcontextprotocol.io/v0.1/servers/com.faireplace%2Fpublic-tools/versions/latest

Si la clé est perdue, en créer une autre avec l'OpenSSL 3 de Homebrew, puis remplacer la valeur du TXT `v=MCPv1` dans Cloudflare par la ligne affichée :

```bash
cd ~/.config/mcp-publisher
openssl genpkey -algorithm Ed25519 -out mcp-key.pem && chmod 600 mcp-key.pem
echo "v=MCPv1; k=ed25519; p=$(openssl pkey -in mcp-key.pem -pubout -outform DER | tail -c 32 | base64)"
```

Commandes reprises de la doc du registre (`docs/modelcontextprotocol-io/authentication.mdx`).

## 2. Grok Build (ex-Cursor)

Cursor s'appelle désormais Grok Build. `cursor.directory` redirige vers `grok-build.directory`.

**Annuaire communautaire** (gratuit) : fiche publiée le 19/12/2026, https://grok-build.directory/plugins/faireplace-french-rental-tools (catégorie Finance & Legal). Formulaire : https://grok-build.directory/plugins/new?type=mcp_server

- Connexion : GitHub, Google ou X.
- Mode « Manual » :
  - Logo : `favicon-512.png` (1 Mo au plus)
  - Name : `FairePlace: French rental tools`
  - Description : `Public, no-auth MCP server for renting in France (24 tools). Draft a lease checked against French law and e-sign it on FairePlace, check rent control, revise a rent with the IRL, compute deposits and rental yields, and generate rental documents as PDF.`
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

## 5. Annuaire des connecteurs Claude

Soumis le 19/12/2026 depuis le compte Claude d'Yvan, en cours d'examen. Suivi : https://claude.ai/directory/manage/faireplace. Anthropic écrit au contact principal de la soumission.

- Portail : https://claude.ai/directory/manage, « Nouvelle soumission », puis « Connecteur MCP ». Sept étapes : source, contenu, fiche, essais, données, conformité, envoi.
- Le serveur doit d'abord être ajouté comme connecteur personnalisé dans le compte. Le bouton « Ajouter un connecteur personnalisé » de l'étape 1 le fait.
- Documentation publique exigée : https://aide.faireplace.com/demarrage/utiliser-faireplace-dans-claude/
- Ce que le portail contrôle :
  - `annotations.title` sur chaque outil, sinon une remarque par outil ;
  - aucune description d'outil, ni de paramètre, ne parle d'un autre outil ou ne donne de consigne au modèle (case de conformité). Le test `no description names another tool` le garde ;
  - lecture et écriture déclarées : seul `create_lease_draft` écrit, d'après les annotations.
- Fiche envoyée :
  - nom `FairePlace`, auteur FairePlace, entreprise ThinkyLab SAS ;
  - catégories Legal, Financial Services, Productivity ;
  - support contact@faireplace.com ;
  - API propriétaire, pas de données de santé, pas de contenu sponsorisé. Les remarques signalent les liens vers nos pages en fin de résultat, dont celui des tarifs dans le résultat du bail.
- Résumé (146 car.) : `French residential lettings: rent caps, IRL rent reviews, deposit rules, rental yield, 13 legal documents in PDF and a lease ready to sign online.`
- Pièges :
  - les réponses ne vivent que dans l'onglet du formulaire : le fermer efface tout ;
  - le portail garde la liste d'outils en cache. Après un déploiement, utiliser le connecteur dans une conversation Claude, puis repartir d'un nouveau formulaire.
- Après publication : badge « Vérifié » et changements de la fiche publiée sur demande à directory@anthropic.com.

## 6. ChatGPT (plugins OpenAI)

OpenAI appelle désormais « plugins » les applications de ChatGPT. Un plugin publié entre dans l'annuaire commun à ChatGPT et Codex : on le trouve par son nom ou par un lien direct, et OpenAI seul choisit ceux qu'il met en avant.

- Portail : https://platform.openai.com/plugins, « Upload plugin » avec un fichier ZIP. Le propriétaire de l'organisation peut soumettre.
- Prérequis :
  - organisation vérifiée dans ses réglages sur platform.openai.com, au nom de l'entreprise pour publier sous ThinkyLab SAS ;
  - projet en stockage des données « global » : un projet en stockage UE ne peut pas soumettre de serveur MCP ;
  - quatre adresses : site, support (`/contact/`), confidentialité et conditions générales (`/cguv/`).
- Paquet : dossier `openai-plugin/` (`plugin.json`, `mcp.json`, logo de 512 px). `npm run plugin:zip` produit `dist/faireplace-openai-plugin.zip`. Le test `test/openai-plugin.test.ts` garde les limites du portail (nom et sous-titre de 30 caractères, description de 4 000, trois suggestions de 128, cinq cas positifs et trois négatifs) et l'absence de prix ou d'offre dans la fiche.
- Vérification du domaine : après l'envoi du ZIP, le portail donne un jeton. Le mettre dans `OPENAI_APPS_CHALLENGE` (`wrangler.jsonc`) et déployer : le worker le sert sur https://mcp.faireplace.com/.well-known/openai-apps-challenge.
- Vidéo de démo obligatoire, par un lien accessible aux examinateurs. Sans offre ChatGPT Business ou Enterprise, on ne peut pas ajouter le serveur dans ChatGPT : la filmer dans le Playground d'OpenAI, qui demande du crédit API.
- Règles à surveiller : pas de vente de service numérique dans le plugin, pas de prix mis en avant, des résultats limités à ce qui répond à la demande. Expliquer qu'une fonction est payante, avec un lien vers une page qui présente les tarifs, reste permis.
- Après publication : OpenAI relit le serveur chaque jour. Changer l'adresse du serveur oblige à soumettre un nouveau plugin.

## Usage constaté le 19/12/2026

Le suivi fonctionne, c'est l'usage réel qui manque : sur les 23 derniers jours, aucun humain n'est allé jusqu'au bout.

- Logs Grafana : plus de 25 000 requêtes POST sur `/mcp`, presque toutes venues de robots d'annuaires et de sondes de disponibilité (SentinelOracle, mcpbeat, HostedMCPBot, Glama, musedirectory…). Aucun client Claude, ChatGPT, Cursor ou VS Code.
- Traces Grafana : environ 300 appels à l'API. 37 % viennent de robots qui se nomment (KitScout, rokmcp, BrickBlue…). Presque tout le reste tient en 4 rafales de 10 à 40 sessions en une heure, du 11 au 14/12, avec des clients Python et Node génériques. Les 4 brouillons de bail créés viennent de ces clients.
- Liens de brouillon (`/r`) et documents (`/pdf/`) : 13 et 2 ouvertures, toutes par des robots ou des scripts.
- PostHog : aucune visite marquée `utm_source=mcp` depuis juillet. Le marquage arrive pourtant intact : les 19 pages visées répondent sans redirection, et le site compte les visites même sans consentement aux cookies.
- Le lien de brouillon `/r` transmet désormais `utm_source=mcp&utm_medium=agent` à la page d'inscription. Avant, une inscription venue du MCP apparaissait comme un accès direct dans PostHog. L'appli retire seulement le jeton de l'adresse et garde ces paramètres.

Pour refaire la mesure : Loki (`url_path`, `user_agent_original`), Tempo (appels vers `api.faireplace.com`, user agent de la requête parente) et PostHog (projet 142089).
