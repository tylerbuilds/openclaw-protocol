import { NextResponse } from "next/server";

import { logger } from "@/lib/logger";
import { getN8nConfig, getWorkflow } from "@/lib/n8n/client";

export const runtime = "nodejs";

export async function GET(
  _request: Request,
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
    const workflow = await getWorkflow(config, workflowId);
    return NextResponse.json({ workflow });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to get workflow.";
    logger.error(message);
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
