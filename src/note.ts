import sodium from "libsodium-wrappers-sumo";
import { concat, deriveLinkKey, derivePasswordKey, generateRandomKey, utf8 } from "./crypto.js";

const LINK = utf8.encode("xb1_");
const PASSWORD = utf8.encode("xa1_");

export interface EncryptedNote {
  encryptedContent: string;
  linkKey: string | null;
}

export type NoteSecret =
  | { linkKey: string; password?: never }
  | { password: string; linkKey?: never };

async function prepareKey(options?: { password: string }) {
  if (options === undefined) {
    const linkKey = await generateRandomKey();

    return { tag: LINK, salt: new Uint8Array(), key: deriveLinkKey(linkKey), linkKey };
  }

  const salt = sodium.randombytes_buf(16);

  return { tag: PASSWORD, salt, key: derivePasswordKey(options.password, salt), linkKey: null };
}

/** Only encryptedContent belongs in a storage request. */
export async function encryptNote(
  message: string,
  options?: { password: string },
): Promise<EncryptedNote> {
  if (typeof message !== "string") throw new TypeError("Expected a message");

  await sodium.ready;
  const nonce = sodium.randombytes_buf(24);
  const { tag, salt, key, linkKey } = await prepareKey(options);
  let plaintext;

  try {
    plaintext = utf8.encode(message);
    const ciphertext = sodium.crypto_aead_xchacha20poly1305_ietf_encrypt(
      plaintext, null, null, nonce, key,
    );
    const encryptedContent = sodium.to_base64(
      concat(tag, salt, nonce, ciphertext), sodium.base64_variants.URLSAFE_NO_PADDING,
    );

    return { encryptedContent, linkKey };
  } finally {
    sodium.memzero(key);
    if (plaintext) sodium.memzero(plaintext);
  }
}

export async function decryptNote(encryptedContent: string, secret: NoteSecret): Promise<string> {
  await sodium.ready;
  const variant = sodium.base64_variants.URLSAFE_NO_PADDING;
  const bytes = sodium.from_base64(encryptedContent, variant);
  const passwordMode = secret.password !== undefined;
  const tag = passwordMode ? PASSWORD : LINK;
  const nonceStart = tag.length + (passwordMode ? 16 : 0);
  const ciphertextStart = nonceStart + 24;

  if (
    bytes.length < ciphertextStart + 16 ||
    sodium.to_base64(bytes, variant) !== encryptedContent ||
    !tag.every((byte, index) => bytes[index] === byte) ||
    ("password" in secret && "linkKey" in secret)
  ) {
    throw new Error("Invalid note format or key type");
  }

  const key = passwordMode
    ? derivePasswordKey(secret.password, bytes.subarray(tag.length, nonceStart))
    : deriveLinkKey(secret.linkKey);

  try {
    const plaintext = sodium.crypto_aead_xchacha20poly1305_ietf_decrypt(
      null, bytes.subarray(ciphertextStart), null, bytes.subarray(nonceStart, ciphertextStart), key,
    );

    try {
      return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(plaintext);
    } finally {
      sodium.memzero(plaintext);
    }
  } finally {
    sodium.memzero(key);
  }
}
