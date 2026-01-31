"use client";

import { useCallback, useEffect, useState } from "react";
import { GatewayPool } from "./GatewayPool";
import type { GatewayClient } from "./GatewayClient";

export type GatewayPoolState = {
  pool: GatewayPool;
  /** Resolve the correct GatewayClient for a tile based on its clawMeta. */
  getClientForTile: (
    tile: {
      clawMeta?: { gatewayPort: number; gatewayToken?: string | null } | null;
    },
    fallback: GatewayClient
  ) => GatewayClient;
};

/**
 * Hook that manages a pool of per-agent gateway connections.
 * Tiles with clawMeta.gatewayPort > 0 get their own WebSocket connection;
 * all others fall back to the default shared gateway client.
 */
export const useGatewayPool = (): GatewayPoolState => {
  const [pool] = useState(() => new GatewayPool());

  useEffect(() => {
    return () => {
      pool.disconnectAll();
    };
  }, [pool]);

  const getClientForTile = useCallback(
    (
      tile: {
        clawMeta?: { gatewayPort: number; gatewayToken?: string | null } | null;
      },
      fallback: GatewayClient
    ): GatewayClient => {
      const port = tile.clawMeta?.gatewayPort;
      if (!port || port <= 0) {
        return fallback;
      }
      const url = `ws://127.0.0.1:${port}`;
      const token = tile.clawMeta?.gatewayToken ?? undefined;
      return pool.getOrCreate(url, token);
    },
    [pool]
  );

  return { pool, getClientForTile };
};
