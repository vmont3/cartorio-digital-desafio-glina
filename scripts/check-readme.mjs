import fs from 'node:fs';
import { chromium } from 'playwright';

// Local asset preview, not an emulation of GitHub's Markdown renderer.
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage();
  for (const width of [1200, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await page.setContent('<style>body{margin:16px;background:#fff}img{width:100%;height:auto}</style>' +
      ['abertura', 'percurso'].map(name => `<img alt="${name}" src="data:image/svg+xml;base64,${fs.readFileSync(`docs/readme/${name}${width < 600 ? '-mobile' : ''}.svg`).toString('base64')}">`).join(''));
    await page.screenshot({ path: `docs/readme/preview-${width}.png`, fullPage: true });
    console.log(width, await page.locator('img').evaluateAll(images => images.every(image => image.complete && image.naturalWidth > 0)));
  }
} finally {
  await browser.close();
}
const markdown = fs.readFileSync('README.md', 'utf8');
const references = [...markdown.matchAll(/(?:src="([^"]+)"|\]\(([^)]+)\))/g)]
  .map(match => match[1] || match[2]).filter(value => !value.startsWith('#') && !value.includes('://'));
const missing = references.filter(value => !fs.existsSync(value));
console.log('Missing local references:', missing);
console.log('Emoji present:', /\p{Extended_Pictographic}/u.test(markdown));
if (missing.length || /\p{Extended_Pictographic}/u.test(markdown)) process.exitCode = 1;
