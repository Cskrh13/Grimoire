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

**Important :** GitHub Pages sert des fichiers statiques. Le site ne peut pas écrire directement dans `ingredients.json` ou `recipes.json` sur GitHub. Pour publier les modifications dans le dépôt, exportez la sauvegarde, puis recopiez les tableaux `ingredients` et `recipes` dans les fichiers JSON correspondants avant de faire un commit/push.

## Personnalisation

Les catégories initiales sont définies dans `DEFAULT_CATEGORIES` dans `app.js`. Les styles sont dans `style.css`.
