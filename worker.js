/**
 * Cloudflare Worker — API sécurisée du Grimoire culinaire.
 * Secrets Cloudflare requis : GITHUB_TOKEN et WRITE_KEY.
 */
const OWNER = "Cskrh13";
const REPO = "Grimoire";
const FILE_PATH = "grimoire.json";
const ALLOWED_ORIGIN = "https://cskrh13.github.io";

function cors() {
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
    headers: { "Content-Type": "application/json; charset=utf-8", ...cors(), "Cache-Control": "no-store" }
  });
}
function encodeBase64Utf8(text) {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}
export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors() });
    if (origin && origin !== ALLOWED_ORIGIN) return json({ error: "Origine non autorisée." }, 403);

    const apiUrl = `https://api.github.com/repos/${OWNER}/${REPO}/contents/${FILE_PATH}`;
    const githubHeaders = {
      "Accept": "application/vnd.github+json",
      "Authorization": `Bearer ${env.GITHUB_TOKEN}`,
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "Le-Grimoire-Culinaire"
    };

    if (request.method === "GET") {
      const response = await fetch(apiUrl, { headers: githubHeaders });
      if (response.status === 404) return json({ error: "Base non initialisée." }, 404);
      if (!response.ok) return json({ error: `GitHub : lecture impossible (${response.status}).` }, 502);
      const file = await response.json();
      const decoded = Uint8Array.from(atob(file.content.replace(/\s/g, "")), c => c.charCodeAt(0));
      return new Response(new TextDecoder().decode(decoded), {
        headers: { "Content-Type": "application/json; charset=utf-8", ...cors(), "Cache-Control": "no-store" }
      });
    }

    if (request.method === "PUT") {
      if (!env.WRITE_KEY || request.headers.get("X-Write-Key") !== env.WRITE_KEY) {
        return json({ error: "Clé d'écriture incorrecte." }, 401);
      }
      let data;
      try { data = await request.json(); }
      catch { return json({ error: "Corps JSON invalide." }, 400); }
      if (!data || !Array.isArray(data.ingredients) || !Array.isArray(data.recipes)) {
        return json({ error: "Le JSON doit contenir les tableaux ingredients et recipes." }, 400);
      }
      const currentResponse = await fetch(apiUrl, { headers: githubHeaders });
      let sha;
      if (currentResponse.ok) sha = (await currentResponse.json()).sha;
      else if (currentResponse.status !== 404) return json({ error: `GitHub : lecture avant écriture impossible (${currentResponse.status}).` }, 502);

      const payload = {
        version: 2,
        updated_at: new Date().toISOString(),
        ingredients: data.ingredients,
        recipes: data.recipes
      };
      const body = {
        message: "Mise à jour du Grimoire culinaire",
        content: encodeBase64Utf8(JSON.stringify(payload, null, 2) + "\n")
      };
      if (sha) body.sha = sha;
      const updateResponse = await fetch(apiUrl, {
        method: "PUT",
        headers: { ...githubHeaders, "Content-Type": "application/json" },
        body: JSON.stringify(body)
      });
      const result = await updateResponse.json();
      if (!updateResponse.ok) return json({ error: result.message || `GitHub : écriture refusée (${updateResponse.status}).` }, 502);
      return json({ ok: true, updated_at: payload.updated_at });
    }
    return json({ error: "Méthode non autorisée." }, 405);
  }
};
