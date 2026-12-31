# Verify the encryption running on encryptednote.com

Does the website actually use the published library? This check follows a synthetic note through the encryption worker in Chromium. It compares the JavaScript responses with a local build and checks the inputs and outputs of the running worker. The website supplies no trusted checksum.

## Run it yourself

Use a fresh checkout of this public repository, Node.js 24 and npm. Review the scripts and lockfiles before running them. The verifier was added after the v1.0.0 release, so use the repository's main branch for these commands. No EncryptedNote account, private website source, API credentials or local server is required.

```sh
git clone https://github.com/EncryptedNoteLabs/encryptednote-crypto.git
cd encryptednote-crypto
git rev-parse HEAD
git diff --exit-code v1.0.0 HEAD -- src tsconfig.json
npm ci --ignore-scripts
npm ci --ignore-scripts --prefix verification
npx --no-install playwright install --only-shell chromium
npm run verify:website
```

Stop if the source comparison reports differences. The current build targets [v1.0.0](https://github.com/EncryptedNoteLabs/encryptednote-crypto/releases/tag/v1.0.0). The separate lockfile under `verification/` keeps the website compiler out of the library's runtime dependencies.

Expect two package checks, three browser SHA-256 digests, four passing note checks and exit code 0. The final comparison appears only after every check passes.

```text
PASS simple encrypt
PASS simple decrypt
PASS secure encrypt
PASS secure decrypt

EncryptedNote Crypto
GitHub release:    v1.0.0
npm package:       v1.0.0
encryptednote.com: note workers match the v1.0.0 build
```

The browser contacts the live site for pages and static assets. It uses random test data, intercepts the note API locally and blocks analytics. No production note is needed. Do not supply a personal note, password or share URL. Keep browser debug logs and tracing disabled.

## What the verifier checks

1. **GitHub, npm and local source.** [The verifier](artifacts.mjs) downloads the release archive from GitHub and the corresponding package from the npm registry. Both must match the SHA-512 checksum in the verification lockfile. It also compares every compiled JavaScript module from the local TypeScript build byte for byte with the installed npm package.
2. **Browser code.** A [minimal Next.js build](next.config.js) compiles the public [worker](worker.js) and [adapter](adapter.js) with the npm library and both pinned sodium packages. No private website code is needed. The fixture page only causes Webpack to build the worker.
3. **Loaded scripts.** [Playwright](check.mjs) opens the live editor and recipient pages in fresh browser contexts. It records the active worker URL and the two resources loaded inside that worker. The downloaded bytes for each must match the reconstructed files. All four checks must see the same scripts.
4. **Actual use.** The verifier observes messages inside the worker and pairs requests with responses by ID. For creation, the worker must receive the test message and return the same ciphertext intercepted in the outgoing API request. The locally compiled library must decrypt it using the generated link or separate password. For opening, the local library creates a different encrypted note. The observed worker must receive that ciphertext and return the text displayed by the page.

### Build details

Webpack assigns numeric module and chunk IDs based on the complete application. The fixture specifies those public IDs explicitly. The library chunk must match byte for byte without changes. Two build details are reconstructed on the local side only.

- The sodium chunk embeds a file URL. The comparison substitutes the production build directory `file:///vercel/build/` for the local fixture directory in that URL.
- The worker references two generated filenames. The comparison inserts the two observed 16-character hexadecimal filename suffixes into that lookup table. Both referenced files must independently match the local build.

The verifier leaves all downloaded bytes untouched. The SHA-256 values identify the responses observed during that run. They are different from the checksum of an npm archive.

## Interpreting results

The website result identifies a matching build. Multiple releases can produce identical browser code.

A pass provides evidence for the browser, time and note flows observed. Other scripts can access a message before encryption or after decryption. The test does not cover the backend, every visitor, attachments, alternative browser paths, or the security of the algorithms. It is not a security audit.

A failure means verification is incomplete. Check the site availability, browser installation, package versions and build output. A site update can change the worker, module IDs, dependency paths or interface labels. Review the differences before updating the recipe. Do not accept new hashes from the site as proof. For a public report, include the verifier commit, UTC time, tool versions, failed step and script digests. Omit browser logs and note data.
