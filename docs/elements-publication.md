# Support element npm publication

The minimal npm distribution is `@stacksjs/support-elements`: five native stx custom elements, per-element ESM/declarations/CSS, the self-registering bundle, SSR helpers and Custom Elements Manifest. The hosted `createSupport` lazy loader remains a separate public asset. The publication checks require its native bundle to match the npm bundle exactly. No new loader facade is invented inside this npm package.

The public `alpha` tag points to `0.1.0-alpha.8`. The published `0.1.0-alpha.8` release includes agent typing, localized inline validation, personal ticket history, and shared ticket follow-ups. Package versions are independent of the site version. The publication workflow defaults to verification and dry run. Trusted Publishing is configured. Select `publish` only after approval of the specific version and archive digest. [Publication tracker](https://github.com/hqorgs/hq.support/issues/30)

The [alpha.9 candidate](https://github.com/hqorgs/hq.support/issues/122) contains
the new team header and motion updates. Use its own CI archive and digest for
verification. The hosted homepage now exercises keyboard selection of suggested
topics before the customer sends a message.

## Native fixes and publisher choice

The original native manifest advertised a nonexistent `dist/bundle.css`, invented declarations for an internal runtime, and mapped explicit `.js` imports through a suffix-doubling wildcard. The owning fix is in Stacks actions `library/manifest.ts` and `library/build.ts`: component exports are derived from emitted files; CSS aliases are only advertised when they exist. Both suffixless and explicit `.js` module imports have exact declaration targets. The bundled root already exported the component classes correctly. No stx emitter or app compiler patch was needed.

The workflow uses the retained-archive library release APIs from the installed Stacks actions package. Stacks validates the exact archive and passes its file path to npm with the `alpha` tag. It verifies the published bytes and tags, including when the publisher exits after the registry accepted an upload.

Bun still packs the reviewed candidate. The GitHub publish job uses Node.js 24 and npm 12.2.3 for npm trusted publishing. It requests the short-lived GitHub OIDC identity only in the publish job and installs dependencies with scripts disabled. npm generates and publishes provenance for successful trusted publication from this public repository. [npm trusted publishing](https://docs.npmjs.com/trusted-publishers/)

A first npm publication can receive the registry's initial `latest` tag in addition to the requested `alpha` tag. The verifier records actual tags and requires `alpha` to identify the exact version; it does not silently promote, remove tags or claim a stable release. Consumers in these checks pin the exact alpha version.

## Candidate preparation in main CI

After the native element build and Chromium compiler proof, [main CI](../.github/workflows/ci.yml) reads the version from `config/library.ts`, runs `scripts/support-elements-release.ts prepare`, and retains the package as `support-elements-<source SHA>` for 14 days.

The prepare command only replaces its dedicated generated release directory. It requires a real installed native actions package at least 0.75.581, with no workspace link. It also requires exactly one reviewed npm library, the pinned version and current Git SHA, all concrete export targets, standalone runtime imports, strict declarations, CEM tags, and no application/server/private files or known server-secret access markers. Lifecycle scripts and server/framework dependencies are refused.

Candidate preparation gives the generated library files a consistent non-executable mode. The Stacks library release API packs and retains the original bytes with Bun 1.4.5, which CI stores as `package.tgz`. `release.json` records source SHA, version, canonical archive SHA-256, every package file hash, every hosted file hash and the packer version. Bun 1.4.5 accepts the retained Bun 1.4.4 archive when its reviewed SHA-256 is supplied. The four passing compiler/browser journeys and hosted assets are retained with the candidate. Hosted asset hashes are checked against the native manifest, and the hosted immutable bundle must equal npm `dist/bundle.js`.

Before uploading, a clean disposable consumer installs the archive with scripts disabled and no app dependency aliases. It must be a real installed directory. Bun's installer-only `.bun-tag` marker is excluded from installation comparison; that filename is never allowed inside the reviewed archive. Strict TypeScript compilation uses the declarations with no ambient stubs and `skipLibCheck: false`, importing root, suffixless/explicit per-element modules and SSR. Actual Chromium imports the bundle and each of the five individual ESM modules in fresh contexts on a plain host, under strict script/style CSP. Exported constructors must match native registrations, create shadow roots and avoid customer-token reflection. External requests are blocked. Source and temporary consumer files are removed after verification.

## Reviewed publication and public readback

`.github/workflows/publish-elements.yml` accepts a successful main `ci_run_id`, the reviewed version and a boolean publish choice. By default it uses the exact dispatch commit and the version pinned in `config/library.ts`. The source check verifies the repository, main push, CI workflow path, completed success, and ownership of the unexpired artifact. Both jobs run the workflow code checked out from the current dispatch commit.

For an already reviewed archive whose source predates the dispatch, enter its exact `source_sha` and reviewed `archive_sha256` together with the original successful `ci_run_id` and version. The source must be an ancestor of the dispatch commit. The workflow downloads the artifact by its verified GitHub ID and compares the actual tarball SHA-256 with the supplied digest before the dry run and publication. The publish job requires that same artifact ID and checks that the version can advance the public `alpha` tag without moving it backward.

The workflow downloads that candidate from the verified run. It checks the hashes, then reruns the clean consumer and hosted browser checks against the downloaded assets using `SUPPORT_BROWSER_ASSETS` and `--skip-build`. CI and the publication verifier dry-run the original tarball through Stacks. Stacks uses the npm CLI for the dry run so the verification works without registry credentials.

```sh
bun --no-env-file scripts/support-elements-release.ts publish-dry-run
```

With the publish input selected, a separate job rechecks CI ownership and downloads the same artifact. Stacks sends the retained tarball directly and checks the registry receipt before the consumer verification. Publication requires an explicit workflow dispatch and a one-time npm package trust registration for the exact workflow. An npm maintainer approves the trust registration with two-factor authentication.

```sh
buddy release:bootstrap-npm --package @stacksjs/support-elements \
  --repository hqorgs/hq.support --workflow publish-elements.yml
```

The trust applies to the public component package with permission to publish. Buddy signs in through npm's browser flow into a throwaway npm configuration, because npm refuses trust changes, and even listing them, from a token that bypasses two-factor authentication (`401 You must be logged in to publish packages`, even with `--otp`). An automation token in `~/.npmrc` is that kind, so a plain `npm trust` fails with it. The repository moved from `stacksjs/hq.support`; Buddy revokes the trust in the old name, which GitHub's tokens no longer carry, before adding the new one. It needs Stacks after commit `c3575dc023`. [npm trust command](https://docs.npmjs.com/cli/commands/npm-trust/)

After acceptance, `scripts/support-elements-release.ts registry` validates the retained CI payload and calls the Stacks library registry reader. Stacks verifies the exact public archive and SHA-512 integrity, and requires the actual alpha tag. HQ.support then installs that exact registry version in a clean consumer, verifies the installed file hashes, and repeats strict declarations and six real-browser imports. The workflow's next step verifies the separate hosted loader against the identical bundle. Existing versions are never overwritten; public readback still must match the candidate before qualification succeeds.

Version metadata and tarball URLs can become readable at different times after upload. Public reads share a five-minute deadline, with a 15-second timeout per request including the response body. Stacks retries propagation-related 404s, network failures, 429s and 5xx responses. The minimum delay is five seconds, and a `Retry-After` value can extend it within the remaining budget. Authentication and authorization failures, redirects, malformed metadata, identity mismatches, changed bytes and incorrect alpha tags fail immediately. A deadline failure leaves public verification incomplete. Another upload or tag change requires a separate approved publication.

`release.json`, `consumer-report.json`, `publisher-dry-run-report.json`, `publication-report.json`, `registry-report.json` and the hosted Chromium reports and screenshots record the verification. Registry propagation failures or mismatched bytes fail qualification and preserve available reports. Rerun the readback to check an immutable version after a transient failure.

## Read-only verification of an existing publication

Dispatch `.github/workflows/verify-elements-registry.yml` on current reviewed `main` with an explicit historical `source_sha`, successful source `ci_run_id`, and exact published `version`. Supply `archive_sha256` for a reviewed Bun 1.4.4 archive. For the currently published alpha, use these values while its CI artifact is retained:

```text
source_sha: 1b0c05b1d03dbac874b3fd743018733fb42d30af
ci_run_id: 49707662485
version: 0.1.0-alpha.8
archive_sha256: 3681a4589d158f8617f22fbd11d50c8fdb1fe1991ad1b4e4cec7b5463d950f7e
```

The checkout is the dispatch's `github.sha`, so historical source cannot select executable verifier code. `verify-elements-registry-source.ts` imports the existing `assertElementsCiRun` and validates the original same-repository main push, exact source SHA, workflow path, completed success, and unique unexpired candidate. The candidate's own workflow-run ID, repository IDs, branch and source SHA must match. The workflow downloads that checked artifact ID from the original run and uses its original `release.json`, archive and hosted assets directly. It neither restores a publication directory nor rebuilds a candidate. The existing publisher's current-main/current-SHA gate remains unchanged.

The workflow uses only `contents: read` and `actions: read`. Its GitHub token is scoped to CI/artifact reads; public npm verification needs no npm credential. No publication, version/tag rewrite, provider request, DNS mutation or host deployment is involved. Runner-provided Chrome executes all six public package imports and the four existing hosted-loader journeys against the retained original bundle. The browser report checks individual ticket status on early alphas and exercises private ticket history starting with alpha.7.

`source-report.json` records source CI, artifact ID, immutable `sourceSha` and current `verifierSha` separately. A completed registry report also records both revisions and the canonical archive hash. The artifact archive and release provenance keep the historical source SHA. Reports and browser evidence are retained even when a later step fails. A green source gate alone does not establish a green registry/browser result. Native CI runs the registry boundary and workflow ownership tests through `./buddy test`, and `bun run typecheck:elements` checks the verifier scripts and their tests.

## Alpha.8 publication

npm accepted the digest-pinned archive above on December 16, 2026 UTC. The
[main build](https://github.com/hqorgs/hq.support/actions/runs/49707662485)
passed 145 tests. The [publication run](https://github.com/hqorgs/hq.support/actions/runs/49710741436)
authenticated through Trusted Publishing and advanced only the `alpha` tag.
The public SHA-512 metadata matched the archive. Tarball availability exceeded
the five-minute readback deadline. The subsequent [read-only verification](https://github.com/hqorgs/hq.support/actions/runs/49711758453)
confirmed the public archive, tag, clean install, strict consumer types, browser
imports and hosted loader. Never retry the upload of an accepted version.

The [npm publisher](https://www.npmjs.com/package/@stacksjs/support-elements/access)
uses GitHub owner `hqorgs`, repository `hq.support`, workflow `publish-elements.yml`,
a blank environment, and npm publish permission.

## Previous candidates

The first alpha.8 archive expired before publication. Its digest differs from
the uploaded release. [Earlier authorization check](https://github.com/hqorgs/hq.support/actions/runs/46181761260)

The reviewed `0.1.0-alpha.6` archive passed the publication dry run, including
clean consumer types, component imports, and the hosted loader. The live
upload reached npm and returned `ENEEDAUTH`. The public `alpha` tag stayed
on `0.1.0-alpha.1`. [Source CI](https://github.com/hqorgs/hq.support/actions/runs/46092019261) · [Publication dry run](https://github.com/hqorgs/hq.support/actions/runs/46093696425) · [Upload run](https://github.com/hqorgs/hq.support/actions/runs/46098718625)

The previous publication attempt used these reviewed inputs.

```text
version: 0.1.0-alpha.6
source_sha: 1e35dad2fb918a39f317c3708e6742ca97cd30da
ci_run_id: 46092019261
archive_sha256: 3d5173bc666ed21ab6a5350d83a9f18ef40b46daddf8967ae7b3a366a6bf2761
```

The earlier source `6fb11394806ce659abec5c7c806b99e01f2864dd` was held after focused-control and disabled-binding compiler defects were found. It was not the published candidate. Released stx 0.2.880 and Stacks 0.75.585 are installed without source aliases, package patches or workspace dependency links. Source [main CI 43623581540](https://github.com/hqorgs/hq.support/actions/runs/43623581540) at `f2faf6f414e257b80d0a648dbe723572fe17a51b` passed the strengthened compiler proof, 75 tests and native application browser journeys, retaining the exact publication candidate. [Dry run 43624504199](https://github.com/hqorgs/hq.support/actions/runs/43624504199) also passed.

[Publication run 43625621495](https://github.com/hqorgs/hq.support/actions/runs/43625621495) uploaded `@stacksjs/support-elements@0.1.0-alpha.0` successfully after operator authentication at 2026-11-14 18:20:04 UTC. The native publisher warned that registry processing can take minutes. The immediate readback at 18:20:05 UTC received metadata 404, so the run failed its post-publication gate after upload acceptance. This is a transient read failure following a successful upload, not an unpublished package or permission to republish.

Subsequent public metadata returned HTTP 200. [The hosted readback workflow](https://github.com/hqorgs/hq.support/actions/runs/43630101975) verified the original archive, public registry installation, strict consumer types, all five component imports and the hosted-loader Chromium journeys.

The `0.1.0-alpha.1` upload used the original archive from [main CI run 44951740948](https://github.com/hqorgs/hq.support/actions/runs/44951740948) at `53d8a7528c273cf59e5d2cecccddc6f30a9e4d33`. The exact registry archive matches SHA-256 `50370c514fdd5e3bb1ab1b3e235e4011ca3ec0b02ca62ab22862e81c73251b9a`. The clean consumer verified strict types and all six browser imports. [Hosted readback run 44958200298](https://github.com/hqorgs/hq.support/actions/runs/44958200298) records the public registry and hosted asset checks for this candidate.

npm rejected the `0.1.0-alpha.2` upload. The retained `0.1.0-alpha.3` candidate added locale and typing updates, and `0.1.0-alpha.4` added pagination for earlier customer messages. [Original alpha.2 publication run](https://github.com/hqorgs/hq.support/actions/runs/45933859947)
