# Wallet GraphQL Service (`template-319`)

Backend for a multi-currency wallet: **NestJS + Prisma 7 + GraphQL (Apollo Server 5) + PostgreSQL 17 + Docker Compose (2 replicas behind Nginx)**.

See [`DECISIONS.md`](DECISIONS.md) for all architectural decisions and bugs fixed from the template.

## Bugs Fixed from Template

1. **Money precision (`Float` -> `NUMERIC(18, 2)`)**: migrated `transactions.amount` from `DOUBLE PRECISION` to exact `NUMERIC(18, 2)` and exposed monetary fields as fixed 2-decimal strings.
2. **`SERIAL` sequences out of sync**: reset sequences for `users`, `accounts`, and `transactions` after explicit ID seed inserts.
3. **Missing constraints & indexes**: added `CHECK` constraints (`amount > 0`, non-null endpoint, no self-transfer), `DEFAULT CURRENT_TIMESTAMP` on `created_at`, and indexes on foreign keys / `parent_id` / `created_at`.
4. **Dockerfile**: replaced the broken 5-line stub with a multi-stage `node:22-alpine` build running as non-root `node` user (`npm ci`, `prisma generate`, `nest build`, `node dist/main.js`).
5. **Docker Compose**: replaced `postgres:19` with `postgres:17-alpine`, added a one-shot `migrate` service (`prisma migrate deploy`), configured `deploy.replicas: 2` on `app`, and added `/health` + `/ready` healthchecks with `X-Instance-Id` header.

## Getting Started

```bash
make up          # docker compose up --build (db + migrate + 2 app replicas + nginx)
make down        # stop and remove containers and volumes
```

Verify both replicas are running behind Nginx (`http://localhost:3000`):

```bash
docker compose ps
curl -i http://localhost:3000/ready
```

## GraphQL API (`http://localhost:3000/graphql`)

### Query

```graphql
query {
  user(name: "Alice") {
    name
    accounts {
      currency
      balance
      available
      transactions {
        amount
        createdAt
      }
    }
    monthlyStats {
      month
      currency
      income
      expense
      count
    }
  }
}
```

### Mutations

```graphql
mutation Deposit {
  deposit(input: { accountId: 101, amount: "100.50" }) {
    id
    currency
    balance
    available
  }
}

mutation Withdraw {
  withdraw(input: { accountId: 101, amount: "25.00" }) {
    id
    currency
    balance
    available
  }
}

mutation Transfer {
  transfer(input: { fromAccountId: 101, toAccountId: 201, amount: "50.00" }) {
    transaction {
      id
      amount
      status
      createdAt
    }
    fromAccount {
      id
      balance
      available
    }
    toAccount {
      id
      balance
      available
    }
  }
}
```

## Actual `Query.user` Results (Verified on Docker Compose Stack)

### Alice (`X-Instance-Id: 8bcde8f83c2f`)

```json
{
  "data": {
    "user": {
      "name": "Alice",
      "accounts": [
        {
          "currency": "USD",
          "balance": "5723.68",
          "available": "5423.68",
          "transactions": [
            { "amount": "2500.10", "createdAt": "2025-12-15T09:00:00.000Z" },
            { "amount": "0.10", "createdAt": "2026-01-02T10:00:00.000Z" },
            { "amount": "0.20", "createdAt": "2026-01-02T10:05:00.000Z" },
            { "amount": "45.67", "createdAt": "2026-01-05T18:00:00.000Z" },
            { "amount": "45.67", "createdAt": "2026-01-06T03:00:00.000Z" },
            { "amount": "1000.00", "createdAt": "2026-01-10T12:00:00.000Z" },
            { "amount": "2500.10", "createdAt": "2026-01-15T09:00:00.000Z" },
            { "amount": "199.99", "createdAt": "2026-01-20T14:00:00.000Z" },
            { "amount": "50.00", "createdAt": "2026-01-25T11:00:00.000Z" },
            { "amount": "20.00", "createdAt": "2026-01-31T23:59:59.999Z" },
            { "amount": "0.30", "createdAt": "2026-02-01T00:00:00.000Z" },
            { "amount": "12.34", "createdAt": "2026-02-01T04:30:00.000Z" },
            { "amount": "49.99", "createdAt": "2026-02-03T11:00:00.000Z" },
            { "amount": "33.33", "createdAt": "2026-02-10T10:00:00.000Z" },
            { "amount": "33.33", "createdAt": "2026-02-11T10:00:00.000Z" },
            { "amount": "33.33", "createdAt": "2026-02-12T10:00:00.000Z" },
            { "amount": "150.00", "createdAt": "2026-02-14T10:00:00.000Z" },
            { "amount": "75.25", "createdAt": "2026-02-15T10:00:00.000Z" },
            { "amount": "1100.00", "createdAt": "2026-02-20T12:00:00.000Z" },
            { "amount": "100.00", "createdAt": "2026-02-28T22:00:00.000Z" },
            { "amount": "300.00", "createdAt": "2026-03-05T10:00:00.000Z" },
            { "amount": "80.00", "createdAt": "2026-03-06T10:00:00.000Z" },
            { "amount": "64.50", "createdAt": "2026-03-07T10:00:00.000Z" },
            { "amount": "25.00", "createdAt": "2026-03-08T10:00:00.000Z" },
            { "amount": "25.00", "createdAt": "2026-03-09T10:00:00.000Z" },
            { "amount": "1000.00", "createdAt": "2026-03-10T10:00:00.000Z" },
            { "amount": "2500.10", "createdAt": "2026-03-12T09:00:00.000Z" },
            { "amount": "500.00", "createdAt": "2026-03-20T12:00:00.000Z" },
            { "amount": "200.00", "createdAt": "2026-04-01T12:00:00.000Z" },
            { "amount": "9.97", "createdAt": "2026-12-01T08:00:00.000Z" }
          ]
        },
        {
          "currency": "USD",
          "balance": "501.23",
          "available": "301.23",
          "transactions": [
            { "amount": "1000.00", "createdAt": "2026-01-10T12:00:00.000Z" },
            { "amount": "1.23", "createdAt": "2026-02-01T00:00:01.000Z" },
            { "amount": "500.00", "createdAt": "2026-03-20T12:00:00.000Z" },
            { "amount": "200.00", "createdAt": "2026-04-01T12:00:00.000Z" }
          ]
        },
        {
          "currency": "EUR",
          "balance": "972.62",
          "available": "972.62",
          "transactions": [
            { "amount": "1012.00", "createdAt": "2026-02-20T12:00:00.000Z" },
            { "amount": "19.99", "createdAt": "2026-02-22T10:00:00.000Z" },
            { "amount": "19.99", "createdAt": "2026-02-23T10:00:00.000Z" },
            { "amount": "19.99", "createdAt": "2026-02-24T10:00:00.000Z" },
            { "amount": "19.99", "createdAt": "2026-03-03T10:00:00.000Z" },
            { "amount": "0.70", "createdAt": "2026-03-25T10:00:00.000Z" },
            { "amount": "0.10", "createdAt": "2026-03-26T10:00:00.000Z" },
            { "amount": "500.00", "createdAt": "2026-04-02T10:00:00.000Z" }
          ]
        },
        {
          "currency": "GBP",
          "balance": "0.00",
          "available": "0.00",
          "transactions": []
        }
      ],
      "monthlyStats": [
        { "month": "2025-12", "currency": "USD", "income": "2500.10", "expense": "0.00", "count": 1 },
        { "month": "2026-01", "currency": "USD", "income": "2550.40", "expense": "265.66", "count": 7 },
        { "month": "2026-02", "currency": "EUR", "income": "1012.00", "expense": "59.97", "count": 4 },
        { "month": "2026-02", "currency": "USD", "income": "226.77", "expense": "1212.33", "count": 10 },
        { "month": "2026-03", "currency": "EUR", "income": "20.69", "expense": "0.10", "count": 3 },
        { "month": "2026-03", "currency": "USD", "income": "2500.10", "expense": "64.50", "count": 2 },
        { "month": "2026-12", "currency": "USD", "income": "0.00", "expense": "9.97", "count": 1 }
      ]
    }
  }
}
```

### Bob (`X-Instance-Id: 7c68c8241763`)

```json
{
  "data": {
    "user": {
      "name": "Bob",
      "accounts": [
        {
          "currency": "USD",
          "balance": "620.57",
          "available": "560.57",
          "transactions": [
            { "amount": "1800.00", "createdAt": "2026-01-15T09:00:00.000Z" },
            { "amount": "250.00", "createdAt": "2026-01-20T10:00:00.000Z" },
            { "amount": "125.00", "createdAt": "2026-02-02T10:00:00.000Z" },
            { "amount": "150.00", "createdAt": "2026-02-14T10:00:00.000Z" },
            { "amount": "75.25", "createdAt": "2026-02-15T10:00:00.000Z" },
            { "amount": "500.00", "createdAt": "2026-02-18T12:00:00.000Z" },
            { "amount": "88.88", "createdAt": "2026-03-01T07:59:59.999Z" },
            { "amount": "400.00", "createdAt": "2026-03-10T10:00:00.000Z" },
            { "amount": "0.10", "createdAt": "2026-03-15T10:00:00.000Z" },
            { "amount": "0.10", "createdAt": "2026-03-16T10:00:00.000Z" },
            { "amount": "0.10", "createdAt": "2026-03-17T10:00:00.000Z" },
            { "amount": "60.00", "createdAt": "2026-03-18T10:00:00.000Z" },
            { "amount": "10.00", "createdAt": "2026-03-19T10:00:00.000Z" },
            { "amount": "400.00", "createdAt": "2026-04-05T10:00:00.000Z" },
            { "amount": "400.00", "createdAt": "2026-04-20T10:00:00.000Z" }
          ]
        },
        {
          "currency": "EUR",
          "balance": "309.40",
          "available": "309.40",
          "transactions": [
            { "amount": "460.00", "createdAt": "2026-02-18T12:00:00.000Z" },
            { "amount": "200.00", "createdAt": "2026-02-19T10:00:00.000Z" },
            { "amount": "50.00", "createdAt": "2026-03-01T10:00:00.000Z" },
            { "amount": "0.70", "createdAt": "2026-03-25T10:00:00.000Z" },
            { "amount": "0.10", "createdAt": "2026-03-26T10:00:00.000Z" }
          ]
        },
        {
          "currency": "EUR",
          "balance": "150.00",
          "available": "116.67",
          "transactions": [
            { "amount": "200.00", "createdAt": "2026-02-19T10:00:00.000Z" },
            { "amount": "50.00", "createdAt": "2026-03-01T10:00:00.000Z" },
            { "amount": "33.33", "createdAt": "2026-03-02T10:00:00.000Z" },
            { "amount": "100.00", "createdAt": "2026-03-04T10:00:00.000Z" }
          ]
        }
      ],
      "monthlyStats": [
        { "month": "2026-01", "currency": "USD", "income": "1800.00", "expense": "250.00", "count": 2 },
        { "month": "2026-02", "currency": "EUR", "income": "460.00", "expense": "0.00", "count": 1 },
        { "month": "2026-02", "currency": "USD", "income": "125.00", "expense": "575.25", "count": 3 },
        { "month": "2026-03", "currency": "EUR", "income": "0.10", "expense": "0.70", "count": 2 },
        { "month": "2026-03", "currency": "USD", "income": "10.00", "expense": "489.18", "count": 6 },
        { "month": "2026-04", "currency": "USD", "income": "400.00", "expense": "400.00", "count": 2 }
      ]
    }
  }
}
```

### Charlie (`X-Instance-Id: 8bcde8f83c2f`)

```json
{
  "data": {
    "user": {
      "name": "Charlie",
      "accounts": [
        {
          "currency": "USD",
          "balance": "1047.23",
          "available": "1047.23",
          "transactions": [
            { "amount": "1000.00", "createdAt": "2026-01-01T01:00:00.000Z" },
            { "amount": "250.00", "createdAt": "2026-01-20T10:00:00.000Z" },
            { "amount": "77.77", "createdAt": "2026-01-22T10:00:00.000Z" },
            { "amount": "125.00", "createdAt": "2026-02-02T10:00:00.000Z" },
            { "amount": "120.00", "createdAt": "2026-02-05T10:00:00.000Z" },
            { "amount": "120.00", "createdAt": "2026-02-06T10:00:00.000Z" },
            { "amount": "120.00", "createdAt": "2026-03-02T10:00:00.000Z" },
            { "amount": "5000.00", "createdAt": "2026-03-03T10:00:00.000Z" }
          ]
        },
        {
          "currency": "GBP",
          "balance": "0.00",
          "available": "0.00",
          "transactions": [
            { "amount": "300.00", "createdAt": "2026-03-04T10:00:00.000Z" },
            { "amount": "300.00", "createdAt": "2026-03-05T10:00:00.000Z" }
          ]
        }
      ],
      "monthlyStats": [
        { "month": "2026-01", "currency": "USD", "income": "1250.00", "expense": "77.77", "count": 3 },
        { "month": "2026-02", "currency": "USD", "income": "0.00", "expense": "245.00", "count": 2 },
        { "month": "2026-03", "currency": "USD", "income": "120.00", "expense": "0.00", "count": 1 }
      ]
    }
  }
}
```

## Concurrency & Mutation Verification (Verified Across Both Replicas)

- **SERIAL sequence fix**: first `deposit(101, "10.00")` after seed succeeded (`5723.68 -> 5733.68`), then `withdraw(101, "10.00")` returned it to `5723.68`.
- **Validation & overdraft**: overdraft on `#302` (`409 Conflict`), currency mismatch `USD -> EUR` (`400 Bad Request`), and self-transfer `101 -> 101` (`400 Bad Request`) all rejected cleanly.
- **Deadlock test**: 20 concurrent opposite transfers (`10x 101->201` + `10x 201->101` of `1.00`) across both replicas completed **20/20** with 0 deadlocks; final balances unchanged (`5723.68` and `620.57`).
- **Race-condition test**: 5 concurrent `withdraw(102, "100.00")` calls against `available = 301.23` (`held = 200.00`) across both replicas produced **3 succeeded / 2 rejected**, leaving `balance = 201.23`, `available = 1.23`.
