# Verify a build

Use a clean checkout and record the revision, Node.js and npm versions. The lockfile pins the compiler and dependency tree. Review the registry URLs and integrity fields before installation.

```sh
node --version
npm --version
npm ci --ignore-scripts
npm run typecheck
npm test
npm pack --dry-run
```

The tests import the built ESM entry point. The files in `tests/fixtures/` include locally generated JPEG and PNG test patterns, a one-page PDF itinerary, multilingual UTF-8 greetings, a ZIP of both documents and a silent H.264 MP4. The video spans two encryption frames. All fixtures work offline. The npm archive excludes the test suite and its media files.

The manifest in package.json limits what goes into the archive. Inspect the file list for unexpected code, credentials, environment files and local paths. To compare the distributed build, run the following in each of two independent clean copies with the same tool versions.

```sh
npm pack --ignore-scripts
tar -tf encryptednote-crypto-0.1.0.tgz
shasum -a 256 encryptednote-crypto-0.1.0.tgz
```

Compare hashes and investigate any differences in the archives before release. Check that the generated JavaScript and declarations correspond to the reviewed source. Consumers should verify the selected libsodium dependency versions too. The archive contains imports of external packages.

The browser and Node.js runtime must provide secure randomness, WebAssembly, UTF-8 encoding, Blob and Web Streams. When updating sodium.js, specifically verify the native SecretStream state disposal in src/attachment.ts against the installed wrapper. Keep the fixtures and verify both message modes and exact frame boundaries after any dependency change.

The package is marked private during review. Confirm package ownership, license attribution and the security contact before a public release. Record the reviewed revision and archive digest with each release.
