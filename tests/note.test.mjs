import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import {
  createShareLink, decryptNote, encryptNote, generateRandomKey, parseShareLink,
} from "encryptednote-crypto";

const vectors = JSON.parse(readFileSync(new URL("../test-vectors/notes.json", import.meta.url)));
const origin = "https://example.test";
const id = "note_01";

test("reads fixed link and password examples from the existing writer", async () => {
  for (const { encryptedContent, secret, message } of vectors) {
    assert.equal(await decryptNote(encryptedContent, secret), message);
  }
});

const localizedMessages = [
  ["Japanese", "明日の朝、駅前のカフェで会いましょう。"],
  ["Simplified Chinese", "钥匙在蓝色花盆下面，记得锁门。"],
  ["Traditional Chinese", "請從圖書館旁的小巷進來。"],
  ["Polish", "Łódź pięknie wygląda w świetle księżyca."],
  ["Czech", "Příští zastávka je Jiřího z Poděbrad."],
  ["Greek", "Θα σε περιμένω στην είσοδο του μουσείου."],
  ["Bulgarian", "Ще се срещнем до жълтата къща."],
];

for (const [language, message] of localizedMessages) {
  test(`preserves ${language} text with a link key and a password`, async () => {
    const linked = await encryptNote(message);
    const secret = { password: "example passphrase" };
    const protectedNote = await encryptNote(message, secret);

    assert.equal(await decryptNote(linked.encryptedContent, { linkKey: linked.linkKey }), message);
    assert.equal(await decryptNote(protectedNote.encryptedContent, secret), message);
  });
}

test("preserves an emoji in a note", async () => {
  const message = "Good night 🌙";
  const note = await encryptNote(message);
  const restored = await decryptNote(note.encryptedContent, { linkKey: note.linkKey });

  assert.equal(restored, message);
});

test("new link keys stay in the fragment", async () => {
  const text = "สวัสดี\n\0";
  const note = await encryptNote(text);
  const next = await encryptNote(text);

  assert.notEqual(note.linkKey, next.linkKey);
  assert.notEqual(note.encryptedContent, next.encryptedContent);
  
  const url = createShareLink(origin, id, note);

  assert.equal(url, origin + "/view-note/" + id + "#" + note.linkKey);

  const { noteId, linkKey } = parseShareLink(url, origin);

  assert.equal(noteId, id);
  assert.equal(await decryptNote(note.encryptedContent, { linkKey }), text);
  await assert.rejects(decryptNote(note.encryptedContent, { linkKey: await generateRandomKey() }));
  await assert.rejects(decryptNote(note.encryptedContent, { password: linkKey }));
});

test("password mode omits the secret from results and links", async () => {
  const secret = { password: "  synthetic passphrase  " };
  const note = await encryptNote("", secret);

  assert.equal(note.linkKey, null);
  assert.deepEqual(Object.keys(note).sort(), ["encryptedContent", "linkKey"]);
  assert.equal(createShareLink(origin, id, note), origin + "/view-note/" + id);
  assert.deepEqual(parseShareLink(origin + "/view-note/" + id, origin), { noteId: id, linkKey: null });
  assert.equal(await decryptNote(note.encryptedContent, secret), "");

  await assert.rejects(decryptNote(note.encryptedContent, { password: secret.password.trim() }));
  await assert.rejects(encryptNote("example", { password: "" }));
});

test("rejects malformed envelopes, links and unexpected origins", async () => {
  const note = await encryptNote("hello");
  const url = createShareLink(origin, id, note);

  await assert.rejects(decryptNote("AAAA", { linkKey: note.linkKey }));
  await assert.rejects(decryptNote(note.encryptedContent.slice(0, -2), { linkKey: note.linkKey }));

  assert.throws(() => parseShareLink(url, "https://other.test"));
  assert.throws(() => parseShareLink(url.slice(0, -2), origin));
  assert.throws(() => parseShareLink(url.replace("#", "?key="), origin));
  assert.throws(() => createShareLink("http://example.test", id, note));
  assert.throws(() => createShareLink(origin, "../other", note));
});

test("offline tool takes secrets on stdin and does not print them on failure", () => {
  const run = input => spawnSync(process.execPath, ["tools/decrypt.mjs"], {
    input: JSON.stringify(input), encoding: "utf8",
  });
  const valid = run(vectors[0]);

  assert.equal(valid.status, 0);
  assert.equal(valid.stdout, vectors[0].message);

  const invalid = run({ encryptedContent: "invalid", secret: vectors[0].secret });

  assert.equal(invalid.status, 1);
  assert.equal(invalid.stdout, "");
  assert(!invalid.stderr.includes(vectors[0].secret.linkKey));
});

test("malformed links do not expose the input through parser errors", () => {
  const marker = "synthetic-fragment";
  const invalid = "invalid#" + marker;

  for (const parse of [
    () => parseShareLink(invalid, origin),
    () => parseShareLink(origin + "/view-note/example", invalid),
  ]) {
    assert.throws(parse, error => {
      assert.equal(error.message, "Invalid URL");
      assert.equal(error.cause, undefined);
      assert.ok(!error.stack.includes(marker));
      assert.ok(!JSON.stringify(error).includes(marker));

      return true;
    });
  }
});
