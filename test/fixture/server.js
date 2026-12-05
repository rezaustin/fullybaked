// A tiny app with known defects, for fullybaked's self-test. Each planted defect names the check that must catch it.
const page = (title, body, head = "") => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title>
<style>body{font:16px/1.5 system-ui;margin:0;padding:16px;background:#fff;color:#111} @media (prefers-color-scheme:dark){body{background:#111;color:#eee}} a{color:#0645ad} @media (prefers-color-scheme:dark){a{color:#9cf}} button{font:inherit;padding:10px 16px}${head}</style></head><body><main>${body}</main></body></html>`;

const bad = page("Broken", `
  <h1>Dashboard</h1>
  <p style="color:#bbb">Faint text nobody can read</p>                          <!-- axe color-contrast, probes contrast -->
  <button class="icon"><svg width="20" height="20" aria-hidden="true"><circle cx="10" cy="10" r="8"/></svg></button>  <!-- axe button-name, probes name-4.1.2 -->
  <p class="tiny"><a href="/good">x</a><a href="/good#2">y</a></p>        <!-- axe target-size (adjacent 14px targets), probes target-size -->
  <img src="/pixel.png" width="40" height="40">                                <!-- axe image-alt -->
  <p>You have 1 items due. Total: undefined. Lorem ipsum dolor sit amet.</p>   <!-- copy plural/leaked-value/placeholder -->
  <p>Please check the the form.</p>                                              <!-- copy doubled-word -->
  <input placeholder="Email">                                                    <!-- probes placeholder-as-label, axe label -->
  <div style="width:2000px;height:10px;background:#eee"></div>                  <!-- layout sideways-scroll -->
  <a href="/missing">Missing page</a> <a href="/boom">Broken page</a> <a href="/print/report.pdf">Report</a>  <!-- routes 404/500/pdf type -->
  <button class="nofocus">Save</button>                                          <!-- focus focus-visible-2.4.7 -->
  <pre>Fatal error: Uncaught PDOException: SQLSTATE[HY000]: no such table: posts in /app/db.php:12</pre>  <!-- copy server-error-text (an error page served as 200) -->
  <script>console.error("planted console error")</script>                       <!-- layout console-error -->
  <p>Ready <span class="pip" style="display:inline-block;width:8px;height:8px;border-radius:50%;background:#e4e4e4"></span></p>  <!-- craft shape-contrast (1.25:1) -->
  <ul><li class="row">Write the report</li><li class="row late" style="border-left:3px solid #d97706">Call the printer</li></ul>  <!-- craft colour-only-status -->
  <h2 style="width:90px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">This Sunday at church</h2>  <!-- craft cut-off-text -->
  <span role="button" onclick="confirm('Delete?')">Delete</span>                <!-- source fake-button + native-dialog -->
  <script>if (/iPhone/.test(navigator.userAgent)) document.querySelector("meta[name=viewport]").content += ",maximum-scale=1"</script>  <!-- craft zoom-blocked (iPhone only), source zoom-blocked -->
`, ".tiny a{display:inline-block;width:14px;height:14px;overflow:hidden;font-size:10px;line-height:14px;margin:0} .nofocus:focus,.nofocus:focus-visible,.icon:focus,.icon:focus-visible{outline:none;box-shadow:none} *:focus{outline:none}");

// A clean page (a 20px checkbox whose 44px label is the real tap target; a link in a hidden row): explicit focus ring with 3:1+ in both themes, so the result doesn't depend on the platform's default ring.
const good = page("Fine", `<h1>All good</h1><p>Two items are due today.</p><p><a href="/" style="display:inline-block;padding:4px 0">Back to the dashboard</a></p><button onclick="document.getElementById('st').textContent='Saved'">Continue</button><p id="st" aria-live="polite"></p><p><label style="display:inline-flex;align-items:center;gap:8px;min-height:44px;padding-right:12px"><input type="checkbox" style="width:20px;height:20px;margin:0"> Remember me</label></p><div hidden><a href="/hidden-404">In a hidden row</a></div><details><summary>More options</summary><label for="nick">Nickname</label> <input id="nick"></details>`,
  ":focus-visible{outline:2px solid #0645ad;outline-offset:2px} @media (prefers-color-scheme:dark){:focus-visible{outline-color:#9cf}}");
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
