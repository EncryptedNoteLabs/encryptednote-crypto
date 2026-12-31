# Verify a build

Use a clean checkout and record the revision, Node.js and npm versions. The lockfile pins the compiler and dependency tree. Review the registry URLs and integrity fields before installation.

```sh
node --version
npm --version
npm ci --ignore-scripts
npm run typecheck
npm test
npm run verify:package
npm pack --dry-run
```

The tests import the built ESM entry point. The files in `tests/fixtures/` include locally generated JPEG and PNG test patterns, a one-page PDF itinerary, multilingual UTF-8 greetings, a ZIP of both documents and a silent H.264 MP4. The video spans two encryption frames. All fixtures work offline. The npm archive excludes the test suite and its media files.

The manifest in package.json limits what goes into the archive. Inspect the file list for unexpected code, credentials, environment files and local paths. To compare the distributed build, run the following in each of two independent clean copies with the same tool versions.

```sh
npm pack --ignore-scripts
tar -tf encryptednote-crypto-1.0.0.tgz
shasum -a 256 encryptednote-crypto-1.0.0.tgz
```

Compare hashes and investigate any differences in the archives before release. Check that the generated JavaScript and declarations correspond to the reviewed source. Consumers should verify the selected libsodium dependency versions too. The archive contains imports of external packages.

The browser and Node.js runtime must provide secure randomness, WebAssembly, UTF-8 encoding, Blob and Web Streams. When updating sodium.js, specifically verify the native SecretStream state disposal in src/attachment.ts against the installed wrapper. Keep the fixtures and verify both message modes and exact frame boundaries after any dependency change.

Confirm package ownership, license attribution and the security contact before a public release. Record the reviewed revision and archive digest with each release. Compare a downloaded package against the recorded digest before installing.

## Automated checks

The GitHub Actions workflow runs on pushes and pull requests with read-only repository access. Node 22 and 24 each install from the lockfile, check types, build, test and check the archive. Node 24 also runs the browser suite. The workflow has no publish step.

`npm run verify:package` builds the library, checks the exact packed file list, extracts the archive with `tar` and reads both fixed note examples through the extracted entry point. Its temporary directory uses the checkout's locked dependencies. Update the file list in `tests/package.mjs` when deliberately changing the archive. Before publishing, also check a fresh consumer install. A consumer can resolve a different transitive version of `libsodium-sumo` from the wrapper's allowed range.

## Browser verification

Run the [browser commands](../README.md#browser-checks) after installing dependencies. Linux CI adds `--with-deps` to the browser installation. Playwright intercepts page requests, supplies the compiled ESM files, sodium dependencies and fixtures, and fails the test on unexpected requests. No backend or credentials are needed.

The suite verifies the existing writer's examples, rejects a wrong password before retrying, and rejects a damaged attachment. It sends a PNG and PDF through both local key modes. The largest case keeps five encrypted 50 MiB objects in memory under one password and compares the restored contents one frame at a time.

The test prints timings in milliseconds. File timings exclude generating and comparing the data. The note timing includes both writing and reading the manifest. `wasmMiB` reports the current sodium heap capacity. `sampledHeapMiB` is the largest available JS heap sample after individual file operations, or null if unsupported. Neither measures peak device memory. Blobs and native allocations can consume additional memory. Host timings do not predict phone performance.

### Physical phone checklist

Before claiming mobile support, repeat these checks in iOS Safari and Android Chrome using synthetic data on a trusted test build. Record device, OS, browser, elapsed times, peak process memory if available and any reloads or stalls.

1. Read the fixed examples. Retry a password in the same tab and check that a damaged attachment yields no file.
2. Send a message with a PNG and PDF using each key mode. Open both on the other device and compare the bytes.
3. Start with one 50 MiB file. Then test five at once, processing them sequentially. Repeat after backgrounding the tab. Confirm the page stays responsive and each download finishes.

### Integration checks

- The current application allows up to five attachments, 50 MiB each, with a 250 MiB total. Enforce count and size limits in the application before processing. The library has no product quota.
- The strict link parser rejects query strings. The website adds `?via=qr` to QR links. Handle that exact marker in the application before calling the parser and keep the trusted origin check.
- The library preserves an initial U+FEFF in note text. The existing website reader strips it. Include this case when comparing text during migration.
