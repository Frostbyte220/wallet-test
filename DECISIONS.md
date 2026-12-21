# Decisions

Architectural decisions for the `template-319` wallet service, addressing every bug and edge case discovered in the template.

## Money type

Chosen: `NUMERIC(18, 2)` in PostgreSQL (`Decimal` in Prisma) and fixed 2-decimal `String` in GraphQL.

- The template shipped with `amount` as `Float` / `DOUBLE PRECISION`.
- The seed data explicitly triggers IEEE 754 drift (`0.10 + 0.20`, `33.33 * 3`, `19.99 * 3`, `0.70 - 0.10`, `0.10 * 3`), which produces values like `0.30000000000000004` or `972.6199999999999` when summed as `DOUBLE PRECISION`.
- Migrating `transactions.amount` to `NUMERIC(18, 2)` ensures exact arithmetic inside PostgreSQL (`SUM(...)`) and returning strings (`"5723.68"`) prevents precision loss in JavaScript/JSON clients.
- Also added `DEFAULT CURRENT_TIMESTAMP` on `created_at` and `CHECK` constraints (`amount > 0`, at least one of `account_from`/`account_to` non-null, and `account_from <> account_to`).

## Primary keys and seed data

Chosen: Keep `SERIAL` ids and reset all sequences in a migration after the seed data.

- `20261201132417_data/migration.sql` inserts explicit IDs (`users` 1..10, `accounts` 101..1001, `transactions` 1..70) without advancing the PostgreSQL `SERIAL` sequences.
- Without fixing them, the very first `INSERT` from any mutation (`deposit`, `withdraw`, `transfer`) fails with `duplicate key value violates unique constraint "transactions_pkey"`.
- Migration `20261221120000_fix_money_sequences_indexes` runs `setval(pg_get_serial_sequence(...), COALESCE(MAX(id), 1), true)` for `users`, `accounts`, and `transactions`.
- Also preserved exact **case-sensitive** matching on `User.name`, because the seed contains both `'Alice'` (id=1) and `'alice'` (id=4), `'Alice Jr'` (id=10), as well as `'Charlie'` (id=3) and `'Charlotte'` (id=5).

## Balance and available

Chosen:
- **`balance`** = sum of `COMPLETED` inflows minus `COMPLETED` outflows for the account.
- **`available`** = `balance` minus **unresolved outgoing `HELD` transactions** (where `account_from = account.id`, `status = 'HELD'`, and no child row with `parent_id = hold.id` has status `COMPLETED` or `FAILED`).

Examples from the seed data:
- **Resolved hold (capture):** tx `4` (`101 -> 801`, `45.67`, `HELD`) has child tx `5` (`COMPLETED`, `parent_id=4`) -> tx `4` no longer reduces `available`; tx `5` reduces `balance`.
- **Partial capture:** tx `23` (`101 -> 801`, `80.00`, `HELD`) has child tx `24` (`64.50`, `COMPLETED`, `parent_id=23`) -> hold `23` is resolved; only `64.50` reduces `balance`.
- **Failed capture (released hold):** tx `25` (`101 -> 801`, `25.00`, `HELD`) has child tx `26` (`FAILED`, `parent_id=25`) -> hold `25` is released.
- **Open outgoing holds:** tx `22` (`101 -> 801`, `300.00`, `HELD`) and tx `32` (`102 -> 101`, `200.00`, `HELD`) have no resolving child -> reduce `available` on accounts `101` and `102`.
- **Incoming hold:** tx `27` (`NULL -> 101`, `1000.00`, `HELD`) does **not** count toward `balance` or `available` until completed.

## Monthly stats

Chosen:
- **Time zone:** `UTC` (`date_trunc('month', created_at AT TIME ZONE 'UTC')`). Seed timestamps carry explicit offsets (`2026-01-31 23:30:00-05` -> `2026-02` UTC, `2026-03-01 01:00:00+03` -> `2026-02` UTC, `2026-02-28 23:59:59.999-08` -> `2026-03` UTC, `2025-12-31 23:00:00-02` -> `2026-01` UTC).
- **Status filter:** Only `COMPLETED` transactions are counted (`HELD` and `FAILED` are excluded).
- **Own-account transfers:** Transfers where both `account_from` and `account_to` belong to the same user (e.g. Alice `101 <-> 102`, Bob `202 <-> 203`) are excluded so internal rebalancing does not inflate income/expense.
- **Refunds & chargebacks:** Counted in the month they occur as actual completed cashflows (incoming refund -> `income`, subsequent chargeback/re-debit -> `expense`).
- **Multi-currency:** Grouped by `(month, currency)` and exposed with a `currency` field (plus optional `monthlyStats(currency: String)` filter argument) so `USD`, `EUR`, and `GBP` are never summed together.

## Mutations and concurrency

Chosen: PostgreSQL transaction with row-level pessimistic locking (`SELECT ... FOR UPDATE`) and deterministic lock ordering.

- `deposit` and `withdraw` lock the target account row with `FOR UPDATE` inside `prisma.$transaction`.
- `withdraw` checks `available >= amount` **after** acquiring the lock, so two concurrent withdrawals arriving on different replicas serialize cleanly and cannot overdraw the account.
- `transfer` validates `fromAccountId !== toAccountId` and matching currencies, then locks **both** accounts in ascending ID order (`ORDER BY id ASC FOR UPDATE`) to eliminate AB/BA deadlocks between opposite concurrent transfers (`101 -> 201` and `201 -> 101`).

## Nested data in GraphQL

Chosen:
- `user -> accounts`: loaded in a single SQL query computing `balance` and `available` for all accounts of that user via exact `NUMERIC(18,2)` aggregation.
- `user -> monthlyStats`: loaded in a single CTE-based SQL aggregation query grouped by `(month, currency)` when the field is requested.
- `account -> transactions`: resolved via `AccountResolver.transactions` only when the client requests `transactions` (when omitted, no transaction rows are fetched).
- Added indexes on `accounts(user_id)`, `transactions(account_from)`, `transactions(account_to)`, `transactions(parent_id)`, and `transactions(created_at)`.

## Database initialization

Chosen: Dedicated one-shot `migrate` service in `docker-compose.yml`.

- Runs `npx prisma migrate deploy` exactly once after `db` passes `pg_isready`.
- Both `app` replicas wait on `migrate: { condition: service_completed_successfully }`, preventing concurrent migration races when two replicas boot simultaneously.
- Because the template seeds via a Prisma migration (`20261201132417_data`), migrations are tracked in `_prisma_migrations` and remain idempotent.

## Dockerfile

Chosen: Multi-stage `node:24-alpine` build running as non-root `node` user.

- The template `Dockerfile` had only 5 lines (`COPY . .`, no `npm ci`, no `prisma generate`, no `npm run build`, running as root).
- Used `node:24-alpine` so the bundled `npm 11` matches the template's `package-lock.json` cleanly during `npm ci`.
- The builder stage installs dependencies from `package-lock.json` (`npm ci`), generates the Prisma client via `postinstall`, and compiles NestJS (`npm run build`).
- The runner stage copies only `package.json`, `node_modules`, `prisma`, `prisma.config.ts`, and `dist`, runs `chown -R node:node /app`, switches to `USER node`, and launches `node dist/main.js`.
- Also fixed `docker-compose.yml`: replaced non-existent `postgres:19` image with `postgres:17-alpine` (mounting `/var/lib/postgresql/data`), added `deploy.replicas: 2` on `app`, added `/ready` healthchecks, and configured `X-Instance-Id` response header in `src/main.ts` so load balancing via Nginx is observable.

## Template conventions

- Kept NestJS 12 + Apollo Server 5 + Prisma 7 + `@prisma/adapter-pg` + ESM (`type: module`, `.js` import extensions).
- Added `/health` (liveness) and `/ready` (readiness with `SELECT 1`) endpoints in `src/app.module.ts`.
- Added `src/wallet/` module (`wallet.module.ts`, `wallet.types.ts`, `wallet.service.ts`, `wallet.resolver.ts`) cleanly separated from `PrismaModule`.
