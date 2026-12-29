import { openAsBlob } from "node:fs";
import { pipeline } from "node:stream/promises";
import { decryptAttachment, decryptNote, parseManifest } from "../dist/index.js";

async function main() {
  const args = process.argv.slice(2);

  if (process.stdin.isTTY || (args.length && (args.length !== 3 || args[0] !== "--attachment"))) {
    throw new Error("Invalid arguments");
  }

  let input = "";
  process.stdin.setEncoding("utf8");
  for await (const chunk of process.stdin) input += chunk;

  const { encryptedContent, secret } = JSON.parse(input);
  const plaintext = await decryptNote(encryptedContent, secret);

  if (!args.length) {
    process.stdout.write(plaintext);

    return;
  }

  if (process.stdout.isTTY) throw new Error("Redirect binary output");

  const [, id, path] = args;
  const file = parseManifest(plaintext).files.find(entry => entry.id === id);

  if (!file) throw new Error("Unknown attachment");

  const result = await decryptAttachment(await openAsBlob(path), file);
  await pipeline(result.stream(), process.stdout);
}

main().catch(() => {
  console.error("Unable to decrypt. Check the input and the offline instructions in README.md.");
  process.exitCode = 1;
});
