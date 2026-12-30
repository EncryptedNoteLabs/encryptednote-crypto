import sodium from "libsodium-wrappers-sumo";
import { validateMetadata, type AttachmentMetadata } from "./manifest.js";

const FRAME_BYTES = 1024 * 1024;
const OVERHEAD = 17;

export function encryptedAttachmentSize(size: number): number {
  const length = size + Math.ceil(size / FRAME_BYTES) * OVERHEAD;

  if (!Number.isSafeInteger(size) || size < 1 || !Number.isSafeInteger(length)) {
    throw new RangeError("Invalid attachment size");
  }

  return length;
}

function frameTag(final: boolean) {
  return final
    ? sodium.crypto_secretstream_xchacha20poly1305_TAG_FINAL
    : sodium.crypto_secretstream_xchacha20poly1305_TAG_MESSAGE;
}

function frameBlob(bytes: Uint8Array): Blob {
  // Blob snapshots the frame before the caller clears its buffer.
  if (!(bytes.buffer instanceof ArrayBuffer)) throw new Error("Unexpected frame buffer");

  return new Blob([new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength)]);
}

// sodium.js 0.8.4 returns a native pointer without a public stream disposer.
function releaseStream(state: unknown) {
  const { libsodium } = sodium as unknown as {
    libsodium: {
      HEAPU8: Uint8Array;
      _crypto_secretstream_xchacha20poly1305_statebytes(): number;
      _free(pointer: number): void;
    };
  };

  if (typeof state !== "number") throw new Error("Unknown stream state");

  const length = libsodium._crypto_secretstream_xchacha20poly1305_statebytes();
  libsodium.HEAPU8.fill(0, state, state + length);
  libsodium._free(state);
}

export async function encryptAttachment(file: Blob): Promise<{
  ciphertext: Blob;
  metadata: AttachmentMetadata;
}> {
  const expectedSize = encryptedAttachmentSize(file.size);
  await sodium.ready;

  const key = sodium.crypto_secretstream_xchacha20poly1305_keygen();
  let stream;

  try {
    stream = sodium.crypto_secretstream_xchacha20poly1305_init_push(key);
    const { state, header } = stream;
    const frames: Blob[] = [];

    for (let offset = 0; offset < file.size; offset += FRAME_BYTES) {
      const end = Math.min(file.size, offset + FRAME_BYTES);
      const chunk = new Uint8Array(await file.slice(offset, end).arrayBuffer());

      try {
        const frame = sodium.crypto_secretstream_xchacha20poly1305_push(
          state, chunk, null, frameTag(end === file.size),
        );
        frames.push(frameBlob(frame));
      } finally {
        sodium.memzero(chunk);
      }
    }

    const ciphertext = new Blob(frames, { type: "application/octet-stream" });

    if (ciphertext.size !== expectedSize) throw new Error("Attachment size changed");

    const variant = sodium.base64_variants.ORIGINAL;

    return {
      ciphertext,
      metadata: {
        size: file.size,
        key: sodium.to_base64(key, variant),
        header: sodium.to_base64(header, variant),
      },
    };
  } finally {
    sodium.memzero(key);
    if (stream) releaseStream(stream.state);
  }
}

// Network chunks can split a frame or contain several frames.
async function* readFrames(body: ReadableStream<Uint8Array>, size: number) {
  const frame = new Uint8Array(Math.min(size, FRAME_BYTES) + OVERHEAD);
  const reader = body.getReader();
  let remaining = size;
  let filled = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      let offset = 0;

      while (offset < value.length) {
        if (!remaining) throw new Error("Unexpected trailing data");

        const length = Math.min(remaining, FRAME_BYTES);
        const target = length + OVERHEAD;
        const count = Math.min(target - filled, value.length - offset);

        frame.set(value.subarray(offset, offset + count), filled);
        filled += count;
        offset += count;

        if (filled === target) {
          remaining -= length;
          yield { bytes: frame.subarray(0, target), length, final: remaining === 0 };
          filled = 0;
        }
      }
    }

    if (remaining) throw new Error("Incomplete encrypted attachment");
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

/** Returns a Blob only after the authenticated final frame and end of input. */
export async function decryptAttachment(
  ciphertext: Blob | ReadableStream<Uint8Array>,
  metadata: AttachmentMetadata,
): Promise<Blob> {
  validateMetadata(metadata);
  const { size, key, header } = metadata;
  const expected = encryptedAttachmentSize(size);

  if ("size" in ciphertext && ciphertext.size !== expected) throw new Error("Incorrect attachment size");

  const body = "stream" in ciphertext ? ciphertext.stream() : ciphertext;
  await sodium.ready;

  const variant = sodium.base64_variants.ORIGINAL;
  const rawKey = sodium.from_base64(key, variant);
  let state;

  try {
    state = sodium.crypto_secretstream_xchacha20poly1305_init_pull(
      sodium.from_base64(header, variant), rawKey,
    );
  } finally {
    sodium.memzero(rawKey);
  }

  try {
    const parts: Blob[] = [];

    for await (const frame of readFrames(body, size)) {
      const result = sodium.crypto_secretstream_xchacha20poly1305_pull(state, frame.bytes, null);

      if (!result) throw new Error("Invalid attachment");

      try {
        if (result.tag !== frameTag(frame.final) || result.message.length !== frame.length) {
          throw new Error("Invalid attachment frame");
        }

        parts.push(frameBlob(result.message));
      } finally {
        sodium.memzero(result.message);
      }
    }

    return new Blob(parts, { type: "application/octet-stream" });
  } finally {
    releaseStream(state);
  }
}
