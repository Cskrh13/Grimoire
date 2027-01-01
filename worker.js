/**
 * Le Grimoire des Saveurs — Cloudflare Worker
 *
 * Secrets Cloudflare obligatoires : GITHUB_TOKEN et WRITE_KEY.
 * Les deux fichiers JSON sont publiés ensemble dans un seul commit Git.
 * La révision attendue empêche d'écraser les modifications d'un autre utilisateur.
 */
const OWNER = "Cskrh13";
const REPO = "Grimoire";
const BRANCH = "main";
const INGREDIENTS_FILE = "ingredients.json";
const RECIPES_FILE = "recipes.json";
const ALLOWED_ORIGIN = "https://cskrh13.github.io";
const API = `https://api.github.com/repos/${OWNER}/${REPO}`;

function corsHeaders() {
  return {
    "Access-Control-Allow-Origin": ALLOWED_ORIGIN,
    "Access-Control-Allow-Methods": "GET, PUT, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, X-Write-Key",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin"
  };
}
function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...corsHeaders() }
  });
}
function githubHeaders(env) {
  if (!env.GITHUB_TOKEN) throw new Error("Le secret GITHUB_TOKEN n'est pas configuré dans Cloudflare.");
  return { "Accept": "application/vnd.github+json", "Authorization": `Bearer ${env.GITHUB_TOKEN}`, "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "Le-Grimoire-des-Saveurs" };
}
async function github(path, headers, options = {}) {
  const response = await fetch(`${API}${path}`, { ...options, headers: { ...headers, ...(options.headers || {}) } });
  const raw = await response.text();
  let body = {}; try { body = raw ? JSON.parse(raw) : {}; } catch { body = { message: raw }; }
  if (!response.ok) {
    const error = new Error(body.message || `GitHub API (${response.status})`);
    error.status = response.status;
    throw error;
  }
  return body;
}
function decodeBase64Utf8(content) {
  const binary = atob(content.replace(/\s/g, ""));
  return new TextDecoder().decode(Uint8Array.from(binary, c => c.charCodeAt(0)));
}
function encodeBase64Utf8(value) {
  const bytes = new TextEncoder().encode(value);
  let binary = ""; for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}
async function readFile(path, headers) {
  const file = await github(`/contents/${path}?ref=${BRANCH}`, headers);
  let data;
  try { data = JSON.parse(decodeBase64Utf8(file.content || "")); }
  catch { throw new Error(`${path} ne contient pas un JSON valide.`); }
  if (!Array.isArray(data)) throw new Error(`${path} doit contenir un tableau JSON.`);
  return data;
}
async function getHead(headers) {
  const ref = await github(`/git/ref/heads/${BRANCH}`, headers);
  return ref.object.sha;
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders() });
    if (origin && origin !== ALLOWED_ORIGIN) return json({ error: "Origine non autorisée." }, 403);
    if (request.method !== "GET" && request.method !== "PUT") return json({ error: "Méthode non autorisée." }, 405);

    let headers;
    try { headers = githubHeaders(env); }
    catch (error) { return json({ error: error.message }, 500); }

    if (request.method === "GET") {
      try {
        const [revision, ingredients, recipes] = await Promise.all([
          getHead(headers), readFile(INGREDIENTS_FILE, headers), readFile(RECIPES_FILE, headers)
        ]);
        return json({ version: 2, revision, ingredients, recipes });
      } catch (error) { return json({ error: error.message || "Lecture de la base impossible." }, 502); }
    }

    if (!env.WRITE_KEY || request.headers.get("X-Write-Key") !== env.WRITE_KEY) return json({ error: "Clé d'écriture incorrecte." }, 401);
    let data;
    try { data = await request.json(); } catch { return json({ error: "Corps JSON invalide." }, 400); }
    if (!data || !Array.isArray(data.ingredients) || !Array.isArray(data.recipes)) {
      return json({ error: "Le JSON doit contenir les tableaux ingredients et recipes." }, 400);
    }
    if (!data.expected_revision) return json({ error: "Révision manquante. Recharge le Grimoire avant de publier." }, 428);

    try {
      const currentHead = await getHead(headers);
      if (currentHead !== data.expected_revision) {
        return json({ error: "Conflit de synchronisation : le dépôt GitHub a changé depuis ton dernier chargement. Tes modifications locales sont conservées. Recharge la version distante et fusionne les changements avant de republier.", conflict: true, current_revision: currentHead }, 409);
      }

      // Préparer deux blobs et un arbre, puis créer un commit unique.
      const parentCommit = await github(`/git/commits/${currentHead}`, headers);
      const [ingredientBlob, recipeBlob] = await Promise.all([
        github(`/git/blobs`, headers, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ content: JSON.stringify(data.ingredients, null, 2) + "\n", encoding: "utf-8" }) }),
        github(`/git/blobs`, headers, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ content: JSON.stringify(data.recipes, null, 2) + "\n", encoding: "utf-8" }) })
      ]);
      const tree = await github(`/git/trees`, headers, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ base_tree: parentCommit.tree.sha, tree: [
          { path: INGREDIENTS_FILE, mode: "100644", type: "blob", sha: ingredientBlob.sha },
          { path: RECIPES_FILE, mode: "100644", type: "blob", sha: recipeBlob.sha }
        ] })
      });
      const commit = await github(`/git/commits`, headers, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: `Mise à jour du Grimoire (${data.recipes.length} recettes)`, tree: tree.sha, parents: [currentHead] })
      });

      // Une mise à jour non forcée refuse un déplacement non-fast-forward concurrent.
      try {
        await github(`/git/refs/heads/${BRANCH}`, headers, {
          method: "PATCH", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ sha: commit.sha, force: false })
        });
      } catch (error) {
        if (error.status === 422 || error.status === 409) {
          const latest = await getHead(headers);
          return json({ error: "Conflit de publication : une autre modification est arrivée pendant l'enregistrement. Tes données locales sont conservées.", conflict: true, current_revision: latest }, 409);
        }
        throw error;
      }
      return json({ ok: true, revision: commit.sha, updated_files: [INGREDIENTS_FILE, RECIPES_FILE], updated_at: new Date().toISOString() });
    } catch (error) {
      return json({ error: error.message || "Écriture GitHub impossible." }, error.status && error.status < 500 ? error.status : 502);
    }
  }
};
