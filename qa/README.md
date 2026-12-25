# Qualiora booking tests

Use **Orbit → Docker → Booking** or run `npx qualiora docker booking` from the repository root. With Docker Engine and the Docker Compose plugin running, use `npm run qa:docker`. The host needs npm for the shortcut, or run `sh qa/run.sh` directly. The first build needs registry access. No external payment account, browser or host database is needed.

The runner builds one Node image and starts four Node containers plus PostgreSQL 16. Each run has its own Compose project, internal network and PostgreSQL volume. No ports are published. Service names resolve inside that network.

    Playwright ──► booking:4319 ──► gateway:4318 (fake charges)
         │              │
         └──────────────┴────────► listings:4317 (Express API) ──► db:5432 (PostgreSQL 16)

Booking looks up the listing, requests a simulated charge and marks the listing pending only after approval. Playwright reads the listing independently to verify the side effect. Each test passes a fresh x-test-namespace through booking to listings. This separates parallel fixtures within one run. It is not an authentication mechanism.

| Input              | Expected result                                                                                     |
| ------------------ | --------------------------------------------------------------------------------------------------- |
| approve, listing 2 | 201, amount 100000, pending. A second attempt returns 409. A different namespace still sees active. |
| decline            | Gateway returns 402. Listing stays active.                                                          |
| offline            | Gateway returns HTTP 503. Booking returns 502 and the listing stays active.                         |
| listing 999        | Booking returns 404.                                                                                |

The gateway simulates responses, including a 503 while the process stays healthy. The demo does not process money or guarantee atomic concurrent reservations.

## Database checks

PostgreSQL runs [seed.sql](seed.sql) on a fresh volume. Its health check waits for 20 seed rows. On the first request in each namespace, the listings service copies those rows into the listings table. A composite key prevents duplicate rows. Later requests preserve updates across service restarts.

Playwright reads PostgreSQL directly to verify the seed count and price range, the pending listing after approval, and unchanged active listings after decline or simulated outage and in a separate namespace. Only the listings service and tests receive the local QA database URL.

To explore the database manually, run these commands from the project root. Use a fresh project name if qa-study is already in use.

```sh
docker compose -p qa-study build tests
docker compose -p qa-study up -d --wait booking
docker compose -p qa-study run --rm tests
docker compose -p qa-study exec db psql -U qa -d booking_qa -c "SELECT namespace,id,price,status FROM listings WHERE id=2;"
docker compose -p qa-study restart listings
docker compose -p qa-study exec db psql -U qa -d booking_qa -c "SELECT count(*) FROM listing_seed;"
docker compose -p qa-study down --volumes
```

The final command discards this study database. Keep the volume by omitting `--volumes` and reuse the same project name. Seed scripts run only during database initialization.

## Inspect a run

The command prints its project name. While it runs, use `docker compose -p PROJECT ps` or `docker compose -p PROJECT logs booking` with that name. After execution, open `artifacts/PROJECT/report/index.html` and inspect `services.log` or failure traces under `results/`. The runner forwards the test exit code and removes the containers, network, database volume and project image. If interrupted before cleanup, run `docker compose -p PROJECT down --volumes`.

## Without Docker

After `npm ci`, use `npm run qa:check` and `npm run qa:local`. Leave QA_DATABASE_URL, QA_HOST, QA_BOOKING_URL, QA_LISTINGS_URL and QA_GATEWAY_URL unset. Playwright starts three processes on loopback ports 4317–4319 and stops them after testing. Open `artifacts/qa/report/index.html`. This uses in-memory fixtures and skips the SQL checks. Use the Docker command to verify container networking and lifecycle.
