import { assertLinkKey } from "./crypto.js";
import type { EncryptedNote } from "./note.js";

const noteIdPattern = /^[A-Za-z0-9_-]+$/;

function shareOrigin(value: string): string {
  const url = new URL(value);
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);

  if (url.protocol !== "https:" && !(local && url.protocol === "http:")) {
    throw new Error("Expected HTTPS or a local development origin");
  }

  if (url.username || url.password || url.href !== url.origin + "/") {
    throw new Error("Expected a plain origin");
  }

  return url.origin;
}

export function createShareLink(origin: string, noteId: string, note: EncryptedNote): string {
  if (typeof noteId !== "string" || !noteIdPattern.test(noteId)) throw new Error("Invalid note ID");

  const url = new URL("/view-note/" + noteId, shareOrigin(origin));

  if (note.linkKey !== null) {
    assertLinkKey(note.linkKey);
    url.hash = note.linkKey;
  }

  return url.href;
}

export function parseShareLink(link: string, expectedOrigin: string) {
  const url = new URL(link);
  const noteId = url.pathname.split("/")[2];

  if (
    url.origin !== shareOrigin(expectedOrigin) ||
    !noteId ||
    !noteIdPattern.test(noteId) ||
    url.pathname !== "/view-note/" + noteId ||
    link !== url.origin + url.pathname + url.hash
  ) {
    throw new Error("Invalid share link");
  }

  const linkKey = url.hash ? url.hash.slice(1) : null;
  if (linkKey !== null) assertLinkKey(linkKey);

  return { noteId, linkKey };
}
