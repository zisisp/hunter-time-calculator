// Prints the web store's visible text, to compare a few prices with data/offers.json by eye.
// Needs Playwright, which cloud sessions have: node .claude/skills/update-offers/store-text.cjs [word to look for]
const { chromium } = require('playwright');

const STORE_URL = 'https://store.monsterhunternow.com/';
const LINES_AROUND = 8;

(async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    const response = await page.goto(STORE_URL, { waitUntil: 'domcontentloaded', timeout: 60_000 });
    if (!response?.ok()) throw new Error(`the store answered ${response?.status()}`);
    await page.waitForFunction(() => /\d[.,]\d\d/.test(document.body.innerText), null, { timeout: 30_000 });
    const lines = (await page.evaluate(() => document.body.innerText)).split('\n').map((l) => l.trim()).filter(Boolean);
    const word = process.argv[2]?.toLowerCase();
    const shown = word
      ? lines.filter((_, i) => lines.slice(Math.max(0, i - LINES_AROUND), i + LINES_AROUND + 1).some((l) => l.toLowerCase().includes(word)))
      : lines;
    console.log(shown.length ? shown.join('\n') : `"${word}" is not on the page.`);
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(`Could not read the store page: ${error.message}`);
  process.exitCode = 1;
});
