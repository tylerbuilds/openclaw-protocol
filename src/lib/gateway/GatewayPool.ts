import { GatewayClient, type GatewayStatus } from "./GatewayClient";
import type { EventFrame } from "./frames";
import { logger } from "@/lib/logger";

type PoolEntry = {
  client: GatewayClient;
  url: string;
  token: string;
  status: GatewayStatus;
};

/**
 * Manages multiple GatewayClient instances keyed by WebSocket URL.
 * Used for per-agent gateway connections (clawbuilder agents run their own
 * gateways on unique ports with individual auth tokens).
 */
export class GatewayPool {
  private entries = new Map<string, PoolEntry>();
  private eventHandlers = new Set<(event: EventFrame) => void>();
  private statusHandlers = new Set<(url: string, status: GatewayStatus) => void>();

  /** Get or create a connected client for the given gateway endpoint. */
  getOrCreate(url: string, token?: string): GatewayClient {
    const existing = this.entries.get(url);
    if (existing) {
      // Only reconnect if truly disconnected (not connecting)
      if (existing.status === "disconnected") {
        void existing.client
          .connect({ gatewayUrl: url, token: existing.token })
          .catch((err) => {
            const msg = err instanceof Error ? err.message : "reconnect failed";
            logger.warn(`GatewayPool reconnect failed for ${url}: ${msg}`);
          });
      }
      return existing.client;
    }

    const client = new GatewayClient();
    const entry: PoolEntry = {
      client,
      url,
      token: token ?? "",
      status: "disconnected",
    };
    // Set entry synchronously before async connect to prevent duplicate creation
    this.entries.set(url, entry);

    client.onEvent((event) => {
      this.eventHandlers.forEach((h) => h(event));
    });

    client.onStatus((nextStatus) => {
      entry.status = nextStatus;
      this.statusHandlers.forEach((h) => h(url, nextStatus));
    });

    void client.connect({ gatewayUrl: url, token }).catch((err) => {
      const msg = err instanceof Error ? err.message : "Pool connect failed";
      logger.error(`GatewayPool connect failed for ${url}: ${msg}`);
    });

    return client;
  }

  /** Subscribe to events from ALL pooled clients. */
  onEvent(handler: (event: EventFrame) => void) {
    this.eventHandlers.add(handler);
    return () => {
      this.eventHandlers.delete(handler);
    };
  }

  /** Subscribe to status changes from ALL pooled clients. */
  onStatus(handler: (url: string, status: GatewayStatus) => void) {
    this.statusHandlers.add(handler);
    return () => {
      this.statusHandlers.delete(handler);
    };
  }

  /** Get the current connection status for a gateway URL. */
  getStatus(url: string): GatewayStatus | null {
    const entry = this.entries.get(url);
    return entry?.status ?? null;
  }

  /** Disconnect and remove all pooled clients. */
  disconnectAll() {
    for (const [, entry] of this.entries) {
      entry.client.disconnect();
    }
    this.entries.clear();
    this.eventHandlers.clear();
    this.statusHandlers.clear();
  }
}
