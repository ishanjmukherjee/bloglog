// Screenshots the page header and the grid into preview.png, the image link
// previews show. Expects the site served at PREVIEW_URL.
const { chromium } = require("playwright");

const URL = process.env.PREVIEW_URL || "http://localhost:8000/";

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({
    viewport: { width: 700, height: 900 },
    deviceScaleFactor: 3,
    colorScheme: "dark",
  });
  await page.goto(URL);
  await page.waitForSelector(".cell");
  await page.evaluate(() => document.fonts.ready);
  // Drop the log, and the space held for a scrollbar, which would put the
  // centered page on a half pixel.
  await page.evaluate(() => {
    document.querySelector(".log").remove();
    document.documentElement.style.scrollbarGutter = "auto";
  });
  await page.waitForTimeout(300);
  const main = await page.$("main");
  await main.screenshot({ path: "preview.png" });
  await browser.close();
})();
