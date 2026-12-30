import {
  buildBigSpend,
  bucketFor,
  parseTripTag,
} from "../src/utils/insights/bigSpend";

const tx = (o: Record<string, unknown>) =>
  ({
    id: Math.random().toString(),
    date: "2026-05-10T12:00:00",
    amount: 100,
    currency: "CAD",
    paymentAmount: 100,
    paymentCurrency: "CAD",
    category: "Travel & Vacation",
    merchant: { name: "X" },
    ...o,
  }) as never;

const NOW = new Date("2026-07-01T12:00:00");

describe("bigSpend", () => {
  it("parses trip tags", () => {
    expect(parseTripTag("ho-chi-minh-city-may-2026")).toEqual({
      place: "Ho Chi Minh City",
      month: "2026-05",
    });
    expect(parseTripTag("random")).toBeNull();
  });

  it("buckets merchants", () => {
    expect(bucketFor("Air Canada", "Travel & Vacation")).toBe("Flights");
    expect(bucketFor("Le Meridien Saigon", "Travel & Vacation")).toBe(
      "Lodging"
    );
    expect(bucketFor("Pho 24", "Dining Out")).toBe("Food");
    expect(bucketFor("Grab", "Transportation")).toBe("Transport");
  });

  it("uses notes and tax-refund merchants for bucketing", () => {
    expect(
      bucketFor(
        "American Express Travel",
        "Travel & Vacation",
        "Thompson Madrid hotel stay"
      )
    ).toBe("Lodging");
    expect(bucketFor("Global Blue Tax Refund", "Other")).toBe("Shopping");
  });

  it("splits a trip by bucket and counts bookings, excluding Cathay", () => {
    const tag = "paris-may-2026";
    const ctx = buildBigSpend(
      [
        tx({
          merchant: { name: "Air Canada" },
          amount: 800,
          paymentAmount: 800,
          tags: tag,
          notes: "YUL-CDG",
        }),
        tx({
          merchant: { name: "Hyatt Paris" },
          amount: 400,
          paymentAmount: 400,
          tags: tag,
        }),
        tx({ merchant: { name: "Bistro" }, category: "Dining Out", tags: tag }),
        tx({
          merchant: { name: "Cathay Pacific" },
          amount: 900,
          paymentAmount: 900,
          tags: tag,
        }),
      ],
      "CAD",
      12,
      NOW
    );
    expect(ctx.trips).toHaveLength(1);
    const t = ctx.trips[0];
    expect(t.total).toBe(1300);
    expect(t.byBucket).toEqual({ Flights: 800, Lodging: 400, Food: 100 });
    expect(t.flightBookings).toBe(1);
    expect(t.notes).toEqual(["YUL-CDG"]);
  });

  it("groups large non-trip purchases with notes", () => {
    const ctx = buildBigSpend(
      [
        tx({
          merchant: { name: "Air Canada" },
          amount: 600,
          paymentAmount: 600,
          notes: "to Montreal",
        }),
        tx({
          merchant: { name: "Air Canada" },
          amount: 500,
          paymentAmount: 500,
        }),
        tx({ merchant: { name: "Small" }, amount: 20, paymentAmount: 20 }),
      ],
      "CAD",
      12,
      NOW
    );
    expect(ctx.largePurchases).toHaveLength(1);
    expect(ctx.largePurchases[0]).toMatchObject({
      merchant: "Air Canada",
      count: 2,
      total: 1100,
    });
  });
});
