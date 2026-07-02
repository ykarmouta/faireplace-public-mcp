/** Non-MCP HTTP routes: discovery documents, draft-resume (/r) and on-demand PDF (/pdf). */
import type { Env } from "./env";
import { OPENAPI } from "./openapi";
import { AI_PLUGIN, LLMS_TXT } from "./manifests";
import { PDF_SLUGS } from "./tools/pdf";

const CORS = { "access-control-allow-origin": "*", "cache-control": "public, max-age=3600" };

/**
 * HTML page that renders a PDF **browser-side** (POSTs to the public endpoint).
 * A same-zone Worker->API proxy is blocked (522) on binary endpoints; the browser
 * fetch passes (CORS allows .faireplace.com). No storage: the PDF is a local blob.
 */
function pdfPage(env: Env, slug: string, p: string): string {
  return (
    `<!doctype html><html lang="fr"><head><meta charset="utf-8">` +
    `<meta name="viewport" content="width=device-width,initial-scale=1">` +
    `<title>FairePlace — document</title>` +
    `<style>html,body{margin:0;height:100%;font-family:system-ui,sans-serif}#m{padding:2rem;color:#333}</style>` +
    `</head><body><div id="m">Génération du document…</div><script>` +
    `(async function(){var API=${JSON.stringify(env.API_BASE)},SLUG=${JSON.stringify(slug)},P=${JSON.stringify(p)};` +
    `function dec(s){s=s.replace(/-/g,'+').replace(/_/g,'/');var b=atob(s);var u=new Uint8Array(b.length);` +
    `for(var i=0;i<b.length;i++)u[i]=b.charCodeAt(i);return JSON.parse(new TextDecoder().decode(u));}` +
    `try{var payload=P?dec(P):{};` +
    `var r=await fetch(API+'/public/tools/'+SLUG,{method:'POST',headers:{'content-type':'application/json',accept:'application/pdf'},body:JSON.stringify(payload)});` +
    `if(!r.ok){var t=await r.text();document.getElementById('m').textContent='Erreur '+r.status+' : '+t;return;}` +
    `var blob=await r.blob();var u=URL.createObjectURL(blob);` +
    `document.body.innerHTML='<embed style="position:fixed;inset:0;width:100%;height:100%;border:0" type="application/pdf" src="'+u+'">';` +
    `}catch(e){document.getElementById('m').textContent='Erreur : '+e.message;}})();` +
    `</script></body></html>`
  );
}

/** Handles all non-MCP routes. Returns null when the request should fall through to the MCP server. */
export function handleRoute(url: URL, env: Env): Response | null {
  const { pathname } = url;

  if (pathname === "/" || pathname === "/health") {
    return new Response("FairePlace public MCP server. Endpoint MCP (Streamable HTTP) : /mcp", {
      status: 200,
      headers: { "content-type": "text/plain; charset=utf-8" },
    });
  }

  // --- Discovery (readable by MCP registries / GPT Actions) ---
  if (pathname === "/openapi.json") {
    return new Response(JSON.stringify(OPENAPI), {
      status: 200,
      headers: { "content-type": "application/json; charset=utf-8", ...CORS },
    });
  }
  if (pathname === "/.well-known/ai-plugin.json") {
    return new Response(JSON.stringify(AI_PLUGIN), {
      status: 200,
      headers: { "content-type": "application/json; charset=utf-8", ...CORS },
    });
  }
  if (pathname === "/llms.txt") {
    return new Response(LLMS_TXT, {
      status: 200,
      headers: { "content-type": "text/plain; charset=utf-8", ...CORS },
    });
  }

  // --- Draft resume (the agent -> signature conversion link) ---
  // Sets the draft_token cookie on .faireplace.com (parent domain, allowed from
  // mcp.faireplace.com) then redirects to sign-up, where DraftIngestionBridge
  // exchanges the draft on login.
  if (pathname === "/r" || pathname === "/reprendre-mon-bail") {
    const token = url.searchParams.get("draft_token") ?? "";
    const email = url.searchParams.get("email");
    const dest = email ? `${env.APP_SIGNUP_URL}?email=${encodeURIComponent(email)}` : env.APP_SIGNUP_URL;
    const headers: Record<string, string> = { Location: dest, "cache-control": "no-store" };
    if (token) {
      headers["Set-Cookie"] =
        `draft_token=${encodeURIComponent(token)}; Domain=.faireplace.com; Path=/; Secure; SameSite=None; Max-Age=1800`;
    }
    return new Response(null, { status: 302, headers });
  }

  // --- On-demand PDF (rendered browser-side) ---
  if (pathname.startsWith("/pdf/")) {
    const slug = decodeURIComponent(pathname.slice("/pdf/".length));
    if (!PDF_SLUGS.has(slug)) return new Response("Document inconnu.", { status: 404 });
    const p = url.searchParams.get("p") ?? "";
    return new Response(pdfPage(env, slug, p), {
      status: 200,
      headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
    });
  }

  return null;
}
