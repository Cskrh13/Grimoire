/**
 * Le Grimoire des Saveurs — Cloudflare Worker
 *
 * Secrets Cloudflare obligatoires :
 *   GITHUB_TOKEN : jeton GitHub autorisé à lire et modifier le contenu du dépôt
 *   WRITE_KEY    : clé secrète utilisée par le bouton « Importer »
 *
 * Le Worker conserve les deux fichiers séparés :
 *   ingredients.json
 *   recipes.json
 */

const OWNER = "Cskrh13";
const REPO = "Grimoire";
const BRANCH = "main";
const INGREDIENTS_FILE = "ingredients.json";
const RECIPES_FILE = "recipes.json";
const ALLOWED_ORIGIN = "https://cskrh13.github.io";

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
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...corsHeaders()
    }
  });
}

function githubHeaders(env) {
  if (!env.GITHUB_TOKEN) throw new Error("Le secret GITHUB_TOKEN n'est pas configuré dans Cloudflare.");
  return {
    "Accept": "application/vnd.github+json",
    "Authorization": `Bearer ${env.GITHUB_TOKEN}`,
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "Le-Grimoire-des-Saveurs"
  };
}

function fileUrl(path) {
  return `https://api.github.com/repos/${OWNER}/${REPO}/contents/${path}?ref=${BRANCH}`;
}

function decodeBase64Utf8(content) {
  const binary = atob(content.replace(/\s/g, ""));
  const bytes = Uint8Array.from(binary, char => char.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

function encodeBase64Utf8(value) {
  const bytes = new TextEncoder().encode(value);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

async function readGitHubFile(path, headers) {
  const response = await fetch(fileUrl(path), { headers });
  if (response.status === 404) {
    throw new Error(`Le fichier ${path} est introuvable dans la branche ${BRANCH}.`);
  }
  if (!response.ok) {
    const details = await response.text();
    throw new Error(`GitHub refuse la lecture de ${path} (${response.status}) : ${details}`);
  }
  const file = await response.json();
  let data;
  try {
    data = JSON.parse(decodeBase64Utf8(file.content || ""));
  } catch {
    throw new Error(`Le fichier ${path} ne contient pas un JSON valide.`);
  }
  if (!Array.isArray(data)) {
    throw new Error(`Le fichier ${path} doit contenir un tableau JSON.`);
  }
  return { data, sha: file.sha };
}

async function writeGitHubFile(path, data, sha, headers) {
  const body = {
    message: `Mise à jour de ${path} depuis Le Grimoire des Saveurs`,
    branch: BRANCH,
    content: encodeBase64Utf8(JSON.stringify(data, null, 2) + "\n"),
    sha
  };
  const response = await fetch(fileUrl(path), {
    method: "PUT",
    headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });
  if (!response.ok) {
    const details = await response.text();
    throw new Error(`GitHub refuse la mise à jour de ${path} (${response.status}) : ${details}`);
  }
  return response.json();
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders() });
    }

    if (origin && origin !== ALLOWED_ORIGIN) {
      return json({ error: "Origine non autorisée." }, 403);
    }

    if (request.method !== "GET" && request.method !== "PUT") {
      return json({ error: "Méthode non autorisée." }, 405);
    }

    let headers;
    try {
      headers = githubHeaders(env);
    } catch (error) {
      return json({ error: error.message }, 500);
    }

    if (request.method === "GET") {
      try {
        const [ingredientFile, recipeFile] = await Promise.all([
          readGitHubFile(INGREDIENTS_FILE, headers),
          readGitHubFile(RECIPES_FILE, headers)
        ]);
        return json({
          version: 1,
          ingredients: ingredientFile.data,
          recipes: recipeFile.data
        });
      } catch (error) {
        return json({ error: error.message || "Lecture de la base impossible." }, 502);
      }
    }

    if (!env.WRITE_KEY || request.headers.get("X-Write-Key") !== env.WRITE_KEY) {
      return json({ error: "Clé d'écriture incorrecte." }, 401);
    }

    let data;
    try {
      data = await request.json();
    } catch {
      return json({ error: "Corps JSON invalide." }, 400);
    }

    if (!data || !Array.isArray(data.ingredients) || !Array.isArray(data.recipes)) {
      return json({ error: "Le JSON doit contenir les tableaux ingredients et recipes." }, 400);
    }

    try {
      // Lire les deux SHA avant toute écriture : GitHub les exige pour modifier les fichiers.
      const [ingredientFile, recipeFile] = await Promise.all([
        readGitHubFile(INGREDIENTS_FILE, headers),
        readGitHubFile(RECIPES_FILE, headers)
      ]);

      // Mettre à jour les deux fichiers d'origine, sans créer de grimoire.json.
      await writeGitHubFile(INGREDIENTS_FILE, data.ingredients, ingredientFile.sha, headers);
      await writeGitHubFile(RECIPES_FILE, data.recipes, recipeFile.sha, headers);

      return json({
        ok: true,
        message: "Les deux bases ont été mises à jour.",
        updated_files: [INGREDIENTS_FILE, RECIPES_FILE],
        updated_at: new Date().toISOString()
      });
    } catch (error) {
      return json({ error: error.message || "Écriture GitHub impossible." }, 502);
    }
  }
};
