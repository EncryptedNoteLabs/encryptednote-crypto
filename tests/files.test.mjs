import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  decryptAttachment, decryptNote, encodeManifest, encryptAttachment,
  encryptedAttachmentSize, encryptNote, parseManifest,
} from "encryptednote-crypto";

const fixtures = [
  ["pattern.jpg", "image/jpeg"],
  ["bars.png", "image/png"],
  ["itinerary.pdf", "application/pdf"],
  ["documents.zip", "application/zip"],
  ["motion.mp4", "video/mp4"],
  ["greetings.txt", "text/plain"],
];

for (const [name, type] of fixtures) {
  const original = readFileSync(new URL("./fixtures/" + name, import.meta.url));
  const file = new File([original], name, { type });

  for (const mode of ["link key", "password"]) {
    test(`${name} survives a ${mode} round trip byte for byte`, async () => {
      const { ciphertext, metadata } = await encryptAttachment(file);
      const id = crypto.randomUUID();
      const manifest = encodeManifest("Travel plans", [{ id, name: file.name, ...metadata }]);
      const options = mode === "password" ? { password: "fixture passphrase" } : undefined;
      const note = await encryptNote(manifest, options);

      assert.equal(ciphertext.size, encryptedAttachmentSize(original.length));
      assert.equal(note.linkKey === null, mode === "password");

      const secret = options ?? { linkKey: note.linkKey };
      const plaintext = await decryptNote(note.encryptedContent, secret);
      const { message, files } = parseManifest(plaintext, [id]);
      const [entry] = files;

      assert.equal(message, "Travel plans");
      assert.equal(entry.name, name);
      assert.equal(entry.size, original.length);

      const restored = await decryptAttachment(ciphertext.stream(), entry);
      const bytes = Buffer.from(await restored.arrayBuffer());

      assert.ok(bytes.equals(original), name + " changed during the round trip");
    });
  }
}
