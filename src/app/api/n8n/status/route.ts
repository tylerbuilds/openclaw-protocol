import { NextResponse } from "next/server";

import { getN8nConfig, checkHealth } from "@/lib/n8n/client";

export const runtime = "nodejs";

export async function GET() {
  const config = getN8nConfig();
  if (!config) {
    return NextResponse.json({ available: false, reason: "not_configured" });
  }
  const healthy = await checkHealth(config);
  return NextResponse.json({ available: healthy });
}
