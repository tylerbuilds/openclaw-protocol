import { NextResponse } from "next/server";

import { logger } from "@/lib/logger";
import { loadClawdbotConfig } from "@/lib/clawdbot/config";
import type { GatewayModelChoice } from "@/lib/gateway/models";

export const runtime = "nodejs";

type ProviderModelEntry = {
  id?: string;
  name?: string;
  reasoning?: boolean;
  contextWindow?: number;
};

type ProviderEntry = {
  models?: ProviderModelEntry[];
};

export async function GET() {
  try {
    const { config } = loadClawdbotConfig();
    const models = config.models as Record<string, unknown> | undefined;
    const providers = (models?.providers ?? {}) as Record<string, ProviderEntry>;
    const result: GatewayModelChoice[] = [];

    for (const [providerKey, provider] of Object.entries(providers)) {
      if (!provider || !Array.isArray(provider.models)) continue;
      for (const entry of provider.models) {
        if (!entry || typeof entry.id !== "string") continue;
        result.push({
          provider: providerKey,
          id: entry.id,
          name: entry.name ?? `${providerKey}/${entry.id}`,
          contextWindow: entry.contextWindow,
          reasoning: entry.reasoning,
        });
      }
    }

    return NextResponse.json({ models: result });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load static model catalog.";
    logger.error(message);
    return NextResponse.json({ models: [] });
  }
}
