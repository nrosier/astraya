# Security scans

`.github/workflows/security-scan.yml` runs three scanners and reports to GitHub Code Scanning (#1279). The scan job reports only; a separate `Security gate` job fails a pull request on new findings that the reviewed baseline does not cover (#2128).

## What runs

| Step          | Tool                                | Output                                                                                                         |
| ------------- | ----------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| SBOM          | Syft (`anchore/sbom-action`)        | `sbom.cyclonedx.json` (CycloneDX JSON), uploaded as the `sbom-cyclonedx` artifact.                             |
| CVE scan      | Grype (`anchore/scan-action`)       | Scans the SBOM, writes `grype-results.sarif`; `fail-build: false`.                                             |
| Cross-check   | Trivy (`aquasecurity/trivy-action`) | Filesystem scan for CVEs, secrets and IaC/Dockerfile misconfiguration, `trivy-results.sarif`, `CRITICAL,HIGH`. |
| Code Scanning | `github/codeql-action/upload-sarif` | Both SARIF files, in the categories `grype-engine` and `trivy-engine`.                                         |
| Tracking      | `actions/github-script`             | Scheduled runs only; see below.                                                                                |

Triggers: push to `main`, pull request to `main`, Mondays 04:00 UTC, and `workflow_dispatch`.

The Grype, Trivy and upload steps use `if: always()`, and each upload also checks that its file exists, so one scanner failing does not stop the other engine or its upload. Every action is pinned to a full commit SHA with the version as a comment.

Syft is pinned to `v1.57.0` (`syft-version` on `anchore/sbom-action`) and Grype to `v0.121.2` (`grype-version` on `anchore/scan-action`), the latest releases at the time of the change. Bump both together with the action SHAs.

## Download retries (#1279)

Syft, Grype and Trivy each download a binary (and Grype its vulnerability database) at run time. Those downloads have failed with HTTP 504 from github.com and with a Grype checksum mismatch after a partial download. Each of the three scanner steps therefore runs as up to three attempts of the same pinned action, with a 2 minute backoff before attempt 2 and a 5 minute backoff before attempt 3. The scan job `timeout-minutes` is 60: the worst case is 21 minutes of backoff (3 scanners x 7 minutes), plus 9 attempts at about 2 minutes each (18 minutes), plus about 5 minutes for checkout, artifact and SARIF uploads, which is 44 minutes, leaving a 16 minute margin. Attempts 1 and 2 are `continue-on-error`; attempt 3 is not, so a download that keeps failing still fails the job. Before a Grype or Trivy retry the previous SARIF output is deleted, so a partial file is never uploaded. Each retry re-fetches its download; nothing is cached between attempts. Tool versions, `severity-cutoff`, `fail-build` and Trivy's `exit-code` are unchanged.

## Decisions (#1279)

- Label: the existing `risk:security`; no `security` label was created.
- Trivy scan type: filesystem (`fs`) only. It reads the `Dockerfile` as a misconfiguration target but does not build the image; the image is already scanned by Harbor and the Docker workflow.
- Pull requests: report only in the scan job (#1279), reversed for new findings by the `Security gate` job (#2128, see below). The scanners' own `fail-build: false` and `exit-code: '0'` are unchanged; the gate reads their SARIF output.

## Weekly tracking issue

A scheduled run counts results in both SARIF files whose rule `security-severity` is 7.0 or higher (GitHub's High threshold); a result whose rule has no score counts too. With a count of zero nothing happens. Otherwise it looks for an open issue titled `Security scan: High or Critical findings` labelled `risk:security` and updates its body, or creates it if none exists, so there is never a duplicate. The body links to the Security tab for the itemised alerts.

## Pull-request gate (#2128)

The `Security gate` job (`gate` in the workflow) runs on pull requests only. It needs the `scan` job, downloads the `scan-sarif` artifact (both SARIF files) and runs `node scripts/security-gate.mjs --baseline .github/security-baseline.json grype-results.sarif trivy-results.sarif`.

Policy (owner decision on #2128): the job fails on

- any newly found Trivy secret result, and
- any new Grype or Trivy result whose rule `security-severity` is 7.0 or more and that names a fixed version.

A finding is identified by its `ruleId` plus the first `physicalLocation.artifactLocation.uri`. A finding below 7.0, or one with no fixed version, does not fail the gate; the weekly tracking issue still counts it.

| Exit code | Meaning                                                                                                                         |
| --------- | ------------------------------------------------------------------------------------------------------------------------------- |
| 0         | Clean, or every gated finding is covered by a reviewed, unexpired baseline entry.                                               |
| 1         | One or more new gated findings, each printed as one `::error::` line.                                                           |
| 2         | A report is missing or unreadable (never treated as clean).                                                                     |
| 3         | The baseline is missing or invalid, holds an unreviewed entry (reason `OWNER TO SUPPLY` or no expiry), or holds an expired one. |

### Baseline

`.github/security-baseline.json` is `{ "entries": [{ "ruleId", "location", "owner", "reason", "expires" }] }`, with `expires` as `YYYY-MM-DD`. It was seeded from the main scan of 2026-12-02, where the Grype and Trivy analyses reported no results, so it starts empty. To accept a finding, the owner adds an entry with the `ruleId` and `location` the gate prints, a named `owner`, a written `reason` and an `expires` date. Every entry needs all five fields. An entry past its `expires` date fails the gate (exit 3) until it is renewed or removed. Neither the reason nor the date may be invented by a coder.

The gate is made a required check in branch protection by the owner, after its first green run (a repository setting).

## Verification

`test/security-gate.test.ts` covers the gate with inline SARIF: clean, failing, secret, exception, expired exception, below threshold, no fixed version, missing report, truncated report, invalid baseline and the unreviewed placeholder. The scan steps, the label lookup and the issue step run only on GitHub and are exercised by the first scheduled or manual run.
