# Le Grimoire — Cuisine

Petit site de recettes inspiré de l'ambiance des interfaces de métiers fantasy / WoW Classic. Il fonctionne sans serveur et peut être hébergé sur GitHub Pages.

## Mise en ligne sur GitHub Pages

1. Créez un dépôt GitHub, par exemple `grimoire-cuisine`.
2. Déposez à la racine du dépôt les fichiers `index.html`, `style.css`, `app.js`, `ingredients.json` et `recipes.json`.
3. Dans **Settings → Pages**, choisissez **Deploy from a branch**.
4. Sélectionnez la branche `main` et le dossier `/ (root)`, puis enregistrez.
5. GitHub Pages publiera le site à l'adresse indiquée dans cette section.

## Données et sauvegarde

- `ingredients.json` contient le catalogue initial des ingrédients.
- `recipes.json` contient les recettes initiales.
- Au premier chargement, le navigateur lit ces deux fichiers.
- Ensuite, les modifications sont enregistrées dans `localStorage` du navigateur.
- Utilisez **Exporter** pour télécharger une sauvegarde JSON complète.
- Utilisez **Importer** pour restaurer une sauvegarde.

**Publication via Cloudflare Worker :** l'onglet « Analyse recette » permet de coller le JSON produit par ChatGPT ou Claude, puis de publier la recette dans GitHub via le Worker Cloudflare. Le Worker fourni écrit dans un fichier combiné `grimoire.json` contenant les tableaux `ingredients` et `recipes` (il ne modifie pas séparément `ingredients.json` et `recipes.json`). Le site lit ce fichier distant en priorité lorsqu'il est disponible.

Avant utilisation, configurez dans le Worker `OWNER`, `REPO` et `ALLOWED_ORIGIN` avec le propriétaire, le dépôt et l'origine exacte de votre site GitHub Pages. Conservez `GITHUB_TOKEN` et `WRITE_KEY` dans les secrets Cloudflare. La clé `WRITE_KEY` est demandée dans l'onglet au moment de l'importation et n'est pas enregistrée dans le navigateur.

## Personnalisation

Les catégories initiales sont définies dans `DEFAULT_CATEGORIES` dans `app.js`. Les styles sont dans `style.css`.
