# Qualiora listings API lab

The [project brief](../docs/AI_EVAL_PROJECT.md) describes the goals. Run commands from the repository root with Node 24+ and `npm ci`. The lab reuses Express, Zod, tsx and Playwright. No browser install is needed for these API tests. Generation reads the repository root `.env`. With `SCENARIO_PROVIDER=auto` (default), a nonempty `OPENAI_API_KEY` selects the OpenAI Responses API directly. Set `OPENAI_MODEL` to a model your project can use with JSON mode. Without a key, auto uses the signed-in Codex CLI. Set `SCENARIO_PROVIDER=openai` to require an API key or `SCENARIO_PROVIDER=codex` to require the CLI. If necessary, set `CODEX_BIN` to its absolute executable path. Restart Orbit after changes. API errors never trigger a second call via the CLI. The synthetic contract and prompts go to the model provider. Execution stays on loopback.

## Five-minute demo

1. Run `npm run eval:controls`. Check the eight regression tests in `artifacts/lab/controls.json`.
2. Run `npm run agent:scenarios`. The optional `MODEL` override takes priority over `OPENAI_MODEL`. Set `PROMPT` to 1, 2 or 3 (default).
3. Run `npm run agent:review -- artifacts/lab/YOUR.draft.json` with the printed draft path. Open `artifacts/lab/review.html`, check IDs, expected outcomes, categories and status transitions against [the rules](prompts/v3.md), then download the approved JSON with your reviewer name.
4. Run `npm run agent:execute -- path/to/listings.approved.json` with the actual filename. This regenerates, compiles, runs and reports coverage for the suite. Run `npm run eval:report` to compare attempts.

Run one command at a time. Each evaluation replaces the ignored lab/suite.spec.ts and temporary Playwright output. Timestamped drafts and results remain under artifacts/lab. Approved suites stay outside the regular regression pipeline. To reuse one in CI, store the reviewed JSON with your test data and pass its path to agent:execute.

## 1. Synthetic contract

[api.ts](api.ts) seeds 20 deterministic rows per namespace. [server.ts](server.ts) binds only 127.0.0.1. [openapi.json](openapi.json) describes the HTTP surface independently of the implementation. The domain rules specify inclusive prices, hidden delisted rows and filtering before pagination. For example, a maximum of 100000 includes both IDs 1 and 2.

Run `npm run eval:check` for the nine requests in [check.ts](check.ts). All nine passed. For exploration run `npm run demo:api` and in another terminal run `curl 'http://127.0.0.1:4317/v1/listings?maxPrice=100000'`. Restart to reset manual changes. A long-lived service would need bounded storage and concurrency controls.

**Interview practice** Why seed a zero-price record? What breaks if pagination happens before sorting?

## Coverage and comparisons

For a passing suite, the report lists query parameters from GET /v1/listings in OpenAPI that were absent from successful list requests checking total or items. A combined request counts every parameter it sends. A count alone cannot prove each filter worked. Use expected listing IDs and boundary values to check behavior.

Requirement coverage uses the separate rules in [golden.ts](golden.ts). A dash means a metric is unavailable. Older results remain readable.

Run `npm run eval:benchmark` to compare raw drafts across three prompts. API mode defaults to the configured model, CLI mode to two models. Set MODELS to a comma-separated list and REPEATS to control repetitions. This uses model credentials and may incur charges. Run `npm run eval:report` to compare results.
