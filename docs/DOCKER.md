# Run Qualiora in Docker

Start Docker Desktop or Docker Engine on the same machine as Orbit. Run `npx qualiora orbit` in the project root and open [Orbit](http://127.0.0.1:4180). If you set `DASHBOARD_PORT`, use that port instead. Use Linux containers and allow Docker to mount the project’s artifacts directory.

## Run your first container

1. Select **Docker**. The panel shows the Engine version, Compose version and whether the image is cached. Refresh after starting Docker.
2. Choose **API** and select **Run in Docker**. The first build needs internet access to download the Playwright image and install locked npm dependencies.
3. Watch the build in **Raw output** and follow live status changes under **Test results**. If the build fails before discovery, use the console to see the cause.
4. Select **View report** when the run ends. A test failure sets a failing exit status. You can still inspect the generated report.
5. Try **Booking** to exercise PostgreSQL and the other services. This option needs the Compose plugin and a POSIX shell. See the [booking guide](../qa/README.md).

## CLI commands

| Command                          | Behavior                                             |
| -------------------------------- | ---------------------------------------------------- |
| `npx qualiora docker status`     | Check Docker availability and the cached image       |
| `npx qualiora docker build`      | Build the local image without running tests          |
| `npx qualiora docker api`        | Run the API project                                  |
| `npx qualiora docker smoke`      | Run smoke checks                                     |
| `npx qualiora docker ui`         | Run Chromium UI checks                               |
| `npx qualiora docker regression` | Run API and Chromium together                        |
| `npx qualiora docker bdd`        | Run all Cucumber scenarios                           |
| `npx qualiora docker booking`    | Run the isolated booking stack and PostgreSQL checks |

The same commands work through `npm run docker -- <action>`. The existing `npm run qa:docker` still starts the booking stack. Use `npm run dashboard:docker:check` with Orbit running to verify the Docker button, live API results and report. Append `-- --full` to include booking and BDD. Set the same dashboard port for the check and server.

## What runs where

The [Dockerfile](../Dockerfile) pins the Playwright image. Keep its version aligned with the root Playwright dependency. Qualiora builds from current saved files for each test run and reuses cached layers. The [build exclusions](../.dockerignore) keep local environment files, auth state, reports and dependencies out of the context. Avoid storing credentials in tests, fixtures or other build inputs.

The Playwright and BDD containers run the demo on their own loopback interface with external networking disabled. They use 1 GB of shared memory and publish no ports. The browser checks omit platform-specific visual baselines. Run visual comparisons on a configured host. The runner removes each container after it exits and retains the reusable `qualiora:local` image.

Each run mounts a fresh directory under `artifacts/qualiora-<suite>-<timestamp>-<id>/`. Playwright saves `report/index.html` and BDD saves `cucumber/report.html`. Orbit also mounts a single live event file. The local summary and authentication files stay separate. The Reports page indexes the most recent 20 container runs. Older output stays on disk.

The booking stack uses a separate image, internal Compose network and per-run PostgreSQL volume. Its own project resources are removed during teardown. Reports and service logs remain under `artifacts/qa-<timestamp>-<pid>/`.
