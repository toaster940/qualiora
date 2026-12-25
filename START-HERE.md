# Your first hour with Qualiora

Imagine a teammate says, “I ticked a task as complete. After refreshing the page, it was incomplete again.” How would you check the fix today? How would you check it after every future release?

This project gives you a small application to try that yourself, automated tests to repeat the work, and reports that show what happened. Start with that one task. The booking services, AI tools and CI workflows can wait.

## 1. Meet the three things you will open

| What you want to do                   | Where to go                             | When it is available                    |
| ------------------------------------- | --------------------------------------- | --------------------------------------- |
| Use the demo as a customer            | [Task workspace](http://127.0.0.1:4173) | While the demo server is running        |
| Tell the computer which checks to run | [Orbit](http://127.0.0.1:4180)          | While the dashboard is running          |
| Inspect the result of a check         | Orbit → Reports → Playwright            | After a Playwright run creates a report |

These addresses point to your own computer. Orbit serves report files on port 4181. A link to a report on a friend's laptop will point at your own machine when you open it. If your address bar contains `4181/playwright-report`, you are looking at the results. Use port 4180 to start another run.

## 2. Set up a fresh copy

Extract the project ZIP. Open the folder containing `package.json` in VS Code. Choose **Terminal → New Terminal**. A terminal is a window where you type commands. Run each command separately and wait for it to finish.

Install Node.js 24 if needed, then check the installation.

```sh
node -v
npm -v
```

The project requires Node 24 or newer. Node runs the automation programs. npm installs the libraries and runs named commands listed in [package.json](package.json).

```sh
npm ci
npx playwright install chromium
```

The first command installs the exact packages in the lockfile. The second installs the browser used by the first test. On Linux, use `npx playwright install --with-deps chromium` for system dependencies. You need internet access for installation. The first exercises use only local services. Leave the default configuration in place. No Docker, database, AI credentials or separate website is needed.

## 3. Try the feature manually

```sh
npm run app
```

Open [the demo](http://127.0.0.1:4173). Sign in using the supplied demo values. Add **Review release**, tick the checkbox, reload, verify the checkbox is still ticked, and delete the task.

That is one **test case**. It includes an action and an expected result. The reload is important because a checkbox can look correct even if the server never saved the change.

Return to the terminal and press **Ctrl+C** to stop the manual demo. The automated runner starts the demo when needed. This app keeps tasks in memory, so restarting the server resets them.

## 4. Watch the same test run automatically

```sh
npx playwright test tests/ui/tasks.spec.ts --project=chromium --headed --grep "create, complete, delete through UI"
```

- `tests/ui/tasks.spec.ts` is the file containing the test.
- `--project=chromium` chooses a configured browser.
- `--headed` opens a visible browser. By default the browser runs in the background.
- `--grep` selects a test by its title.

Expect the authentication setup and the selected scenario in the output. The browser can finish quickly. For a slower walkthrough, repeat the command with `--debug` in place of `--headed` and step through the actions in the inspector.

Then run `npm run report`. Open the task test, expand **Create task** and inspect the following steps. Press Ctrl+C after viewing the report.

## 5. Run a suite from Orbit

Qualiora is the framework. Orbit is its local dashboard. You can also use `npx qualiora --help` to discover CLI commands.

```sh
npx qualiora orbit
```

Keep this terminal running. Open [Orbit](http://127.0.0.1:4180), choose **New run → Smoke tests → Start run**. A smoke suite is a small selection of important checks. The initial run may finish in seconds.

1. Look for the suite name, elapsed time and status.
2. The ring shows progress when the total is known. After the run, it shows passes divided by passes plus failures. Skipped tests are separate.
3. The chart shows tests finishing over time. A lower point means fewer tests finished during that interval. It says nothing by itself about the application's response time.
4. Select a test row to see its project, duration, retry count and available error. Filter by **Failed** to investigate problems.
5. Switch between **Test events** and **Raw output** to see the runner's messages. A setup failure can stop the job before any test starts.
6. Use **Run history** for saved summaries and **Reports** for the latest full reports. Reruns may replace report files.

Try **New run → Payment scenarios** next. The demo uses fake card values and a test OTP. It checks success and rejection. It never makes a real payment.

To run tests in a container, start Docker, select **Docker → API → Run in Docker**, and open **View report**. The CLI equivalent is `npx qualiora docker api`. See the [Docker guide](docs/DOCKER.md) for setup and other suites.

Orbit starts one job at a time. Finish it before starting a CLI test in another terminal. Refreshing the page reconnects to the job. Ctrl+C stops the dashboard server.

## 6. Read one test without getting lost

Open [tests/ui/tasks.spec.ts](tests/ui/tasks.spec.ts). Read the first test starting at `async ({ workspace, page })`. Here is the persistence check from that test.

```ts
await page.reload();
await expect(page.getByRole('checkbox', { name: 'Review release' })).toBeChecked();
```

`page` is the browser tab. `await` waits for an operation. `getByRole` finds the named checkbox the way a user would identify it. `expect` declares the result you require. Playwright waits briefly for that result and fails the check if it never appears.

Follow the same run through the files in this order.

| Stage                 | File                                                                              | What to look for                                                                                                            |
| --------------------- | --------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Choose what runs      | [playwright.config.ts](playwright.config.ts)                                      | Browser projects, local app startup, timeouts, retries and reports                                                          |
| Sign in               | [tests/auth.setup.ts](tests/auth.setup.ts)                                        | An API login saves browser cookies locally so UI tests can start signed in                                                  |
| Prepare the test      | [tests/fixtures.ts](tests/fixtures.ts)                                            | Fixtures supply helpers and create a unique data namespace so parallel tests can each use the same task title               |
| Describe the behavior | [tests/ui/tasks.spec.ts](tests/ui/tasks.spec.ts)                                  | The test creates, completes, reloads and deletes the task                                                                   |
| Operate the screen    | [src/pages/workspace-page.ts](src/pages/workspace-page.ts)                        | A page object groups reusable actions such as finding the input and clicking Add task                                       |
| Store the change      | [src/demo/server.ts](src/demo/server.ts)                                          | The demo receives a PATCH request to change a task, then returns tasks on the next GET                                      |
| Clean up              | [tests/fixtures.ts](tests/fixtures.ts)                                            | The API fixture deletes the test namespace in a finally block, including after an assertion fails                           |
| Report                | [qa/live.ts](qa/live.ts) and [src/reporters/summary.ts](src/reporters/summary.ts) | Live events feed Orbit. The summary records attempts and outcomes. Playwright also writes HTML and machine-readable results |

**Why use a page object?** If the Add task button is renamed, update its locator in one helper. The business expectation that a completed task persists stays in the test.

## 7. See the same feature from three angles

| Question                                                      | Try this                 | Read this                                                                                 |
| ------------------------------------------------------------- | ------------------------ | ----------------------------------------------------------------------------------------- |
| Does the backend store tasks correctly?                       | `npm run test:api`       | [API tests](tests/api/tasks.spec.ts) and [API client](src/api/task-client.ts)             |
| Can a customer use the browser to complete the task?          | `npm run test:smoke`     | [UI tests](tests/ui/tasks.spec.ts)                                                        |
| Can a business teammate review the scenario in plain English? | `npm run test:bdd:smoke` | [Feature](features/task-ui.feature) and [step definitions](cucumber/steps/tasks.steps.ts) |

An **API** is how the screen and server exchange information. GET reads data, POST creates a task, PATCH changes it and DELETE removes it. An API test sends those requests directly. The browser test exercises the screen as well.

**BDD** means behavior-driven development. Cucumber reads a feature written in Gherkin. Given describes the starting state, When performs an action and Then checks an outcome. TypeScript step definitions implement those sentences. Cucumber's own [hooks](cucumber/support/hooks.ts) and [world](cucumber/support/world.ts) manage setup, scenario data and cleanup.

The second test in the UI file combines both techniques. It creates data through the API, clicks the checkbox in the browser, then asks the API whether completion was saved. This helps narrow down which layer failed.

## 8. Understand a failure

Suppose the test expects a checked box after refresh and finds an unchecked one. Open the failed test, read the first failed assertion and inspect any attached trace, screenshot or video.

| Evidence                                                 | What to check next                                              |
| -------------------------------------------------------- | --------------------------------------------------------------- |
| No update request appeared when the user clicked         | Check the screen's event handler and the targeted checkbox      |
| The request returned 401                                 | Check whether the session is still valid                        |
| The update succeeded but a later GET shows the old value | Check storage and whether both requests used the same namespace |
| GET shows completed but the checkbox stays unchecked     | Check how the UI renders the server response                    |

These are investigation leads. Reproduce before deciding what broke. A skipped test gives no evidence that its feature works. A test that passes only after retry deserves investigation.

## 9. Write a tiny test yourself

Save the following as `tests/ui/my-first.spec.ts` in your own practice copy.

```ts
import { test, expect } from '../fixtures.js';

test('a new task starts incomplete', async ({ workspace, page }) => {
  await workspace.open();
  await workspace.addTask('Read the guide');
  const box = page.getByRole('checkbox', { name: 'Read the guide' });
  await expect(box).toBeVisible();
  await expect(box).not.toBeChecked();
});
```

```sh
npx playwright test tests/ui/my-first.spec.ts --project=chromium --headed
```

To practice debugging, change only the last line to `await expect(box).toBeChecked();`. Run it again and inspect the expected failure. Restore the original line and rerun. Remove the practice file when finished if you want the original suite size.

## 10. Explore the rest when ready

There are several independent examples. A successful task test does not prove that bookings or payments work.

| Area               | What you can learn                                                                          | First command                                                                                                                 |
| ------------------ | ------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Cross-browser      | Compare Chromium, Firefox, WebKit and emulated phone profiles                               | Install Firefox and WebKit with `npx playwright install firefox webkit`, then run `npm run test:all -- --grep-invert @visual` |
| UI components      | Exercise dropdowns, calendars, tables and keyboard behavior                                 | `npm run test:ui:components`                                                                                                  |
| React components   | Mount and check a component in isolation                                                    | `npm run components:setup` then `npm run test:components`                                                                     |
| Accessibility      | Automated Axe checks, keyboard interaction and focus                                        | `npx playwright test tests/ui/accessibility.spec.ts --project=chromium`                                                       |
| Visual comparisons | Compare screenshots against reviewed platform-specific PNGs                                 | `npx playwright test tests/ui/visual.spec.ts --project=chromium` on a matching platform                                       |
| API contracts      | Check listings responses against the OpenAPI schemas and booking expectations               | `npm run test:contract`                                                                                                       |
| Booking services   | Check approval, decline, conflicting reservations and retries using a fake gateway          | `npm run qa:local`. The database-only test skips without PostgreSQL                                                           |
| Database           | Start the booking stack in containers and verify stored data                                | `npm run qa:docker` with Docker Compose and a POSIX shell                                                                     |
| Performance        | Measure request errors and latency on the local listings service                            | `npm run test:performance`                                                                                                    |
| Recording          | Understand how browser interactions become test code                                        | `npm run codegen:plan` previews the recording plan                                                                            |
| CI                 | See which checks GitHub Actions is configured to run on pushes, pull requests and schedules | Read [the workflow](.github/workflows/playwright.yml)                                                                         |

`npm test` uses the default browser and API projects. `npm run check` adds code quality, integration, BDD, performance and evaluation checks. It is a larger run and includes visual comparisons. If a baseline is missing, inspect the result before accepting any new screenshot. A new baseline defines what future runs will treat as correct.

## 11. Understand the two AI workflows

**Investigate existing tests.** Choose **Run agent → Offline smoke agent** or run `npm run agent:demo`. It lists tests, runs the smoke suite, then reads the summary. This is a scripted demo with real tests. Live investigation lets a model choose from the tools in [the registry](src/tools/registry.ts). It requires an OpenAI API key. MCP is the protocol that also exposes these tools to compatible clients.

**Design new API tests.** Start with `npm run eval:controls` to execute eight hand-written cases against a synthetic property listings API. Then run `npm run agent:review` and open `artifacts/lab/review.html` to see the review process without model credentials.

For a live draft, **Generate scenarios** uses the OpenAI API key when configured or the signed-in Codex CLI otherwise. See [provider configuration](lab/README.md). The agent works from an OpenAPI contract, test conventions and business rules. A human checks the proposed cases, edits them, approves the JSON and runs it against the local API. The evaluation measures which requirements and query parameters were covered. A passing suite can still miss a requirement. The fault-detection workflow checks whether the suite notices wrong counts, wrong prices and stale statuses.

Live calls can cost money and send data to a provider. Use synthetic data. Never share a real .env file, saved sessions, traces or model logs. See the [AI guide](docs/AI-MCP.md) and [evaluation lab](lab/README.md).

## 12. Know what to reuse for a real product

The reusable pieces are the runner, fixtures, page objects, API clients, reports, dashboard and CI patterns. The demo accounts, task selectors, fake payments and listing rules belong to the samples.

For a real product, pick one important journey, define the expected result with the product owner, use a disposable test environment, and implement that journey using the real pages, roles and APIs. Add a small smoke check to CI before expanding coverage. Changing BASE_URL alone cannot adapt this suite to another product.

## Technology reference

| Tools                                                    | Job                                                                           |
| -------------------------------------------------------- | ----------------------------------------------------------------------------- |
| TypeScript, Node.js, npm, tsx                            | Write, install and execute automation                                         |
| Playwright Test                                          | Drive browsers, make API requests, check outcomes and collect evidence        |
| Cucumber and Gherkin                                     | Run scenarios written in business language                                    |
| Express, HTML, CSS and JavaScript                        | Serve the demos and Orbit. Server-sent events stream updates to the dashboard |
| React and Playwright Component Testing                   | Test the separate React component example                                     |
| Zod, Ajv and OpenAPI                                     | Validate inputs, model outputs and API response shapes                        |
| Axe                                                      | Check supported accessibility rules                                           |
| Docker Compose, PostgreSQL and pg                        | Run isolated services and query stored booking data                           |
| OpenAI SDK, Codex CLI and MCP                            | Investigate failures, draft scenarios and expose controlled tools             |
| ESLint, Prettier, TypeScript compiler and GitHub Actions | Check code quality and automate verification                                  |

For day-to-day operations, read the [quality guide](docs/QUALITY.md). For more commands, see the [README](README.md).
