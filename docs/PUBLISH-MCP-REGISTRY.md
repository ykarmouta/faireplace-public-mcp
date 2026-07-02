# Publier au registre officiel MCP

Le fichier `server.json` (racine du repo) est prêt. Publication via la CLI
`mcp-publisher`. Namespace **DNS `com.faireplace`** (tu possèdes le domaine).

> ⚠️ Le schéma et les commandes évoluent. Lance `mcp-publisher init` pour obtenir
> un `server.json` avec le `$schema` **courant** et réconcilie avec le nôtre si besoin.
> Docs officielles : https://github.com/modelcontextprotocol/registry (dossier `docs/`).

## 1. Installer la CLI
```bash
# Homebrew
brew install mcp-publisher
# ou binaire depuis les releases GitHub :
# https://github.com/modelcontextprotocol/registry/releases (mcp-publisher_<os>_<arch>)
```

## 2. Vérifier le server.json
```bash
cd public-mcp
mcp-publisher init          # (optionnel) génère un template au schéma courant, à comparer
# notre server.json : name=com.faireplace/public-tools, remotes=[streamable-http mcp.faireplace.com/mcp]
```

## 3. S'authentifier — namespace DNS `com.faireplace`
Prouve que tu contrôles `faireplace.com` via un enregistrement DNS.

```bash
# Génère une paire de clés Ed25519
openssl genpkey -algorithm ed25519 -out mcp-key.pem
# Récupère la clé publique (format attendu par la CLI) :
mcp-publisher login dns --domain faireplace.com --private-key-file mcp-key.pem
```
La CLI affiche un **enregistrement TXT** à ajouter chez Cloudflare (zone faireplace.com),
du type :
```
Nom :   _mcp-registry.faireplace.com   (ou ce que la CLI indique)
Type :  TXT
Valeur: v=MCPv1; k=ed25519; p=<clé_publique>
```
Ajoute-le dans **Cloudflare → DNS → faireplace.com**, attends la propagation (~1-5 min),
puis relance la commande `login dns` : elle valide et te connecte.

## 4. Publier
```bash
mcp-publisher publish
```
La CLI lit `server.json`, valide le schéma + le namespace, et publie. Le serveur
apparaît ensuite sur https://registry.modelcontextprotocol.io et se propage vers les
annuaires qui consomment le registre (mcp.so, PulseMCP, etc.).

## 5. Mettre à jour plus tard
Incrémente `version` dans `server.json` puis `mcp-publisher publish`.

## Fallback si l'auth DNS coince
Le namespace `io.github.*` (auth GitHub OAuth) est l'alternative, mais le repo est
sur GitLab — reste donc sur l'auth **DNS `com.faireplace`**, qui est le bon canal ici.
