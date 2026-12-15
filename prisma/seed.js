// Idempotent demo seed. Runs via `npx prisma db seed` (also on every
// `docker compose up` via the migrate service). Re-running replaces the
// demo user's data; other users are untouched.
const { PrismaClient } = require("@prisma/client");

const prisma = new PrismaClient();

const DEMO_EMAIL = "demo@student.edu";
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

const SUBSCRIPTIONS = [
  {
    name: "Netflix Standard",
    billingCycle: "MONTHLY",
    initialPrice: 12.99,
    startedAgoMonths: 14,
    status: "ACTIVE",
    priceChanges: [{ oldPrice: 12.99, newPrice: 15.49, monthsAgo: 5 }],
  },
  {
    name: "Disney+ Basic",
    billingCycle: "MONTHLY",
    initialPrice: 7.99,
    startedAgoMonths: 12,
    status: "ACTIVE",
    priceChanges: [{ oldPrice: 7.99, newPrice: 9.99, monthsAgo: 3 }],
  },
  {
    name: "Spotify Premium (Student)",
    billingCycle: "MONTHLY",
    initialPrice: 5.99,
    startedAgoMonths: 10,
    status: "ACTIVE",
    priceChanges: [],
  },
  {
    name: "Adobe Creative Cloud",
    billingCycle: "QUARTERLY",
    initialPrice: 59.99,
    startedAgoMonths: 12,
    status: "ACTIVE",
    priceChanges: [],
  },
  {
    name: "Amazon Prime Student",
    billingCycle: "YEARLY",
    initialPrice: 89.0,
    startedAgoMonths: 11,
    status: "ACTIVE",
    priceChanges: [],
  },
  {
    name: "Hulu",
    billingCycle: "MONTHLY",
    initialPrice: 11.99,
    startedAgoMonths: 13,
    status: "CANCELLED",
    cancelledAgoMonths: 2,
    priceChanges: [],
  },
];

function priceAt(spec, date) {
  let price = spec.initialPrice;
  for (const pc of [...spec.priceChanges].sort((a, b) => a.effectiveDate - b.effectiveDate)) {
    if (pc.effectiveDate <= date) price = pc.newPrice;
  }
  return price;
}

async function main() {
  await prisma.user.deleteMany({ where: { email: DEMO_EMAIL } });
  const user = await prisma.user.create({ data: { email: DEMO_EMAIL, name: DEMO_NAME } });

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

    console.log(`  ${spec.name}: ${charges.length} charges, ${spec.priceChanges.length} price change(s)`);
  }

  console.log(
    `Seed complete for ${DEMO_EMAIL}: ${SUBSCRIPTIONS.length} subscriptions, ` +
      `${priceChangeCount} price changes, ${chargeCount} charges.`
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
