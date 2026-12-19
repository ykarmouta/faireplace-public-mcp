/** Non-MCP HTTP routes: discovery documents, REST mirror, draft resume (/r) and PDF page (/pdf). */
import type { Env } from "./env";
import { VERSION } from "./config";
import { aiPlugin, llmsTxt } from "./manifests";
import { serverCard, aiCatalog, serveDiscoveryJson, SERVER_CARD_TYPE, AI_CATALOG_TYPE } from "./server-card";
import { handleRest, buildOpenApi } from "./rest";
import { DOC_SLUGS } from "./tools/documents";
import { cta, MCP_UTM } from "./lib/links";

const PUBLIC = { "access-control-allow-origin": "*", "cache-control": "public, max-age=3600" };

/** Seventy-two hours, the life of a draft on the API (bail_draft_public_handler.rs). */
const DRAFT_TTL_SECONDS = 72 * 3600;

/** `Uuid::new_v4().simple()`: 32 hexadecimal characters. Anything else is not a draft token. */
const DRAFT_TOKEN = /^[0-9a-f]{32}$/i;

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

/**
 * The page behind a document link. It reads the data from the FRAGMENT (never
 * sent to any server), asks the public API for the PDF from the browser, and
 * shows it with a download button. On a refusal it shows the API's French
 * message and the same tool on faireplace.com. Old links (?p=) still work.
 */
function pdfPage(env: Env, slug: string): string {
  const doc = DOC_SLUGS.get(slug)!;
  const fallbackName = `${slug.split("/")[0]}.pdf`;
  const page = cta(env.WEB_BASE, doc.page);
  const data = JSON.stringify({ api: env.API_BASE, slug, name: fallbackName, page }).replace(/</g, "\\u003c");
  return `<!doctype html>
<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow"><meta name="referrer" content="no-referrer">
<title>${escapeHtml(doc.label)} | FairePlace</title>
<style>
html,body{margin:0;height:100%;font-family:system-ui,-apple-system,"Segoe UI",sans-serif;background:#F6F5F2;color:#1d2a24}
header{display:flex;gap:12px;align-items:center;justify-content:space-between;padding:10px 16px;background:#fff;border-bottom:1px solid #e4e1da}
header a.brand{font-weight:700;color:#366352;text-decoration:none}
#t{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:#4d5a54}
a.btn{background:#366352;color:#fff;text-decoration:none;padding:8px 14px;border-radius:8px;font-weight:600;white-space:nowrap}
a.btn[hidden]{display:none}
main{position:absolute;top:57px;left:0;right:0;bottom:0}
iframe{width:100%;height:100%;border:0;background:#fff}
.msg{max-width:640px;margin:48px auto;padding:0 20px;line-height:1.55}
.msg p.err{background:#fff;border:1px solid #e4e1da;border-radius:10px;padding:14px 16px}
.msg a{color:#366352;font-weight:600}
</style></head><body>
<header><a class="brand" href="${escapeHtml(cta(env.WEB_BASE, "/"))}">FairePlace</a><span id="t">${escapeHtml(doc.label)}</span><a id="dl" class="btn" hidden>Télécharger le PDF</a></header>
<main id="m"><div class="msg"><p>Préparation du document…</p></div></main>
<script>
(async function(){
  var C=${data};
  var m=document.getElementById('m'),t=document.getElementById('t'),dl=document.getElementById('dl');
  function fail(text){
    var box=document.createElement('div');box.className='msg';
    var p=document.createElement('p');p.className='err';p.textContent=text;box.appendChild(p);
    var q=document.createElement('p');q.textContent='Le même document se fait aussi sur le site : ';
    var a=document.createElement('a');a.href=C.page;a.textContent='ouvrir l\\u2019outil sur faireplace.com';q.appendChild(a);box.appendChild(q);
    m.replaceChildren(box);
  }
  function dec(s){s=s.replace(/-/g,'+').replace(/_/g,'/');var b=atob(s),u=new Uint8Array(b.length);for(var i=0;i<b.length;i++)u[i]=b.charCodeAt(i);return JSON.parse(new TextDecoder().decode(u));}
  var h=/[#&]p=([^&]+)/.exec(location.hash),raw=h?h[1]:(new URLSearchParams(location.search).get('p')||'');
  var payload={};
  if(raw){try{payload=dec(raw);}catch(e){return fail('Ce lien est incomplet : redemandez le document à votre assistant.');}}
  try{
    var r=await fetch(C.api+'/public/tools/'+C.slug,{method:'POST',headers:{'content-type':'application/json',accept:'application/pdf'},body:JSON.stringify(payload)});
    if(!r.ok){
      var txt=await r.text(),msg=txt;
      try{var j=JSON.parse(txt);msg=(j.error&&j.error.message)||j.message||txt;}catch(_){}
      return fail(r.status===429?'Trop de demandes en peu de temps : réessayez dans une minute.':'Le document n\\u2019a pas pu être créé : '+msg);
    }
    var blob=await r.blob(),u=URL.createObjectURL(blob);
    var cd=r.headers.get('content-disposition')||'',fn=(/filename="?([^";]+)"?/i.exec(cd)||[])[1]||C.name;
    dl.href=u;dl.download=fn;dl.hidden=false;t.textContent=fn;
    var f=document.createElement('iframe');f.title='Document PDF';f.src=u;m.replaceChildren(f);
  }catch(e){fail('Le service n\\u2019a pas répondu. Réessayez dans un instant.');}
})();
</script></body></html>`;
}

/** Handles all non-MCP routes. Returns null when the request should go to the MCP server. */
export async function handleRoute(request: Request, env: Env): Promise<Response | null> {
  const url = new URL(request.url);
  const { pathname } = url;

  if (pathname === "/" || pathname === "/health") {
    return new Response(
      `FairePlace public MCP server ${VERSION}. MCP endpoint (Streamable HTTP): ${env.SELF_BASE}/mcp ; server card: ${env.SELF_BASE}/mcp/server-card ; llms.txt: ${env.SELF_BASE}/llms.txt`,
      { status: 200, headers: { "content-type": "text/plain; charset=utf-8" } },
    );
  }

  // --- Discovery ---
  if (pathname === "/mcp/server-card") return serveDiscoveryJson(request, serverCard(env), SERVER_CARD_TYPE);
  if (pathname === "/.well-known/ai-catalog.json") return serveDiscoveryJson(request, aiCatalog(env), AI_CATALOG_TYPE);
  if (pathname === "/openapi.json") {
    return new Response(JSON.stringify(buildOpenApi(env)), { headers: { "content-type": "application/json; charset=utf-8", ...PUBLIC } });
  }
  if (pathname === "/.well-known/ai-plugin.json") {
    return new Response(JSON.stringify(aiPlugin(env)), { headers: { "content-type": "application/json; charset=utf-8", ...PUBLIC } });
  }
  // OpenAI's plugin portal checks that we own the domain: the exact token, as plain text.
  if (pathname === "/.well-known/openai-apps-challenge") {
    const token = env.OPENAI_APPS_CHALLENGE?.trim();
    if (!token) return new Response("Not found", { status: 404 });
    return new Response(token, { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
  }
  if (pathname === "/llms.txt") {
    return new Response(llmsTxt(env), { headers: { "content-type": "text/plain; charset=utf-8", ...PUBLIC } });
  }

  // --- REST mirror of the tools (GPT Actions) ---
  if (pathname.startsWith("/api/tools/")) return handleRest(request, env, decodeURIComponent(pathname.slice("/api/tools/".length)));

  // --- Draft resume: the agent -> signature conversion link ---
  // The token rides in the ADDRESS of the app, which reads it on any page
  // (apps/next/pages/_document.tsx) before analytics start, then removes it;
  // the cookie is only a fallback. A cookie alone lost 5 leases out of 12 on
  // the website (23/09/2026): Safari blocks SameSite=None, so it is Lax now,
  // and it lives as long as the draft (72 h), not 30 minutes.
  if (pathname === "/r" || pathname === "/reprendre-mon-bail") {
    const token = url.searchParams.get("draft_token") ?? "";
    const dest = new URL(env.APP_SIGNUP_URL);
    const headers: Record<string, string> = { "cache-control": "no-store", "referrer-policy": "no-referrer" };
    if (DRAFT_TOKEN.test(token)) {
      dest.searchParams.set("draft_token", token);
      headers["set-cookie"] = `draft_token=${token}; Domain=.faireplace.com; Path=/; Secure; SameSite=Lax; Max-Age=${DRAFT_TTL_SECONDS}`;
    }
    // Same attribution as the site links. Without it, a sign-up from the MCP
    // looks direct in PostHog: this redirect drops the referrer, and the app
    // removes only the token from its address, so these tags reach analytics.
    for (const [key, value] of Object.entries(MCP_UTM)) dest.searchParams.set(key, value);
    headers.location = dest.toString();
    return new Response(null, { status: 302, headers });
  }

  // --- Document page (PDF compiled browser-side, data in the fragment) ---
  if (pathname.startsWith("/pdf/")) {
    const slug = decodeURIComponent(pathname.slice("/pdf/".length));
    if (!DOC_SLUGS.has(slug)) return new Response("Document inconnu.", { status: 404 });
    return new Response(pdfPage(env, slug), {
      status: 200,
      headers: {
        "content-type": "text/html; charset=utf-8",
        "cache-control": "no-store",
        "content-security-policy": `default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src ${new URL(env.API_BASE).origin}; frame-src blob:; img-src data: blob:; base-uri 'none'; form-action 'none'`,
        "x-content-type-options": "nosniff",
      },
    });
  }

  return null;
}
