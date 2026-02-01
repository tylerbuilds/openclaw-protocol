import { NextResponse } from "next/server";
import fs from "node:fs";
import path from "node:path";
import { resolveAgentCanvasDir } from "@/lib/projects/agentWorkspace";
import { MISSION_CONTROL_COMPACT } from "@/lib/projects/missionControlProtocol";

function resolveProtocolPath(projectId: string): string {
  return path.join(
    resolveAgentCanvasDir(),
    "workspaces",
    projectId,
    "MISSION_CONTROL.md"
  );
}

/**
 * GET /api/projects/:projectId/protocol
 *
 * Returns the compact protocol prompt for harness injection.
 * If a custom MISSION_CONTROL.md exists in the workspace, returns that.
 * Otherwise returns the built-in default protocol.
 */
export async function GET(
  _request: Request,
  context: { params: Promise<{ projectId: string }> }
) {
  const { projectId } = await context.params;
  const filePath = resolveProtocolPath(projectId);

  try {
    if (fs.existsSync(filePath)) {
      const content = fs.readFileSync(filePath, "utf-8");
      // Return compact version if the file is the full protocol;
      // if user has customized it, return as-is wrapped in brackets
      return new NextResponse(
        `[MISSION CONTROL — MANDATORY RULES]\n${content.trim()}`,
        { headers: { "Content-Type": "text/plain" } }
      );
    }
  } catch {
    // Fall through to default
  }

  return new NextResponse(MISSION_CONTROL_COMPACT, {
    headers: { "Content-Type": "text/plain" },
  });
}

/**
 * PUT /api/projects/:projectId/protocol
 *
 * Saves a custom MISSION_CONTROL.md for this workspace.
 * Agents will receive this instead of the default protocol.
 */
export async function PUT(
  request: Request,
  context: { params: Promise<{ projectId: string }> }
) {
  const { projectId } = await context.params;
  const filePath = resolveProtocolPath(projectId);

  try {
    const content = await request.text();
    if (content.length > 50_000) {
      return NextResponse.json(
        { error: "Protocol file exceeds 50KB limit" },
        { status: 400 }
      );
    }

    const dir = path.dirname(filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(filePath, content, "utf-8");
    return NextResponse.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to save protocol";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

/**
 * DELETE /api/projects/:projectId/protocol
 *
 * Removes the custom protocol, reverting to the built-in default.
 */
export async function DELETE(
  _request: Request,
  context: { params: Promise<{ projectId: string }> }
) {
  const { projectId } = await context.params;
  const filePath = resolveProtocolPath(projectId);

  try {
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to delete protocol";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
