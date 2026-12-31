# EncryptedNote Crypto

A standalone TypeScript implementation of the EncryptedNote message, share-link and attachment formats. It uses [libsodium](https://doc.libsodium.org/) in browsers and Node.js. All inputs and outputs stay with the caller. The library has no account, storage, analytics or network integration.

Version 1.0 defines the stable [public API](src/index.ts). No independent security audit has been completed. See the [threat model](THREAT-MODEL.md) for the scope and limitations of this client library.

## Verify the library version on encryptednote.com

[Run the verifier](https://github.com/EncryptedNoteLabs/encryptednote-crypto/tree/main/verification) to check whether the encryption code on encryptednote.com matches the version published on GitHub and npm. It compares both release archives, rebuilds the library and checks the JavaScript that Chromium loads when creating and opening test notes. It also confirms that the worker produces the ciphertext submitted by the editor and decrypts the note shown to the recipient.

The check covers the observed Simple and Secure note flows. It cannot establish what every visitor receives or how the rest of the website handles data.

## Install

Use an ESM project with Node.js 22.13 or later, or a browser bundler with WebAssembly support. To install the published version, run

```sh
npm install --save-exact encryptednote-crypto@1.0.0
```

For a local checkout, follow the steps below. In the browser, run password derivation in a worker to keep the interface responsive. Only send ciphertext and the required public metadata to storage.

## Compatibility

Applications using 0.1.0 can upgrade without changing calls, links or stored data. The 1.0.0 release keeps the same implementation and dependencies.

- The 1.x API covers the functions and TypeScript types exported from `encryptednote-crypto`. Import from the package root. Internal files and exact error messages may change.
- Package versions and [wire formats](docs/protocol.md) are independent. The 1.x reader supports generated-key notes (`xb1_`), password notes (`xa1_`) and version 2 attachment manifests. A package upgrade does not require re-encryption.
- Share links use a trusted origin and no query string. Applications that add a QR marker should remove only their known marker before parsing. Message decoding preserves a leading U+FEFF character.

## Review locally

Use Node.js 22.13 or later and npm. Run these commands from the package directory.

```sh
npm ci --ignore-scripts
npm run typecheck
npm test
npm run verify:package
```

The tests build the ESM modules and exercise the package entry point. Imports in the examples resolve locally after building. See [build verification](docs/verification.md) for comparing two builds and reviewing the npm archive.

The file tests in `tests/files.test.mjs` encrypt and restore JPEG, PNG, PDF, ZIP, MP4 and multilingual text files with both generated keys and passwords. They compare every recovered byte with the original. Run `npm run build` and then `node --test tests/files.test.mjs` to check just these files.

### Browser checks

Run the same mobile profiles as CI from the package directory.

```sh
npx --no-install playwright install --only-shell chromium webkit
npm run test:browser
```

Playwright runs Chromium with a Pixel 8 profile and WebKit with an iPhone 15 profile. The tests serve synthetic fixtures in memory and check existing shares, password retries, corrupted files, mixed attachments and a 250 MiB note. See [verification](docs/verification.md#browser-verification) for measurement limits and the physical phone checklist.

| Start here | What to review |
| --- | --- |
| [Public API](src/index.ts) | Exports and types |
| [Key derivation](src/crypto.ts) | Random link keys, BLAKE2b and Argon2id |
| [Notes](src/note.ts) | XChaCha20-Poly1305 envelopes and key handling |
| [Links](src/link.ts) | URL construction, fragment parsing and origin checks |
| [Attachments](src/attachment.ts) | SecretStream frame boundaries, authentication and completion |
| [Manifest](src/manifest.ts) | Filenames, attachment metadata and object IDs |

## Send a note

```js
import { encryptNote, createShareLink, parseShareLink, decryptNote } from "encryptednote-crypto";

const origin = "https://example.test";
const note = await encryptNote("Meet at 7");
// Send only note.encryptedContent to storage. Use the returned ID here.
const link = createShareLink(origin, "example123", note);
const { linkKey } = parseShareLink(link, origin);
if (!linkKey) throw new Error("Missing link key");
const message = await decryptNote(note.encryptedContent, { linkKey });
```

Treat the complete link as a secret. Never log or serialize the whole result of `encryptNote` into a storage request. Supply the expected origin from trusted configuration when parsing links.

## Use a separate password

```js
import { encryptNote, createShareLink, decryptNote } from "encryptednote-crypto";

async function example(password) {
  const note = await encryptNote("Meet at 7", { password });
  const link = createShareLink("https://example.test", "example123", note);
  const message = await decryptNote(note.encryptedContent, { password });

  return { link, message };
}
```

The returned link has no fragment. Share the password through a separate channel. An empty password is rejected. Use a worker in interactive browser applications because Argon2id runs synchronously once the library is ready.

## Include a file or image

```js
import {
  encryptAttachment, decryptAttachment, encodeManifest, parseManifest,
  encryptNote, decryptNote,
} from "encryptednote-crypto";

const file = new Blob(["sample"]);
const { ciphertext, metadata } = await encryptAttachment(file);
// Upload ciphertext only. Substitute the actual object UUID below.
const id = "8e38e5d4-62e9-4c1b-824b-d153c61d82da";
const entry = { id, name: "sample.txt", ...metadata };
const note = await encryptNote(encodeManifest("One file", [entry]));

if (!note.linkKey) throw new Error("Missing link key");

const json = await decryptNote(note.encryptedContent, { linkKey: note.linkKey });
const manifest = parseManifest(json, [id]);
const restored = await decryptAttachment(ciphertext.stream(), manifest.files[0]);
```

The manifest contains file keys. Store it only inside the encrypted note. Pass the expected object IDs to the parser when available. A recipient can supply a Blob or a readable byte stream. Each operation produces one complete Blob. Process files sequentially and enforce resource limits at the application boundary.

## Protect a message, an image and a file with one password

Pass two `File` objects from a file picker, such as `map.png` and `itinerary.pdf`. Each attachment gets its own random key. The password protects the message, filenames and both keys together in the encrypted note.

This example uses a local `Map` in place of object storage. In an application, upload each ciphertext and use the object UUID returned by storage.

```js
import {
  encryptAttachment, encodeManifest, encryptNote, createShareLink,
  decryptNote, parseManifest, decryptAttachment,
} from "encryptednote-crypto";

async function prepareTripNote(password, image, documentFile) {
  const objects = new Map();
  const files = [];

  for (const file of [image, documentFile]) {
    const { ciphertext, metadata } = await encryptAttachment(file);
    const id = crypto.randomUUID();
    objects.set(id, ciphertext);
    files.push({ id, name: file.name, ...metadata });
  }

  const manifest = encodeManifest("Meet at the marked entrance at 7.", files);
  const note = await encryptNote(manifest, { password });
  const link = createShareLink("https://example.test", "trip123", note);

  return { link, encryptedContent: note.encryptedContent, objects };
}

async function openTripNote(password, encryptedContent, objects) {
  const json = await decryptNote(encryptedContent, { password });
  const { message, files } = parseManifest(json, [...objects.keys()]);

  return {
    message,
    attachments: files.map(file => ({
      name: file.name,
      open: () => decryptAttachment(objects.get(file.id), file),
    })),
  };
}
```

Send the link and password separately. The recipient enters the password once to read the message and see the filenames. When they select an attachment, call `await attachment.open()` on that entry to get its decrypted Blob. Opening one attachment leaves the other encrypted.

## Offline decryption

After installation and build, the local tool needs no network. Provide a JSON object on standard input containing `encryptedContent` and `secret`. Use either `{"linkKey":"…"}` or `{"password":"…"}` for the secret. Never put a real secret in command arguments. To try a public fixture, run

```sh
node -p 'JSON.stringify(require("./test-vectors/notes.json")[0])' | node tools/decrypt.mjs
```

To decrypt one already downloaded object using its encrypted note, pipe the same input to

```sh
node tools/decrypt.mjs --attachment OBJECT_UUID encrypted.bin > recovered.bin
```

Use a fresh output path and a private directory. The tool writes plaintext to stdout. For notes containing files, plain note output includes the full manifest and its keys. The tool cannot fetch a note from a link. Piping secrets through a trusted process avoids leaving them in a command history.

## Details

Read the [wire format](docs/protocol.md), [threat model](THREAT-MODEL.md), [reporting policy](SECURITY.md) and [license](LICENSE). The examples in [test-vectors](test-vectors/) use public, synthetic secrets.
