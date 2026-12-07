// Fails if anything that looks like a server secret ends up in the files sent to the browser.
// Run after `next build`. Scans .next/static (client chunks) and the public folder.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const roots = [".next/static", "public"];
const patterns = [
  { name: "Anthropic API key", re: /sk-ant-[A-Za-z0-9_-]{10,}/ },
  { name: "Supabase service_role JWT", re: /eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]*InNlcnZpY2Vfcm9sZSI[A-Za-z0-9_-]*\.[A-Za-z0-9_-]+/ },
  { name: "Supabase secret key", re: /sb_secret_[A-Za-z0-9_-]{10,}/ },
  { name: "service role env name", re: /SUPABASE_SERVICE_ROLE_KEY/ },
  { name: "private key block", re: /-----BEGIN (RSA |EC |)PRIVATE KEY-----/ },
];

function* walk(dir) {
  let entries = [];
  try { entries = readdirSync(dir); } catch { return; }
  for (const e of entries) {
    const p = join(dir, e);
    if (statSync(p).isDirectory()) yield* walk(p);
    else if (/\.(js|mjs|css|html|json|txt|map)$/.test(p)) yield p;
  }
}

let files = 0;
const hits = [];
for (const r of roots) for (const f of walk(r)) {
  files++;
  const s = readFileSync(f, "utf8");
  for (const { name, re } of patterns) if (re.test(s)) hits.push(`${name}: ${f}`);
}
if (!files) { console.error("check-bundle: no build output found — run `next build` first"); process.exit(2); }
if (hits.length) { console.error("Secrets found in the browser bundle:\n" + hits.join("\n")); process.exit(1); }
console.log(`check-bundle: ${files} files scanned, no secrets found`);
