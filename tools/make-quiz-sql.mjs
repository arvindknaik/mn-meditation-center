// Generates draft quiz INSERTs for a migration from a content/quizzes-*.json file.
// Run: node tools/make-quiz-sql.mjs content/quizzes-v024.json [first priority]
import fs from 'node:fs';
const [file, start = '200'] = process.argv.slice(2);
const q = (s) => "'" + String(s ?? '').replace(/'/g, "''") + "'";
const Q = JSON.parse(fs.readFileSync(file, 'utf8')).quizzes;
const out = Q.map((z, i) => {
  const quiz = { questions: z.questions, related: z.related || [], reviewNote: z.reviewNote || '' };
  return `INSERT OR IGNORE INTO library (id, kind, title, author, summary, icon, topics, quiz, pass_mark, retry_minutes, audience, status, priority, created_at, updated_at) VALUES (${q(z.id)}, 'quiz', ${q(z.title)}, 'Draft for review', ${q(z.summary)}, '🧩', ${q(z.topics.join(','))}, ${q(JSON.stringify(quiz))}, ${Number(z.passMark) || 8}, 10, ${q(z.audience || 'all')}, 'draft', ${Number(start) + i * 10}, strftime('%s','now') * 1000, strftime('%s','now') * 1000);`;
});
process.stdout.write(out.join('\n') + '\n');
