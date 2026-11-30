// One-time generator for the seed rows in api/migrations/0016_newsletter.sql (v0.24):
// Sant Rajinder Singh Ji Maharaj's quotes from apps/copilot/js/quotes.js, and starter tips from content/tips.json.
// Run: node tools/make-newsletter-sql.mjs
import fs from 'node:fs';
import vm from 'node:vm';
const ROOT = new URL('..', import.meta.url).pathname;
const ctx = { window: {} }; vm.runInNewContext(fs.readFileSync(ROOT + 'apps/copilot/js/quotes.js', 'utf8'), ctx);
const q = (s) => "'" + String(s ?? '').replace(/'/g, "''") + "'";
const T = "strftime('%s','now') * 1000";
const out = [];
// --tips id1,id2: only these tips (for a later migration); no quotes
const only = process.argv.includes('--tips') ? process.argv[process.argv.indexOf('--tips') + 1].split(',') : null;
if (!only) ctx.window.MC_QUOTES.quotes.filter((x) => x.author === 'Sant Rajinder Singh Ji Maharaj').forEach((x, i) => {
  out.push(`INSERT OR IGNORE INTO quotes (id, text, author, source, audience, active, created_at, updated_at) VALUES ('qt-${String(i + 1).padStart(3, '0')}', ${q(x.text)}, ${q(x.author)}, ${q(x.source)}, 'all', 1, ${T}, ${T});`);
});
JSON.parse(fs.readFileSync(ROOT + 'content/tips.json', 'utf8')).tips.forEach((x, i) => {
  if (only && !only.includes(x.id)) return;
  out.push(`INSERT OR IGNORE INTO tips (id, title, short, detail, app, link, audience, active, priority, created_at, updated_at) VALUES (${q(x.id)}, ${q(x.title)}, ${q(x.short)}, ${q(x.detail)}, ${q(x.app)}, ${q(x.link)}, ${q(x.audience || 'all')}, 1, ${(i + 1) * 10}, ${T}, ${T});`);
});
process.stdout.write(out.join('\n') + '\n');
