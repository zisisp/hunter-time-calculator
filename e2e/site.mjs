import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import path from 'node:path';
import { after } from 'node:test';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const SITE = path.resolve(process.env.SITE_ROOT ?? ROOT);
const FIXTURES = path.join(ROOT, 'e2e/fixtures');
export const FIXTURE_TIME = '2027-01-02T12:00:00Z';
export const PHONE = { width: 360, height: 740 };
export const DESKTOP = { width: 1280, height: 800 };
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.wasm': 'application/wasm', '.png': 'image/png', '.woff2': 'font/woff2' };

export const readSite = (file) => fs.readFileSync(path.join(SITE, file), 'utf8');
export const fixture = (name) => JSON.parse(fs.readFileSync(path.join(FIXTURES, name), 'utf8'));
export const FROZEN_OFFERS = { 'data/offers.json': fixture('offers.json'), 'data/shop-prices.json': fixture('shop-prices.json') };

function loadPlaywright() {
  const require = createRequire(import.meta.url);
  try {
    return require('playwright');
  } catch {
    return require(path.join(execFileSync('npm', ['root', '-g'], { encoding: 'utf8' }).trim(), 'playwright'));
  }
}

const open = [];
let browser;
after(async () => {
  await browser?.close();
  for (const server of open) { server.closeAllConnections(); server.close(); }
});

async function serve(files) {
  const server = http.createServer((request, response) => {
    const name = decodeURIComponent(new URL(request.url, 'http://site').pathname).slice(1) || 'index.html';
    const own = files[name];
    const file = path.join(SITE, name);
    if (own === null || (own === undefined && !(file.startsWith(SITE) && fs.existsSync(file) && fs.statSync(file).isFile()))) return response.writeHead(404).end();
    response.writeHead(200, { 'content-type': TYPES[path.extname(name)] ?? 'text/plain', 'cache-control': 'no-store' });
    response.end(own === undefined ? fs.readFileSync(file) : typeof own === 'string' || Buffer.isBuffer(own) ? own : JSON.stringify(own));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  open.push(server);
  return `http://127.0.0.1:${server.address().port}`;
}

export async function startSite({ files = {} } = {}) {
  const address = await serve(files);
  browser ??= await loadPlaywright().chromium.launch({ channel: process.env.E2E_BROWSER });

  async function newVisitor({ size = DESKTOP, now, settings, storage = {}, outside = {}, locale = 'en-US', touch = false } = {}) {
    const context = await browser.newContext({ viewport: size, locale, timezoneId: 'UTC', reducedMotion: 'reduce', hasTouch: touch, permissions: ['clipboard-read', 'clipboard-write'] });
    context.setDefaultTimeout(10_000);
    const errors = [], requests = [];
    await context.route((url) => !url.href.startsWith(address), async (route) => {
      const url = route.request().url();
      requests.push(url);
      const answer = Object.entries(outside).find(([start]) => url.startsWith(start))?.[1];
      return answer ? route.fulfill(typeof answer === 'function' ? await answer(route.request()) : answer) : route.abort();
    });
    context.on('weberror', (error) => { if (!error.error().message.includes('ViewTransition opt-in disabled')) errors.push(error.error().message); });
    const saved = { ...(settings ? { 'mhn-helper:settings': JSON.stringify({ lang: 'en', currency: 'USD', ...settings }) } : {}), ...storage };
    if (Object.keys(saved).length) {
      await context.addInitScript((entries) => {
        if (!location.protocol.startsWith('http') || sessionStorage.getItem('e2e-started')) return;
        sessionStorage.setItem('e2e-started', '1');
        for (const [key, value] of Object.entries(entries)) if (localStorage.getItem(key) === null) localStorage.setItem(key, value);
      }, saved);
    }
    const visit = async (where) => {
      const page = await context.newPage();
      if (now) await page.clock.install({ time: new Date(now) });
      await page.goto(`${address}/${where}`);
      return page;
    };
    return { visit, context, requests, errors, leave: async () => { await context.close(); assert.deepEqual(errors, [], 'the page reported an error'); } };
  }
  return { address, newVisitor };
}

export async function visitPage(where, { files, ...visitor } = {}) {
  const site = await startSite({ files });
  const person = await site.newVisitor(visitor);
  return Object.assign(await person.visit(where), { leave: person.leave, requests: person.requests, address: site.address });
}

export const openOffers = (options = {}) => visitPage('value.html', { now: FIXTURE_TIME, settings: {}, files: FROZEN_OFFERS, ...options });

export async function openBuild(weapon = '', options = {}) {
  const page = await visitPage(`build.html${weapon && `#${weapon}`}`, { settings: {}, ...options });
  if (weapon) await buildsReady(page);
  else await page.locator('#pick').waitFor();
  return page;
}

export async function buildsReady(page) {
  await page.locator('#result[aria-busy="false"] #answer:not([hidden]) .build').first().waitFor({ timeout: 40_000 });
}

export async function rankingReady(page) {
  await page.locator('#ranking li').first().waitFor({ timeout: 40_000 });
  await page.locator('#rankStatus').waitFor({ state: 'hidden' });
}

export const numberIn = (text) => Number(text.replace(/−/g, '-').replace(/[^\d.-]/g, ''));
export const sameSet = (page) => page.locator('.build').first().locator('.worn').innerText();

export async function setNumber(page, selector, value) {
  await page.locator(selector).fill(String(value));
  await page.keyboard.press('Enter');
}

export async function noSidewaysScroll(page) {
  const { wide, room } = await page.evaluate(() => ({ wide: document.documentElement.scrollWidth, room: innerWidth }));
  assert.ok(wide <= room, `the page is ${wide} px wide on a ${room} px screen`);
}

export const gameData = () => JSON.parse(readSite('data/mhn.json'));
export const savedBuild = ({ want = {}, without = [], ...rest }) => {
  const { skills } = gameData(), key = (name) => skills.find((s) => s.name === name).key;
  return { 'mhn-helper:build': JSON.stringify({ ...rest, want: Object.fromEntries(Object.entries(want).map(([name, level]) => [key(name), level])), skillsOut: without.map(key) }) };
};

export async function readCalculation(page) {
  const box = page.locator('.calculation').first();
  await box.locator('summary').click();
  return box.evaluate((node) => Object.fromEntries([...node.querySelectorAll('.step')].map((step) => [
    step.querySelector('h3').firstChild.textContent,
    { total: step.querySelector('h3 b')?.textContent, rows: [...step.querySelectorAll('li')].map((li) => [...li.children].map((x) => x.textContent)) },
  ])));
}
