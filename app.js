const $ = (id) => document.getElementById(id);
const STORAGE_KEY = "grimoire-cuisine-v1";
const PUBLISHED_KEY = "grimoire-cuisine-published-v1";
const API_URL = "https://grimoire-api.cskrh7.workers.dev/";
const DEFAULT_CATEGORIES = ["Toutes les recettes","Entrées","Plats principaux","Accompagnements","Desserts","Boissons","Autres"];
let ingredients = [];
let recipes = [];
let selectedCategory = "Toutes les recettes";
let selectedRecipeId = null;
let favoritesOnly = false;
let cookRecipe = null;
let cookStep = 0;
let toastTimer;
let lastPublishedSnapshot = "";
let isPublishing = false;

async function loadData(){
  // Restaurer d'abord le cache local : il peut contenir des changements non publiés.
  let cached = null;
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) cached = JSON.parse(saved);
    lastPublishedSnapshot = localStorage.getItem(PUBLISHED_KEY) || "";
  } catch (err) { console.warn("Cache local illisible :", err); }

  try{
    const response = await fetch(API_URL, { cache: "no-store" });
    if(response.ok){
      const remote = await response.json();
      if(!Array.isArray(remote.ingredients) || !Array.isArray(remote.recipes)) throw new Error("La base distante ne contient pas les tableaux attendus.");
      const remoteSnapshot = JSON.stringify({ingredients:remote.ingredients,recipes:remote.recipes});
      const cachedValid = cached && Array.isArray(cached.ingredients) && Array.isArray(cached.recipes);
      const hasLocalPending = cachedValid && lastPublishedSnapshot && JSON.stringify({ingredients:cached.ingredients,recipes:cached.recipes}) !== lastPublishedSnapshot;
      if(hasLocalPending){
        ingredients = cached.ingredients; recipes = cached.recipes;
        toast("Modifications locales en attente : elles ont été conservées.");
      } else {
        ingredients = remote.ingredients; recipes = remote.recipes;
        lastPublishedSnapshot = remoteSnapshot;
        localStorage.setItem(PUBLISHED_KEY, remoteSnapshot);
        saveData();
      }
      selectedRecipeId = recipes[0]?.id || null;
      renderAll(); refreshAnalysisPrompt(); updateSaveButton();
      return;
    }
    if(response.status !== 404) throw new Error(`API indisponible (${response.status}).`);
  }catch(err){
    console.warn("Lecture distante impossible, utilisation des données locales :", err);
  }

  if(cached && Array.isArray(cached.ingredients) && Array.isArray(cached.recipes)){
    ingredients = cached.ingredients; recipes = cached.recipes;
  } else {
    try{
      const [i,r]=await Promise.all([fetch("ingredients.json"),fetch("recipes.json")]);
      if(!i.ok||!r.ok) throw new Error("Fichiers de départ introuvables");
      ingredients=await i.json(); recipes=await r.json();
      lastPublishedSnapshot=JSON.stringify({ingredients,recipes});
      localStorage.setItem(PUBLISHED_KEY,lastPublishedSnapshot); saveData();
    }catch(err){
      console.error(err); ingredients=[]; recipes=[];
      toast("Impossible de charger les données. Vérifiez les fichiers JSON.");
    }
  }
  selectedRecipeId = recipes[0]?.id || null;
  renderAll(); refreshAnalysisPrompt(); updateSaveButton();
}
function saveData(){
  localStorage.setItem(STORAGE_KEY,JSON.stringify({version:1,ingredients,recipes},null,2));
  updateSaveButton();
}
function hasUnsavedChanges(){return !lastPublishedSnapshot || JSON.stringify({ingredients,recipes})!==lastPublishedSnapshot;}
function updateSaveButton(){
  const button=$("publishBtn"); if(!button)return;
  const dirty=hasUnsavedChanges();
  button.classList.toggle("btn-gold",dirty);
  button.classList.toggle("btn-ghost",!dirty);
  button.innerHTML=dirty?`⇧ <span>Enregistrer les modifications</span>`:`✓ <span>À jour</span>`;
  button.title=dirty?"Publier les modifications locales sur GitHub":"Aucune modification à publier";
  button.disabled=!dirty||isPublishing;
}
function id(prefix){return prefix+"_"+Date.now().toString(36)+"_"+Math.random().toString(36).slice(2,7);}
function esc(s){return String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
function ingredientById(i){return ingredients.find(x=>x.id===i);}
function iconForRecipe(r){return r.category==="Desserts"?"🍰":r.category==="Boissons"?"🍵":r.category==="Entrées"?"🥗":r.category==="Accompagnements"?"🥔":"🍲";}
function renderAll(){renderCategories();renderRecipes();renderDetail();$("progressCount").textContent=`${recipes.length} recette${recipes.length>1?"s":""}`;$("progressFill").style.width=Math.min(100,recipes.length/30*100)+"%";}
function renderCategories(){
  const counts={};recipes.forEach(r=>counts[r.category]=(counts[r.category]||0)+1);
  $("categoryList").innerHTML=DEFAULT_CATEGORIES.map(c=>`<button class="category-btn ${selectedCategory===c?"active":""}" data-category="${esc(c)}">${c}<span class="cat-count">${c==="Toutes les recettes"?recipes.length:(counts[c]||0)}</span></button>`).join("");
  $("categoryList").querySelectorAll("button").forEach(b=>b.onclick=()=>{selectedCategory=b.dataset.category;renderAll();});
}
function filteredRecipes(){
  const q=$("searchInput").value.trim().toLocaleLowerCase("fr");
  return recipes.filter(r=>{
    const ingText=(r.ingredients||[]).map(x=>ingredientById(x.ingredient_id)?.name||"").join(" ");
    return (selectedCategory==="Toutes les recettes"||r.category===selectedCategory)&&(!favoritesOnly||(r.favorite===true))&&(!q||`${r.name} ${r.description||""} ${ingText}`.toLocaleLowerCase("fr").includes(q));
  });
}
function renderRecipes(){
  const list=filteredRecipes();
  $("listHeading").textContent=favoritesOnly?"Mes favoris":selectedCategory;
  $("recipeCount").textContent=`${list.length} résultat${list.length>1?"s":""}`;
  $("emptyState").hidden=list.length>0;
  $("recipeList").innerHTML=list.map(r=>`<div class="recipe-item ${r.id===selectedRecipeId?"active":""}" data-id="${esc(r.id)}">
    <div class="recipe-thumb">${r.image?`<img src="${esc(r.image)}" alt="">`:iconForRecipe(r)}</div>
    <div><div class="recipe-item-name">${esc(r.name)}</div><div class="recipe-item-meta">${esc(r.category)} · ${Number(r.preparation_time||0)+Number(r.cooking_time||0)} min</div></div>
    <span class="fav">${r.favorite?"★":""}</span></div>`).join("");
  $("recipeList").querySelectorAll(".recipe-item").forEach(el=>el.onclick=()=>{selectedRecipeId=el.dataset.id;renderRecipes();renderDetail();});
}
function renderDetail(){
  const r=recipes.find(x=>x.id===selectedRecipeId);
  if(!r){$("recipeDetail").innerHTML=`<div class="welcome-art">✦</div><h2>Bienvenue au grimoire</h2><p>Sélectionnez une recette dans le répertoire pour découvrir ses composants et ses étapes de préparation.</p>`;return;}
  const scale=Number(r.servings)||1;
  const ing=(r.ingredients||[]).map(x=>{const item=ingredientById(x.ingredient_id);return `<div class="ingredient-detail"><span>${esc(item?.icon||"✦")} &nbsp;${esc(item?.name||"Ingrédient inconnu")}</span><span class="qty">${fmtQty(Number(x.quantity||0))} ${esc(x.unit||"")}</span></div>`;}).join("");
  const steps=(r.steps||[]).map((s,i)=>`<div class="step-detail"><span class="step-number">${i+1}</span><span>${esc(s.description)}</span></div>`).join("");
  $("recipeDetail").innerHTML=`<div class="detail-head"><div class="detail-image">${r.image?`<img src="${esc(r.image)}" alt="${esc(r.name)}">`:iconForRecipe(r)}</div><div><h2 class="detail-title">${esc(r.name)}</h2><div class="detail-category">${esc(r.category)}</div><p class="detail-description">${esc(r.description||"Une recette à savourer.")}</p><div class="detail-actions"><button class="btn btn-gold" id="startCook">▶ Cuisiner</button><button class="btn btn-dark" id="favoriteRecipe">${r.favorite?"★ Retirer des favoris":"☆ Ajouter aux favoris"}</button><button class="btn btn-dark" id="editRecipe">✎ Modifier</button><button class="btn btn-dark" id="deleteRecipe">Supprimer</button></div></div></div>
  <div class="stats"><span>◷ Préparation : <strong>${Number(r.preparation_time||0)} min</strong></span><span>♨ Cuisson : <strong>${Number(r.cooking_time||0)} min</strong></span><span>♙ Portions : <strong>${scale}</strong></span></div>
  <div class="detail-section"><div class="section-title">Composants <span class="muted">Pour ${scale} personne${scale>1?"s":""}</span></div>${ing||'<p class="muted">Aucun composant renseigné.</p>'}</div>
  <div class="detail-section"><div class="section-title">Étapes de préparation</div>${steps||'<p class="muted">Aucune étape renseignée.</p>'}</div>`;
  $("startCook").onclick=()=>startCooking(r.id);
  $("favoriteRecipe").onclick=()=>{r.favorite=!r.favorite;saveData();renderAll();};
  $("editRecipe").onclick=()=>openRecipeForm(r);
  $("deleteRecipe").onclick=()=>{if(confirm(`Supprimer « ${r.name} » ?`)){recipes=recipes.filter(x=>x.id!==r.id);selectedRecipeId=recipes[0]?.id||null;saveData();renderAll();toast("Recette supprimée.");}};
}
function fmtQty(n){return Number.isInteger(n)?String(n):String(Number(n.toFixed(2))).replace(".",",");}
function toast(message){const t=$("toast");t.textContent=message;t.classList.add("show");clearTimeout(toastTimer);toastTimer=setTimeout(()=>t.classList.remove("show"),2600);}
function openRecipeForm(r=null){
  $("recipeForm").reset();$("recipeId").value=r?.id||"";$("recipeDialogTitle").textContent=r?"Modifier la recette":"Ajouter une recette";
  $("recipeName").value=r?.name||"";$("recipeCategory").value=r?.category||"Plats principaux";$("recipeServings").value=r?.servings||4;
  $("prepTime").value=r?.preparation_time??15;$("cookTime").value=r?.cooking_time??30;$("recipeDescription").value=r?.description||"";$("recipeImage").value=r?.image||"";
  $("ingredientRows").innerHTML="";$("stepRows").innerHTML="";
  (r?.ingredients?.length?r.ingredients:[{}]).forEach(addIngredientEditorRow);
  (r?.steps?.length?r.steps:[{description:""}]).forEach(s=>addStepEditorRow(s.description));
  $("recipeDialog").showModal();
}
function addIngredientEditorRow(data={}){
  const row=document.createElement("div");row.className="ingredient-row";
  const opts=ingredients.map(i=>`<option value="${esc(i.id)}" ${data.ingredient_id===i.id?"selected":""}>${esc(i.icon||"✦")} ${esc(i.name)}</option>`).join("");
  row.innerHTML=`<select aria-label="Ingrédient" required><option value="">Choisir…</option>${opts}</select><input aria-label="Quantité" type="number" min="0" step="any" placeholder="Qté" value="${data.quantity??""}" required><input aria-label="Unité" placeholder="Unité" value="${esc(data.unit||"g")}" required><button type="button" class="remove-line" aria-label="Retirer">×</button>`;
  row.querySelector(".remove-line").onclick=()=>row.remove();$("ingredientRows").append(row);
}
function addStepEditorRow(value=""){
  const row=document.createElement("div");row.className="step-row";row.innerHTML=`<span class="step-index">✦</span><input required maxlength="500" placeholder="Décrivez cette étape…" value="${esc(value)}"><button type="button" class="remove-line" aria-label="Retirer">×</button>`;
  row.querySelector(".remove-line").onclick=()=>row.remove();$("stepRows").append(row);
}
$("recipeForm").addEventListener("submit",e=>{
  e.preventDefault();
  const ing=[...$("ingredientRows").querySelectorAll(".ingredient-row")].map(row=>({ingredient_id:row.children[0].value,quantity:Number(row.children[1].value),unit:row.children[2].value.trim()})).filter(x=>x.ingredient_id);
  const steps=[...$("stepRows").querySelectorAll(".step-row input")].map(x=>({description:x.value.trim()})).filter(x=>x.description);
  const existing=recipes.find(r=>r.id===$("recipeId").value);
  const data={id:existing?.id||id("recipe"),name:$("recipeName").value.trim(),category:$("recipeCategory").value,description:$("recipeDescription").value.trim(),image:$("recipeImage").value.trim(),servings:Number($("recipeServings").value),preparation_time:Number($("prepTime").value||0),cooking_time:Number($("cookTime").value||0),ingredients:ing,steps,favorite:existing?.favorite||false};
  if(existing)Object.assign(existing,data);else recipes.push(data);
  selectedRecipeId=data.id;saveData();$("recipeDialog").close();renderAll();toast(existing?"Recette mise à jour.":"Recette ajoutée au grimoire.");
});
function renderIngredientCatalog(){
  $("ingredientCatalog").innerHTML=ingredients.slice().sort((a,b)=>a.name.localeCompare(b.name,"fr")).map(i=>`<div class="catalog-item"><span>${esc(i.icon||"✦")}</span><span class="catalog-name">${esc(i.name)}</span><small>${esc(i.category||"Divers")}</small><button class="catalog-edit" data-id="${esc(i.id)}" title="Modifier">✎</button><button class="catalog-delete" data-id="${esc(i.id)}" title="Supprimer">×</button></div>`).join("")||'<p class="muted">Aucun ingrédient.</p>';
  $("ingredientCatalog").querySelectorAll(".catalog-edit").forEach(b=>b.onclick=()=>{
    const item=ingredients.find(i=>i.id===b.dataset.id);
    if(!item)return;
    const row=b.closest(".catalog-item");
    row.classList.add("editing");
    row.innerHTML=`<input class="edit-icon" aria-label="Icône" maxlength="4" value="${esc(item.icon||"✦")}"><input class="edit-name" aria-label="Nom" maxlength="80" value="${esc(item.name)}"><input class="edit-category" aria-label="Catégorie" maxlength="40" value="${esc(item.category||"Divers")}"><button class="catalog-save" type="button" title="Enregistrer">✓</button><button class="catalog-cancel" type="button" title="Annuler">×</button>`;
    row.querySelector(".catalog-save").onclick=()=>{
      const name=row.querySelector(".edit-name").value.trim();
      if(!name){toast("Le nom de l'ingrédient est obligatoire.");return;}
      const duplicate=ingredients.some(x=>x.id!==item.id&&x.name.toLocaleLowerCase("fr")===name.toLocaleLowerCase("fr"));
      if(duplicate){toast("Un ingrédient porte déjà ce nom.");return;}
      item.name=name;
      item.icon=row.querySelector(".edit-icon").value.trim()||"✦";
      item.category=row.querySelector(".edit-category").value.trim()||"Divers";
      saveData();renderIngredientCatalog();renderAll();toast("Ingrédient modifié.");
    };
    row.querySelector(".catalog-cancel").onclick=renderIngredientCatalog;
    row.querySelector(".edit-name").focus();
  });
  $("ingredientCatalog").querySelectorAll(".catalog-delete").forEach(b=>b.onclick=()=>{const used=recipes.some(r=>(r.ingredients||[]).some(x=>x.ingredient_id===b.dataset.id));if(used){toast("Cet ingrédient est utilisé dans une recette.");return;}if(confirm("Supprimer cet ingrédient ?")){ingredients=ingredients.filter(i=>i.id!==b.dataset.id);saveData();renderIngredientCatalog();toast("Ingrédient supprimé.");}});
}
$("ingredientForm").addEventListener("submit",e=>{e.preventDefault();const name=$("newIngredientName").value.trim();if(!name)return;if(ingredients.some(i=>i.name.toLocaleLowerCase("fr")===name.toLocaleLowerCase("fr"))){toast("Cet ingrédient existe déjà.");return;}ingredients.push({id:id("ingredient"),name,category:"Divers",icon:$("newIngredientIcon").value.trim()||"✦"});saveData();$("newIngredientName").value="";renderIngredientCatalog();toast("Ingrédient ajouté.");});
$("ingredientBtn").onclick=()=>{renderIngredientCatalog();$("ingredientDialog").showModal();};
$("newIngredientInline").onclick=()=>{ $("recipeDialog").close();renderIngredientCatalog();$("ingredientDialog").showModal(); };
$("addIngredientRow").onclick=()=>addIngredientEditorRow();
$("addStepRow").onclick=()=>addStepEditorRow();
$("addRecipeBtn").onclick=()=>openRecipeForm();
$("searchInput").addEventListener("input",renderRecipes);
$("favoritesBtn").onclick=()=>{favoritesOnly=!favoritesOnly;$("favoritesBtn").setAttribute("aria-pressed",String(favoritesOnly));$("favoritesBtn").classList.toggle("btn-gold",favoritesOnly);renderRecipes();};
function startCooking(recipeId){cookRecipe=recipes.find(r=>r.id===recipeId);if(!cookRecipe?.steps?.length){toast("Ajoutez d'abord des étapes à cette recette.");return;}cookStep=0;renderCookStep();$("cookDialog").showModal();}
function renderCookStep(){const total=cookRecipe.steps.length;$("cookTitle").textContent=cookRecipe.name;$("cookStepNumber").textContent=`ÉTAPE ${cookStep+1} / ${total}`;$("cookInstruction").textContent=cookRecipe.steps[cookStep].description;$("cookProgressFill").style.width=((cookStep+1)/total*100)+"%";$("cookPrev").disabled=cookStep===0;$("cookNext").textContent=cookStep===total-1?"Terminer ✓":"Étape suivante →";}
$("cookPrev").onclick=()=>{if(cookStep>0){cookStep--;renderCookStep();}};
$("cookNext").onclick=()=>{if(cookStep<cookRecipe.steps.length-1){cookStep++;renderCookStep();}else{$("cookDialog").close();toast("Bravo, recette terminée !");}};
document.querySelectorAll("[data-close]").forEach(b=>b.onclick=()=>$(b.dataset.close).close());
$("exportBtn").onclick=()=>{const blob=new Blob([JSON.stringify({version:1,ingredients,recipes},null,2)],{type:"application/json"});const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download="grimoire-cuisine-sauvegarde.json";a.click();URL.revokeObjectURL(url);toast("Sauvegarde exportée.");};
$("importBtn").onclick=()=>$("importFile").click();
$("importFile").onchange=async e=>{const file=e.target.files[0];if(!file)return;try{const data=JSON.parse(await file.text());if(!Array.isArray(data.ingredients)||!Array.isArray(data.recipes))throw new Error("Format invalide");if(confirm("Importer cette sauvegarde et remplacer les données actuelles ?")){ingredients=data.ingredients;recipes=data.recipes;selectedRecipeId=recipes[0]?.id||null;saveData();renderAll();toast("Sauvegarde importée.");}}catch(err){toast("Fichier JSON invalide.");}e.target.value="";};

// --- Analyse de recette et publication sécurisée via le Worker Cloudflare ---
function buildAnalysisPrompt(){
  const known = ingredients.map(i=>({id:i.id,name:i.name,category:i.category||"Divers"}));
  return `Tu es un expert en extraction de recettes et en structuration de données JSON.\n\nAnalyse la ou les images de recette que je joins et retourne les données à importer dans mon application « Le Grimoire des Saveurs ».\n\nINGRÉDIENTS DÉJÀ PRÉSENTS DANS L'APPLICATION :\n${JSON.stringify(known,null,2)}\n\nRÈGLES :\n- Réutilise exactement l'identifiant d'un ingrédient existant lorsque son nom correspond.\n- Pour chaque ingrédient absent, ajoute-le dans ingredients_to_add avec un identifiant temporaire unique (new_ingredient_1, new_ingredient_2, etc.), son nom, sa catégorie et une icône emoji.\n- Dans la recette, ingredient_id doit être l'identifiant existant ou l'identifiant temporaire correspondant.\n- N'invente aucune quantité, durée ou information. Mets null lorsqu'une donnée est absente ou illisible.\n- Les temps preparation_time et cooking_time sont exprimés en minutes.\n- Les quantités doivent être numériques lorsque possible et les unités conservées dans unit.\n- Décompose les instructions en étapes ordonnées.\n- Utilise une catégorie parmi Entrées, Plats principaux, Accompagnements, Desserts, Boissons ou Autres.\n- Ne crée qu'une recette par recette visible sur les images.\n\nFORMAT OBLIGATOIRE : retourne UN SEUL objet JSON valide, sans Markdown, sans bloc de code et sans texte avant ou après :\n{\n  "ingredients_to_add": [\n    {"id":"new_ingredient_1","name":"Nom","category":"Légumes","icon":"🥕"}\n  ],\n  "recipe_to_add": [\n    {\n      "name":"Nom de la recette",\n      "category":"Plats principaux",\n      "description":"Description courte",\n      "image":"",\n      "servings":4,\n      "preparation_time":20,\n      "cooking_time":40,\n      "ingredients":[{"ingredient_id":"new_ingredient_1","quantity":200,"unit":"g"}],\n      "steps":[{"description":"Première étape"}]\n    }\n  ]\n}\n\nLes deux propriétés doivent toujours être présentes. Utilise [] lorsqu'il n'y a aucun nouvel ingrédient. N'ajoute pas d'identifiant de recette : l'application le générera automatiquement.`;
}
function refreshAnalysisPrompt(){
  const field=$("analysisPrompt");
  if(field) field.value=buildAnalysisPrompt();
}
function normalizedName(value){return String(value||"").trim().toLocaleLowerCase("fr").normalize("NFD").replace(/[\u0300-\u036f]/g,"");}
function nextStableId(prefix, items){
  const max=items.reduce((n,item)=>{
    const match=String(item.id||"").match(new RegExp(`^${prefix}_(\\d+)$`));
    return match?Math.max(n,Number(match[1])):n;
  },0);
  return `${prefix}_${String(max+1).padStart(3,"0")}`;
}
function parseAnalysisPayload(raw){
  let text=String(raw||"").trim();
  text=text.replace(/^```(?:json)?\s*/i,"").replace(/\s*```$/i,"").trim();
  const data=JSON.parse(text);
  if(!data || typeof data!=="object" || Array.isArray(data)) throw new Error("Le résultat doit être un objet JSON.");
  if(!Array.isArray(data.ingredients_to_add) || !Array.isArray(data.recipe_to_add)) throw new Error("Le JSON doit contenir ingredients_to_add et recipe_to_add sous forme de tableaux.");
  if(!data.recipe_to_add.length) throw new Error("Aucune recette n'a été trouvée dans le JSON.");
  return data;
}
function mergeAnalysisData(baseIngredients, baseRecipes, payload){
  const nextIngredients=baseIngredients.map(x=>({...x}));
  const nextRecipes=baseRecipes.map(x=>({...x}));
  const ingredientIdMap=new Map();
  const byName=new Map(nextIngredients.map(i=>[normalizedName(i.name),i]));

  for(const incoming of payload.ingredients_to_add){
    if(!incoming || !String(incoming.name||"").trim()) throw new Error("Un nouvel ingrédient n'a pas de nom.");
    const key=normalizedName(incoming.name);
    let target=byName.get(key);
    if(!target){
      target={id:nextStableId("ingredient",nextIngredients),name:String(incoming.name).trim(),category:String(incoming.category||"Divers").trim(),icon:String(incoming.icon||"✦").trim()};
      nextIngredients.push(target);byName.set(key,target);
    }
    if(incoming.id) ingredientIdMap.set(String(incoming.id),target.id);
  }

  for(const incoming of payload.recipe_to_add){
    if(!incoming || !String(incoming.name||"").trim()) throw new Error("Une recette n'a pas de nom.");
    if(nextRecipes.some(r=>normalizedName(r.name)===normalizedName(incoming.name))) throw new Error(`La recette « ${incoming.name} » existe déjà.`);
    if(!Array.isArray(incoming.ingredients) || !Array.isArray(incoming.steps)) throw new Error(`La recette « ${incoming.name} » doit contenir les tableaux ingredients et steps.`);
    const mappedIngredients=incoming.ingredients.map(item=>{
      const sourceId=String(item.ingredient_id||"");
      const finalId=ingredientIdMap.get(sourceId)||sourceId;
      if(!nextIngredients.some(i=>i.id===finalId)) throw new Error(`Ingrédient introuvable (${sourceId}) dans « ${incoming.name} ». Ajoute-le dans ingredients_to_add.`);
      const quantity=item.quantity===null||item.quantity===""?null:Number(item.quantity);
      if(quantity!==null&&!Number.isFinite(quantity)) throw new Error(`Quantité invalide dans « ${incoming.name} ».`);
      return {ingredient_id:finalId,quantity,unit:String(item.unit||"").trim()};
    });
    const servings=incoming.servings===null||incoming.servings===""?null:Number(incoming.servings);
    const prep=incoming.preparation_time===null||incoming.preparation_time===""?null:Number(incoming.preparation_time);
    const cook=incoming.cooking_time===null||incoming.cooking_time===""?null:Number(incoming.cooking_time);
    const steps=incoming.steps.map(step=>({description:String(step?.description||"").trim()})).filter(step=>step.description);
    nextRecipes.push({
      id:nextStableId("recipe",nextRecipes),
      name:String(incoming.name).trim(),
      category:String(incoming.category||"Autres").trim(),
      description:String(incoming.description||"").trim(),
      image:String(incoming.image||"").trim(),
      servings:servings!==null&&Number.isFinite(servings)?servings:4,
      preparation_time:prep!==null&&Number.isFinite(prep)?prep:0,
      cooking_time:cook!==null&&Number.isFinite(cook)?cook:0,
      ingredients:mappedIngredients,
      steps
    });
  }
  return {ingredients:nextIngredients,recipes:nextRecipes};
}
async function importAnalysis(){
  const button=$("importAnalysisBtn");
  const key=$("writeKey").value.trim();
  if(!key){toast("Saisissez la WRITE_KEY de votre Worker.");$("writeKey").focus();return;}
  let payload;
  try{payload=parseAnalysisPayload($("analysisJson").value);}catch(err){toast(err.message||"JSON invalide.");return;}
  button.disabled=true;button.textContent="Importation…";$("analysisStatus").textContent="Vérification de la base GitHub…";
  try{
    let baseI=ingredients,baseR=recipes;
    const read=await fetch(API_URL,{cache:"no-store"});
    if(read.ok){
      const remote=await read.json();
      if(!Array.isArray(remote.ingredients)||!Array.isArray(remote.recipes)) throw new Error("La réponse du Worker ne contient pas ingredients et recipes.");
      baseI=remote.ingredients;baseR=remote.recipes;
    }else if(read.status!==404){
      throw new Error(`Lecture de la base distante impossible (${read.status}). Vérifie l'URL et les réglages CORS du Worker.`);
    }
    const merged=mergeAnalysisData(baseI,baseR,payload);
    $("analysisStatus").textContent="Publication sur GitHub en cours…";
    const write=await fetch(API_URL,{method:"PUT",headers:{"Content-Type":"application/json","X-Write-Key":key},body:JSON.stringify(merged)});
    let result={};try{result=await write.json();}catch{}
    if(!write.ok) throw new Error(result.error||`Échec de l'écriture (${write.status}).`);
    ingredients=merged.ingredients;recipes=merged.recipes;selectedRecipeId=recipes[recipes.length-1]?.id||null;
    saveData();renderAll();refreshAnalysisPrompt();
    $("analysisJson").value="";$("writeKey").value="";
    const count=payload.recipe_to_add.length;
    $("analysisStatus").textContent=`Publication réussie : ${count} recette${count>1?"s":""} et ${merged.ingredients.length-baseI.length} nouvel ingrédient ajouté.`;
    toast("Recette(s) importée(s) et publiée(s) sur GitHub !");
  }catch(err){
    console.error(err);
    $("analysisStatus").textContent=err.message||"L'importation a échoué.";
    toast(err.message||"Impossible d'importer la recette.");
  }finally{
    button.disabled=false;button.textContent="✦ Importer la recette";
  }
}
function showLibrary(){
  $("analysisPanel").hidden=true; $("libraryView").hidden=false;
  $("analysisTabBtn").setAttribute("aria-pressed","false");
  $("analysisTabBtn").classList.remove("btn-gold");
}
function showAnalysis(){
  $("analysisPanel").hidden=false; $("libraryView").hidden=true;
  $("analysisTabBtn").setAttribute("aria-pressed","true");
  $("analysisTabBtn").classList.add("btn-gold"); refreshAnalysisPrompt();
}
$("analysisTabBtn").onclick=()=>$("analysisPanel").hidden?showAnalysis():showLibrary();
$("backToLibraryBtn").onclick=showLibrary;
async function publishAllData(){
  if(!hasUnsavedChanges()){toast("Tout est déjà enregistré sur GitHub.");return;}
  const key=$("writeKey").value.trim()||prompt("Saisis la clé d'écriture du Grimoire (WRITE_KEY) :");
  if(!key)return;
  isPublishing=true;updateSaveButton();
  const button=$("publishBtn"); const previous=button.innerHTML; button.textContent="Publication…";
  try{
    const response=await fetch(API_URL,{method:"PUT",headers:{"Content-Type":"application/json","X-Write-Key":key},body:JSON.stringify({ingredients,recipes})});
    let result={};try{result=await response.json();}catch{}
    if(!response.ok)throw new Error(result.error||`Échec de l'enregistrement (${response.status}).`);
    lastPublishedSnapshot=JSON.stringify({ingredients,recipes});
    localStorage.setItem(PUBLISHED_KEY,lastPublishedSnapshot);
    $("writeKey").value=""; updateSaveButton();
    toast("Toutes les modifications ont été publiées sur GitHub.");
  }catch(error){toast(error.message||"Publication impossible. Les données restent dans le stockage local.");}
  finally{isPublishing=false;updateSaveButton();if(button)button.innerHTML=previous;updateSaveButton();}
}
$("publishBtn").onclick=publishAllData;
$("copyPromptBtn").onclick=async()=>{
  try{await navigator.clipboard.writeText($("analysisPrompt").value);toast("Prompt copié.");}
  catch{$("analysisPrompt").select();document.execCommand("copy");toast("Prompt copié.");}
};
$("importAnalysisBtn").onclick=importAnalysis;

loadData();
