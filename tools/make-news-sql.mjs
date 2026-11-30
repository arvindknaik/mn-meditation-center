// One-time generator for api/migrations/0017_news_archive.sql (v0.24): the 31 articles from the old WordPress site
// (content/news/news.json) become editable News rows, each marked "Needs review".
// Run: node tools/make-news-sql.mjs
import fs from 'node:fs';
const ROOT = new URL('..', import.meta.url).pathname;
const N = JSON.parse(fs.readFileSync(ROOT + 'content/news/news.json', 'utf8'));
const q = (s) => "'" + String(s ?? '').replace(/'/g, "''") + "'";
const slugify = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
const out = [];
N.items.forEach((x) => {
  const slug = x.slug || slugify(x.title + '-' + x.date.slice(0, 4));
  const ms = Date.parse(x.date + 'T17:00:00Z');
  out.push(`INSERT OR IGNORE INTO news (id, slug, title, summary, body, format, related, category, kind, url, source, thumb, story_date, legacy, review, photos, photo_consent, audience, status, published_at, created_by, created_at, updated_at) VALUES (` +
    [q('news-' + slug), q(slug), q(x.title), q(x.excerpt || ''), q(x.body || ''), q('html'), q(JSON.stringify(x.related || [])), q(x.cat || 'Center News'), q(x.kind === 'external' ? 'external' : 'article'),
      q(x.url || ''), q(x.source || ''), q(x.thumb || ''), q(x.date), 1, q('needs_review'), q('[]'), 1, q('all'), q('published'), ms, 'NULL', ms, ms].join(', ') + ');');
});
process.stdout.write(out.join('\n') + '\n');
