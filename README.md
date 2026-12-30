<div align="center">
<img src="public/logo.svg" width="72" alt="ByteWitness Desk logo">
<h1>ByteWitness Desk</h1>
<p><strong>Bring bytes, not promises.</strong></p>
<p>A browser-local release evidence intake workbench for reviewing AI-generated and human-built software.</p>
<p><b>v1.1.0 · Public portfolio demo · PWA · No service credentials · No test execution</b></p>
<p><a href="https://bytewitness-desk.vercel.app/">Open the live demo</a></p>
</div>

![Actual Chromium desktop preview of ByteWitness Desk](docs/desktop.png)

## Why this exists

An AI coding tool may report “all tests passed” and hand over a release archive, yet that does not demonstrate which exact bytes match the manifest or whether those tests really executed. ByteWitness Desk is designed for developers, student portfolio reviewers, freelance clients, and engineering teams handling such handoffs. It answers a narrow reproducible question: **do these locally selected file bytes match the supplied checksums?** It separately inventories the test outcomes declared by the producer.

This is not another checklist, CI runner, agent attestation or security scanner. It works with locally selected source assets and a defined checksum manifest, reports exact match states with inspectable digests, seals a minimal local observation, compares two observed releases, and produces a redacted aggregate report only after human review. No trust score is fabricated.

## Workflows

1. **Observe:** select files, or select a folder so its nested relative paths are preserved. Paste or import the expected manifest.
2. **Separate claims:** load a JSON or CSV test-result record. Pass / fail / skip / unknown remain supplied declarations, never independently verified tests.
3. **Reconcile:** calculate SHA-256 using WebCrypto and inspect matched, mismatch, missing, extra, unsupported and unreadable observations. Inspect the full observed and expected digests via the disclosure control.
4. **Revision alignment (optional):** compare a source revision supplied in the manifest, the revision supplied with test claims, and a manually entered deployment revision. A vs B is an explicit mismatch even when every selected file matches and every claimed test passes. Absent identifiers or test evidence are incomplete; matching strings are supplied agreement, not independently verified deployment provenance.
5. **Seal:** explicitly save an observation to the local ledger; open the Snapshot ledger view, select two distinct entries and compare fingerprints, observed byte-hash changes and declared-test count deltas.
6. **Report:** acknowledge the difference between computed observations and supplied claims, then download a redacted JSON report. Names, hashes, source bytes and raw test names are omitted. A change to any current input invalidates the result and export approval.

![Actual two-snapshot comparison preview](docs/ledger.png)

## Try the synthetic example

Click **Load synthetic demo**. The app calculates hashes from four fictional in-memory files and a separately declared four-entry manifest. The result intentionally includes two matches, one changed checksum, one missing declaration and an undeclared extra file. Three fictional test claims are shown separately. Variant one intentionally declares source/test revision synthetic-rev-A and deployment revision synthetic-rev-B, yielding a mismatch. Seal the first observation, then choose **Load demo v2** in the ledger and seal the second. The comparison detects one observed byte change, the stated test outcome changes, and a change from mismatched labels to matching supplied revision labels (B/B/B), not a new executed test or independently authenticated deployment.

The synthetic-origin marker persists through edits. Clear inputs before loading an actual release. All screenshots and example evidence are fictional. No real client material is included.

<table><tr><td width="40%"><img src="docs/mobile.png" alt="Actual 390px mobile preview"></td><td><img src="docs/onboarding.png" alt="Actual onboarding dialog"></td></tr></table>

## Architecture

![ByteWitness Desk architecture](docs/architecture.svg)

```mermaid
flowchart LR
  F[Selected assets] --> B[Bounded local read]
  M[Strict checksum manifest] --> R[Exact SHA-256 comparison]
  B --> H[WebCrypto SHA-256] --> R
  T[JSON or CSV supplied tests] --> C[Declared-only counts]
  R --> O[Ephemeral current observation]
  V[Supplied source / test / deployment IDs] --> X[Exact string comparison only] --> O
  C --> O
  O -->|Explicit seal| S[Local fingerprint and digest ledger]
  S --> D[Compare two snapshots]
  O -->|Human review gate| E[Redacted aggregate JSON]
```

- **Source**: native browser ES modules and accessible HTML, no runtime framework or API dependency.
- **File safety**: 128 candidate files maximum; 20 MiB per asset; 80 MiB total selection; 512 KiB manifest/claim text; 500 supplied tests. Strict relative paths, NFC canonicalization, no path traversal, duplicate-path rejection, no archive extraction, hostile strings rendered as text.
- **Verification**: digest calculated against actual selected bytes. Declared byte count is checked if present, separately from the checksum. Unreadable inputs and unsupported algorithms are not marked as matched. Candidate files that are not declared remain extra, with the reason if their digest cannot be observed.
- **Privacy**: raw candidate data, filenames and test labels live in memory during the review; no upload, credential access or source execution. The service worker caches only the app shell. Explicit snapshot saves retain path fingerprints, observed SHA-256 digests, timestamps, computed status counts, declared aggregate counts and revision-consistency state (not raw revision identifiers) on the local browser. **Digests are not anonymization**; low-entropy or known inputs may be guessable. Clear the ledger if using a shared browser. The redacted export does not include these digests/fingerprints. A static host may see ordinary app requests; the app does not send user-selected data to it.
- **Snapshot integrity**: observations are append-only in the app until the operator clears the ledger; local storage is neither encrypted nor tamper-proof. Entries include a content-derived ID but are not digitally signed, authenticated or independently timestamped. Do not treat local storage as an immutable audit authority.
- **Offline**: after one successful online/localhost visit, the service worker caches the app shell. Offline reconciliation was tested. Native installation depends on the browser and device.

## Start locally

Requires Node.js 20+ and Python 3 for the local static server. WebCrypto requires HTTPS or localhost.

```bash
npm ci --offline
npm test
npm run build
npm run dev
# http://localhost:4178
```

The dependency-free build copies the shell into `dist/`. Vercel static output configuration and a restrictive CSP are included. **Not publicly deployed or published as of this release.** Add the real public URL only after verifying the deployment, not before.

### Generate the producer checksum manifest

For a directory you explicitly control, list only the files you intend to disclose. The helper refuses unsafe paths, outside-root symlinks, oversized selections, non-files, and duplicates. It never recursively crawls your project.

```bash
node scripts/create-manifest.mjs fixtures demo-index.html demo.js > fixtures/manifest.json
```

Select those two example assets individually in the app and load `fixtures/manifest.json` and `fixtures/test-claims.csv`. This is a second, explicit fictional test fixture.

Manifest example (replace the abbreviated digest with 64 hexadecimal characters):

```json
{
  "schema": "bytewitness-manifest/v1",
  "revision": "optional-full-revision-id",
  "artifacts": [
    {"path":"index.html","sha256":"<64 hex characters>","bytes":1234}
  ]
}
```

Algorithm defaults to SHA-256; another declared algorithm is reported unsupported, not falsely matched. Relative paths are exact, case-sensitive, NFC normalized, forward-slash-delimited. Directory selection strips the selected top-level folder. Flat selection uses file basenames. The tool intentionally does not extract ZIP files.

Supplied test format:

```json
{"schema":"bytewitness-tests/v1","revision":"optional-full-revision-id","tests":[{"name":"smoke","status":"pass"}]}
```

```csv
name,status,revision
smoke,pass,optional-full-revision-id
manual-device-check,unknown,optional-full-revision-id
```

The optional source and test `revision` fields must be exact safe strings up to 128 characters; prefer full commit IDs over short ambiguous prefixes. For CSV, include the revision in every row when known. Enter deployment revision in the form. Multiple distinct revisions or A/B disagreement → mismatch; missing revision fields / zero tests → incomplete; all three consistent → supplied agreement only. Case-sensitive exact equality is intentional. Source manifest, claimed tests, and deployment labels remain unauthenticated. Status only (not revision strings) is exported and retained in the ledger. Changing any supplied revision invalidates prior observation and approval.

## Verification

- `npm test`: 26 actual Node tests (known cryptographic vector, manifest parsing, exact matching and changed bytes, path rejection, oversize/unreadable input, CSV, claims separation, snapshot comparison and redaction, exact mismatched and agreeing revisions, absent/mixed identifiers and snapshot state).
- `tests/browser.py`: actual Chromium/Playwright local checks with production-like response headers. Includes real synthetic fixture, actual file+manifest+CSV imports, nested folder selection, hash disclosure, report download, explicit review/staleness, snapshots and comparison, offline reload and actual WebCrypto offline computation, inert hostile text, mobile overflow and guide, all-local-byte-match/test-pass source A versus deployment B mismatch, correct supplied A/A/A agreement with explicit non-authentication, missing deployment ID and edit invalidation. See `docs/browser-evidence.json` for the exact final check list.
- Reproduce browser checks with Python Playwright and an installed Chromium executable: `CHROMIUM_PATH=/path/to/chromium python tests/browser.py`. The default environment path used for this release is configurable and not bundled.
- Screenshots captured from the real local Chromium entry point: desktop, ledger, 390px mobile, onboarding.
- No physical-device install, cross-browser verification, independent security audit or production-data trial is claimed. The hosted demo is a personal portfolio demonstration; the local browser suite was rerun before publication.

## Interpretation limits

A checksum match only establishes consistency between selected bytes and the manifest supplied to this tool. A revision-label mismatch or missing label leaves release alignment unestablished; agreement of labels cannot authenticate any deployed bytes or test run. It does not establish that the manifest is genuine, that the source is safe or correct, that the resulting app works, that tests ran, that deployment matches the source, or that anyone uses the product. Unobserved bytes cannot establish equivalence. Snapshot comparison is a local record, not a signed audit trail. Use organizational CI, authenticated signatures, code review, reproducible builds and security review independently.

Adjacent approaches include [HREVN AgentProof](https://hrevn.com/en/agentproof/), which operates on observed agent/CI events, and [MITRE HDF verifying release artifacts](https://mitre.github.io/hdf-libs/docs/guides/verifying-releases.html), which describes checksums and attestations. ByteWitness Desk focuses more narrowly on a manually selected, offline-friendly, privacy-minimized handoff reviewer. The name and workflow have been checked for obvious public matches, but no world-first or trademark clearance is claimed.

## Project structure

```text
public/         Entry HTML, styling, PWA icons, manifest, service worker
src/            Strict evidence parser, WebCrypto reconciler, demo, workbench
scripts/        Explicit-file SHA-256 manifest producer
fixtures/       Synthetic selected assets and declared example claims
tests/          Model/logic unit tests and real browser suite
docs/           Authentic previews, architecture, test evidence
build.mjs       Dependency-free static build
vercel.json     Static deployment settings and security headers
```

The source is public; the project has not been assigned a distribution license. License selection remains with the repository owner.
