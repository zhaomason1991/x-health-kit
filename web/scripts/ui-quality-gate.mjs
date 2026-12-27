import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const WEB_ROOT = path.resolve(__dirname, '..');
const SRC_DIR = path.join(WEB_ROOT, 'src');
const DIST_DIR = path.join(WEB_ROOT, 'dist');
const HEADERS_FILE = path.join(WEB_ROOT, 'public', '_headers');
const AXE_MIN_FILE = path.join(WEB_ROOT, 'node_modules', 'axe-core', 'axe.min.js');

const outDirArgIdx = process.argv.indexOf('--out-dir');
const OUT_DIR =
  outDirArgIdx !== -1 && process.argv[outDirArgIdx + 1]
    ? path.resolve(process.argv[outDirArgIdx + 1])
    : null;

const FORBIDDEN_VISIBLE_JARGON = [
  'Mann-Whitney',
  'Cliff',
  'IQR',
  'ICE ',
  'L1_HARD_RESTRICTION',
  'L3_DISTRIBUTION_FRICTION',
  'exact_dp',
  '3-gram',
  'LOCAL PII',
  'UNTRUSTED_POST_SAMPLES',
  'Tier 2',
  'Tier 3',
  'Tier 4',
  'SPAM_HIGH_RECALL',
  'PROMOTES_REPLIES',
  '香农',
  '信息熵',
  '二元假反转',
  'owner/repo',
  '231.5',
];

function walkFiles(dir, exts) {
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(full, exts));
    } else if (exts.some((ext) => entry.name.endsWith(ext))) {
      results.push(full);
    }
  }
  return results;
}

function runStaticAntiSlopAudit() {
  const files = walkFiles(SRC_DIR, ['.ts', '.tsx', '.css']);
  const forbiddenPatterns = [
    { name: 'transition: all / transition-all (Emil performance violation)', re: /transition:\s*all\b|\btransition-all\b/ },
    { name: 'scale(0) unnatural entrance (Emil motion violation)', re: /scale\(\s*0\s*\)/ },
    { name: 'ease-in UI transition (Emil easing violation)', re: /:\s*[^;\n]*\bease-in\b(?!-out)|\bease-in\b(?!-out)/ },
    { name: 'Purple/Indigo/Violet AI-slop gradient', re: /\b(?:from|via|to)-(?:purple|indigo|violet)-|linear-gradient\([^)]*(?:purple|indigo|violet|#8b5cf6|#6366f1)/i },
    { name: 'Legacy v2 wireframe class remnant', re: /\bfolio-sheet\b|\bcrosshair\b|--border-hairline\b/ },
    { name: 'OS Native Colored Ball Emoji in UI', re: /[🔴🟡🟢]/u },
  ];

  const violations = [];
  for (const file of files) {
    const rel = path.relative(WEB_ROOT, file);
    if (rel.startsWith('src' + path.sep + 'generated')) continue;
    const rawContent = fs.readFileSync(file, 'utf8');
    const content = rawContent.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(?<!:)\/\/.*$/gm, '');
    for (const rule of forbiddenPatterns) {
      if (rule.re.test(content)) {
        violations.push(`${rel}: matched forbidden pattern [${rule.name}]`);
      }
    }
  }

  if (violations.length > 0) {
    throw new Error(`Static UI Quality Gate failed:\n  - ${violations.join('\n  - ')}`);
  }
  console.log(`[PASS] Static Anti-Slop, Zero-Emoji-Ball & Emil Motion Audit (${files.length} source files clean)`);
}

function parseProductionHeaders() {
  const raw = fs.readFileSync(HEADERS_FILE, 'utf8');
  const headers = {};
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('/')) continue;
    const idx = trimmed.indexOf(':');
    if (idx > 0) {
      headers[trimmed.slice(0, idx).trim()] = trimmed.slice(idx + 1).trim();
    }
  }
  return headers;
}

const MIME_MAP = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.png': 'image/png',
};

function startLocalStaticServer(prodHeaders) {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
      for (const [k, v] of Object.entries(prodHeaders)) {
        res.setHeader(k, v);
      }

      if (reqUrl.pathname === '/__qa_axe.js') {
        res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8' });
        res.end(fs.readFileSync(AXE_MIN_FILE));
        return;
      }

      const safeRel = path
        .normalize(decodeURIComponent(reqUrl.pathname === '/' ? '/index.html' : reqUrl.pathname))
        .replace(/^(\.\.(\/|\\|$))+/, '');
      const targetPath = path.join(DIST_DIR, safeRel);

      if (!targetPath.startsWith(DIST_DIR) || !fs.existsSync(targetPath) || fs.statSync(targetPath).isDirectory()) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }

      const ext = path.extname(targetPath).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME_MAP[ext] || 'application/octet-stream' });
      res.end(fs.readFileSync(targetPath));
    });

    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, port: addr.port });
    });
  });
}

function findLocalBrowserExecutable() {
  const candidates = [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error('No installed Edge or Chrome binary found for playwright-core verification.');
}

async function assertGeometryJargonAndAxe(page, label, viewportWidth, checkMobileInputFont = false) {
  await page.waitForTimeout(380);

  const checkResult = await page.evaluate(
    ({ vw, checkFont, forbiddenTerms }) => {
      const docOverflow = document.documentElement.scrollWidth - vw;
      const truncatedButtons = [];
      for (const btn of document.querySelectorAll('button, [role="tab"]')) {
        const style = window.getComputedStyle(btn);
        if (style.display === 'none' || style.visibility === 'hidden') continue;
        const rect = btn.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) continue;
        if (btn.scrollWidth > btn.clientWidth + 2) {
          truncatedButtons.push(`${btn.textContent?.trim().slice(0, 30)} (${btn.scrollWidth}>${btn.clientWidth})`);
        }
      }

      const undersizedMobileInputs = [];
      if (checkFont) {
        for (const field of document.querySelectorAll('input:not([type="file"]):not(.hidden), textarea')) {
          const style = window.getComputedStyle(field);
          if (style.display === 'none') continue;
          const px = parseFloat(style.fontSize);
          if (px < 16) {
            undersizedMobileInputs.push(`${field.tagName.toLowerCase()} fontSize=${style.fontSize}`);
          }
        }
      }

      // innerText ignores display:none elements (such as closed forceMount technical accordion drawers)
      const visibleText = document.body.innerText || '';
      const leakedJargon = forbiddenTerms.filter((term) => visibleText.includes(term));

      return { docOverflow, truncatedButtons, undersizedMobileInputs, leakedJargon };
    },
    { vw: viewportWidth, checkFont: checkMobileInputFont, forbiddenTerms: FORBIDDEN_VISIBLE_JARGON }
  );

  if (checkResult.docOverflow > 1) {
    throw new Error(`[${label}] Horizontal overflow detected: scrollWidth exceeds ${viewportWidth}px by ${checkResult.docOverflow}px`);
  }
  if (checkResult.truncatedButtons.length > 0) {
    throw new Error(`[${label}] Truncated button labels detected: ${checkResult.truncatedButtons.join(', ')}`);
  }
  if (checkResult.undersizedMobileInputs.length > 0) {
    throw new Error(`[${label}] H5 input font-size < 16px: ${checkResult.undersizedMobileInputs.join(', ')}`);
  }
  if (checkResult.leakedJargon.length > 0) {
    throw new Error(`[${label}] Obscure jargon leaked into main creator view: ${checkResult.leakedJargon.join(', ')}`);
  }

  await page.addScriptTag({ url: '/__qa_axe.js' });
  const axeViolations = await page.evaluate(async () => {
    const res = await window.axe.run(document, {
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa'] },
    });
    return res.violations.map((v) => ({
      id: v.id,
      impact: v.impact,
      help: v.help,
      nodes: v.nodes.slice(0, 3).map((n) => n.html),
    }));
  });

  if (axeViolations.length > 0) {
    throw new Error(`[${label}] Axe WCAG AA violations:\n${JSON.stringify(axeViolations, null, 2)}`);
  }
  console.log(`[PASS] ${label} — 0 overflow, 0 truncated buttons, 0 jargon leaks, WCAG AA passed`);
}

async function clearToastsAndSaveShot(page, fileName, fullPage = false) {
  if (!OUT_DIR) return;
  await page.evaluate(() => {
    for (const el of document.querySelectorAll('[data-sonner-toast]')) {
      el.remove();
    }
  });
  await page.waitForTimeout(60);
  fs.mkdirSync(OUT_DIR, { recursive: true });
  await page.screenshot({ path: path.join(OUT_DIR, fileName), fullPage });
}

async function main() {
  if (!fs.existsSync(path.join(DIST_DIR, 'index.html'))) {
    throw new Error('web/dist/index.html not found. Run `npm run build` before `npm run ui:gate`.');
  }

  runStaticAntiSlopAudit();

  const prodHeaders = parseProductionHeaders();
  const { server, port } = await startLocalStaticServer(prodHeaders);
  const origin = `http://127.0.0.1:${port}`;
  const executablePath = findLocalBrowserExecutable();

  let browser;
  const externalLeaks = [];
  const consoleErrors = [];

  try {
    browser = await chromium.launch({
      executablePath,
      headless: true,
      chromiumSandbox: true,
    });

    /* ==================== SUITE 1: WEB DESKTOP 1440x900 ==================== */
    const webCtx = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      deviceScaleFactor: 2,
    });
    webCtx.on('request', (req) => {
      const u = req.url();
      if (!u.startsWith(origin) && !u.startsWith('data:')) {
        externalLeaks.push(u);
      }
    });

    const webPage = await webCtx.newPage();
    webPage.on('pageerror', (err) => consoleErrors.push(`Web pageerror: ${err.message}`));
    webPage.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(`Web console.error: ${msg.text()}`);
    });

    await webPage.goto(origin, { waitUntil: 'networkidle' });
    await assertGeometryJargonAndAxe(webPage, 'Web 1440x900 Light — Spotlight Empty', 1440, false);
    await clearToastsAndSaveShot(webPage, '01-web-1440-light-spotlight.png');

    // Verify manual handle typing expands foolproof external checks WITHOUT collapsing the spotlight pod
    await webPage.fill('#xhk-handle-input', 'creator_lab');
    await assertGeometryJargonAndAxe(webPage, 'Web 1440x900 Light — External Checks Expanded', 1440, false);
    await clearToastsAndSaveShot(webPage, '01b-web-1440-light-checks-expanded.png');

    // Click View Demo Report -> verify collapse + 3-Part Plain-Language Monolith Report
    await webPage.getByRole('button', { name: /看演示报告|View Demo Report/ }).click();
    await webPage.evaluate(() => window.scrollTo(0, 0));
    await assertGeometryJargonAndAxe(webPage, 'Web 1440x900 Light — 3-Part Plain Report', 1440, false);
    await clearToastsAndSaveShot(webPage, '02-web-1440-light-bento-report.png');
    await clearToastsAndSaveShot(webPage, '03-web-1440-light-bento-full.png', true);

    // Open AI Copy Modal and verify zero jargon + WCAG AA
    await webPage.getByRole('button', { name: /复制给 AI|Copy for AI/ }).click();
    await assertGeometryJargonAndAxe(webPage, 'Web 1440x900 Light — AI Copy Modal', 1440, false);
    await clearToastsAndSaveShot(webPage, '03b-web-1440-light-ai-modal.png');
    await webPage.keyboard.press('Escape');

    // Verify @media print forceMount Accordion completeness while closed on screen
    await webPage.emulateMedia({ media: 'print' });
    const printAccordionVisible = await webPage.evaluate(() => {
      const blocks = Array.from(document.querySelectorAll('[data-radix-accordion-content]'));
      return blocks.length >= 1 && blocks.every((el) => el.getBoundingClientRect().height > 10);
    });
    if (!printAccordionVisible) {
      throw new Error('Print PDF check failed: collapsed Radix Accordion drawer was not visible under @media print!');
    }
    console.log('[PASS] Web Print-to-PDF Audit — forceMount technical appendix expands cleanly under @media print');
    await webPage.emulateMedia({ media: 'screen' });

    // Switch to Dark Mode on Web 1440x900
    await webPage.getByRole('button', { name: 'Toggle theme' }).click();
    await assertGeometryJargonAndAxe(webPage, 'Web 1440x900 Dark — 3-Part Plain Report', 1440, false);
    await clearToastsAndSaveShot(webPage, '04-web-1440-dark-bento-report.png');

    // Switch to Pre-Flight Check + Load Sample Draft (Dark & Light)
    await webPage.getByRole('tab', { name: /发推前预检|Pre-Flight Check/ }).click();
    await webPage.getByRole('button', { name: /填入踩雷示例|Try risky example/ }).click();
    await webPage.waitForTimeout(220);
    await assertGeometryJargonAndAxe(webPage, 'Web 1440x900 Dark — Pre-Flight Workbench', 1440, false);
    await clearToastsAndSaveShot(webPage, '05-web-1440-dark-preflight.png');

    await webPage.getByRole('button', { name: 'Toggle theme' }).click();
    await assertGeometryJargonAndAxe(webPage, 'Web 1440x900 Light — Pre-Flight Workbench', 1440, false);
    await clearToastsAndSaveShot(webPage, '06-web-1440-light-preflight.png');

    // Switch language to English and verify 3-Part Report in English
    await webPage.getByRole('button', { name: 'Switch Language' }).click();
    await webPage.getByRole('tab', { name: 'Account Checkup' }).click();
    await assertGeometryJargonAndAxe(webPage, 'Web 1440x900 Light (EN) — 3-Part Plain Report', 1440, false);
    await webCtx.close();

    /* ==================== SUITE 2: H5 MOBILE 390x844 ==================== */
    const h5Ctx = await browser.newContext({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 2,
      isMobile: true,
      hasTouch: true,
    });
    h5Ctx.on('request', (req) => {
      const u = req.url();
      if (!u.startsWith(origin) && !u.startsWith('data:')) {
        externalLeaks.push(u);
      }
    });

    const h5Page = await h5Ctx.newPage();
    h5Page.on('pageerror', (err) => consoleErrors.push(`H5 pageerror: ${err.message}`));
    h5Page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(`H5 console.error: ${msg.text()}`);
    });

    await h5Page.goto(origin, { waitUntil: 'networkidle' });
    await assertGeometryJargonAndAxe(h5Page, 'H5 390x844 Light — Spotlight Empty', 390, true);
    await clearToastsAndSaveShot(h5Page, '07-h5-390-light-spotlight.png');

    // Verify Touch Floating Popover ("怎么下载？") opens on H5 390px and stays within [4, 386] screen bounds
    const howToBtn = h5Page.getByRole('button', { name: /怎么下载|Where to download/ });
    await howToBtn.tap();
    await h5Page.waitForTimeout(180);
    const popBounds = await h5Page.evaluate(() => {
      const pop = document.querySelector('[data-radix-popper-content-wrapper]');
      if (!pop) return null;
      const r = pop.getBoundingClientRect();
      return { left: r.left, right: r.right, width: r.width };
    });
    if (!popBounds || popBounds.left < 4 || popBounds.right > 386) {
      throw new Error(`H5 Floating Popover failed or overflowed 390px screen: ${JSON.stringify(popBounds)}`);
    }
    console.log(`[PASS] H5 390px Touch Popover — opened cleanly within bounds [${Math.round(popBounds.left)}px..${Math.round(popBounds.right)}px]`);
    await h5Page.keyboard.press('Escape');

    // Verify 2x2 External Check Pills on H5 390px (zero truncation!)
    await h5Page.fill('#xhk-handle-input', 'mobile_creator');
    await assertGeometryJargonAndAxe(h5Page, 'H5 390x844 Light — 2x2 External Check Pills', 390, true);

    // Load Demo Report on H5 390px (Light & Dark)
    await h5Page.getByRole('button', { name: /看演示报告|View Demo Report/ }).tap();
    await h5Page.evaluate(() => window.scrollTo(0, 0));
    await assertGeometryJargonAndAxe(h5Page, 'H5 390x844 Light — 3-Part Plain Report', 390, true);
    await clearToastsAndSaveShot(h5Page, '08-h5-390-light-bento-report.png');
    await clearToastsAndSaveShot(h5Page, '08b-h5-390-light-bento-full.png', true);

    await h5Page.getByRole('button', { name: 'Toggle theme' }).tap();
    await assertGeometryJargonAndAxe(h5Page, 'H5 390x844 Dark — 3-Part Plain Report', 390, true);
    await clearToastsAndSaveShot(h5Page, '09-h5-390-dark-bento-report.png');

    // Switch to Pre-Flight on H5 390px Light
    await h5Page.getByRole('button', { name: 'Toggle theme' }).tap();
    await h5Page.getByRole('tab', { name: /发推前预检|Pre-Flight Check/ }).tap();
    await h5Page.getByRole('button', { name: /填入踩雷示例|Try risky example/ }).tap();
    await h5Page.waitForTimeout(220);
    await assertGeometryJargonAndAxe(h5Page, 'H5 390x844 Light — Pre-Flight Workbench', 390, true);
    await clearToastsAndSaveShot(h5Page, '10-h5-390-light-preflight.png');

    await h5Ctx.close();

    if (externalLeaks.length > 0) {
      throw new Error(`Zero-network violation! External requests attempted: ${externalLeaks.join(', ')}`);
    }
    if (consoleErrors.length > 0) {
      throw new Error(`Browser console/CSP errors detected:\n  - ${consoleErrors.join('\n  - ')}`);
    }

    console.log('[PASS] Zero External Network Requests & Zero Console/CSP Errors across all Web + H5 runs!');
  } finally {
    if (browser) await browser.close().catch(() => {});
    server.close();
  }
}

main().catch((err) => {
  console.error('\n[FAIL] UI Quality Gate Failed:', err.message || err);
  process.exit(1);
});
