# Le Grimoire — Cuisine

Petit site de recettes inspiré de l'ambiance des interfaces de métiers fantasy / WoW Classic. Il fonctionne sans serveur et peut être hébergé sur GitHub Pages.

## Mise en ligne sur GitHub Pages

1. Créez un dépôt GitHub, par exemple `grimoire-cuisine`.
2. Déposez à la racine du dépôt les fichiers `index.html`, `style.css`, `app.js`, `ingredients.json` et `recipes.json`.
3. Dans **Settings → Pages**, choisissez **Deploy from a branch**.
4. Sélectionnez la branche `main` et le dossier `/ (root)`, puis enregistrez.
5. GitHub Pages publiera le site à l'adresse indiquée dans cette section.

## Données, brouillons locaux et publication groupée

- `ingredients.json` et `recipes.json` sont les fichiers de référence du dépôt.
- Au chargement, le site lit la version distante par le Worker et récupère sa révision Git (`revision`).
- Chaque ajout, modification ou suppression est sauvegardé immédiatement dans le `localStorage` du navigateur. Aucune écriture GitHub n'est déclenchée par ces actions.
- L'import d'une recette issue de l'IA passe par un aperçu de validation, puis rejoint uniquement le brouillon local.
- Le bouton **Enregistrer** en haut de la page envoie l'ensemble des deux tableaux au Worker. Le Worker crée les deux blobs, un arbre et **un seul commit Git**, puis déplace la branche `main`.
- La publication utilise la révision Git chargée au départ. Si le dépôt a changé entre-temps, le Worker renvoie un conflit HTTP 409 et conserve les données locales : aucune modification distante n'est écrasée silencieusement.
- **Exporter** produit une sauvegarde JSON locale ; **Importer** remplace le brouillon local après confirmation.

### Configuration Cloudflare

Déployer `worker.js` comme Cloudflare Worker, puis configurer les secrets `GITHUB_TOKEN` (droits de lecture et d'écriture sur le dépôt) et `WRITE_KEY` (clé demandée au moment de publier). Vérifier `OWNER`, `REPO`, `BRANCH` et `ALLOWED_ORIGIN` en tête du fichier. Le Worker doit être redéployé après remplacement de son code.

La clé `WRITE_KEY` est demandée uniquement lors de la publication et n'est jamais stockée dans `localStorage`. Les modifications restent dans le navigateur tant qu'elles ne sont pas publiées ou exportées : utiliser **Exporter** pour en garder une copie portable.

## Personnalisation

Les catégories initiales sont définies dans `DEFAULT_CATEGORIES` dans `app.js`. Les styles sont dans `style.css`.
