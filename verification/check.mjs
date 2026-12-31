import { randomUUID } from "node:crypto";
import { chromium } from "playwright";
import { decryptNote, encryptNote } from "../dist/index.js";
import { VerificationError, verifyArtifacts, verifyPackage } from "./artifacts.mjs";

const origin = "https://encryptednote.com";
let step = "comparing the local build with GitHub and npm";

function check(condition) {
  if (!condition) throw new Error("Verification failed");
}

// Observe calls inside the actual dedicated worker, independently of the page.
async function observe(worker, operation) {
  await worker.evaluate(operation => {
    const requests = new Map();
    const results = new Map();
    self.addEventListener("message", ({ data }) => {
      if (data.type === operation) requests.set(data.id, data.payload);
    });
    const send = self.postMessage.bind(self);
    self.postMessage = (reply, ...args) => {
      if (reply.type === "result") results.set(reply.id, reply.result);
      return send(reply, ...args);
    };
    // An async handler can send the reply before our message listener runs.
    self.observations = () => Array.from(requests, ([id, input]) => ({ input, output: results.get(id) }));
  }, operation);
}

async function verifyFlow(browser, mode, operation) {
  const page = await browser.newPage({ serviceWorkers: "block" });
  page.setDefaultTimeout(15000);
  const id = randomUUID();
  const message = randomUUID();
  const password = mode === "secure" ? randomUUID() : undefined;
  const writing = operation === "encrypt";
  const path = writing ? "/" : "/view-note/" + id;
  const note = writing ? null : await encryptNote(message, password ? { password } : undefined);
  const scripts = new Map();
  const submissions = [];
  let views = 0;

  step = "loading the " + mode + " " + operation + " page";
  await page.context().route("**/*", async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin !== origin) return route.abort();

    if (url.pathname === "/api/notes/create" && writing && request.method() === "POST") {
      submissions.push(request.postDataJSON().encryptedContent);
      return route.fulfill({ status: 201, json: { id } });
    }
    if (url.pathname === "/api/notes/get" && !writing && url.searchParams.get("id") === id) {
      return route.fulfill({ json: { id, type: mode, viewCount: 0, maxViews: 1 } });
    }
    if (url.pathname === "/api/notes/view" && !writing && request.method() === "POST") {
      views++;
      return route.fulfill({ json: { encryptedContent: note.encryptedContent, viewCount: 1, noteDeleted: true } });
    }
    if (url.pathname === "/api/ping") return route.fulfill({ json: { recorded: false } });
    if (request.method() !== "GET") return route.abort();

    if (url.pathname.startsWith("/_next/static/")) {
      if (!url.pathname.endsWith(".js")) return route.continue();
      const response = await route.fetch({ maxRedirects: 0 }).catch(() => null);
      if (response?.status() !== 200) return route.abort();
      const bytes = await response.body();
      const previous = scripts.get(request.url());
      if (previous && !previous.equals(bytes)) return route.abort();
      scripts.set(request.url(), bytes);
      return route.fulfill({ response });
    }
    if (url.pathname === path && !url.search && request.isNavigationRequest()) return route.continue();
    return route.abort();
  });

  try {
    const [worker] = await Promise.all([
      page.waitForEvent("worker"),
      page.goto(origin + path + (note?.linkKey ? "#" + note.linkKey : "")),
    ]);
    await observe(worker, operation);
    if (writing) {
      step = "submitting a synthetic " + mode + " note";
      const editor = page.getByLabel("Secret message content");
      await editor.click();
      await editor.fill(message);
      if (password) {
        await page.getByRole("switch", { name: "Custom encryption key" }).click();
        await page.getByPlaceholder("Enter your encryption key").fill(password);
      }
      await page.getByRole("button", { name: "Share encrypted secret" }).click();
      await page.getByRole("heading", { name: "Note created" }).waitFor();
    } else {
      step = "opening a synthetic " + mode + " note";
      if (password) await page.getByLabel("Decryption key input").fill(password);
      await page.getByRole("button", { name: password ? "Decrypt and open note" : "Open note" }).click();
      await page.getByText(message, { exact: true }).waitFor();
    }

    step = "comparing the " + operation + " worker and its dependencies";
    check(page.workers().length === 1);
    const imports = await worker.evaluate(() => performance.getEntriesByType("resource").map(entry => entry.name));
    const report = verifyArtifacts(scripts, worker.url(), imports);
    step = "checking the " + mode + " " + operation + " worker result";
    const calls = await worker.evaluate(() => self.observations());
    check(calls.length === 1);
    const [{ input, output }] = calls;
    if (writing) {
      check(input.content === message && input.customKey === password);
      check(submissions.length === 1 && submissions[0] === output.encryptedContent);
      const link = new URL(await page.getByLabel("Shareable link").inputValue());
      check(link.origin === origin && link.pathname === "/view-note/" + id && !link.search);
      check(link.hash === (password ? "" : "#" + output.linkKey));
      const secret = password ? { password } : { linkKey: link.hash.slice(1) };
      check(await decryptNote(submissions[0], secret) === message);
    } else {
      check(views === 1 && input.encryptedContent === note.encryptedContent && output === message);
    }
    return report;
  } finally {
    await page.close();
  }
}

let browser;
try {
  const version = await verifyPackage();
  step = "launching Chromium";
  browser = await chromium.launch();
  let verified;
  for (const mode of ["simple", "secure"]) {
    for (const operation of ["encrypt", "decrypt"]) {
      const report = await verifyFlow(browser, mode, operation);
      if (!verified) {
        verified = report;
        console.log("SHA-256 of browser responses\n" + report);
      }
      if (report !== verified) throw new VerificationError("Scripts changed between checks");
      console.log("PASS", mode, operation);
    }
  }
  console.log("\nEncryptedNote Crypto");
  console.log(`GitHub release:    v${version}`);
  console.log(`npm package:       v${version}`);
  console.log(`encryptednote.com: note workers match the v${version} build`);
} catch (error) {
  // Browser errors may contain full URLs, passwords and note contents.
  console.error("Could not verify the website while " + step + ".");
  if (!browser && error instanceof Error && error.message.includes("Executable doesn't exist")) {
    console.error("Playwright couldn't find Chromium. Run these commands from the repository root:");
    console.error("  npx --no-install playwright install --only-shell chromium");
    console.error("  npm run verify:website");
  }
  if (error instanceof VerificationError) console.error(error.message);
  process.exitCode = 1;
} finally {
  await browser?.close();
}
