// Opens the game headless for the replay check: serves the repo, points the three.js CDN at a local copy if THREE is
// set (the cloud can't reach jsDelivr), and seeds Math.random so bails tumble the same way every run.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');   // CommonJS lookup, so NODE_PATH installs work

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const TYPES = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.bin': 'application/octet-stream' };

export async function openGame() {
  const server = http.createServer((req, res) => {
    const file = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
    if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  });
  await new Promise((r) => server.listen(0, r));
  const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 480, height: 270 } });
  if (process.env.THREE) await page.route('https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js', (r) => r.fulfill({ path: process.env.THREE, contentType: 'text/javascript' }));
  await page.addInitScript(() => {
    let s = 12345;
    window.__seed = (n) => { s = n; };   // the replay reseeds before each run
    Math.random = () => ((s = Math.imul(s ^ (s >>> 15), 1 | s) + 0x6d2b79f5 | 0) >>> 0) / 4294967296;
  });
  page.on('pageerror', (e) => console.error('page error:', e.message));
  await page.goto(`http://localhost:${server.address().port}/games/golden-ski/snowmass/index.html`);
  await page.waitForFunction(() => window.__golden && window.__golden.phase === 'ready', null, { timeout: 120000 });
  await page.evaluate(() => { window.__golden.setManual(true); });
  return { page, close: async () => { await browser.close(); server.close(); } };
}
