import { encryptionService } from "./adapter.js";

async function run(request) {
  switch (request.type) {
    case "encrypt":
      return encryptionService.encryptNote(request.payload.content, request.payload.customKey);
    case "decrypt":
      return encryptionService.decryptNote(request.payload.encryptedContent, request.payload.secret);
    case "createLink":
      return encryptionService.createLink(request.payload.origin, request.payload.noteId, request.payload.note);
    case "parseLink":
      return encryptionService.parseLink(request.payload.link, request.payload.origin);
    case "generateKey":
      return encryptionService.generateRandomKey();
  }
}

self.onmessage = async event => {
  const { data } = event;
  try {
    const result = await run(data);
    self.postMessage({ id: data.id, type: "result", result });
  } catch (error) {
    self.postMessage({
      id: data.id,
      type: "error",
      initializationFailed: error instanceof Error && error.name === "crypto_init_failed",
      error: "Could not process note",
    });
  }
};
