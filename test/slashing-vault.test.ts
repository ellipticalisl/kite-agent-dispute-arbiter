import { describe, it, expect } from 'vitest';
import { SlashingVaultCalculator, DEFAULT_SLASHING_POLICY } from '../src/slashing-vault.js';

describe('SlashingVaultCalculator', () => {
  it('calculates 100% slashing penalty with 80/20 challenger reward split', () => {
    const calculator = new SlashingVaultCalculator();
    const stakeWei = 10_000n;

    const result = calculator.calculateSlashing(stakeWei);
    expect(result.totalSlashedWei).toBe(10_000n);
    expect(result.challengerRewardWei).toBe(8_000n);
    expect(result.burnedOrVaultFeeWei).toBe(2_000n);
    expect(result.collateralRemainingWei).toBe(0n);
  });

  it('supports partial slashing policies', () => {
    const calculator = new SlashingVaultCalculator({
      faultSlashingPercentageBps: 5000, // 50%
      challengerRewardPercentageBps: 9000, // 90% of slashed
      protocolFeePercentageBps: 1000, // 10% of slashed
    });

    const stakeWei = 20_000n;
    const result = calculator.calculateSlashing(stakeWei);

    expect(result.totalSlashedWei).toBe(10_000n);
    expect(result.challengerRewardWei).toBe(9_000n);
    expect(result.burnedOrVaultFeeWei).toBe(1_000n);
    expect(result.collateralRemainingWei).toBe(10_000n);
  });

  it('throws on non-positive stake', () => {
    const calculator = new SlashingVaultCalculator();
    expect(() => calculator.calculateSlashing(0n)).toThrow('Initial stake must be strictly positive');
  });

  it('rejects a negative stake as non-positive', () => {
    const calculator = new SlashingVaultCalculator();
    expect(() => calculator.calculateSlashing(-1n)).toThrow('Initial stake must be strictly positive');
  });

  it('exposes a default policy whose reward split sums to 100% of slashed stake', () => {
    expect(DEFAULT_SLASHING_POLICY.faultSlashingPercentageBps).toBeGreaterThan(0);
    expect(DEFAULT_SLASHING_POLICY.faultSlashingPercentageBps).toBeLessThanOrEqual(10_000);
    expect(
      DEFAULT_SLASHING_POLICY.challengerRewardPercentageBps +
        DEFAULT_SLASHING_POLICY.protocolFeePercentageBps,
    ).toBe(10_000);
  });

  it('throws when reward and protocol fee splits do not sum to 100%', () => {
    expect(
      () =>
        new SlashingVaultCalculator({
          faultSlashingPercentageBps: 5000,
          challengerRewardPercentageBps: 8000,
          protocolFeePercentageBps: 1000,
        }),
    ).toThrow();
  });
});
