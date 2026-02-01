"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { GatewayPool } from "./GatewayPool";
import type { GatewayClient, GatewayStatus } from "./GatewayClient";
import type { GatewayModelChoice } from "./models";
import { logger } from "@/lib/logger";

type TileMeta = {
  clawMeta?: { gatewayPort: number; gatewayToken?: string | null } | null;
};

export type GatewayPoolState = {
  pool: GatewayPool;
  /** Resolve the correct GatewayClient for a tile based on its clawMeta. */
  getClientForTile: (tile: TileMeta, fallback: GatewayClient) => GatewayClient;
  /** Get connection status for a tile's dedicated gateway (null = uses shared). */
  getStatusForTile: (tile: TileMeta) => GatewayStatus | null;
  /** Get per-tile model list. Returns null if tile uses shared gateway. */
  getModelsForTile: (tile: TileMeta) => GatewayModelChoice[] | null;
  /** Trigger model loading for a specific tile's gateway. */
  loadModelsForTile: (tile: TileMeta, fallbackClient: GatewayClient) => void;
};

const tileGatewayUrl = (tile: TileMeta): string | null => {
  const port = tile.clawMeta?.gatewayPort;
  if (!port || port <= 0) return null;
  return `ws://localhost:${port}`;
};

/**
 * Hook that manages a pool of per-agent gateway connections.
 * Tiles with clawMeta.gatewayPort > 0 get their own WebSocket connection;
 * all others fall back to the default shared gateway client.
 */
export const useGatewayPool = (): GatewayPoolState => {
  const [pool] = useState(() => new GatewayPool());
  const [, forceRender] = useState(0);
  const modelsRef = useRef(new Map<string, GatewayModelChoice[]>());
  const loadingRef = useRef(new Set<string>());

  useEffect(() => {
    const unsub = pool.onStatus(() => {
      forceRender((n) => n + 1);
    });
    return () => {
      unsub();
      pool.disconnectAll();
      modelsRef.current.clear();
      loadingRef.current.clear();
    };
  }, [pool]);

  const getClientForTile = useCallback(
    (tile: TileMeta, fallback: GatewayClient): GatewayClient => {
      const url = tileGatewayUrl(tile);
      if (!url) return fallback;
      const token = tile.clawMeta?.gatewayToken ?? undefined;
      return pool.getOrCreate(url, token);
    },
    [pool]
  );

  const getStatusForTile = useCallback(
    (tile: TileMeta): GatewayStatus | null => {
      const url = tileGatewayUrl(tile);
      if (!url) return null;
      return pool.getStatus(url);
    },
    [pool]
  );

  const getModelsForTile = useCallback(
    (tile: TileMeta): GatewayModelChoice[] | null => {
      const url = tileGatewayUrl(tile);
      if (!url) return null;
      return modelsRef.current.get(url) ?? null;
    },
    []
  );

  const loadModelsForTile = useCallback(
    (tile: TileMeta, fallbackClient: GatewayClient) => {
      const url = tileGatewayUrl(tile);
      if (!url) return;
      if (loadingRef.current.has(url)) return;
      if (modelsRef.current.has(url)) return;

      const tileClient = getClientForTile(tile, fallbackClient);
      loadingRef.current.add(url);

      void (async () => {
        try {
          const result = await tileClient.call<{ models: GatewayModelChoice[] }>(
            "models.list",
            {}
          );
          const models = Array.isArray(result.models) ? result.models : [];
          modelsRef.current.set(url, models);
          forceRender((n) => n + 1);
        } catch (err) {
          logger.warn(
            `Failed to load models for ${url}: ${err instanceof Error ? err.message : "unknown"}`
          );
        } finally {
          loadingRef.current.delete(url);
        }
      })();
    },
    [getClientForTile]
  );

  return { pool, getClientForTile, getStatusForTile, getModelsForTile, loadModelsForTile };
};
