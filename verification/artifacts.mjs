import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";

const chunks = new URL("./.next/static/chunks/", import.meta.url);
const installed = new URL("./node_modules/encryptednote-crypto/", import.meta.url);
const source = new URL("../", import.meta.url);
const digest = bytes => createHash("sha256").update(bytes).digest("hex");

export class VerificationError extends Error {}

async function verifyArchive(label, url, integrity) {
  let bytes;
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(20_000) });
    if (!response.ok) throw new VerificationError(`${label} download failed (HTTP ${response.status})`);
    bytes = await response.arrayBuffer();
  } catch (error) {
    if (error instanceof VerificationError) throw error;
    throw new VerificationError(`Could not download the ${label} archive`);
  }

  const actual = "sha512-" + createHash("sha512").update(new Uint8Array(bytes)).digest("base64");
  if (actual !== integrity) throw new VerificationError(`${label} archive differs from the pinned checksum`);
}

export async function verifyPackage() {
  const manifest = base => JSON.parse(readFileSync(new URL("package.json", base)));
  const version = manifest(source).version;
  const lock = JSON.parse(readFileSync(new URL("./package-lock.json", import.meta.url)));
  const pinned = lock.packages["node_modules/encryptednote-crypto"];
  const installedVersion = manifest(installed).version;
  if (installedVersion !== version || pinned.version !== version) {
    throw new VerificationError(`Version mismatch. Source v${version}, npm v${installedVersion}, lockfile v${pinned.version}`);
  }

  const archive = `encryptednote-crypto-${version}.tgz`;
  const github = `https://github.com/EncryptedNoteLabs/encryptednote-crypto/releases/download/v${version}/${archive}`;
  const npm = `https://registry.npmjs.org/encryptednote-crypto/-/${archive}`;
  await Promise.all([
    verifyArchive("GitHub release", github, pinned.integrity),
    verifyArchive("npm package", npm, pinned.integrity),
  ]);

  const modules = base => readdirSync(new URL("dist/", base)).filter(name => name.endsWith(".js")).sort();
  const files = modules(source);
  if (!files.includes("index.js") || files.join() !== modules(installed).join()) {
    throw new VerificationError("Unexpected set of JavaScript modules");
  }
  for (const file of files) {
    const local = readFileSync(new URL("dist/" + file, source));
    const published = readFileSync(new URL("dist/" + file, installed));
    if (!local.equals(published)) throw new VerificationError("Rebuild differs from npm in " + file);
  }
  console.log("PASS GitHub and npm archives match the pinned SHA-512 checksum");
  console.log(`PASS Local build matches npm (${files.length} modules)`);

  return version;
}

const parts = { worker: "8691", crypto: "825", sodium: "e9345a2e" };

function identify(path) {
  const match = /^\/_next\/static\/chunks\/([a-f0-9]+)\.([a-f0-9]{16})\.js$/.exec(path);
  if (!match) return;
  const part = Object.keys(parts).find(key => parts[key] === match[1]);
  if (part) return { part, hash: match[2] };
}

function rebuilt(name) {
  const paths = readdirSync(chunks).filter(file => file.startsWith(parts[name] + ".") && file.endsWith(".js"));
  if (paths.length !== 1) throw new Error("Expected one local " + name + " chunk");
  return readFileSync(new URL(paths[0], chunks));
}

// Recreate build metadata locally. Never strip or rewrite bytes from the website.
export function verifyArtifacts(responses, workerURL, imports) {
  if (imports.length !== 2) throw new VerificationError("Unexpected worker dependency count");
  const assets = {};
  for (const url of [workerURL, ...imports]) {
    const info = identify(new URL(url).pathname);
    const bytes = responses.get(url);
    if (!info || !bytes || assets[info.part]) throw new VerificationError("Unexpected or missing worker script");
    assets[info.part] = { ...info, url, bytes };
  }
  const { worker, crypto, sodium } = assets;
  if (worker.url !== workerURL) throw new VerificationError("Unexpected worker URL");

  const localSodium = rebuilt("sodium").toString().replace(
    new URL("./node_modules/libsodium-sumo/", import.meta.url).href,
    "file:///vercel/build/node_modules/libsodium-sumo/",
  );
  const localWorker = rebuilt("worker").toString().replace(
    /\{825:"[a-f0-9]{16}",4337:"[a-f0-9]{16}"\}/,
    '{825:"' + crypto.hash + '",4337:"' + sodium.hash + '"}',
  );
  const expected = [[crypto, rebuilt("crypto")], [sodium, localSodium], [worker, localWorker]];
  return expected.map(([asset, bytes]) => {
    if (!asset.bytes.equals(Buffer.from(bytes))) {
      throw new VerificationError(asset.part + " bytes differ from the rebuild");
    }
    return digest(asset.bytes) + "  " + new URL(asset.url).pathname;
  }).join("\n");
}
