# Wire format

All lengths below are bytes. Strings use UTF-8 with no trimming or Unicode normalization. The note envelope and link key use URL-safe Base64 without padding. The tag is part of the binary envelope before Base64 encoding.

## Messages

| Mode | Decoded bytes, in order |
| --- | --- |
| Generated key | ASCII `xb1_`, nonce (24), ciphertext with authentication tag (16 bytes of overhead) |
| Password | ASCII `xa1_`, salt (16), nonce (24), ciphertext with authentication tag (16 bytes of overhead) |

Both modes use [XChaCha20-Poly1305-IETF](https://doc.libsodium.org/secret-key_cryptography/aead/chacha20-poly1305/xchacha20-poly1305_construction) with a 32-byte key, a fresh random nonce and no additional authenticated data. The reader requires the supplied secret type to match the envelope tag.

- Generated key mode encodes 32 random bytes as 43 characters. Derive the encryption key by hashing the **UTF-8 text of those 43 characters** with unkeyed BLAKE2b, requesting 32 bytes of output.
- Password mode derives 32 bytes with libsodium [crypto_pwhash](https://doc.libsodium.org/password_hashing/default_phf), Argon2id v1.3, opslimit 2, memlimit 67,108,864 bytes and a fresh random salt. These parameters are fixed for `xa1_`.
- Share links use `/view-note/{id}#<linkKey>` or `/view-note/{id}` for password mode. IDs use ASCII letters, digits, underscore and hyphen. Parsing checks a caller-provided origin and rejects query strings. HTTPS is required outside loopback development.

## Attachments

Encrypt each nonempty file independently with [libsodium SecretStream](https://doc.libsodium.org/secret-key_cryptography/secretstream). Each file gets a fresh random key and stream header. Encrypt consecutive 1,048,576-byte plaintext frames, using a shorter last frame if needed. Use no additional data. Apply TAG_MESSAGE to each nonfinal frame and TAG_FINAL to the last, including an exact multiple of the frame size.

Concatenate the resulting ciphertext frames in order. The stream header is inside the manifest. For a file of size N, object length is `N + 17 * ceil(N / 1048576)`. A stream reader reassembles frames independently of transport chunk boundaries and verifies lengths, tags and end of input. It releases the Blob to the caller only after successful completion.

The note plaintext for an attachment share is a JSON object with version 2, a message string (possibly empty), and a nonempty files array. Each entry has exactly five fields.

| Field | Meaning |
| --- | --- |
| id | Unique object UUID |
| name | Original nonempty filename, treated as untrusted text |
| size | Positive original byte length |
| key | 32 bytes, standard Base64 with padding |
| header | 24 bytes, standard Base64 |

Only v2 attachments are supported. Version 2 describes the attachment manifest. The outer note still uses either of the two message tags above. Plain text shares skip the manifest. The application indicates when to parse one.

## Fixed examples

[notes.json](../test-vectors/notes.json) contains both message modes and their expected plaintext. [attachment.json](../test-vectors/attachment.json) contains a plaintext manifest, a Base64-encoded encrypted object and the expected bytes in hexadecimal. These synthetic fixtures came from the existing sender implementation. Encryption generates fresh randomness, so repeat verification by decrypting the fixed examples and comparing plaintext bytes.
