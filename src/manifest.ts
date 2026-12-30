export interface AttachmentMetadata {
  size: number;
  key: string;
  header: string;
}

export interface FileEntry extends AttachmentMetadata {
  id: string;
  name: string;
}

export interface Manifest {
  version: 2;
  message: string;
  files: FileEntry[];
}

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function validateMetadata(file: AttachmentMetadata): void {
  if (
    !Number.isSafeInteger(file.size) ||
    file.size < 1 ||
    typeof file.key !== "string" ||
    !/^[A-Za-z0-9+/]{42}[AEIMQUYcgkosw048]=$/.test(file.key) ||
    typeof file.header !== "string" ||
    !/^[A-Za-z0-9+/]{32}$/.test(file.header)
  ) {
    throw new Error("Invalid attachment metadata");
  }
}

function validateManifest(value: Manifest): void {
  if (
    !value ||
    value.version !== 2 ||
    typeof value.message !== "string" ||
    !Array.isArray(value.files) ||
    !value.files.length ||
    Object.keys(value).length !== 3
  ) {
    throw new Error("Invalid attachment manifest");
  }

  const ids = new Set<string>();

  for (const file of value.files) {
    if (
      !file ||
      typeof file.id !== "string" ||
      !uuid.test(file.id) ||
      ids.has(file.id) ||
      typeof file.name !== "string" ||
      !file.name ||
      Object.keys(file).length !== 5
    ) {
      throw new Error("Invalid attachment entry");
    }

    validateMetadata(file);
    ids.add(file.id);
  }
}

/** The returned JSON contains keys. Encrypt it as the note plaintext. */
export function encodeManifest(message: string, files: FileEntry[]): string {
  const manifest: Manifest = { version: 2, message, files };
  validateManifest(manifest);

  return JSON.stringify(manifest);
}

export function parseManifest(text: string, expectedIds?: readonly string[]): Manifest {
  let value: Manifest;

  try {
    value = JSON.parse(text);
  } catch {
    // JSON parser errors can quote plaintext or attachment keys.
    throw new Error("Invalid attachment manifest");
  }

  validateManifest(value);

  if (expectedIds) {
    const expected = new Set(expectedIds);

    if (
      expected.size !== expectedIds.length ||
      expected.size !== value.files.length ||
      value.files.some(file => !expected.has(file.id))
    ) {
      throw new Error("Attachment IDs do not match");
    }
  }

  return value;
}
