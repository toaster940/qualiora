# Qualiora quality engineering guide

## Running the checks

Use Node 24+, run `npm ci`, then install Chromium, Firefox and WebKit with `npx playwright install chromium firefox webkit`. Keep separate worktrees for simultaneous runs. Playwright, the agent and BDD share output directories and authentication files.

| Command                                                    | Purpose                                                                                                         |
| ---------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `npm run test:critical`                                    | Fast feedback for smoke and critical flows                                                                      |
| `npm run check:phase`                                      | Types, lint, formatting, QA types, listings checks, integration, booking, default Playwright, dashboard and BDD |
| `npm run check`                                            | Adds load, eight evaluation controls and promoted suites                                                        |
| `npm run test:all -- --grep-invert @visual`                | Desktop and emulated mobile regression                                                                          |
| `npm run test:bdd:firefox`, `npm run test:bdd:webkit`      | Alternative Cucumber profiles                                                                                   |
| `npm run components:setup`, then `npm run test:components` | Independent React component lockfile and browser build                                                          |
| `npm run qa:docker`                                        | Seven service tests with PostgreSQL in an isolated disposable stack                                             |
| `npm run test:contract`                                    | Listings success response schemas, error behavior, query surface and booking consumer expectations              |
| `npm run quality:report`                                   | Rebuild artifacts/quality.html from the most recent 100 Playwright runs                                         |
| `npm run --silent sbom > sbom.json`                        | CycloneDX inventory of the root dependency lock                                                                 |

GitHub Actions runs a fast critical check before the sharded browser matrix, with separate component, service, BDD, visual and supply chain jobs. Nightly runs add stress, spike and soak checks. Preserve the full PR matrix until the team decides which tests can safely move to nightly. Set required checks and code owner review in branch protection. CodeQL requires repository support. Review Dependabot updates weekly.

## Environment safety

Default local mode starts the demo at PORT. If set, BASE_URL must match its loopback origin. Tests create and delete namespaced data. Remote targets must implement the same endpoints, role behavior, namespace cleanup, and UI as the demo. Configure disposable accounts using EDITOR_EMAIL, EDITOR_PASSWORD, VIEWER_EMAIL and VIEWER_PASSWORD in ignored .env or CI secrets.

Use `npm run test:qa`, `test:staging`, `test:preview` or `test:integration-env` with BASE_URL and QA_WRITE_ORIGIN set to the same HTTPS test origin without a trailing slash. These commands default to the critical selection. Explicit filters replace that selection. Browser feature demonstrations such as localhost passkeys are local only. For Cucumber set TEST_ENV explicitly. Keep remote secrets out of demos, screenshots, saved states, recordings and model inputs. Use short-lived credentials and restrict access to artifacts. The summary masks common token patterns, but trace, video, HTML, BDD and third-party artifacts can still contain private values.

Set DEPLOYMENT_URL to the production HTTPS origin for `npm run test:production:smoke`. It issues one GET to /api/health, rejects redirects and requires JSON status ok. Configure the GitHub repository variable of the same name for the deployment workflow. The production origin is excluded from the main test targets when configured. QA service endpoint overrides are independent and must only reference disposable booking services.

## Failure policy

Look at the first failed attempt and trace, then reproduce with a focused test. Distinguish a product defect from broken test data, environment or selector. Link a defect and owner to the failing check. Add a stable requirement annotation and owner to critical tests. Keep detailed edge cases at API or component level and reserve BDD for business flows.

The Playwright summary records each test once with all attempts. Expected outcomes count as passes. Skips are excluded from the denominator. Critical skips, critical flakes, unexpected outcomes, and an unquarantined flaky rate of 2% or more block CI per run or shard. BDD has zero retries and a separate summary. History is cached per branch and shard and can be evicted. The dashboard includes failed investigation runs.

Use config/quarantine.json only for noncritical retries with an active investigation. Each array entry needs id from artifacts/summary.json, owner, issue, and expires in YYYY-MM-DD UTC. Expired or malformed entries fail reporting. Tests continue executing. A final failure always blocks. Remove resolved entries after clean repeat runs. The initial 2% threshold should be recalibrated with team data.

## Performance, accessibility and devices

Run `npm run test:performance` or append `-- stress`, `-- spike`, or `-- soak`. Load runs against a temporary in-process listings API. The five-minute soak uses eight clients. Check artifacts/performance for errors, percentiles and throughput. Defaults are zero errors and P95_MS=500 per stage. The browser test attaches navigation metrics and requires DOM_READY_MS below 3000 by default. Calibrate on stable runners. These checks do not establish production capacity.

The workspace and payment forms use automated WCAG checks, with keyboard focus checks for the payment dialog. Also check reading order, labels, errors, OTP focus and status announcements manually with VoiceOver or TalkBack. Test at 200% zoom. Use a dedicated connected Android test device with USB debugging and ADB, set ANDROID_SERIAL, TEST_ENV=qa and the disposable HTTPS target, then run `npm run test:android`. Launching Chrome may interrupt an active device session. Physical iOS checks remain manual.

Review visual diffs before using `npm run test:visual:update` on the target platform. Chromium checks the workspace card on Windows and macOS, plus the phone and desktop payment pages on macOS. Linux CI excludes platform baselines. Commit reviewed PNGs with design changes.

## Booking demo limits

Use a fresh UUID per scenario. PostgreSQL assertions require QA_DATABASE_URL and are mandatory in Compose. The booking simulator serializes competing reservations within one process and keeps successful idempotency receipts for ten minutes. A replicated service needs a shared atomic reservation, durable payment keys, and recovery after a charge succeeds but storage fails. The mock gateway never charges a real account.

## AI workflow

Use `npm run agent:demo` for the offline investigation, or `npm run agent:review` to render the control cases in artifacts/lab/review.html. No inference occurs in either command.

1. Generate a draft with `npm run agent:scenarios` using the API key or signed-in Codex CLI, or use `npm run agent -- "Read the listings context and propose positive, negative, boundary and integration scenarios"` with OpenAI credentials. Live calls may incur charges. Only use synthetic data.
2. Run `npm run agent:review -- artifacts/lab/FILE.draft.json`. Open artifacts/lab/review.html locally. Review the original coverage estimates, edit JSON, verify the business rules in lab/prompts/v3.md and enter the reviewer name. Download the approved file.
3. Run `npm run agent:execute -- PATH_TO_DOWNLOAD`. Check `npm run eval:report`. Local execution still accepts legacy approved drafts. Use the review page for CI promotion. Lab execution regenerates the ignored lab/suite.spec.ts.
4. Place reviewed JSON in lab/approved and run `npm run eval:regression`. CI validates the current contract fingerprint, categories, unique titles, successful read assertions and write read-back. Require human diff review for changed assertions. Reviewer metadata can be edited. Only repository review controls establish who approved the change.
5. Set LAB_PROBES=1 for evaluation runs to test detection of incorrect counts, prices and stale status. A healthy baseline is required. A missed probe indicates a gap in this sample, including when a path was never exercised. An invalid run is inconclusive. Use `npm run eval:controls` to verify detection on the eight fixed cases. The probes modify observed responses only inside the lab.
6. For paid comparisons configure MODELS and REPEATS and use `npm run eval:benchmark`. Use INPUT_USD_PER_MILLION and OUTPUT_USD_PER_MILLION only for runs sharing that pricing. Cost is a simple token estimate excluding cache discounts. Results include prompt fingerprints where available and evaluation dataset version. Keep raw benchmarks separate from approved regressions.

## Local dashboard

Start `npx qualiora orbit` or `npm run dashboard` from the project root. Visit [Orbit](http://127.0.0.1:4180) on the same machine. Set DASHBOARD_PORT to change the port. The next port serves generated reports separately. Both listeners bind only to 127.0.0.1. Do not expose them through a proxy or shared tunnel. Stop the server with Ctrl+C.

- **Docker** checks the local engine, builds Qualiora and runs suites in disposable containers. See the [container guide](DOCKER.md) for CLI equivalents and report locations.
- **New run** offers Playwright, Cucumber, services, performance, quality and configured deployment checks. It uses a fixed command list. Use the CLI for dependency installation, file rewrites, snapshot updates, interactive recording and standalone servers.
- **Run agent** includes an offline discovery and smoke run, live investigation, scenario drafting, review, approved execution and evaluations. For live investigation set OPENAI_API_KEY and OPENAI_MODEL before starting. Scenario generation and benchmarks use the API key when configured, otherwise the signed-in Codex CLI. See [provider configuration](../lab/README.md). Live calls may cost money. Use only synthetic goals and test data.
- To generate listings tests, choose Generate scenarios, then Review scenarios with the generated file. Open the scenario report, edit and download approved JSON. Choose Execute approved cases and select that download. Files are validated against the promotion rules. Running controls or generating cases replaces the ignored lab/suite.spec.ts. Promotion into the repository remains a separate human review step.
- **Overview** streams the active job. Select a row for its details. Use the console footer to switch between test events and raw output, and the arrow to pause or resume following. Commands without individual test events show process output. The ring shows progress when a total is known, otherwise it shows the pass rate among completed, non-skipped tests. Cucumber discovers scenarios as they start. Combined checks can discover more tests in later phases. Each load stage counts as one performance check.
- **Stop run** interrupts the current process group. One job can run at a time. Avoid launching separate CLI jobs in the same workspace during a dashboard run. Reloading the tab reconnects to the running job.
- **Run history** shows the latest 30 dashboard jobs and lets you inspect their saved results and console tails. On first start, the latest Playwright JSON is imported if present. **Reports** opens the current files produced by the framework. Reruns may replace native reports. The dashboard stores summaries, the last 650 output lines, and uploaded approvals locally in ignored artifacts/dashboard. Keep these private. Check logs and reports for sensitive content before sharing.
- With the server running, `npm run dashboard:check` launches Chromium and runs a real end-to-end verification. Install the component dependencies with `npm run components:setup` first. This check runs multiple suites and writes their normal reports.
