/* Extension de l'onglet Analyse : aperçu modifiable avant publication.
   À charger après app.js. Ne modifie aucune donnée distante avant confirmation. */
(() => {
  let pending = null;
  const $ = (id) => document.getElementById(id);
  const escHtml = (s) => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));

  function ensurePreview() {
    let panel = $("analysisReviewPanel");
    if (panel) return panel;
    panel = document.createElement("section");
    panel.id = "analysisReviewPanel";
    panel.hidden = true;
    panel.style.cssText = "margin-top:18px;padding:16px;border:1px solid #9a743c;border-radius:6px;background:#17100b";
    const keyLabel = document.querySelector('label[for="writeKey"]');
    $("analysisJson").parentNode.insertBefore(panel, keyLabel || $("analysisJson").nextSibling);
    panel.innerHTML = `<div class="analysis-section-title">3. Vérifier et corriger la recette</div><p class="analysis-help">Ces modifications sont provisoires. Rien n'est envoyé à GitHub avant ta confirmation.</p><div id="analysisReviewForms"></div><div class="analysis-actions" style="gap:10px;flex-wrap:wrap;margin-top:14px"><button type="button" class="btn btn-dark" id="cancelAnalysisReview">← Revenir au JSON</button><button type="button" class="btn btn-gold" id="confirmAnalysisReview">✓ Confirmer et enregistrer</button></div>`;
    $("cancelAnalysisReview").onclick = () => { pending = null; panel.hidden = true; $("importAnalysisBtn").hidden = false; $("analysisStatus").textContent = "Aperçu annulé. Le JSON est conservé pour correction."; };
    $("confirmAnalysisReview").onclick = publish;
    return panel;
  }

  function ingredientOptions(selected) {
    return pending.ingredients.map(i => `<option value="${escHtml(i.id)}" ${i.id === selected ? "selected" : ""}>${escHtml(i.name)}</option>`).join("");
  }

  function showPreview(merged) {
    const panel = ensurePreview();
    const newRecipes = merged.recipes.slice(pendingOriginalRecipeCount);
    if (!newRecipes.length) throw new Error("Aucune nouvelle recette à vérifier.");
    $("analysisReviewForms").innerHTML = newRecipes.map((r, index) => `
      <article class="analysis-review-card" data-review-index="${index}" style="padding:14px;margin:12px 0;border:1px solid #604522;border-radius:5px">
        <label class="field full">Nom de la recette<input data-field="name" value="${escHtml(r.name)}" required></label>
        <div class="form-grid">
          <label class="field">Catégorie<select data-field="category">${["Entrées","Plats principaux","Accompagnements","Desserts","Boissons","Autres"].map(c=>`<option ${r.category===c?"selected":""}>${c}</option>`).join("")}</select></label>
          <label class="field">Portions<input data-field="servings" type="number" min="1" value="${escHtml(r.servings)}"></label>
          <label class="field">Préparation (min)<input data-field="preparation_time" type="number" min="0" value="${escHtml(r.preparation_time)}"></label>
          <label class="field">Cuisson (min)<input data-field="cooking_time" type="number" min="0" value="${escHtml(r.cooking_time)}"></label>
          <label class="field full">Description<textarea data-field="description" rows="2">${escHtml(r.description)}</textarea></label>
          <label class="field full">Image (URL facultative)<input data-field="image" value="${escHtml(r.image || "")}"></label>
        </div>
        <div class="section-title">Ingrédients</div>
        <div class="review-ingredients">${r.ingredients.map((ing, n)=>`<div class="review-ingredient" data-ingredient-index="${n}" style="display:grid;grid-template-columns:minmax(150px,2fr) minmax(70px,1fr) minmax(65px,1fr) auto;gap:7px;margin:7px 0"><select data-ing="id" aria-label="Ingrédient">${ingredientOptions(ing.ingredient_id)}</select><input data-ing="quantity" type="number" step="any" placeholder="Quantité" value="${ing.quantity ?? ""}"><input data-ing="unit" placeholder="Unité" value="${escHtml(ing.unit)}"><button type="button" class="btn btn-dark" data-remove-ingredient="${n}" aria-label="Retirer l'ingrédient">×</button></div>`).join("")}</div>
        <div class="section-title">Étapes (une étape par ligne)</div>
        <textarea data-field="steps" rows="6" style="width:100%">${escHtml(r.steps.map(s=>s.description).join("\n"))}</textarea>
      </article>`).join("");
    panel.querySelectorAll("[data-remove-ingredient]").forEach(button => button.onclick = () => button.closest(".review-ingredient").remove());
    panel.hidden = false;
    $("importAnalysisBtn").hidden = true;
    $("analysisStatus").textContent = `${newRecipes.length} recette(s) préparée(s) : vérifie et corrige avant l'enregistrement.`;
    panel.scrollIntoView({behavior:"smooth", block:"start"});
  }

  function collectEdits() {
    const cards = [...$("analysisReviewForms").querySelectorAll(".analysis-review-card")];
    if (!cards.length) throw new Error("Aucune recette dans l'aperçu.");
    const edited = pending.recipes.slice(0, pendingOriginalRecipeCount);
    for (const card of cards) {
      const idx = Number(card.dataset.reviewIndex);
      const original = {...pending.recipes[pendingOriginalRecipeCount + idx]};
      const value = field => card.querySelector(`[data-field="${field}"]`);
      original.name = value("name").value.trim();
      if (!original.name) throw new Error("Le nom de la recette est obligatoire.");
      original.category = value("category").value;
      original.servings = Math.max(1, Number(value("servings").value || 1));
      original.preparation_time = Math.max(0, Number(value("preparation_time").value || 0));
      original.cooking_time = Math.max(0, Number(value("cooking_time").value || 0));
      original.description = value("description").value.trim();
      original.image = value("image").value.trim();
      original.ingredients = [...card.querySelectorAll(".review-ingredient")].map(row => ({
        ingredient_id: row.querySelector('[data-ing="id"]').value,
        quantity: row.querySelector('[data-ing="quantity"]').value === "" ? null : Number(row.querySelector('[data-ing="quantity"]').value),
        unit: row.querySelector('[data-ing="unit"]').value.trim()
      }));
      if (original.ingredients.some(x => !x.ingredient_id || (x.quantity !== null && !Number.isFinite(x.quantity)))) throw new Error("Vérifie les ingrédients et leurs quantités.");
      original.steps = value("steps").value.split("\n").map(s=>s.trim()).filter(Boolean).map(description=>({description}));
      edited.push(original);
    }
    return {ingredients: pending.ingredients, recipes: edited};
  }

  async function prepare() {
    const button = $("importAnalysisBtn");
    try {
      const payload = parseAnalysisPayload($("analysisJson").value);
      $("analysisStatus").textContent = "Préparation de l'aperçu…";
      button.disabled = true;
      let baseI = ingredients, baseR = recipes;
      const response = await fetch(API_URL, {cache:"no-store"});
      if (!response.ok) throw new Error(`Lecture de la base impossible (${response.status}).`);
      const remote = await response.json();
      if (!Array.isArray(remote.ingredients) || !Array.isArray(remote.recipes)) throw new Error("Réponse du Worker invalide.");
      baseI = remote.ingredients; baseR = remote.recipes;
      const merged = mergeAnalysisData(baseI, baseR, payload);
      // Les tableaux locaux sont synchronisés avec la base lue, sans sauvegarde ni publication.
      pending = merged;
      // Les nouvelles recettes sont repérées par rapport à la base distante utilisée.
      pendingBaseRecipeCount = baseR.length;
      pendingBaseIngredients = baseI;
      showPreviewAgainstBase(merged, baseR.length);
    } catch (error) {
      $("analysisStatus").textContent = error.message || "Impossible de préparer l'aperçu.";
      toast(error.message || "Erreur de préparation.");
    } finally { button.disabled = false; }
  }

  let pendingBaseRecipeCount = 0;
  let pendingBaseIngredients = [];
  function showPreviewAgainstBase(merged, baseCount) {
    // Le nombre de recettes déjà présentes sur GitHub peut différer du cache local.
    const localCount = recipes.length;
    pendingOriginalRecipeCount = baseCount;
    showPreview(merged);
  }
  let pendingOriginalRecipeCount = 0;

  async function publish() {
    const key = $("writeKey").value.trim();
    if (!key) { toast("Saisis la clé WRITE_KEY pour enregistrer."); $("writeKey").focus(); return; }
    const button = $("confirmAnalysisReview");
    try {
      const edited = collectEdits();
      button.disabled = true; button.textContent = "Enregistrement…";
      $("analysisStatus").textContent = "Enregistrement confirmé : publication sur GitHub…";
      const response = await fetch(API_URL, {method:"PUT", headers:{"Content-Type":"application/json","X-Write-Key":key}, body:JSON.stringify(edited)});
      let result = {}; try { result = await response.json(); } catch {}
      if (!response.ok) throw new Error(result.error || `Échec de l'enregistrement (${response.status}).`);
      ingredients = edited.ingredients; recipes = edited.recipes;
      selectedRecipeId = recipes[recipes.length - 1]?.id || null;
      saveData(); renderAll(); refreshAnalysisPrompt();
      $("analysisJson").value = ""; $("writeKey").value = "";
      pending = null; $("analysisReviewPanel").hidden = true; $("importAnalysisBtn").hidden = false;
      $("analysisStatus").textContent = "Recette(s) enregistrée(s) avec succès sur GitHub.";
      toast("Recette(s) enregistrée(s) !");
    } catch (error) {
      $("analysisStatus").textContent = error.message || "L'enregistrement a échoué.";
      toast(error.message || "Impossible d'enregistrer.");
    } finally { button.disabled = false; button.textContent = "✓ Confirmer et enregistrer"; }
  }

  // Remplace l'ancien enregistrement direct par une préparation d'aperçu.
  $("importAnalysisBtn").textContent = "✦ Préparer la recette";
  $("importAnalysisBtn").onclick = prepare;
})();
