import { type Hex, isHex } from 'viem';

/**
 * Policy parameters controlling how a proven fault is penalized.
 *
 * All values are expressed in basis points (bps), where `10000` equals 100%.
 * `challengerRewardPercentageBps` and `protocolFeePercentageBps` are shares of
 * the *slashed* amount (not of the initial stake) and must sum to `10000`.
 *
 * Note that `faultSlashingPercentageBps` is validated only for its effect at
 * calculation time: values above `10000` would slash more than the stake and
 * are rejected by {@link SlashingVaultCalculator.calculateSlashing} only in
 * the sense that the remaining collateral would underflow, so callers should
 * keep it within `0..10000`.
 */
export interface SlashingPolicy {
  /** Portion of the agent's stake to slash, in bps: `5000` = 50%, `10000` = 100%. */
  faultSlashingPercentageBps: number; // Basis points: 5000 = 50%, 10000 = 100%
  /** Share of the slashed funds awarded to the challenger (whistleblower), in bps. */
  challengerRewardPercentageBps: number; // Percentage of slashed funds awarded to whistleblower
  /** Share of the slashed funds routed to the protocol insurance reserve, in bps. */
  protocolFeePercentageBps: number;
}

/**
 * Deterministic breakdown of a single slashing execution, all values in wei.
 *
 * Invariants:
 * - `challengerRewardWei + burnedOrVaultFeeWei === totalSlashedWei`
 * - `totalSlashedWei + collateralRemainingWei === initialStakeWei`
 *
 * The second invariant holds because `burnedOrVaultFeeWei` is derived as the
 * remainder of `totalSlashedWei` after the challenger reward, so no wei is ever
 * created or lost to rounding.
 */
export interface SlashingExecutionResult {
  /** Total amount removed from the agent's stake. */
  totalSlashedWei: bigint;
  /** Portion of `totalSlashedWei` paid to the challenger as a bounty. */
  challengerRewardWei: bigint;
  /** Portion of `totalSlashedWei` sent to the protocol insurance reserve (burned or vaulted). */
  burnedOrVaultFeeWei: bigint;
  /** Stake left to the agent after slashing (`initialStakeWei - totalSlashedWei`). */
  collateralRemainingWei: bigint;
}

/**
 * Default policy: a full 100% slash for a proven malicious violation, split
 * 80% to the challenger bounty and 20% to the protocol insurance reserve.
 */
export const DEFAULT_SLASHING_POLICY: SlashingPolicy = {
  faultSlashingPercentageBps: 10000, // 100% slash for proven malicious violation
  challengerRewardPercentageBps: 8000, // 80% to challenger bounty
  protocolFeePercentageBps: 2000, // 20% protocol insurance reserve
};

/**
 * Validate that a basis point value lies within the inclusive `0..10000` range.
 *
 * @param value The basis point value to validate.
 * @param label Human-readable parameter name used in the error message.
 * @throws Error if `value` is below `0` or above `10000`.
 */
function assertValidBps(value: number, label: string): void {
  if (value < 0 || value > 10000) {
    throw new Error(`${label} must be between 0 and 10000 basis points`);
  }
}

/**
 * SlashingVaultCalculator
 * Computes deterministic penalty disbursements and challenger rewards for adjudicated disputes.
 *
 * The calculator is pure and stateless beyond its immutable policy: given the same
 * policy and stake it always produces the same result, so off-chain arbiters and
 * on-chain settlement can agree on payouts without re-deriving the math.
 *
 * All arithmetic is performed on `bigint` wei values using integer division, so
 * results are truncated toward zero and sub-wei dust is never created. The
 * challenger reward is computed from the already-truncated slashed total and the
 * protocol fee is the remainder, which guarantees the returned amounts always
 * sum back to the initial stake.
 *
 * @example
 * ```ts
 * const calculator = new SlashingVaultCalculator();
 * const result = calculator.calculateSlashing(1_000_000_000_000_000_000n); // 1 ETH stake
 * // result.totalSlashedWei === 1_000_000_000_000_000_000n
 * // result.challengerRewardWei === 800_000_000_000_000_000n
 * // result.burnedOrVaultFeeWei === 200_000_000_000_000_000n
 * // result.collateralRemainingWei === 0n
 * ```
 *
 * @example
 * ```ts
 * // Partial slash: 50% of the stake, 80/20 split of the slashed amount.
 * const partial = new SlashingVaultCalculator({
 *   faultSlashingPercentageBps: 5000,
 *   challengerRewardPercentageBps: 8000,
 *   protocolFeePercentageBps: 2000,
 * });
 * const result = partial.calculateSlashing(1_000n);
 * // result.totalSlashedWei === 500n
 * // result.challengerRewardWei === 400n
 * // result.burnedOrVaultFeeWei === 100n
 * // result.collateralRemainingWei === 500n
 * ```
 */
export class SlashingVaultCalculator {
  private policy: SlashingPolicy;

  /**
   * @param policy Slashing policy to apply. Defaults to {@link DEFAULT_SLASHING_POLICY}.
   * @throws Error if `challengerRewardPercentageBps + protocolFeePercentageBps !== 10000`,
   *         which would otherwise leak or over-allocate slashed funds.
   * @throws Error if any basis point parameter is negative or exceeds `10000`.
   */
  constructor(policy: SlashingPolicy = DEFAULT_SLASHING_POLICY) {
    const { faultSlashingPercentageBps, challengerRewardPercentageBps, protocolFeePercentageBps } = policy;

    assertValidBps(faultSlashingPercentageBps, 'Fault slashing percentage');
    assertValidBps(challengerRewardPercentageBps, 'Challenger reward percentage');
    assertValidBps(protocolFeePercentageBps, 'Protocol fee percentage');
    if (challengerRewardPercentageBps + protocolFeePercentageBps !== 10000) {
      throw new Error('Challenger reward and protocol fee must sum to 10000 basis points');
    }
    this.policy = policy;
  }

  /**
   * Compute the slashing breakdown for an agent's stake.
   *
   * All multiplications use integer division, so results are truncated toward zero
   * (sub-wei dust is never created). The challenger reward is computed from the
   * already-truncated slashed total, and the protocol fee is the remainder, which
   * guarantees the returned amounts always sum back to the initial stake.
   *
   * @param initialStakeWei The agent's staked collateral in wei. Must
