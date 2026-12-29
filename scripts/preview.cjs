// Screenshots the page header and the grid into preview.png, the image link
// previews show, at 1200x630, the shape large link previews use. Expects the
// site served at PREVIEW_URL.
const { chromium } = require("playwright");

const URL = process.env.PREVIEW_URL || "http://localhost:8000/";

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({
    viewport: { width: 800, height: 420 },
    deviceScaleFactor: 1.5,
    colorScheme: "dark",
  });
  await page.goto(URL);
  await page.waitForSelector(".cell");
  await page.evaluate(() => document.fonts.ready);
  // Drop the log and the list of years, then center what is left, with cells as
  // large as the height allows. The space held for a scrollbar would put the
  // centered page on a half pixel.
  await page.addStyleTag({
    content: `
      html { scrollbar-gutter: auto; }
      main { --cell: 32px; align-content: center; height: 100vh; padding-block: 0; }
      .log, .years { display: none; }
    `,
  });
  await page.waitForTimeout(300);
  await page.screenshot({ path: "preview.png" });
  await browser.close();
})();
