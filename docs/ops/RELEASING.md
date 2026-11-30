# Releasing

**Policy: every feature release is tagged and published.** A feature is not
released until a tagged, versioned release exists and the running app reports that
version on its About page.

The reason is that Astraya's correctness claims are only meaningful about a
specific build. "The golden-chart gate is green" means nothing without a version to
attach it to, and the AGPL obliges us to offer users the source _for the instance
they are using_. Releasing per milestone keeps those anchored.

## Version numbering

Semantic versioning, with three rules:

- **Minor (`0.x.0`) — feature releases.** A release that adds a feature, a screen
  or a capability. The minor number moves up and the patch number returns to 0.
- **Patch (`0.x.y`) — fixes to existing features.** A release that corrects
  behaviour already shipped, without adding a feature. A wrong chart is a patch
  release, not something to hold for a feature release.
- **Major (`x.0.0`) — major changes.** Reserved for changes that alter the app as a
  whole. None is foreseen. The major number does not move until one is decided.

The highest change in a release sets its number. A release that contains a new
feature and fixes is a minor release. A release with only fixes is a patch release.
Only a major change makes a major release. The version is set by what the release
contains, not by a milestone. The table
below records which milestone each early release marked; it is history, not a plan.

| Milestone                             | Release  | Marks                                                    |
| ------------------------------------- | -------- | -------------------------------------------------------- |
| M0 Foundation, licence & architecture | `v0.1.0` | Ephemeris boundary verified against JPL Horizons         |
| M1 Delivery pipeline                  | `v0.2.0` | A pullable Docker image exists                           |
| M2 Time & place                       | `v0.3.0` | Birth moment resolves correctly, historical DST included |
| M3 Local-first data & people          | `v0.4.0` | People persist offline; the app is usable                |
| M4 Calculation core                   | `v0.5.0` | Full chart data: bodies, houses, aspects, dignities      |
| M5 Chart rendering                    | `v0.6.0` | The wheel is drawn                                       |
| M6 Progressions & returns             | `v0.7.0` | Predictive techniques                                    |
| M7 Interpretation                     | `v0.8.0` | The written report                                       |
| M8 Accounts, sync & export            | `v0.9.0` | Multi-device sync, sharing, export                       |
| M9 Polish & launch                    | `v1.0.0` | Accessible, fast, tested, deployed                       |

A release that ships a feature incomplete gets a minor bump and an honest changelog
entry saying what is missing. Patch releases happen whenever a correctness bug is
fixed, without waiting for a feature release — a wrong chart is not something to sit
on.

## Checklist

1. Every issue in the milestone is closed, or moved out with a reason.
2. `npm run check` is green (format, lint, typecheck, tests).
3. The **golden-chart gate** passes at its historical tolerance of 0.2″. This is
   never waived. If reference agreement has degraded, that is the release blocker.
4. `npm run ephe:sync` reports no digest change, or the change is explained in the
   changelog.
5. **`npm run docker:smoke` passes.** It builds the image locally and starts it the way
   the release workflow's smoke test does: the container must answer `/healthz` and
   serve its security headers. Never skip it: `npm run check` and the e2e suite run the
   server from the working tree, where every file exists, while the image copies only a
   named list of `src/` files, so a new server import can pass every other gate and
   still produce an image that crashes on start (v0.24.0 shipped exactly that).
   `test/docker-runtime-files.test.ts` catches the missing-file case in `npm run check`;
   the smoke run catches everything else about the image.
6. Bump `version` in `package.json` to the table's value. The hard-coded release
   badge in `README.md` follows it; `test/readme.test.ts` fails if it does not, so
   step 2 catches a forgotten bump.
7. `CHANGELOG.md` has a section for the release. Start from
   `npm run changelog:draft`, which groups conventional commit subjects since the
   last tag by change type, then **edit it for humans** — say what changed for a
   _user_, not which files moved. The draft is not written to the file on purpose: it
   guarantees nothing is forgotten, not that the result is worth reading. It also
   lists any commit whose subject did not parse, so nothing user-facing is dropped;
   CI rejects those on pull requests, so this should be empty.
8. Tag and push: `git tag -a v0.1.0 -m 'M0: foundation' && git push origin v0.1.0`.
   The tag triggers `.github/workflows/release.yml`. It runs `verify`, then `image`
   (which calls `docker.yml`), then `github-release`, which publishes the GitHub
   release with the changelog only after `verify` and `image` both succeed. The order
   is described under [Docker image tags](#docker-image-tags).
9. Close the milestone.
10. Confirm the deployed app's About page shows the new version and commit, and that
    `docker pull ghcr.io/nrosier/astraya:latest` gets that same version.
11. Record the manual UI/UX checks for the release in `docs/ui/UI-UX_RELEASE_CHECKS.md`:
    screen reader, 200 % zoom, forced colours, touch, reduced motion, keyboard only,
    and (after a shell, navigation, settings or chart-workflow change) the eight tasks.
    A row left "Not run" says why; it does not block the tag.

## Docker image tags

The image is `ghcr.io/nrosier/astraya` on the GitHub Container Registry, built for `linux/amd64` and
`linux/arm64` from a single `Dockerfile`.

| Trigger        | Tags pushed                                       | Notes                                  |
| -------------- | ------------------------------------------------- | -------------------------------------- |
| `v1.2.3` tag   | `1.2.3`, `1.2`, `1`, `latest`                     | Pin as tightly or loosely as you like  |
| `v1.2.3-rc.1`  | `1.2.3-rc.1` only                                 | A prerelease never moves a rolling tag |
| push to `main` | _none_ — the job doesn't run                      | Only tagged releases build and push    |
| pull request   | _none_ — amd64 built and smoke-tested, not pushed | A fork PR cannot push to the registry  |

`latest` is set by an explicit condition in the workflow rather than by
`docker/metadata-action`'s automatic behaviour, which would also move it for a
prerelease tag.

On a pull request, `docker.yml` (job `pr-image`) builds the amd64 image, loads it, and
runs the health, CSP and revision-label checks. Nothing is pushed or signed.

On a `v*` tag, `release.yml` runs the jobs in this order:

1. `verify`: the full check, the tag/version match, the build and the release notes.
   Nothing is published yet.
2. `image` (needs `verify`, so a tag that fails `verify` publishes no image). It calls
   `docker.yml` and runs three jobs:
   - `build` pushes the amd64 and arm64 candidate by digest only, with no tag.
   - `smoke` runs the child image for each architecture, selected from the index by
     digest, on a runner of its own architecture: `/healthz`, the CSP header and the
     revision label.
   - `publish` runs only after both smokes pass. It signs the index digest with Cosign,
     points `latest` and the version tags at that digest, and reads every tag back to
     check it resolves to it.
3. `github-release` (needs `verify` and `image`): creates the GitHub release only after
   the image job succeeded.

A failed smoke leaves no consumer tag and no GitHub release. A failure in `publish`
before its tag step does the same. A failure in its final tag check comes after the
tags have been written, so `latest` and the version tags may already point at the
new digest. An untagged candidate digest may remain in GHCR in every failure case.

Recovery: a failed smoke or a failed publish is fixed by releasing a new patch tag.
Published tags are never moved. Fix the problem on `main`, bump the patch version, and
tag again (for example `v1.2.4` after a failed `v1.2.3`).

A pushed image that cannot serve a request is worse than a failed build, because it
looks like success. That is why the smoke test runs before any tag is written.

Every pushed image is signed with keyless Cosign by digest; consumers verify it as
described in [IMAGE-VERIFICATION.md](IMAGE-VERIFICATION.md).

Credentials come from the workflow's built-in `GITHUB_TOKEN`, granted
`packages: write` on the `image` job. There are no registry secrets to set up or
rotate. The package must be public for `docker pull` to work without a login.

## Correctness note

The release workflow runs the full check suite itself and refuses to publish if it
fails. That is intentional duplication: a release must never be able to escape the
gate because someone tagged in a hurry.
