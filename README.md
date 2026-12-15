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
| Tests | Vitest (unit tests for price-increase detection + cycle math) |
| Charts | Recharts (spend-over-time, per-subscription price timeline) |
| Auth | Auth.js v5 — credentials (email **or** username + password), JWT sessions, Prisma adapter |
| Runtime | Node.js 20+ (24 recommended), Docker Desktop or docker-ce |

## Environment variables

Copy `.env.example` to `.env` (gitignored — real secrets stay local):

| Variable | Safe example value | Used by |
| --- | --- | --- |
| `DATABASE_URL` | `postgresql://postgres:postgres@localhost:5433/subtracker?schema=public` | Prisma CLI, dev server |
| `AUTH_SECRET` | any long random string (`openssl rand -base64 32`) | Auth.js JWT signing |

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

The seed creates the **demo user** — sign in with `demo@student.edu` (or
username `demo`) / password `demo1234` — with **7 subscriptions, 133 charges,
and 8 price increases** across ~2 years of history (Netflix and Disney+ were
raised twice; Adobe quarterly and Prime yearly show cycle jumps; Hulu is
cancelled-but-retained). Every historical charge is stamped with the price in
effect on that date, so charts show real step patterns where prices rose.

## Local access URLs

| URL | What |
| --- | --- |
| `http://localhost:3000` | redirects to `/login` (or `/dashboard` when signed in) |
| `http://localhost:3000/login`, `/register` | sign in / create account |
| `http://localhost:3000/dashboard` | summary cards, spend chart, renewal prompts, price alerts, subscription table |
| `http://localhost:3000/subscriptions/{id}` | detail: price-over-time chart, price changes, charge history |
| `http://localhost:5433` | PostgreSQL (host access, e.g. for psql/DBeaver) |

## API overview

All responses use a consistent envelope: success `{"data": …}`, error
`{"error": {"code", "message", "details"?}}`. Validation failures return
**400** with per-field details; missing/foreign records return **404**;
creates return **201**; soft deletes return **204**. **All `/api/*` endpoints
(except the Auth.js routes) require a session and return 401 otherwise.**

| Method & path | Purpose |
| --- | --- |
| `ANY /api/auth/[...nextauth]` | Auth.js: sign in/out, CSRF, session |
| `GET /api/subscriptions?status=&sort=&order=` | list (adds computed `monthlyCost`) |
| `POST /api/subscriptions` | create |
| `GET /api/subscriptions/[id]` | detail incl. price changes |
| `PATCH /api/subscriptions/[id]` | update; price change auto-logs a PriceChange |
| `DELETE /api/subscriptions/[id]` | soft delete (status → CANCELLED) |
| `POST /api/subscriptions/[id]/charges` | log charge; detects increase vs. prior charge, conditionally creates PriceChange in the same transaction |
| `POST /api/subscriptions/[id]/confirm-renewal` | confirm a passed-due renewal (optional `{ "newPrice": n }`); logs the charge, detects increases, rolls the renewal date forward — one transaction |
| `GET /api/dashboard` | totals, biggest sub, unacknowledged alerts, pending renewals, 12-month spend series |
| `POST /api/price-changes/[id]/acknowledge` | acknowledge a price alert (idempotent) |

Registration happens through the `/register` page (server action) and takes
email, username (unique, 3–30 chars), and password (min 8, bcrypt-hashed).

## Reproducing the primary workflows

**0. Sign in** — open `http://localhost:3000` (redirects to `/login`) and use
the demo account (`demo@student.edu` / `demo1234`), or register a fresh
account at `/register` (new accounts start empty). Without a session, page
visits redirect to `/login` and API calls return 401.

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

**2b. Renewal confirmation loop (no charge logging discipline required)**

The dashboard shows a **Confirm renewals** card whenever a subscription's
renewal date has passed without a matching charge:

```bash
# "Charged at same price" — logs the charge at the current price:
curl -s -X POST "$BASE/$ID/confirm-renewal" | jq
# "Price changed" — logs the new amount; an increase creates a DETECTED alert:
curl -s -X POST "$BASE/$ID/confirm-renewal" -H "Content-Type: application/json" \
  -d '{"newPrice":17.99}' | jq
```

Both roll `nextRenewalAt` forward one cycle; confirming again before the next
due date returns 409.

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
        string username UK "nullable; set on registration"
        string passwordHash "bcrypt; null for future OAuth users"
        string name
        datetime emailVerified
        string image
        datetime createdAt
        datetime updatedAt
    }
    ACCOUNT {
        string id PK
        string userId FK
        string provider
        string providerAccountId "unique per provider"
    }
    SESSION {
        string id PK
        string sessionToken UK
        string userId FK
        datetime expires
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
    USER ||--o{ ACCOUNT : "Auth.js (cascade)"
    USER ||--o{ SESSION : "Auth.js (cascade)"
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
        AUTH["(auth) pages<br/>/login · /register<br/>server actions"]
        PAGES["RSC pages<br/>/dashboard · /subscriptions/[id]<br/>loading.tsx / error.tsx states"]
        CC["Client components<br/>AddSubscriptionForm · AcknowledgeButton<br/>RenewalPromptCard · recharts charts"]
    end

    subgraph app["app container (Next.js standalone, non-root)"]
        NEXTAUTH["Auth.js v5<br/>credentials provider (email or username +<br/>bcrypt), JWT sessions, Prisma adapter"]
        HANDLERS["Route handlers (thin)<br/>route() wrapper: session check →<br/>Zod validation → service → envelope<br/>401 without session"]
        ENVELOPE["ok()/fail()<br/>{data} / {error:{code,message,details}}<br/>400 · 404 · 409 · 500"]
        SERVICES["Services (server-only)<br/>subscriptions · charges · dashboard ·<br/>price-changes · price-detection · billing"]
        PRISMA["Prisma Client singleton"]
    end

    subgraph infra["Docker Compose"]
        MIGRATE["migrate (one-shot)<br/>prisma migrate deploy + db seed<br/>must exit 0 before app starts"]
        PG[("PostgreSQL 16<br/>named volume subtracker_postgres-data")]
    end

    AUTH -- "signIn/signOut" --> NEXTAUTH
    AUTH -- "register: bcrypt hash +<br/>user create, auto sign-in" --> PRISMA
    CC -- "fetch JSON<br/>POST/PATCH/DELETE" --> HANDLERS
    PAGES -- "requireUserId():<br/>redirect to /login if signed out" --> SERVICES
    HANDLERS --> ENVELOPE
    HANDLERS --> SERVICES
    NEXTAUTH --> PRISMA
    SERVICES --> PRISMA
    PRISMA -- "SQL" --> PG
    MIGRATE -- "migrations + seed (demo user,<br/>2-year multi-increase history)" --> PG
    CC <--> PAGES
```

Notes on the shape:

- **Auth**: Auth.js v5 with the credentials provider — sign-in accepts email
  *or* username, passwords are bcrypt-hashed, sessions are JWTs in an
  `authjs.session-token` HttpOnly cookie. Server components use
  `requireUserId()` (redirect to `/login`); route handlers use
  `getCurrentUserId()` (JSON 401). Registration is a server action that
  hashes the password, creates the user, and signs them in.
- **Route handlers are thin.** The shared `route()` wrapper maps `AppError`
  to status codes and unexpected errors to a generic 500, so handlers stay
  ~10 lines.
- **Server components call the service layer directly** (no HTTP hop) for
  initial render; client components mutate via the JSON API and call
  `router.refresh()`. Charts are client-only recharts fed with
  server-computed series (dashboard: monthly spend totals; detail:
  per-subscription step line of charged amounts).
- **Business rules live in services** — ownership scoping (`where: { userId }`),
  cycle normalization (`toMonthly`), renewal advancement, and the transactional
  charge → increase-detection → PriceChange flow.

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
