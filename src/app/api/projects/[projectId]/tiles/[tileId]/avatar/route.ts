import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";

import { logger } from "@/lib/logger";
import { resolveAgentWorkspaceDir } from "@/lib/projects/agentWorkspace";
import { resolveProjectTileFromParams } from "@/lib/projects/resolve.server";
import { saveStore, updateTileInProject } from "../../../../store";

export const runtime = "nodejs";

const ALLOWED_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
]);
const MAX_SIZE = 2 * 1024 * 1024; // 2 MB
const AVATAR_FILENAME = "avatar.png";

const MIME_TO_EXT: Record<string, string> = {
  "image/png": ".png",
  "image/jpeg": ".jpg",
  "image/webp": ".webp",
};

export async function POST(
  request: Request,
  context: { params: Promise<{ projectId: string; tileId: string }> }
) {
  try {
    const resolved = await resolveProjectTileFromParams(context.params);
    if (!resolved.ok) {
      return resolved.response;
    }
    const { store, projectId, tileId, tile } = resolved;

    if (tile.locked) {
      return NextResponse.json({ error: "Agent is locked." }, { status: 403 });
    }

    const formData = await request.formData();
    const file = formData.get("image");
    if (!file || !(file instanceof File)) {
      return NextResponse.json({ error: "Missing image file." }, { status: 400 });
    }
    if (!ALLOWED_TYPES.has(file.type)) {
      return NextResponse.json(
        { error: "Image must be PNG, JPEG, or WebP." },
        { status: 400 }
      );
    }
    if (file.size > MAX_SIZE) {
      return NextResponse.json(
        { error: "Image must be under 2 MB." },
        { status: 400 }
      );
    }

    const workspaceDir = resolveAgentWorkspaceDir(projectId, tile.agentId);
    if (!fs.existsSync(workspaceDir)) {
      fs.mkdirSync(workspaceDir, { recursive: true });
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const avatarPath = path.join(workspaceDir, AVATAR_FILENAME);
    fs.writeFileSync(avatarPath, buffer);

    const avatarImageUrl = `/api/projects/${projectId}/tiles/${tileId}/avatar`;
    const nextStore = updateTileInProject(store, projectId, tileId, {
      avatarImageUrl,
    });
    saveStore(nextStore);

    return NextResponse.json({ avatarImageUrl });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to upload avatar.";
    logger.error(message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ projectId: string; tileId: string }> }
) {
  try {
    const resolved = await resolveProjectTileFromParams(context.params);
    if (!resolved.ok) {
      return resolved.response;
    }
    const { projectId, tile } = resolved;

    const workspaceDir = resolveAgentWorkspaceDir(projectId, tile.agentId);
    const avatarPath = path.join(workspaceDir, AVATAR_FILENAME);

    if (!fs.existsSync(avatarPath)) {
      return NextResponse.json({ error: "No avatar found." }, { status: 404 });
    }

    const buffer = fs.readFileSync(avatarPath);
    return new NextResponse(buffer, {
      headers: {
        "Content-Type": "image/png",
        "Cache-Control": "public, max-age=60, stale-while-revalidate=300",
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to serve avatar.";
    logger.error(message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ projectId: string; tileId: string }> }
) {
  try {
    const resolved = await resolveProjectTileFromParams(context.params);
    if (!resolved.ok) {
      return resolved.response;
    }
    const { store, projectId, tileId, tile } = resolved;

    if (tile.locked) {
      return NextResponse.json({ error: "Agent is locked." }, { status: 403 });
    }

    const workspaceDir = resolveAgentWorkspaceDir(projectId, tile.agentId);
    const avatarPath = path.join(workspaceDir, AVATAR_FILENAME);
    if (fs.existsSync(avatarPath)) {
      fs.unlinkSync(avatarPath);
    }

    const nextStore = updateTileInProject(store, projectId, tileId, {
      avatarImageUrl: null,
    });
    saveStore(nextStore);

    return NextResponse.json({ avatarImageUrl: null });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to delete avatar.";
    logger.error(message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
