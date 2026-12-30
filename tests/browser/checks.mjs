import sodium from "libsodium-wrappers-sumo";
import {
  createShareLink, decryptAttachment, decryptNote, encodeManifest, encryptAttachment,
  encryptedAttachmentSize, encryptNote, parseManifest, parseShareLink,
} from "encryptednote-crypto";

const MiB = 1024 * 1024;

function check(condition, message) {
  if (!condition) throw new Error(message);
}

async function expectRejection(operation) {
  try {
    await operation;
  } catch {
    return;
  }

  throw new Error("Invalid input was accepted");
}

async function checkExistingShares() {
  const notes = await (await fetch("/notes.json")).json();
  const attachment = await (await fetch("/attachment.json")).json();

  for (const { encryptedContent, secret, message } of notes) {
    if (secret.password) {
      await expectRejection(decryptNote(encryptedContent, { password: "incorrect" }));
    }

    check(await decryptNote(encryptedContent, secret) === message, "Existing note changed");
  }

  const bytes = Uint8Array.from(atob(attachment.ciphertextBase64), char => char.charCodeAt(0));
  const restored = await decryptAttachment(new Blob([bytes]), attachment.manifest.files[0]);
  const plain = new Uint8Array(await restored.arrayBuffer());
  const hex = Array.from(plain, byte => byte.toString(16).padStart(2, "0")).join("");

  check(hex === attachment.plaintextHex, "Existing attachment changed");
  bytes[0] ^= 1;
  await expectRejection(decryptAttachment(new Blob([bytes]), attachment.manifest.files[0]));
}

async function compareFiles(expected, actual) {
  check(actual.size === expected.size, "File size changed");

  for (let offset = 0; offset < expected.size; offset += MiB) {
    const end = offset + MiB;
    const original = new Uint8Array(await expected.slice(offset, end).arrayBuffer());
    const restored = new Uint8Array(await actual.slice(offset, end).arrayBuffer());

    for (let i = 0; i < original.length; i++) {
      if (original[i] !== restored[i]) throw new Error("File content changed");
    }
  }
}

async function roundTrip(files, options) {
  const message = "Meeting details";
  const objects = new Map();
  const entries = [];
  let encryptMs = 0;
  let decryptMs = 0;
  let maxSampledHeap = 0;

  function sampleHeap() {
    maxSampledHeap = Math.max(maxSampledHeap, performance.memory?.usedJSHeapSize ?? 0);
  }

  for (const file of files) {
    const start = performance.now();
    const { ciphertext, metadata } = await encryptAttachment(file);
    encryptMs += performance.now() - start;
    sampleHeap();
    check(ciphertext.size === encryptedAttachmentSize(file.size), "Incorrect encrypted size");

    const id = crypto.randomUUID();
    objects.set(id, { ciphertext, file });
    entries.push({ id, name: file.name, ...metadata });
  }

  const start = performance.now();
  const note = await encryptNote(encodeManifest(message, entries), options);
  const link = createShareLink(location.origin, "sample", note);
  const { linkKey } = parseShareLink(link, location.origin);
  check(options ? linkKey === null : !!linkKey, "Incorrect link mode");
  const text = await decryptNote(note.encryptedContent, options ?? { linkKey });
  const manifest = parseManifest(text, [...objects.keys()]);
  const noteMs = performance.now() - start;
  check(manifest.message === message, "Message changed");

  for (const entry of manifest.files) {
    const { ciphertext, file } = objects.get(entry.id);
    check(file.name === entry.name, "Filename changed");
    const start = performance.now();
    const restored = await decryptAttachment(ciphertext.stream(), entry);
    decryptMs += performance.now() - start;
    sampleHeap();
    await compareFiles(file, restored);
    objects.delete(entry.id);
  }

  return {
    encryptMs: Math.round(encryptMs),
    decryptMs: Math.round(decryptMs),
    noteMs: Math.round(noteMs),
    wasmMiB: sodium.libsodium.HEAPU8.byteLength / MiB,
    sampledHeapMiB: maxSampledHeap ? Math.round(maxSampledHeap / MiB) : null,
  };
}

function largeFile(index) {
  const block = new Uint8Array(MiB).fill(index + 1);
  const blocks = Array.from({ length: 50 }, (_, frame) => {
    block[0] = frame;

    return new Blob([block]);
  });

  return new File(blocks, `sample-${index}.bin`);
}

export async function runChecks() {
  await checkExistingShares();
  const files = [];

  for (const name of ["bars.png", "itinerary.pdf"]) {
    const data = await (await fetch("/" + name)).blob();
    files.push(new File([data], name));
  }

  const secret = { password: "synthetic fixture password" };
  const link = await roundTrip(files);
  const password = await roundTrip(files, secret);
  const maximum = await roundTrip(Array.from({ length: 5 }, (_, i) => largeFile(i)), secret);

  return { link, password, maximum };
}
