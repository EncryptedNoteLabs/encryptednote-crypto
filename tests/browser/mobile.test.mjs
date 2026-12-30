import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { chromium, devices, webkit } from "playwright";

const origin = "https://crypto.test";
const imports = {
  "encryptednote-crypto": "/dist/index.js",
  "libsodium-sumo": "/sodium.mjs",
  "libsodium-wrappers-sumo": "/wrappers.mjs",
};
const assets = new Map([
  ["/sodium.mjs", fileURLToPath(import.meta.resolve("libsodium-sumo"))],
  ["/wrappers.mjs", fileURLToPath(import.meta.resolve("libsodium-wrappers-sumo"))],
  ["/checks.mjs", "tests/browser/checks.mjs"],
  ["/notes.json", "test-vectors/notes.json"],
  ["/attachment.json", "test-vectors/attachment.json"],
  ["/bars.png", "tests/fixtures/bars.png"],
  ["/itinerary.pdf", "tests/fixtures/itinerary.pdf"],
]);

for (const name of readdirSync("dist").filter(name => name.endsWith(".js"))) {
  assets.set("/dist/" + name, "dist/" + name);
}

for (const [engine, device] of [[chromium, "Pixel 8"], [webkit, "iPhone 15"]]) {
  test(`${engine.name()} with ${device} emulation`, { timeout: 180_000 }, async t => {
    const browser = await engine.launch({
      args: engine === chromium ? ["--enable-precise-memory-info"] : [],
    });
    t.after(() => browser.close());
    const page = await browser.newPage({ ...devices[device], serviceWorkers: "block" });
    let blocked = 0;

    // Serve only test assets in memory. No server, storage account or network access.
    await page.route("**/*", route => {
      const request = route.request();
      const url = new URL(request.url());

      if (url.origin === origin && request.method() === "GET" && !url.search) {
        if (url.pathname === "/") {
          return route.fulfill({
            contentType: "text/html",
            body: `<script type="importmap">${JSON.stringify({ imports })}</script>`,
          });
        }

        const path = assets.get(url.pathname);

        if (path) return route.fulfill({ path });
      }

      blocked++;

      return route.abort();
    });

    await page.goto(origin);
    const result = await page.evaluate(async () => {
      const { runChecks } = await import("/checks.mjs");

      return runChecks();
    });

    assert.equal(blocked, 0, "unexpected browser requests");
    t.diagnostic(JSON.stringify({ version: browser.version(), ...result }));
  });
}
