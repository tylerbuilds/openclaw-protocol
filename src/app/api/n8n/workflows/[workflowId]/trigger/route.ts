import { NextResponse } from "next/server";

import { logger } from "@/lib/logger";
import { getN8nConfig, triggerWorkflow } from "@/lib/n8n/client";

export const runtime = "nodejs";

export async function POST(
  request: Request,
  context: { params: Promise<{ workflowId: string }> }
) {
  try {
    const { workflowId } = await context.params;
    if (!workflowId) {
      return NextResponse.json({ error: "Workflow ID is required." }, { status: 400 });
    }
    const config = getN8nConfig();
    if (!config) {
      return NextResponse.json(
        { error: "N8N is not configured." },
        { status: 503 }
      );
    }
    let payload: Record<string, unknown> = {};
    try {
      const text = await request.text();
      if (text.trim()) {
        payload = JSON.parse(text) as Record<string, unknown>;
      }
    } catch {
      return NextResponse.json(
        { error: "Invalid JSON payload." },
        { status: 400 }
      );
    }
    const result = await triggerWorkflow(config, workflowId, payload);
    return NextResponse.json({ result });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to trigger workflow.";
    logger.error(message);
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
