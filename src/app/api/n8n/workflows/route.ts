import { NextResponse } from "next/server";

import { logger } from "@/lib/logger";
import { getN8nConfig, listWorkflows } from "@/lib/n8n/client";

export const runtime = "nodejs";

export async function GET() {
  try {
    const config = getN8nConfig();
    if (!config) {
      return NextResponse.json(
        { error: "N8N is not configured. Add integrations.n8n to openclaw.json." },
        { status: 503 }
      );
    }
    const workflows = await listWorkflows(config);
    return NextResponse.json({
      workflows: workflows.map((w) => ({
        id: w.id,
        name: w.name,
        active: w.active,
        tags: w.tags ?? [],
        hasWebhookTrigger: w.hasWebhookTrigger ?? false,
        createdAt: w.createdAt,
        updatedAt: w.updatedAt,
      })),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to list N8N workflows.";
    logger.error(message);
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
