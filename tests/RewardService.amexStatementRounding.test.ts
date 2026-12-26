import { RewardService } from "../src/core/rewards/RewardService";
import { RuleRepository } from "../src/core/rewards/RuleRepository";
import { CalculationInput, RewardRule } from "../src/core/rewards/types";
import { DateTime } from "luxon";

/**
 * Amex Canada statements round each line once: points = round(amount * totalMultiplier).
 * Expected values below are taken from real Marriott Bonvoy statements (Aug-Nov 2026).
 */
describe("RewardService - Amex Canada statement rounding (total_first, nearest)", () => {
  const rule: RewardRule = {
    id: "bonvoy-2x",
    cardCatalogId: "d17e93f9-493d-4bbb-89b4-9cc7a1b4c3d3",
    name: "2x on All Other Purchases",
    description: "",
    enabled: true,
    priority: 1,
    conditions: [],
    reward: {
      calculationMethod: "total_first",
      baseMultiplier: 1,
      bonusMultiplier: 1,
      pointsRoundingStrategy: "nearest",
      amountRoundingStrategy: "none",
      blockSize: 1,
      bonusTiers: [],
      pointsCurrency: "Marriott Bonvoy Points",
    },
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const service = new RewardService({
    getRulesForCardCatalogId: jest.fn().mockResolvedValue([rule]),
  } as unknown as RuleRepository);

  const calc = (amount: number) => {
    const input: CalculationInput = {
      amount,
      currency: "CAD",
      paymentMethod: {
        cardCatalogId: "d17e93f9-493d-4bbb-89b4-9cc7a1b4c3d3",
        issuer: "American Express",
        name: "Marriott Bonvoy",
        pointsCurrency: "Marriott Bonvoy Points",
      },
      transactionType: "purchase",
      isOnline: false,
      date: DateTime.now(),
    };
    return service.calculateRewards(input);
  };

  it.each([
    [304.5, 609],
    [152.25, 305],
    [1.44, 3],
    [94.39, 189],
    [4.38, 9],
  ])("$%d earns %d points (matches statement)", async (amount, expected) => {
    const result = await calc(amount);
    expect(result.totalPoints).toBe(expected);
    expect(result.basePoints + result.bonusPoints).toBe(expected);
  });
});
