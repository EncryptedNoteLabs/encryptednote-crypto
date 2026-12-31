async function loadCrypto() {
  return import("encryptednote-crypto").catch(() => {
    throw Object.assign(new Error("Encryption initialization failed"), { name: "crypto_init_failed" });
  });
}

export const encryptionService = {
  async generateRandomKey() {
    const { generateRandomKey } = await loadCrypto();
    return generateRandomKey();
  },

  async encryptNote(content, password) {
    const { encryptNote } = await loadCrypto();
    return encryptNote(content, password === undefined ? undefined : { password });
  },

  async decryptNote(encryptedContent, secret) {
    const { decryptNote } = await loadCrypto();
    return decryptNote(encryptedContent, secret);
  },

  async createLink(origin, noteId, note) {
    const { createShareLink } = await loadCrypto();
    return createShareLink(origin, noteId, note);
  },

  async parseLink(link, origin) {
    const { parseShareLink } = await loadCrypto();
    // Only the site's exact QR marker may precede the fragment.
    const normalized = link.replace(/^([^?#]+)\?via=qr(?=#|$)/, "$1");
    try {
      return parseShareLink(normalized, origin);
    } catch {
      return null;
    }
  },
};
