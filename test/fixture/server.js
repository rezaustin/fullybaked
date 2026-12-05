// A tiny app with known defects, for rez-audit's self-test. Each planted defect names the check that must catch it.
const page = (title, body, head = "") => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title>
<style>body{font:16px/1.5 system-ui;margin:0;padding:16px;background:#fff;color:#111} @media (prefers-color-scheme:dark){body{background:#111;color:#eee}} a{color:#0645ad} @media (prefers-color-scheme:dark){a{color:#9cf}} button{font:inherit;padding:10px 16px}${head}</style></head><body><main>${body}</main></body></html>`;

const bad = page("Broken", `
  <h1>Dashboard</h1>
  <p style="color:#bbb">Faint text nobody can read</p>                          <!-- axe color-contrast, probes contrast -->
  <button class="icon"><svg width="20" height="20" aria-hidden="true"><circle cx="10" cy="10" r="8"/></svg></button>  <!-- axe button-name, probes name-4.1.2 -->
  <a href="/good" style="display:inline-block;width:14px;height:14px;overflow:hidden">x</a>  <!-- probes target-size -->
  <img src="/pixel.png" width="40" height="40">                                <!-- axe image-alt -->
  <p>You have 1 items due. Total: undefined. Lorem ipsum dolor sit amet.</p>   <!-- copy plural/leaked-value/placeholder -->
  <p>Please check the the form.</p>                                              <!-- copy doubled-word -->
  <input placeholder="Email">                                                    <!-- probes placeholder-as-label, axe label -->
  <div style="width:2000px;height:10px;background:#eee"></div>                  <!-- layout sideways-scroll -->
  <a href="/missing">Missing page</a> <a href="/boom">Broken page</a> <a href="/print/report.pdf">Report</a>  <!-- routes 404/500/pdf type -->
  <button class="nofocus">Save</button>                                          <!-- focus focus-visible-2.4.7 -->
  <script>console.error("planted console error")</script>                       <!-- layout console-error -->
`, ".nofocus:focus,.nofocus:focus-visible,.icon:focus,.icon:focus-visible{outline:none;box-shadow:none} *:focus{outline:none}");

const good = page("Fine", `<h1>All good</h1><p>Two items are due today.</p><p><a href="/">Back to the dashboard</a></p><button>Continue</button>`);
const SEC = { "content-security-policy": "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; object-src 'none'", "x-content-type-options": "nosniff", "referrer-policy": "same-origin" };

Bun.serve({
  port: Number(process.env.PORT),
  hostname: "127.0.0.1",
  fetch(req) {
    const p = new URL(req.url).pathname;
    const html = (b, h = {}) => new Response(b, { headers: { "content-type": "text/html; charset=utf-8", ...h } });
    if (p === "/healthz") return new Response("ok");
    if (p === "/") return html(bad);                       // headers: no CSP, no nosniff (planted)
    if (p === "/good") return html(good, SEC);
    if (p === "/boom") return new Response("boom", { status: 500 });
    if (p === "/print/report.pdf") return html("<p>not a pdf</p>", SEC);
    if (p === "/pixel.png") return new Response(Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="), c => c.charCodeAt(0)), { headers: { "content-type": "image/png" } });
    return new Response("not found", { status: 404 });
  },
});
