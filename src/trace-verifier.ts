import { type Hex, hexToBytes, toHex } from 'viem';

/**
 * A single recorded step in an agent's execution trace, submitted as evidence
 * during a challenge dispute.
 */
export interface AuditLogEntry {
  /** Zero-based position of this step within the trace; must equal its array index. */
  stepIndex: number;
  /** Keccak/hex digest of the action performed at this step. */
  actionDigest: Hex;
  /** Hex hash of the step's output, used to detect tampering or divergence. */
  resultHash: Hex;
  /** Unix timestamp (ms) when the step was recorded; must be non-decreasing. */
  timestamp: number;
}

/**
 * Validates cryptographic execution traces provided during challenge disputes.
 *
 * A trace is only considered admissible when it is non-empty, its steps are
 * indexed sequentially from `0`, and timestamps never move backwards.
 * Callers should treat any `{ valid: false }` result as grounds to reject the
 * submitted evidence rather than attempt partial replay.
 */
export class AgentExecutionTraceVerifier {
  /**
   * Checks that a trace is well-formed and internally consistent.
   *
   * Validation is linear in the number of entries and stops at the first
   * violation, so the returned `error` always points to the earliest problem.
   *
   * @param entries Ordered audit log entries submitted by the challenged agent.
   * @returns `{ valid: true }` when the trace passes all checks, otherwise
   *   `{ valid: false, error }` describing the first violation found:
   *   - empty entry list,
   *   - a `stepIndex` that does not match its position in the array,
   *   - a `timestamp` earlier than the preceding step's timestamp.
   */
  public static verifyTraceContinuity(entries: AuditLogEntry[]): {
    valid: boolean;
    error?: string;
  } {
    if (entries.length === 0) {
      return { valid: false, error: 'Trace entries list cannot be empty' };
    }

    for (let i = 0; i < entries.length; i++) {
      if (entries[i].stepIndex !== i) {
        return {
          valid: false,
          error: `Non-sequential step index detected at position ${i}: expected ${i}, found ${entries[i].stepIndex}`,
        };
      }
      if (i > 0 && entries[i].timestamp < entries[i - 1].timestamp) {
        return {
          valid: false,
          error: `Temporal inversion detected at step ${i}: timestamp ${entries[i].timestamp} < ${entries[i - 1].timestamp}`,
        };
      }
    }

    return { valid: true };
  }
}
