// Builds the web pages App Store Connect asks for — Privacy Policy, Terms of
// Use and a Support page — from the same text the app shows
// (src/legal/content.json). Host the output folder anywhere static, e.g.
// Netlify Drop or GitHub Pages, and put the URLs in App Store Connect and in
// EXPO_PUBLIC_PRIVACY_URL / EXPO_PUBLIC_TERMS_URL.
//
//   SUPPORT_EMAIL=help@example.com node scripts/build-legal.mjs [outDir]
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const content = JSON.parse(readFileSync(join(root, 'src/legal/content.json'), 'utf8'));
const out = process.argv[2] ?? join(root, 'legal-site');
const email = process.env.SUPPORT_EMAIL?.trim() || '';
if (!email) {
  console.error('Set SUPPORT_EMAIL: App Store Connect needs a way for people to contact you.');
  process.exit(1);
}
const contact = `email <a href="mailto:${email}">${email}</a>`;

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const linkify = (s) => s.replace(/https:\/\/[^\s)]+/g, (u) => `<a href="${u}">${u}</a>`);
const para = (s) => `<p>${linkify(esc(s)).replaceAll('{contact}', contact)}</p>`;
const date = new Date(`${content.updated}T00:00:00Z`).toLocaleDateString('en-US', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

function page(title, body) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} · Renewly</title>
<style>
  :root { color-scheme: light dark; --text: #17191D; --muted: #777F8B; --accent: #3478F6; --bg: #FFFFFF; }
  @media (prefers-color-scheme: dark) { :root { --text: #F5F6F8; --muted: #8D95A1; --accent: #4A8BFF; --bg: #000000; } }
  body { margin: 0; background: var(--bg); color: var(--text); font: 16px/1.55 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }
  main { max-width: 680px; margin: 0 auto; padding: 40px 20px 64px; }
  h1 { font-size: 30px; margin: 0 0 4px; } h2 { font-size: 19px; margin: 28px 0 6px; }
  p { margin: 8px 0; } .muted { color: var(--muted); } a { color: var(--accent); }
  nav { display: flex; gap: 16px; margin-bottom: 28px; font-size: 15px; }
</style>
</head>
<body><main>
<nav><a href="index.html">Support</a><a href="privacy.html">Privacy Policy</a><a href="terms.html">Terms of Use</a></nav>
${body}
</main></body>
</html>
`;
}

mkdirSync(out, { recursive: true });
for (const kind of ['privacy', 'terms']) {
  const d = content[kind];
  const body = [
    `<h1>${esc(d.title)}</h1>`,
    `<p class="muted">Last updated ${date}</p>`,
    para(d.intro),
    ...d.sections.map((s) => `<h2>${esc(s.heading)}</h2>\n${s.body.map(para).join('\n')}`),
  ].join('\n');
  writeFileSync(join(out, `${kind}.html`), page(d.title, body));
}
writeFileSync(
  join(out, 'index.html'),
  page(
    'Support',
    [
      '<h1>Renewly support</h1>',
      '<p>Renewly keeps track of your subscriptions and reminds you before you pay.</p>',
      `<h2>Contact</h2><p>Email <a href="mailto:${email}">${email}</a>. We usually reply within two working days.</p>`,
      '<h2>Common questions</h2>',
      '<p><strong>How do I cancel Renewly Pro?</strong> On your iPhone, open Settings → your name → Subscriptions → Renewly.</p>',
      '<p><strong>I bought Pro but it isn’t unlocked.</strong> Open Renewly → Settings → Renewly Pro → Restore purchases, signed in to the same Apple ID.</p>',
      '<p><strong>How do I delete my account and data?</strong> Open Renewly → Settings → Delete Account. Everything synced is removed from our servers.</p>',
      '<p><strong>Does Renewly connect to my bank?</strong> No. You add subscriptions yourself, or scan a receipt; we never ask for bank logins or card numbers.</p>',
    ].join('\n'),
  ),
);
console.log(`Wrote ${out}/index.html, privacy.html and terms.html`);
