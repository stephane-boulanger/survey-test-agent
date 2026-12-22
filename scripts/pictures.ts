// Films the built demo page for the README, and takes the picture shown when the page is shared. Needs ffmpeg.
//
//   npm run build && node scripts/pictures.ts

import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "@playwright/test";
import { preview } from "vite";

const frames = mkdtempSync(join(tmpdir(), "frames-"));
const server = await preview({ logLevel: "error", preview: { host: "127.0.0.1", port: 0 } });
const address = server.resolvedUrls!.local[0]!;
const browser = await chromium.launch();
mkdirSync("docs", { recursive: true });

const page = await browser.newPage({ viewport: { width: 1200, height: 860 } });
await page.goto(address);
await page.locator(".rules").waitFor();
await page.waitForTimeout(400);

let n = 0;
const list: string[] = [];
/** One picture, shown for a time that does not depend on how fast this computer takes it. */
async function shot(seconds: number) {
  const file = join(frames, `${String(n++).padStart(3, "0")}.png`);
  await page.screenshot({ path: file });
  list.push(`file '${file}'\nduration ${seconds}`);
}
/** One picture each time the number of steps or the text of the page changes. */
async function follow(done: () => Promise<boolean>, seconds: number) {
  let last = "";
  while (!(await done())) {
    const now = await page.evaluate(() => {
      const survey = document.querySelector("iframe")?.contentDocument;
      return `${survey?.querySelector("h1")?.textContent} ${survey?.querySelectorAll(".pointed").length} ${survey?.querySelectorAll("input:checked").length} ${document.querySelectorAll(".steps li").length}`;
    });
    if (now !== last) await shot(seconds);
    last = now;
  }
}

await shot(1.8);
await page.getByRole("button", { name: "Watch the agent test it" }).click();
const run = page.getByRole("button", { name: "Run its test" });
await follow(() => run.isVisible(), 0.3);
await shot(2.6);
await run.click();
await page.getByRole("button", { name: /^Fix the bug/ }).waitFor();
await shot(2.2);
await page.getByRole("button", { name: /^Fix the bug/ }).click();
await page.locator(".result.passes").waitFor();
await shot(3.2);

writeFileSync(join(frames, "list.txt"), `${list.join("\n")}\n`);
execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", join(frames, "list.txt"), "-vf", "fps=10,scale=960:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=96[p];[b][p]paletteuse=dither=none:diff_mode=rectangle", "-loop", "0", "docs/demo.gif"]);

const card = await browser.newPage({ viewport: { width: 1280, height: 640 } });
await card.goto(address);
await card.locator(".rules").waitFor();
await card.addStyleTag({ content: ".top { display: none } .night { padding-top: 48px } h1 { font-size: 68px !important } .hero { grid-template-columns: 1fr !important } .hero p { font-size: 24px !important } .side h2 { font-size: 28px }" });
await card.waitForTimeout(300);
await card.screenshot({ path: "public/social.png" });

await browser.close();
await server.close();
console.log(`docs/demo.gif from ${n} pictures, public/social.png`);
