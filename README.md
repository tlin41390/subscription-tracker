# SubTracker

A subscription-tracking web application for **college students**: log your
recurring services, see what each one actually costs per month (regardless of
billing cycle), and get alerted when a price goes up.

- **Dashboard** — every subscription with its **monthly-normalized cost**,
  total monthly spend, your **most expensive subscription**, and a badge for
  unacknowledged price increases.
- **Price-increase detection** — logging a charge is compared against the most
  recent prior charge (point-in-time aware, so backdated entries work); a
  price jump creates a `DETECTED` price change in the same transaction.
- **Detail pages** — full charge history and price-change timeline per
  subscription, with one-click acknowledge.
- **Soft deletes** — cancelling keeps all history so "what did this cost me?"
  still works.

## Intended users and use cases

**Users:** college students juggling streaming, software, cloud storage, and
membership services on a budget.

**Use cases**

1. See the true monthly cost of every subscription in one place (annual,
   quarterly, and semiannual plans normalized to per-month dollars).
2. Spot the most expensive subscription instantly.
3. Get alerted when a service raises its price, acknowledge it after
   reviewing, and keep a permanent record of when prices changed.
4. Keep charge history even for subscriptions you cancel.

## Technologies and dependencies

| Layer | Choice |
| --- | --- |
| Framework | Next.js 15 (App Router, Turbopack), React 19, TypeScript |
| Styling | Tailwind CSS 4 |
| Database | PostgreSQL 16 (Docker, named volume) |
| ORM | Prisma 6 (`Decimal` money columns, enum-backed cycles/statuses) |
| Validation | Zod 4 — server-authoritative; client reuses the same schemas |
| Tests | Vitest (unit tests for price-increase detection) |
| Runtime | Node.js 20+ (24 recommended), Docker Desktop or docker-ce |
| Auth | *Placeholder for now* — API calls resolve the seeded demo user; Auth.js wiring is pending |

## Environment variables

Copy `.env.example` to `.env` (gitignored — real secrets stay local):

| Variable | Safe example value | Used by |
| --- | --- | --- |
| `DATABASE_URL` | `postgresql://postgres:postgres@localhost:5433/subtracker?schema=public` | Prisma CLI, dev server |
| `AUTH_SECRET` | any long random string (`openssl rand -base64 32`) | reserved for Auth.js wiring |

The Docker stack uses these **internal** values (set in `docker-compose.yml`,
overridden only if you edit it): Postgres user/password `postgres`, database
`subtracker`, host `postgres:5432`. Host port **5433** maps to container
**5432** so a local Postgres can coexist.

## Starting the application

**Full stack (recommended):**

```bash
cp .env.example .env       # Windows PowerShell: cp works as-is
docker compose up --build -d
```

Startup order is enforced: `postgres` (healthcheck) → `migrate` (one-shot:
`prisma migrate deploy` + seed, must exit 0) → `app`. Migrations and seed run
on every startup; re-runs are no-ops/idempotent.

**Local dev server (hot reload):**

```bash
npm install
npm run db:up          # docker compose up -d postgres
npm run db:migrate     # prisma migrate dev (also generates the client)
npm run dev            # http://localhost:3000
```

## Migrations and seeds

```bash
npm run db:migrate     # create/apply migrations in dev (interactive)
npm run db:seed        # prisma db seed — idempotent, reseeds only the demo user
npm run db:studio      # browse data in Prisma Studio
npx prisma migrate deploy   # apply committed migrations (what the Docker migrate service runs)
```

The seed creates **demo@student.edu** with 6 subscriptions and 58 charges:
Netflix and Disney+ each carry a real price increase (`PriceChange` rows),
Adobe is quarterly, Prime is yearly, Hulu is cancelled-but-retained. Every
historical charge is stamped with the price in effect on that date, so
history visibly steps up where prices rose.

## Local access URLs

| URL | What |
| --- | --- |
| `http://localhost:3000` | redirects to `/dashboard` |
| `http://localhost:3000/dashboard` | summary cards, price alerts, subscription table |
| `http://localhost:3000/subscriptions/{id}` | detail: price changes + charge history |
| `http://localhost:5433` | PostgreSQL (host access, e.g. for psql/DBeaver) |

## API overview

All responses use a consistent envelope: success `{"data": …}`, error
`{"error": {"code", "message", "details"?}}`. Validation failures return
**400** with per-field details; missing/foreign records return **404**;
creates return **201**; soft deletes return **204**.

| Method & path | Purpose |
| --- | --- |
| `GET /api/subscriptions?status=&sort=&order=` | list (adds computed `monthlyCost`) |
| `POST /api/subscriptions` | create |
| `GET /api/subscriptions/[id]` | detail incl. price changes |
| `PATCH /api/subscriptions/[id]` | update; price change auto-logs a PriceChange |
| `DELETE /api/subscriptions/[id]` | soft delete (status → CANCELLED) |
| `POST /api/subscriptions/[id]/charges` | log charge; detects increase vs. prior charge, conditionally creates PriceChange in the same transaction |
| `GET /api/dashboard` | totals, biggest sub, unacknowledged alerts |
| `POST /api/price-changes/[id]/acknowledge` | acknowledge a price alert (idempotent) |

## Reproducing the primary workflows

**1. Track a subscription and see it on the dashboard**

```bash
BASE=http://localhost:3000/api/subscriptions
curl -s -X POST $BASE -H "Content-Type: application/json" \
  -d '{"name":"YouTube Premium","price":13.99,"billingCycle":"MONTHLY","nextRenewalAt":"2027-01-15T00:00:00Z"}'
# → 201 {"data":{…,"monthlyCost":13.99,…}}

curl -s "$BASE?sort=monthlyCost" | jq        # list, most expensive first
open http://localhost:3000/dashboard         # table + totals
```

**2. Detect a price increase from charges**

```bash
ID=<id from the create response>
curl -s -X POST "$BASE/$ID/charges" -H "Content-Type: application/json" \
  -d '{"amount":13.99,"chargedAt":"2027-02-01T00:00:00Z"}' | jq   # first charge → priceChange: null
curl -s -X POST "$BASE/$ID/charges" -H "Content-Type: application/json" \
  -d '{"amount":17.99,"chargedAt":"2027-03-01T00:00:00Z"}' | jq   # increase → PriceChange detected
```

The dashboard now shows an unacknowledged-alert badge and an entry under
"Price increases to review". Acknowledge it:

```bash
PC_ID=<priceChange.id from the previous response>
curl -s -X POST "http://localhost:3000/api/price-changes/$PC_ID/acknowledge" | jq
```

**3. Review history for one subscription** — open
`http://localhost:3000/subscriptions/$ID` (price-change timeline + charge
history), or `GET $BASE/$ID`.

**4. Cancel (soft delete)**

```bash
curl -s -o /dev/null -w "%{http_code}\n" -X DELETE "$BASE/$ID"   # 204; history retained
curl -s "$BASE?status=ACTIVE" | jq                               # gone from active list
```

**5. Run the test suite**

```bash
npm test      # 7 unit tests for detectPriceChange
npm run lint
npx tsc --noEmit
```

## Data model

```mermaid
erDiagram
    USER {
        string id PK
        string email UK
        string name
        datetime createdAt
        datetime updatedAt
    }
    SUBSCRIPTION {
        string id PK
        string userId FK
        string name
        decimal price "Decimal(12,2)"
        string currency "char(3)"
        enum billingCycle "WEEKLY | MONTHLY | QUARTERLY | SEMIANNUAL | YEARLY"
        enum status "ACTIVE | PAUSED | CANCELLED"
        datetime nextRenewalAt
        datetime startedAt
        datetime cancelledAt
        datetime createdAt
        datetime updatedAt
    }
    CHARGE {
        string id PK
        string subscriptionId FK
        decimal amount "Decimal(12,2)"
        string currency "char(3)"
        enum status "PENDING | PAID | FAILED | REFUNDED"
        datetime chargedAt
        datetime createdAt
    }
    PRICE_CHANGE {
        string id PK
        string subscriptionId FK
        decimal oldPrice "nullable; null = initial price"
        decimal newPrice "Decimal(12,2)"
        datetime effectiveDate
        enum source "MANUAL | IMPORT | SEED | DETECTED"
        datetime acknowledgedAt "null = unacknowledged alert"
        datetime createdAt
    }

    USER ||--o{ SUBSCRIPTION : "owns (cascade)"
    SUBSCRIPTION ||--o{ CHARGE : "billed (cascade)"
    SUBSCRIPTION ||--o{ PRICE_CHANGE : "records (cascade)"
```

All money is `Decimal(12,2)` (never floats). Deleting a user cascades to
subscriptions and their children; the application deletes subscriptions only
softly (`status = CANCELLED`), so charge/price history survives.

## System architecture

```mermaid
flowchart LR
    subgraph browser["Browser"]
        PAGES["RSC pages<br/>/dashboard · /subscriptions/[id]<br/>loading.tsx / error.tsx states"]
        CC["Client components<br/>AddSubscriptionForm · AcknowledgeButton<br/>ToastProvider (aria-live)"]
    end

    subgraph app["app container (Next.js standalone, non-root)"]
        HANDLERS["Route handlers (thin)<br/>route() wrapper: session check →<br/>Zod validation → service → envelope"]
        ENVELOPE["ok()/fail()<br/>{data} / {error:{code,message,details}}<br/>400 · 404 · 409 · 500"]
        SERVICES["Services (server-only)<br/>subscriptions · charges · dashboard · price-changes"]
        DETECT["price-detection.ts<br/>pure increase detector"]
        BILLING["billing.ts<br/>toMonthly() normalization"]
        PRISMA["Prisma Client singleton"]
    end

    subgraph infra["Docker Compose"]
        MIGRATE["migrate (one-shot)<br/>prisma migrate deploy + db seed<br/>must exit 0 before app starts"]
        PG[("PostgreSQL 16<br/>named volume subtracker_postgres-data")]
    end

    CC -- "fetch JSON<br/>POST/PATCH/DELETE" --> HANDLERS
    PAGES -- "calls directly (no HTTP)" --> SERVICES
    HANDLERS --> ENVELOPE
    HANDLERS --> SERVICES
    SERVICES --> BILLING
    SERVICES --> DETECT
    SERVICES --> PRISMA
    PRISMA -- "SQL" --> PG
    MIGRATE -- "migrations + seed" --> PG
    CC <--> PAGES
```

Notes on the shape:

- **Route handlers are thin.** The shared `route()` wrapper maps `AppError`
  to status codes and unexpected errors to a generic 500, so handlers stay
  ~10 lines.
- **Server components call the service layer directly** (no HTTP hop) for
  initial render; client components mutate via the JSON API and call
  `router.refresh()`.
- **Business rules live in services** — ownership scoping (`where: { userId }`),
  cycle normalization (`toMonthly`), and the transactional
  charge → increase-detection → PriceChange flow.
- **Auth is a placeholder** (`src/lib/auth.ts` resolves the seeded demo
  user); Auth.js wiring will replace only that file.

## Project layout

```
src/
  app/
    (app)/dashboard, (app)/subscriptions/[id]   pages + loading/error states
    api/subscriptions, …/charges, api/dashboard, api/price-changes/…/acknowledge
  components/    ui (toasts, badges), dashboard, subscriptions (form)
  lib/           db, errors, api (handler + envelope), validation (zod), billing, format, auth
  services/      business logic (server-only)
prisma/          schema.prisma, migrations/, seed.js
tests/           vitest unit tests
```
