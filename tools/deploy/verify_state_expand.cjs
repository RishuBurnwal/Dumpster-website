// Verify the state-expansion behaviour against the DEPLOYED bundles (served bytes, not the source tree).
//
// The results view is split across chunks by the bundler, so a marker is only "missing" if it is
// absent from EVERY shipped chunk -- not just from the one that happened to be checked first.
const https = require("https");
const HOST = "phpstack-1319127-6601440.cloudwaysapps.com";

const get = (p) =>
  new Promise((res, rej) => {
    https
      .get({ hostname: HOST, path: p, headers: { "User-Agent": "Mozilla/5.0", "Cache-Control": "no-cache" } }, (r) => {
        let d = "";
        r.on("data", (c) => (d += c));
        r.on("end", () => res(d));
      })
      .on("error", rej);
  });

(async () => {
  const html = await get("/");
  const chunks = [...new Set([...html.matchAll(/assets\/[A-Za-z0-9_.-]+\.js/g)].map((m) => m[0]))];

  // Read every chunk once and keep the bodies, so each marker check is a local scan.
  const bodies = [];
  for (const u of chunks) bodies.push({ u, b: await get("/" + u) });
  console.log("shipped chunks:", bodies.length, "|", bodies.map((x) => x.b.length).join(", "), "B");
  console.log();

  const where = (marker) => bodies.filter((x) => x.b.includes(marker)).map((x) => x.u.split("/").pop());

  let failed = 0;
  const must = (label, ok, detail) => {
    console.log((ok ? "  [PASS] " : "  [FAIL] ") + label, "|", detail);
    if (!ok) failed++;
  };

  console.log("=== state-expansion bundle checks ===");
  must("View companies call to action shipped", where("View companies").length > 0, where("View companies").join(","));

  // The card must be a button with an onClick, never a link into /search: that route redirects back
  // here, so a link would bounce the user to the page they are already on.
  const resultsChunk = bodies.find((x) => x.b.includes("View companies"));
  const at = resultsChunk.b.indexOf("View companies");
  const around = resultsChunk.b.slice(Math.max(0, at - 600), at + 80);
  must(
    "card is a button with onClick (no redirect loop)",
    /onClick:r/.test(around) && !/to:`\/search`/.test(around),
    "onClick=" + /onClick:r/.test(around) + " linksToSearch=" + /to:`\/search`/.test(around),
  );

  console.log();
  console.log("=== results view copy ===");
  for (const k of ["Search to see local providers", "No listed companies found", "Results for", "listed ", "View companies"]) {
    const owners = where(k);
    must(JSON.stringify(k) + " shipped", owners.length > 0, owners.length ? owners.join(",") : "MISSING");
  }

  console.log();
  console.log(failed === 0 ? "ALL BUNDLE CHECKS PASSED" : failed + " BUNDLE CHECK(S) FAILED");
  process.exit(failed === 0 ? 0 : 1);
})().catch((e) => {
  console.error("FAILED:", e.message);
  process.exit(1);
});
