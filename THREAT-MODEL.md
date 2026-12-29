# Threat model

The goal is to keep note contents, filenames and file keys confidential from a storage service that receives only encrypted objects and the encrypted note. The recipient needs the matching link key or separately shared password. The client and its source of randomness must be trustworthy.

## Boundaries

- Anyone who obtains a complete generated-key link can use it while the service allows access. Page scripts, extensions, clipboard tools, history and shared screenshots can expose a fragment. The origin check requires a trusted origin supplied by the caller.
- Password confidentiality depends on password strength and the channel used to share it. Use a unique high-entropy passphrase. No account password is required by this package.
- Encryption authenticates content under the selected secret. It does not establish sender identity. The envelope does not bind an account, origin, note ID, expiry or view limit. The application handles authorization, replay, deletion and access windows.
- Servers may observe file counts and sizes, ciphertext lengths, timestamps, identifiers and network information. This package adds no padding to disguise lengths.
- Once recipients have the ciphertext and secret, they can retain copies. Expiry cannot erase data already delivered. Applications must decide what to store, log or report.
- File authenticity says nothing about whether opening it is safe. Treat filenames as untrusted data. Do not auto-open attachments or use received names directly as filesystem paths.
- File encryption uses bounded plaintext frames but retains a complete output Blob. Callers must impose byte and count limits and plan for cancellation. Password derivation also needs memory and can block the calling thread.
- The implementation clears temporary byte arrays and releases stream state where possible. JavaScript strings, runtime copies, Blobs and WebAssembly memory can persist. Complete erasure cannot be guaranteed.

## Review scope

Review the source, pinned dependencies, package contents and consuming application independently. A matching package build cannot establish which code a live website served, how the backend retained data, or whether a client sent secrets elsewhere. No independent security audit is claimed.
