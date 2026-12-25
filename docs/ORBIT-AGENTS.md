# Qualiora agents in Orbit

Run `npx qualiora orbit`, then open [Agents](http://127.0.0.1:4180/#agents). The local runner accepts one job at a time. Keep CLI runs separate because the runner and CLI share reports. The default pipeline needs Chromium and the demo API. No model credentials are required.

## First run

1. Choose **Run pipeline**. Leave **Run local API suite**, local gap generation and local evidence selected. Choose **Start workflow**.
2. Follow the stage strip, test counts and live console. A failed suite keeps the workflow red while analysis continues. Repair is skipped until a reviewed UI run exists. Test counts exclude workflow stages and proposed cases.
3. Open **Agents → Coverage planning → Results**. The matching rules measure static coverage of eight listings requirements. Follow **Scenario review** to edit the proposed steps and download the reviewed JSON.
4. Choose **Run agent → Execute approved cases** and select the download. Execution verifies the reviewer metadata, contract fingerprint, categories and assertions. Trust the measured coverage only after a healthy baseline. Review metadata is a local audit aid, not a digital signature.
5. Under **UI exploration**, choose **Approve and run current checks** after inspecting the generated Playwright code. Enter the reviewer name. Orbit executes validated locator data using its own runner. It never evaluates uploaded JavaScript.
6. Try **Run pipeline → Run local smoke suite** to include the UI. Open **Failure investigation → Results**, **Requirement traceability → Results** and **Flaky test analysis → Results**. A passing run can replace the latest summary. The most recent automatic failure evidence is also in **Reports → Last unexpected failures**.

## How the workflows are connected

The [skill catalog](../src/agent/skills.ts) loads each [skill](../agents/) and [knowledge manifest](../knowledge/catalog.json). Use the book button on a card to see the instructions. The generation and investigation prompts guide model calls. TypeScript enforces validation, matching, approval and tool boundaries. Editing Markdown alone cannot extend permissions or change the executable checks.

| Workflow                 | Implementation and scope                                                                                                                                                                                                                                                                                                                                                                                                   |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| API scenario generation  | [Provider](../lab/provider.ts) combines [versioned instructions](../lab/prompts/) with the synthetic [listing contract](../lab/openapi.json). Select Codex or OpenAI.                                                                                                                                                                                                                                                      |
| Contract analysis        | [Importer](../src/agent/contracts.ts) reads JSON or YAML up to 2 MB, Swagger 2.0 or OpenAPI 3.x. Compare by service title. Changes to shared definitions conservatively flag operations. Local references are supported for parameters, request bodies and path items. Bundle external references first. This produces an operation inventory and check plan. Imported server URLs are never used for test traffic.        |
| Coverage planning        | [Planner](../src/agent/coverage.ts) uses [golden rules](../lab/golden.ts) to select missing cases from local templates or up to two live model calls. It preserves the seed, stops on no improvement or 16 cases, and writes a new unapproved draft. Check unused parameters separately. The executable API generator and matcher target listings. A new service needs its own domain rules, allowed requests and harness. |
| Failure investigation    | [Analyser](../src/agent/failures.ts) runs on unexpected Playwright, BDD, generated UI and listings baseline failures. It records failure text, expected and received values where available, and Playwright attachment paths. Open the Playwright report for trace, screenshot or video inspection. The workflow reads the latest Playwright or BDD summary. Generated suite reports remain separate.                      |
| UI exploration           | [Explorer](../src/agent/explore.ts) inspects three local demo routes in Chromium and drafts exact visibility checks for unique visible headings, links and buttons. These checks cover the initial page state. Existing business flows remain in tests/ui.                                                                                                                                                                 |
| Locator repair           | [Repair logic](../src/agent/heal.ts) compares failed generated UI checks with a fresh scan. It requires a unique similar name with the same role and route. Review all proposals before applying. Orbit rechecks the proposal, backs up the earlier draft, and requires fresh approval to run. It never changes checked-in tests or expected values.                                                                       |
| Flaky test analysis      | [History](../src/agent/flakes.ts) groups up to 100 Playwright history files by ID, project and environment. A retry recovery and two or more outcome transitions are separate signals. A single change may indicate a regression or fix. Earlier issue-only files are tallied separately.                                                                                                                                  |
| Requirement traceability | [Traceability](../src/agent/trace.ts) joins requirement annotations to [the catalog](../knowledge/requirements.json) or an uploaded array with unique id, title and owner fields. Missing execution evidence appears as unverified. Jira CSV excludes already linked issues. GitHub links open a draft for review. Clicking the link sends the prefilled details to GitHub. No automatic submission occurs.                |
| Orchestration            | [Pipeline](../src/agent/pipeline.ts) runs the listings contract, coverage, repair, UI discovery, test evidence, failure, flake and trace stages in sequence. It reads a previous UI baseline before proposing new checks. The API or smoke option runs existing tests. Latest summary mode reads existing evidence.                                                                                                        |

## Configuration and data handling

The optional settings in [.env.example](../.env.example) take effect after restarting Orbit.

- `ORBIT_SPEC_URL` points to one trusted HTTPS contract URL. Downloads reject redirects. File uploads work offline.
- `ORBIT_GITHUB_REPO` uses the format `owner/repository`. Review the local defect before opening a populated issue. Jira import uses `artifacts/agents/defects.csv`.
- `SCENARIO_PROVIDER` selects the generation provider. Live coverage sends the synthetic contract, prompts, seed cases and gaps. Live failure analysis uses `OPENAI_API_KEY` and sends titles, projects and redacted error text for up to five failures. Review data sensitivity before enabling it. Redaction cannot detect every secret. Model usage may incur charges.
- CLI test reporters use `ORBIT_AUTO_AI=1` to opt in to automatic model analysis. Dashboard runs use the per-run selection. Local analysis still runs on failure without a key.
- Reports are local, under `artifacts/agents/`. Drafts and review pages are under `artifacts/lab/`. Latest reports are replaced on subsequent runs. Keep copies before further runs if you need a permanent record.

## CLI and verification

Use `npm run agent:workflow -- pipeline` or replace `pipeline` with `contract`, `coverage`, `explore`, `heal`, `failures`, `flakes` or `trace`. Run `npm run agent:scenarios` for the original model-based generator. The optional second CLI argument is a JSON options file. For example, with `{"suite":"smoke","live":false,"ai":false}` in `options.json`, run `npm run agent:workflow -- pipeline options.json`.

- `npm run test:integration` includes a simulated OpenAI provider, gap matching, stage propagation, history and defect export tests.
- `npm run agent:fixtures:check` checks local API templates and the locator repair and review lifecycle against a disposable fixture.
- `npm run dashboard:agents:check` uses a separate Orbit server on ports 4490 and 4491 and the workspace's reports. It opens the browser, uploads a contract, runs the local pipeline and verifies report dialogs and mobile layout.
