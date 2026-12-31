# Release 1.0.0

This is a manual release. The CI workflow only verifies builds. Use the same commit for the GitHub release and the npm package.

## Check the candidate

1. Verify the GitHub owner is EncryptedNoteLabs, the MIT notice is correct and the reporting mailbox in SECURITY.md is monitored. Review the history and files that will become public.
2. Confirm both Node jobs passed for the commit you intend to release. In a clean checkout, follow the [build verification steps](docs/verification.md), including browser tests.
3. Run `npm login --registry=https://registry.npmjs.org/` and `npm whoami --registry=https://registry.npmjs.org/`. Check that the intended publisher is signed in with two-factor authentication. The unscoped package name is independent of the GitHub organization. Recheck the [npm listing](https://www.npmjs.com/package/encryptednote-crypto) before publishing. Stop if another maintainer owns it.

For this candidate, verify the packed archive from the repository root. If the digest differs, investigate and review the new artifact before publishing.

```sh
echo 'a43432f0dfd8931f548bc307e63e7857566d33b63911eba0bf0a9af95be1c53d  encryptednote-crypto-1.0.0.tgz' | shasum -a 256 -c -
npm publish ./encryptednote-crypto-1.0.0.tgz --access public --dry-run
```

## Publish manually

Publish the verified archive using the [npm instructions](https://docs.npmjs.com/creating-and-publishing-unscoped-public-packages/). Publishing an archive uses the files it already contains. Run all checks before this step.

```sh
npm publish ./encryptednote-crypto-1.0.0.tgz --access public
npm view encryptednote-crypto@1.0.0 version dist.integrity maintainers dist-tags --registry=https://registry.npmjs.org/
```

Check the returned integrity against the local `npm pack --json` output. Create the GitHub release with tag `v1.0.0` on the verified commit. Include the archive SHA-256, npm link, test results and [review limitations](THREAT-MODEL.md#review-scope).

Download the GitHub asset and run `npm pack encryptednote-crypto@1.0.0 --ignore-scripts` in separate empty directories. Verify both SHA-256 digests against the reviewed archive above. Check that the npm `latest` tag resolves to `1.0.0`.

## Test an installation

In a separate empty test directory, run

```sh
npm install --ignore-scripts --save-exact encryptednote-crypto@1.0.0
node --input-type=module -e 'import { encryptNote, decryptNote } from "encryptednote-crypto"; const note = await encryptNote("test"); if (await decryptNote(note.encryptedContent, {linkKey: note.linkKey}) !== "test") throw Error("Round trip failed")'
```
