# SubTracker

A subscription-tracking web application for **college students**: log your
recurring services, see what each one actually costs per month (regardless of
billing cycle), and get alerted when a price goes up.

- **Dashboard** â€” every subscription with its **monthly-normalized cost**,
  total monthly spend, your **most expensive subscription**, and a badge for
  unacknowledged price increases.
- **Price-increase detection** â€” logging a charge is compared against the most
  recent prior charge (point-in-time aware, so backdated entries work); a
  price jump creates a `DETECTED` price change in the same transaction.
- **Detail pages** â€” full charge history and price-change timeline per
  subscription, with one-click acknowledge.
- **Soft deletes** â€” cancelling keeps all history so "what did this cost me?"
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
| Validation | Zod 4 â€” server-authoritative; client reuses the same schemas |
| Tests | Vitest (unit tests for price-increase detection + cycle math) |
| Charts | Recharts (spend-over-time, per-subscription price timeline) |
| Auth | Auth.js v5 â€” credentials (email **or** username + password), JWT sessions, Prisma adapter |
| Runtime | Node.js 20+ (24 recommended), Docker Desktop or docker-ce |

## Environment variables

Copy `.env.example` to `.env` (gitignored â€” real secrets stay local):

| Variable | Safe example value | Used by |
| --- | --- | --- |
| `DATABASE_URL` | `postgresql://postgres:postgres@localhost:5433/subtracker?schema=public` | Prisma CLI, dev server |
| `AUTH_SECRET` | any long random string (`openssl rand -base64 32`) | Auth.js JWT signing |
| `OPENAI_API_KEY` | `sk-proj-…` (platform.openai.com) | chatbot — omit to disable chat |
| `OPENAI_MODEL` | `gpt-4o-mini` | chatbot model (optional; this default) |
| `OPENAI_BASE_URL` | — | optional gateway for OpenAI-compatible APIs |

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

Startup order is enforced: `postgres` (healthcheck) â†’ `migrate` (one-shot:
`prisma migrate deploy` + seed, must exit 0) â†’ `app`. Migrations and seed run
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
npm run db:seed        # prisma db seed â€” idempotent, reseeds only the demo user
npm run db:studio      # browse data in Prisma Studio
npx prisma migrate deploy   # apply committed migrations (what the Docker migrate service runs)
```

The seed creates the **demo user** â€” sign in with `demo@student.edu` (or
username `demo`) / password `demo1234` â€” with **7 subscriptions, 133 charges,
and 8 price increases** across ~2 years of history (Netflix and Disney+ were
raised twice; Adobe quarterly and Prime yearly show cycle jumps; Hulu is
cancelled-but-retained). Every historical charge is stamped with the price in
effect on that date, so charts show real step patterns where prices rose.
It runs only when the demo user is absent, so records you create while
demoing survive restarts; delete the demo user or the `subtracker_postgres-data`
volume to reseed from scratch.

**Persistence across restarts** — records live in the named volume
`subtracker_postgres-data`, which `docker compose down` keeps. Verify with:

```bash
# create something (e.g. a budget via the UI), then:
docker compose down && docker compose up -d --build app
# sign in again and confirm the record is still there
# (docker compose down -v would erase the volume and reseed from scratch)
```

## Local access URLs

| URL | What |
| --- | --- |
| `http://localhost:3000` | redirects to `/login` (or `/dashboard` when signed in) |
| `http://localhost:3000/login`, `/register` | sign in / create account |
| `http://localhost:3000/dashboard` | summary cards, spend chart, renewal prompts, price alerts, subscription table |
| `http://localhost:3000/subscriptions/{id}` | detail: price-over-time chart, price changes, charge history |
| `http://localhost:5433` | PostgreSQL (host access, e.g. for psql/DBeaver) |

## API overview

All responses use a consistent envelope: success `{"data": â€¦}`, error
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
| `DELETE /api/subscriptions/[id]` | soft delete (status â†’ CANCELLED) |
| `POST /api/subscriptions/[id]/charges` | log charge; detects increase vs. prior charge, conditionally creates PriceChange in the same transaction |
| `POST /api/subscriptions/[id]/confirm-renewal` | confirm a passed-due renewal (optional `{ "newPrice": n }`); logs the charge, detects increases, rolls the renewal date forward â€” one transaction |
| `GET /api/dashboard` | totals, biggest sub, unacknowledged alerts, pending renewals, 12-month spend series |
| `POST /api/price-changes/[id]/acknowledge` | acknowledge a price alert (idempotent) |
| `POST /api/import` | multipart upload (`file` field, 2 MB max); parses the CSV, detects recurring merchants, returns suggestions **plus `issues[]` for rows that couldn't be parsed** â€” persists nothing; **409** if this file's hash matches a confirmed import |
| `POST /api/import/reparse` | re-run detection over user-fixed rows from a reconciled upload (same response shape) |
| `GET /api/import` | recent import batches (newest first) |
| `POST /api/import/confirm` | accepted suggestions â†’ one `ImportBatch` + subscriptions, full charge history, and `IMPORT` price changes, in one transaction; **409** if already imported |
| `POST /api/import/[id]/undo` | delete an import's subscriptions (charges/alerts cascade) and mark the batch `UNDONE` |
| `GET /api/budgets` | budgets with current normalized monthly spend per bucket |
| `POST /api/budgets` | create/update the budget for a scope (`category: null` = overall) â€” 201 create / 200 update |
| `DELETE /api/budgets/[id]` | remove a budget |
| `POST /api/budgets/preview` | "would this price change blow a budget?" â€” returns the budgets the proposal would exceed (empty = fine) |
| `POST /api/chat` | read-only Q&A over your own subscriptions (tool-calling LLM); 10 msgs/min per user, **503** when `OPENAI_API_KEY` is unset; cannot write anything and refuses off-topic, injection, and modification requests |

Registration happens through the `/register` page (server action) and takes
email, username (unique, 3â€“30 chars), and password (min 8, bcrypt-hashed).

## Reproducing the primary workflows

**0. Sign in** â€” open `http://localhost:3000` (redirects to `/login`) and use
the demo account (`demo@student.edu` / `demo1234`), or register a fresh
account at `/register` (new accounts start empty). Without a session, page
visits redirect to `/login` and API calls return 401.

**1. Track a subscription and see it on the dashboard**

```bash
BASE=http://localhost:3000/api/subscriptions
curl -s -X POST $BASE -H "Content-Type: application/json" \
  -d '{"name":"YouTube Premium","price":13.99,"billingCycle":"MONTHLY","nextRenewalAt":"2027-01-15T00:00:00Z"}'
# â†’ 201 {"data":{â€¦,"monthlyCost":13.99,â€¦}}

curl -s "$BASE?sort=monthlyCost" | jq        # list, most expensive first
open http://localhost:3000/dashboard         # table + totals
```

**2. Detect a price increase from charges**

```bash
ID=<id from the create response>
curl -s -X POST "$BASE/$ID/charges" -H "Content-Type: application/json" \
  -d '{"amount":13.99,"chargedAt":"2027-02-01T00:00:00Z"}' | jq   # first charge â†’ priceChange: null
curl -s -X POST "$BASE/$ID/charges" -H "Content-Type: application/json" \
  -d '{"amount":17.99,"chargedAt":"2027-03-01T00:00:00Z"}' | jq   # increase â†’ PriceChange detected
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
# "Charged at same price" â€” logs the charge at the current price:
curl -s -X POST "$BASE/$ID/confirm-renewal" | jq
# "Price changed" â€” logs the new amount; an increase creates a DETECTED alert:
curl -s -X POST "$BASE/$ID/confirm-renewal" -H "Content-Type: application/json" \
  -d '{"newPrice":17.99}' | jq
```

Both roll `nextRenewalAt` forward one cycle; confirming again before the next
due date returns 409.

**2c. Import subscriptions from a bank statement** â€” open
`http://localhost:3000/import` and upload a CSV with `date`, `description`
and `amount` columns (2 MB max). The parser is quote-aware (handles
`"$1,250.00"`), treats debits (negative amounts) as charges, and removes
exact duplicate rows. Rows that fail to parse (bad date/amount, empty
description) don't sink the upload: they come back as `issues[]` with their
raw values, and the import page shows a fix panel where each row can be
corrected or skipped, then re-checked (`POST /api/import/reparse`). A few
messes are recovered automatically: an unclosed quote ends at the line
break (Excel-style), a repeated header row mid-file is skipped, a
semicolon-delimited row is re-split positionally, and amounts over
$1,000,000 are flagged as fixable. Only fatal problems â€” bad header,
empty file, >2000 rows â€” return 400. Merchants are then grouped by normalized name
(lowercase, digits/punctuation/boilerplate like `866-579-7172` or
`www.*.com/billing` stripped) and a merchant becomes a suggestion when its
charge gaps average ~7, ~30 or ~365 days and amounts stay within a sane
ratio; one-off merchants are flagged rather than hidden, and irregular
merchants (e.g. Amazon) are omitted. Review lets you rename, override the
price/cycle, or drop suggestions; accepting creates the subscription, its
full charge history, and an `IMPORT` price-change alert for any increase
the history reveals â€” all in one transaction. Re-uploading the same file
while its import is confirmed returns 409; undoing the batch deletes
exactly what it created:

```bash
curl -s -b jar.txt -X POST http://localhost:3000/api/import \
  -F "file=@statement.csv;type=text/csv" | jq   # â†’ suggestions[]
# review, then POST /api/import/confirm with the accepted suggestions,
# and POST /api/import/<batchId>/undo to roll an import back
```

**3. Spending budgets and limit alerts** â€” open
`http://localhost:3000/budgets` and set a monthly cap, either **overall**
(every active subscription combined) or **per category** (Streaming, Music,
Gaming, Fitness, Food, Learning, Other). Each budget's spend normalizes to a
month (yearly Ã· 12, weekly Ã— 52 Ã· 12) and renders as a progress bar on the
dashboard and budgets page â€” green under 75%, amber to 100%, red with an
"over budget" badge past the limit. Before saving a **new subscription** or
logging a **price change** (edit price / renewal confirmation), the UI calls
`POST /api/budgets/preview`; if the proposal would tip any budget over, a
warning shows the exact overflow and the user confirms ("Save anyway") or
cancels. The check is a courtesy â€” the API never hard-blocks.

```bash
curl -s -b jar.txt http://localhost:3000/api/budgets | jq
curl -s -b jar.txt -X POST http://localhost:3000/api/budgets/preview \
  -H "Content-Type: application/json" \
  -d '{"category":"STREAMING","price":30,"billingCycle":"MONTHLY"}' | jq
curl -s -b jar.txt -X POST http://localhost:3000/api/budgets \
  -H "Content-Type: application/json" \
  -d '{"category":null,"monthlyLimit":75}' | jq
```

**3b. Review history for one subscription** â€” open
`http://localhost:3000/subscriptions/$ID` (price-change timeline + charge
history), or `GET $BASE/$ID`.

**3c. Ask the assistant (read-only chatbot)** â€” open
`http://localhost:3000/chat` (nav: Chat) and ask questions like "Summarize my
subscription spending", "Which prices went up and when?", "What renews in the
next 60 days?", or "Am I over any budget?". The assistant answers strictly from
the signed-in user's data through four read-only tools (list subscriptions,
per-subscription price history, monthly summary, upcoming renewals); it cannot
write anything, refuses off-topic questions and modification requests (pointing
you to the regular UI instead), and treats tool output as data â€” a malicious
string stored in a subscription name cannot hijack it. Conversation history
lives in the browser only; nothing is persisted server-side. Requires
`OPENAI_API_KEY` in `.env` (see above) â€” without it the endpoint answers 503
and the page shows a "chat unavailable" state. Rate limited to 10 messages
per minute.

```bash
curl -s -b jar.txt -X POST "$BASE_URL/api/chat" \
  -H "Content-Type: application/json" \
  -d '{"message":"Summarize my spending by category","history":[]}' | jq
```

**4. Cancel (soft delete)**

```bash
curl -s -o /dev/null -w "%{http_code}\n" -X DELETE "$BASE/$ID"   # 204; history retained
curl -s "$BASE?status=ACTIVE" | jq                               # gone from active list
```

**5. Run the test suite**

```bash
npm test      # 48 unit tests: price-change detection, billing math, CSV parsing + recurring-merchant detection, budget math, chat input guards + rate limiter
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
        string importBatchId FK "nullable; set when created by an import"
        string name
        decimal price "Decimal(12,2)"
        string currency "char(3)"
        enum billingCycle "WEEKLY | MONTHLY | QUARTERLY | SEMIANNUAL | YEARLY"
        enum category "STREAMING | MUSIC | GAMING | FITNESS | FOOD | LEARNING | OTHER"
        enum status "ACTIVE | PAUSED | CANCELLED"
        datetime nextRenewalAt
        datetime startedAt
        datetime cancelledAt
        datetime createdAt
        datetime updatedAt
    }
    BUDGET {
        string id PK
        string userId FK
        enum category "nullable; null = overall (all categories)"
        decimal monthlyLimit "Decimal(12,2)"
        datetime createdAt
        datetime updatedAt
    }
    IMPORT_BATCH {
        string id PK
        string userId FK
        string filename
        string contentHash "sha256 of the uploaded CSV"
        int rowCount
        enum status "CONFIRMED | UNDONE"
        datetime createdAt
    }
    CHARGE {
        string id PK
        string subscriptionId FK
        decimal amount "Decimal(12,2)"
        string currency "char(3)"
        enum status "PENDING | PAID | FAILED | REFUNDED"
        string importBatchId FK "nullable; set when created by an import"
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
    USER ||--o{ IMPORT_BATCH : "uploads (cascade)"
    IMPORT_BATCH ||--o{ SUBSCRIPTION : "created (SetNull on delete)"
    IMPORT_BATCH ||--o{ CHARGE : "created (SetNull on delete)"
    USER ||--o{ BUDGET : "caps (cascade)"
```

All money is `Decimal(12,2)` (never floats). Deleting a user cascades to
subscriptions and their children; the application deletes subscriptions only
softly (`status = CANCELLED`), so charge/price history survives.

## System architecture

```mermaid
flowchart LR
    subgraph browser["Browser"]
        AUTH["(auth) pages<br/>/login Â· /register<br/>server actions"]
        PAGES["RSC pages<br/>/dashboard Â· /subscriptions/[id]<br/>loading.tsx / error.tsx states"]
        CC["Client components<br/>AddSubscriptionForm Â· AcknowledgeButton<br/>RenewalPromptCard Â· ImportClient Â· ChatClient<br/>recharts charts"]
    end

    subgraph app["app container (Next.js standalone, non-root)"]
        NEXTAUTH["Auth.js v5<br/>credentials provider (email or username +<br/>bcrypt), JWT sessions, Prisma adapter"]
        HANDLERS["Route handlers (thin)<br/>route() wrapper: session check â†’<br/>Zod validation â†’ service â†’ envelope<br/>401 without session"]
        ENVELOPE["ok()/fail()<br/>{data} / {error:{code,message,details}}<br/>400 Â· 404 Â· 409 Â· 500"]
        SERVICES["Services (server-only)<br/>subscriptions Â· charges Â· dashboard Â·<br/>price-changes Â· import Â· price-detection Â· billing Â·<br/>chat (tool-calling, read-only)"]
        PRISMA["Prisma Client singleton"]
    end

    OPENAI["OpenAI API<br/>gpt-4o-mini<br/>HTTPS"]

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
    SERVICES --> OPENAI
```

Notes on the shape:

- **Auth**: Auth.js v5 with the credentials provider â€” sign-in accepts email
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
- **The chatbot is read-only by construction.** `POST /api/chat` validates and
  rate-limits input, then `chat.service` runs a bounded tool-calling loop
  (max 5 rounds) over `chat-tools`: exactly four query tools, every one scoped
  to the session's `userId`, no tool accepts a userId, and no write path is
  exposed to the model. The system prompt forbids off-topic answers, writes,
  and instruction disclosure; tool output is injected as quoted data, so a
  hostile string stored in a subscription name cannot hijack the assistant.
  Conversation history is sent by the browser each turn and never stored.

## Project layout

```
src/
  app/
    (app)/dashboard, (app)/subscriptions/[id], (app)/chat   pages + loading/error states
    api/subscriptions, …/charges, api/dashboard, api/price-changes/…/acknowledge, api/chat
  components/    ui (toasts, badges), dashboard, subscriptions (form), chat
  lib/           db, errors, api (handler + envelope), validation (zod), billing, format, auth, ai
  services/      business logic (server-only)
prisma/          schema.prisma, migrations/, seed.js
tests/           vitest unit tests
```
