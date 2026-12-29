import sodium from "libsodium-wrappers-sumo";

export const utf8 = new TextEncoder();

export function assertLinkKey(key: unknown): asserts key is string {
  if (typeof key !== "string" || !/^[A-Za-z0-9_-]{42}[AEIMQUYcgkosw048]$/.test(key)) {
    throw new Error("Invalid link key");
  }
}

export async function generateRandomKey(): Promise<string> {
  await sodium.ready;
  const bytes = sodium.randombytes_buf(32);

  try {
    return sodium.to_base64(bytes, sodium.base64_variants.URLSAFE_NO_PADDING);
  } finally {
    sodium.memzero(bytes);
  }
}

export function deriveLinkKey(linkKey: string): Uint8Array {
  assertLinkKey(linkKey);

  // xb1_ hashes the encoded key text, including its URL-safe alphabet.
  const input = utf8.encode(linkKey);

  try {
    return sodium.crypto_generichash(32, input, null);
  } finally {
    sodium.memzero(input);
  }
}

export function derivePasswordKey(password: string, salt: Uint8Array): Uint8Array {
  if (typeof password !== "string" || !password.length) throw new Error("A password is required");

  const input = utf8.encode(password);

  try {
    return sodium.crypto_pwhash(
      32, input, salt, 2, 64 * 1024 * 1024, sodium.crypto_pwhash_ALG_ARGON2ID13,
    );
  } finally {
    sodium.memzero(input);
  }
}

export function concat(...parts: Uint8Array[]): Uint8Array {
  const bytes = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;

  for (const part of parts) {
    bytes.set(part, offset);
    offset += part.length;
  }

  return bytes;
}
