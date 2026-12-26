// Optional navigation regression checks for a running preview or the deployed site.
// Install Playwright locally with npm install --no-save --package-lock=false playwright
// and its test browsers with npx playwright install chromium webkit.
// node scripts/check-navigation.mjs http://127.0.0.1:4321 chromium
// node scripts/check-navigation.mjs http://127.0.0.1:4321 webkit
// Use chrome to run the same checks against the system Chrome installation.
import { chromium, webkit } from 'playwright';

const [address, engine = 'chrome'] = process.argv.slice(2);
if (!address || !['chrome', 'chromium', 'webkit'].includes(engine)) {
  throw new Error('Use node scripts/check-navigation.mjs <site-url> [chrome|chromium|webkit]');
}
const base = new URL(address).origin;
const browser = engine === 'webkit'
  ? await webkit.launch()
  : await chromium.launch(engine === 'chrome' ? { channel: 'chrome' } : {});
const cases = [];
function check(test, expected, actual) {
  cases.push({ test, expected, actual, pass: expected === actual });
}
const open = async (page, path) => {
  await page.goto(base + path, { waitUntil: 'domcontentloaded' });
  await page.locator('.ex.is-live').waitFor({ state: 'attached' });
  await page.waitForFunction(() => document.documentElement.classList.contains('sky-ready'));
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(280);
};
const part = page => page.evaluate(() => document.querySelector('.part.is-current')?.dataset.part ?? null);
const selected = page => page.evaluate(() => document.querySelector('[data-card]:not([hidden]) [data-entry]')?.dataset.entry ?? null);
const point = async element => {
  const box = await element.boundingBox();
  if (!box) throw new Error('Missing target ' + element);
  return [box.x + box.width / 2, box.y + box.height / 2];
};

try {
  const desktop = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  desktop.setDefaultTimeout(9000);
  await open(desktop, '/?still');
  await desktop.mouse.click(...await point(desktop.locator('[data-part="research"] .part__name')));
  await desktop.waitForTimeout(380);
  check('Research title', 'research', await part(desktop));
  await open(desktop, '/sky/news/?still#research');
  check('Research via News deep link', 'research', await part(desktop));
  await desktop.reload();
  await desktop.waitForTimeout(540);
  check('Research after reload', 'research', await part(desktop));

  for (const section of ['news', 'honors']) {
    await open(desktop, '/sky/' + section + '/?still');
    const edges = await desktop.evaluate(() => {
      const root = document.querySelector('template[data-entries]')?.content || document;
      const stars = [...document.querySelectorAll('.xpart.is-open [data-star]')];
      return stars.flatMap(star => {
        const id = star.dataset.star;
        const links = root.querySelectorAll('[data-entry="' + CSS.escape(id) + '"] [data-goto]');
        return [...links].map(link => [id, link.dataset.goto]);
      });
    });
    check(section + ' has related links', true, edges.length > 0);
    for (const [from, to] of edges) {
      // Independently open each source card before testing a real click on its related link.
      await open(desktop, '/sky/' + section + '/?still&case=' + cases.length + '#s-' + encodeURIComponent(from));
      const link = desktop.locator('[data-card] [data-goto="' + to + '"]');
      await link.click();
      await desktop.waitForTimeout(480);
      check(section + ' / ' + from + ' → ' + to, to, await selected(desktop));
    }
  }
  await open(desktop, '/?still');
  for (const key of ['about', 'news', 'research', 'honors', 'works', 'contact']) {
    await desktop.locator('[data-nav-for="ov-' + key + '"]').click();
    await desktop.waitForTimeout(1100);
    const active = await desktop.evaluate(() => document.querySelector('nav [aria-current]')?.dataset.navFor);
    check('Overview / ' + key, 'ov-' + key, active);
  }
  await desktop.close();
  for (const [width, height, star, piece] of [[390, 844, 'undergraduate-researcher', 'core'], [320, 568, 'kolta-preprint', 'name']]) {
    const touch = await browser.newPage({
      viewport: { width, height }, isMobile: true, hasTouch: true, deviceScaleFactor: 2,
    });
    touch.setDefaultTimeout(9000);
    await open(touch, '/sky/news/');
    await touch.waitForTimeout(1450);
    const element = touch.locator('[data-star="' + star + '"] .xstar__' + piece);
    await touch.touchscreen.tap(...await point(element));
    await touch.waitForTimeout(1450);
    check('Mobile ' + width + ' / ' + star, star, await selected(touch));
    await touch.close();
  }
} finally {
  await browser.close();
}
const failed = cases.filter(row => !row.pass);
console.log(JSON.stringify({ engine, passed: cases.length - failed.length, total: cases.length, cases }, null, 2));
if (failed.length > 0) process.exitCode = 1;
