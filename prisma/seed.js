// Idempotent demo seed. Runs via `npx prisma db seed` (also on every
// `docker compose up` via the migrate service). Re-running replaces the
// demo user's data; other users are untouched.
const { PrismaClient } = require("@prisma/client");
const bcrypt = require("bcryptjs");

const prisma = new PrismaClient();

const DEMO_EMAIL = "demo@student.edu";
const DEMO_USERNAME = "demo";
const DEMO_PASSWORD = "demo1234";
const DEMO_NAME = "Demo Student";
const RENEWAL_DAY = 15; // fixed safe day-of-month (UTC) to dodge month-length bugs

function onDay(monthsFromNow) {
  const now = new Date();
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), RENEWAL_DAY, 12, 0, 0));
  d.setUTCMonth(d.getUTCMonth() + monthsFromNow);
  return d;
}

const CYCLE_MONTHS = { MONTHLY: 1, QUARTERLY: 3, SEMIANNUAL: 6, YEARLY: 12 };

function addCycle(date, cycle) {
  const next = new Date(date);
  next.setUTCMonth(next.getUTCMonth() + CYCLE_MONTHS[cycle]);
  return next;
}

// Long, realistic histories: several subscriptions carry two price increases
// over ~two years so dashboards and charts have real step patterns to show.
const SUBSCRIPTIONS = [
  {
    name: "Netflix Standard",
    category: "STREAMING",
    billingCycle: "MONTHLY",
    initialPrice: 12.99,
    startedAgoMonths: 26,
    status: "ACTIVE",
    priceChanges: [
      { oldPrice: 12.99, newPrice: 15.49, monthsAgo: 14 },
      { oldPrice: 15.49, newPrice: 17.99, monthsAgo: 5 },
    ],
  },
  {
    name: "Disney+ Premium",
    category: "STREAMING",
    billingCycle: "MONTHLY",
    initialPrice: 7.99,
    startedAgoMonths: 24,
    status: "ACTIVE",
    priceChanges: [
      { oldPrice: 7.99, newPrice: 9.99, monthsAgo: 12 },
      { oldPrice: 9.99, newPrice: 10.99, monthsAgo: 4 },
    ],
  },
  {
    name: "Spotify Premium (Student)",
    category: "MUSIC",
    billingCycle: "MONTHLY",
    initialPrice: 4.99,
    startedAgoMonths: 20,
    status: "ACTIVE",
    priceChanges: [{ oldPrice: 4.99, newPrice: 5.99, monthsAgo: 11 }],
  },
  {
    name: "Hulu",
    category: "STREAMING",
    billingCycle: "MONTHLY",
    initialPrice: 9.99,
    startedAgoMonths: 25,
    status: "CANCELLED",
    cancelledAgoMonths: 2,
    priceChanges: [{ oldPrice: 9.99, newPrice: 11.99, monthsAgo: 9 }],
  },
  {
    name: "Adobe Creative Cloud",
    category: "LEARNING",
    billingCycle: "QUARTERLY",
    initialPrice: 59.99,
    startedAgoMonths: 24,
    status: "ACTIVE",
    priceChanges: [{ oldPrice: 59.99, newPrice: 69.99, monthsAgo: 7 }],
  },
  {
    name: "Amazon Prime Student",
    category: "OTHER",
    billingCycle: "YEARLY",
    initialPrice: 89.0,
    startedAgoMonths: 25,
    status: "ACTIVE",
    priceChanges: [{ oldPrice: 89.0, newPrice: 99.0, monthsAgo: 10 }],
  },
  {
    name: "iCloud+ 200GB",
    category: "OTHER",
    billingCycle: "MONTHLY",
    initialPrice: 2.99,
    startedAgoMonths: 22,
    status: "ACTIVE",
    priceChanges: [],
  },
];

// Demo budgets: overall cap plus a streaming cap (Netflix + Disney+ sit at
// $28.98 of the $40 streaming limit after two price hikes — close enough to
// feel the amber bar, room to demo the over-budget warning by adding more).
const BUDGETS = [
  { category: null, monthlyLimit: 75.0 },
  { category: "STREAMING", monthlyLimit: 40.0 },
];

function priceAt(spec, date) {
  let price = spec.initialPrice;
  for (const pc of [...spec.priceChanges].sort((a, b) => a.effectiveDate - b.effectiveDate)) {
    if (pc.effectiveDate <= date) price = pc.newPrice;
  }
  return price;
}

async function main() {
  // Idempotent: on a database that already has the demo data, seed is a
  // no-op so records created while demoing survive container restarts.
  // Delete the demo user (or the whole volume) to reseed from scratch.
  const existing = await prisma.user.findUnique({ where: { email: DEMO_EMAIL } });
  if (existing) {
    console.log(`Seed skipped: demo user ${DEMO_EMAIL} already exists.`);
    return;
  }
  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10);
  const user = await prisma.user.create({
    data: {
      email: DEMO_EMAIL,
      username: DEMO_USERNAME,
      passwordHash,
      name: DEMO_NAME,
    },
  });

  let chargeCount = 0;
  let priceChangeCount = 0;

  for (const spec of SUBSCRIPTIONS) {
    spec.priceChanges = (spec.priceChanges || []).map((pc) => ({
      oldPrice: pc.oldPrice,
      newPrice: pc.newPrice,
      effectiveDate: onDay(-pc.monthsAgo),
    }));

    const startedAt = onDay(-spec.startedAgoMonths);
    const cancelledAt = spec.cancelledAgoMonths ? onDay(-spec.cancelledAgoMonths) : null;
    const currentPrice = spec.priceChanges.length
      ? spec.priceChanges[spec.priceChanges.length - 1].newPrice
      : spec.initialPrice;

    const subscription = await prisma.subscription.create({
      data: {
        userId: user.id,
        name: spec.name,
        price: currentPrice,
        billingCycle: spec.billingCycle,
        category: spec.category || "OTHER",
        status: spec.status,
        startedAt,
        cancelledAt,
        nextRenewalAt: onDay(1),
        priceChanges: {
          create: spec.priceChanges.map((c) => ({ ...c, source: "SEED" })),
        },
      },
    });
    priceChangeCount += spec.priceChanges.length;

    // Walk every renewal since the subscription started, charging the price
    // in effect on that date, so history shows the step up when prices rose.
    const horizon = cancelledAt ?? new Date();
    const charges = [];
    let cursor = startedAt;
    while (cursor <= horizon) {
      charges.push({
        subscriptionId: subscription.id,
        amount: priceAt(spec, cursor),
        currency: "USD",
        status: "PAID",
        chargedAt: new Date(cursor),
      });
      cursor = addCycle(cursor, spec.billingCycle);
    }
    if (spec.status === "ACTIVE") {
      charges.push({
        subscriptionId: subscription.id,
        amount: currentPrice,
        currency: "USD",
        status: "PENDING",
        chargedAt: new Date(cursor),
      });
    }
    await prisma.charge.createMany({ data: charges });
    chargeCount += charges.length;

    await prisma.subscription.update({
      where: { id: subscription.id },
      data: { nextRenewalAt: cancelledAt ?? cursor },
    });

    console.log(
      `  ${spec.name}: ${charges.length} charges, ${spec.priceChanges.length} price change(s)`
    );
  }

  for (const budget of BUDGETS) {
    await prisma.budget.create({
      data: { userId: user.id, category: budget.category, monthlyLimit: budget.monthlyLimit },
    });
  }

  console.log(
    `Seed complete for ${DEMO_EMAIL} (password: ${DEMO_PASSWORD}): ` +
      `${SUBSCRIPTIONS.length} subscriptions, ${priceChangeCount} price changes, ${chargeCount} charges, ` +
      `${BUDGETS.length} budgets.`
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
