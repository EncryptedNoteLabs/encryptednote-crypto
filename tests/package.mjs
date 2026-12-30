import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

// Keep the extracted package under the project to resolve its locked dependencies.
const directory = mkdtempSync(".verify-");
const modules = ["attachment", "crypto", "index", "link", "manifest", "note"];
const expected = [
  "LICENSE", "README.md", "SECURITY.md", "THREAT-MODEL.md", "package.json",
  "docs/protocol.md", "docs/verification.md", "tools/decrypt.mjs",
  "test-vectors/attachment.json", "test-vectors/notes.json",
  ...modules.flatMap(name => [`src/${name}.ts`, `dist/${name}.js`, `dist/${name}.d.ts`]),
];

try {
  const [archive] = JSON.parse(execFileSync(process.execPath, [
    process.env.npm_execpath, "pack", "--ignore-scripts", "--json", "--pack-destination", directory,
  ], { encoding: "utf8" }));
  assert.deepEqual(archive.files.map(file => file.path).sort(), expected.sort());

  execFileSync("tar", ["-xzf", join(directory, archive.filename), "-C", directory]);
  const root = join(directory, "package");
  const entry = JSON.parse(readFileSync(join(root, "package.json"))).exports["."];
  const { decryptNote } = await import(pathToFileURL(join(root, entry.import)));
  const vectors = JSON.parse(readFileSync(join(root, "test-vectors/notes.json")));

  for (const { encryptedContent, secret, message } of vectors) {
    assert.equal(await decryptNote(encryptedContent, secret), message);
  }

  console.log(archive.filename, archive.integrity);
} finally {
  rmSync(directory, { recursive: true, force: true });
}
