import { describe, it, expect } from 'vitest';
import { ChallengeLifecycleManager } from '../src/lifecycle.js';
import { Hex } from 'viem';

describe('ChallengeLifecycleManager', () => {
  const disputeId: Hex = '0x1111111111111111111111111111111111111111111111111111111111111111';
  const agent: Hex = '0x2222222222222222222222222222222222222222';
  const challenger: Hex = '0x3333333333333333333333333333333333333333';
  const startTime = 1_000_000;
  const durationSeconds = 3600;

  const registerDefaultSession = (manager: ChallengeLifecycleManager) => {
    manager.registerSession({
      disputeId,
      agentAddress: agent,
      challengerAddress: challenger,
      stakeAmountWei: 1000n,
      startTime,
      durationSeconds,
    });
  };

  it('registers and transitions challenge session lifecycle', () => {
    const manager = new ChallengeLifecycleManager();

    registerDefaultSession(manager);

    const session = manager.getSession(disputeId);
    expect(session?.status).toBe('PROPOSED');

    manager.advanceStatus(disputeId, 'CHALLENGED', startTime + 100);
    expect(manager.getSession(disputeId)?.status).toBe('CHALLENGED');

    manager.advanceStatus(disputeId, 'EVALUATED_UPHELD', startTime + 200);
    expect(manager.getSession(disputeId)?.status).toBe('EVALUATED_UPHELD');
  });

  it('marks challenge session as expired when window lapses', () => {
    const manager = new ChallengeLifecycleManager();

    registerDefaultSession(manager);

    // Advance after 3601 seconds
    const expired = manager.advanceStatus(disputeId, 'PROPOSED', startTime + 3601 * 1000);
    expect(expired.status).toBe('EXPIRED');
  });

  it('does not expire a session at the exact expiry boundary', () => {
    const manager = new ChallengeLifecycleManager();

    registerDefaultSession(manager);

    const atBoundary = manager.advanceStatus(disputeId, 'PROPOSED', startTime + durationSeconds * 1000);
    expect(atBoundary.status).toBe('PROPOSED');
  });
});
