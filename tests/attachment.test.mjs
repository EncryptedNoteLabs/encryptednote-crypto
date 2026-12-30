import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  encryptAttachment, decryptAttachment, encryptedAttachmentSize, encodeManifest,
  parseManifest, decryptNote, encryptNote,
} from "encryptednote-crypto";

const vector = JSON.parse(readFileSync(new URL("../test-vectors/attachment.json", import.meta.url)));
const entry = vector.manifest.files[0];
const frameBytes = 1024 * 1024;

test("reads a fixed SecretStream object from the existing writer", async () => {
  const bytes = Buffer.from(vector.ciphertextBase64, "base64");
  const blob = await decryptAttachment(new Blob([bytes]), entry);
  assert.equal(Buffer.from(await blob.arrayBuffer()).toString("hex"), vector.plaintextHex);
});

test("one password opens a message, an image and a document", async () => {
  const secret = { password: "fixture passphrase" };
  const objects = new Map();
  const entries = [];

  for (const name of ["bars.png", "itinerary.pdf"]) {
    const original = readFileSync(new URL("./fixtures/" + name, import.meta.url));
    const { ciphertext, metadata } = await encryptAttachment(new File([original], name));
    const id = crypto.randomUUID();

    objects.set(id, { ciphertext, original });
    entries.push({ id, name, ...metadata });
  }

  const note = await encryptNote(encodeManifest("Trip details", entries), secret);
  const plaintext = await decryptNote(note.encryptedContent, secret);
  const { message, files } = parseManifest(plaintext, [...objects.keys()]);

  assert.equal(message, "Trip details");
  assert.deepEqual(files.map(file => file.name), ["bars.png", "itinerary.pdf"]);
  assert.notEqual(files[0].key, files[1].key);

  for (const file of files) {
    const { ciphertext, original } = objects.get(file.id);
    const restored = await decryptAttachment(ciphertext, file);

    assert.deepEqual(Buffer.from(await restored.arrayBuffer()), original);
  }
});

test("reads arbitrary network chunks and exact or partial final frames", async () => {
  for (const size of [1, frameBytes, 2 * frameBytes + 1]) {
    const original = Buffer.alloc(size, 0xf1);
    const { metadata, ciphertext } = await encryptAttachment(new Blob([original]));

    assert.equal(ciphertext.size, size + 17 * Math.ceil(size / frameBytes));
    assert.equal(encryptedAttachmentSize(size), ciphertext.size);

    const raw = new Uint8Array(await ciphertext.arrayBuffer());
    const body = new ReadableStream({
      start(controller) {
        controller.enqueue(raw.subarray(0, 7));
        controller.enqueue(raw.subarray(7));
        controller.close();
      },
    });
    const output = await decryptAttachment(body, metadata);

    assert.deepEqual(Buffer.from(await output.arrayBuffer()), original);
    assert.equal(body.locked, false);
  }
});

test("rejects incomplete, damaged and surplus frames without returning a Blob", async () => {
  const { metadata, ciphertext } = await encryptAttachment(new Blob([new Uint8Array(frameBytes + 1)]));
  const bytes = new Uint8Array(await ciphertext.arrayBuffer());
  bytes[0] ^= 1;

  await assert.rejects(decryptAttachment(new Blob([bytes]), metadata));
  await assert.rejects(decryptAttachment(ciphertext.slice(0, -1).stream(), metadata));
  await assert.rejects(decryptAttachment(new Blob([ciphertext, "x"]).stream(), metadata));
  await assert.rejects(decryptAttachment(ciphertext.slice(0, frameBytes + 17), { ...metadata, size: frameBytes }));
  await assert.rejects(encryptAttachment(new Blob()));
});

test("validates v2 entries, duplicate IDs and correspondence with requested files", () => {
  const manifest = JSON.stringify(vector.manifest);
  assert.deepEqual(parseManifest(manifest, [entry.id]), vector.manifest);
  assert.throws(() => parseManifest(manifest, []));
  assert.throws(() => parseManifest(JSON.stringify({ ...vector.manifest, version: 1 })));
  assert.throws(() => encodeManifest("", [entry, entry]));
  assert.throws(() => encodeManifest("", [{ ...entry, key: "invalid" }]));
  assert.throws(() => encodeManifest("", [{ ...entry, size: 0 }]));
  assert.throws(() => encodeManifest("", [{ ...entry, extra: true }]));
});

test("malformed manifests do not expose plaintext through parser errors", () => {
  const marker = "synthetic-filename";

  assert.throws(() => parseManifest(marker), error => {
    assert.equal(error.message, "Invalid attachment manifest");
    assert.equal(error.cause, undefined);
    assert.ok(!error.stack.includes(marker));
    assert.ok(!JSON.stringify(error).includes(marker));

    return true;
  });
});
