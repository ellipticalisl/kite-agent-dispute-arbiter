/**
 * Result of a single RPC health probe.
 */
export interface HealthStatus {
  /** Whether the RPC endpoint responded with a successful HTTP status. */
  healthy: boolean;
  /** Round-trip latency of the probe in milliseconds, or `-1` if the request failed. */
  rpcLatencyMs: number;
  /** Latest block height parsed from the `eth_blockNumber` hex result, if available. */
  blockHeight?: number;
  /** Unix timestamp in milliseconds when the probe completed. */
  checkedAt: number;
}

/**
 * Monitors the health of a JSON-RPC endpoint by issuing an `eth_blockNumber` request.
 */
export class RpcHealthMonitor {
  constructor(private rpcUrl: string) {}

  /**
   * Probes the configured RPC endpoint and reports its health.
   *
   * Sends a JSON-RPC 2.0 `eth_blockNumber` request and measures round-trip latency.
   * On network or parsing failure, resolves to an unhealthy status with
   * `rpcLatencyMs: -1` and no `blockHeight` rather than throwing.
   *
   * @returns The probe result, including health, latency, and block height when available.
   */
  public async checkHealth(): Promise<HealthStatus> {
    const start = Date.now();
    try {
      const resp = await fetch(this.rpcUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', method: 'eth_blockNumber', params: [], id: 1 })
      });
      const data = await resp.json();
      const latency = Date.now() - start;
      const blockHeight = data.result ? parseInt(data.result, 16) : undefined;
      return {
        healthy: resp.ok,
        rpcLatencyMs: latency,
        blockHeight,
        checkedAt: Date.now()
      };
    } catch {
      return {
        healthy: false,
        rpcLatencyMs: -1,
        checkedAt: Date.now()
      };
    }
  }
}
