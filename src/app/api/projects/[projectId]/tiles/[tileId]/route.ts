import { NextResponse } from "next/server";

import { logger } from "@/lib/logger";
import type { ProjectTileUpdatePayload } from "@/lib/projects/types";
import { resolveAgentWorkspaceDir } from "@/lib/projects/agentWorkspace";
import { collectAgentIdsAndDeleteArtifacts } from "@/lib/projects/fs.server";
import { resolveProjectTileFromParams } from "@/lib/projects/resolve.server";
import {
  removeAgentEntry,
  updateClawdbotConfig,
  upsertAgentEntry,
} from "@/lib/clawdbot/config";
import { removeTileFromProject, saveStore, updateTileInProject } from "../../../store";

export const runtime = "nodejs";

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ projectId: string; tileId: string }> }
) {
  try {
    const resolved = await resolveProjectTileFromParams(context.params);
    if (!resolved.ok) {
      return resolved.response;
    }
    const { store, projectId: resolvedProjectId, tileId: resolvedTileId, tile } = resolved;

    if (tile.locked) {
      return NextResponse.json({ error: "Agent is locked." }, { status: 403 });
    }

    const warnings: string[] = [];
    const agentIds = collectAgentIdsAndDeleteArtifacts(
      resolvedProjectId,
      [tile],
      warnings
    );
    if (agentIds.length > 0) {
      const { warnings: configWarnings } = updateClawdbotConfig((config) =>
        removeAgentEntry(config, agentIds[0])
      );
      warnings.push(...configWarnings);
    }

    const { store: nextStore, removed } = removeTileFromProject(
      store,
      resolvedProjectId,
      resolvedTileId
    );
    if (!removed) {
      return NextResponse.json({ error: "Tile not found." }, { status: 404 });
    }
    saveStore(nextStore);
    return NextResponse.json({ store: nextStore, warnings });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to delete tile.";
    logger.error(message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ projectId: string; tileId: string }> }
) {
  try {
    const body = (await request.json()) as ProjectTileUpdatePayload;
    const name = typeof body?.name === "string" ? body.name.trim() : "";
    const avatarSeed =
      typeof body?.avatarSeed === "string" ? body.avatarSeed.trim() : "";
    const hasParentId = body?.parentId !== undefined;
    const parentId = hasParentId
      ? (typeof body.parentId === "string" ? body.parentId.trim() || null : null)
      : undefined;
    const hasLocked = typeof body?.locked === "boolean";
    const hasTelegramBotToken = body?.telegramBotToken !== undefined;
    const telegramBotToken = hasTelegramBotToken
      ? (typeof body.telegramBotToken === "string" ? body.telegramBotToken.trim() || null : null)
      : undefined;
    const hasAvatarImageUrl = body?.avatarImageUrl !== undefined;
    const avatarImageUrl = hasAvatarImageUrl
      ? (typeof body.avatarImageUrl === "string" ? body.avatarImageUrl.trim() || null : null)
      : undefined;
    const hasN8nWorkflowIds = Array.isArray(body?.n8nWorkflowIds);
    const n8nWorkflowIds = hasN8nWorkflowIds
      ? (body.n8nWorkflowIds as string[]).filter((id) => typeof id === "string" && id.trim())
      : undefined;
    const hasSortOrder = body?.sortOrder !== undefined;
    const sortOrder = hasSortOrder
      ? (typeof body.sortOrder === "number" && Number.isFinite(body.sortOrder) ? body.sortOrder : null)
      : undefined;

    if (hasSortOrder && sortOrder !== null && sortOrder !== undefined && (sortOrder < -1e9 || sortOrder > 1e9)) {
      return NextResponse.json({ error: "sortOrder out of range." }, { status: 400 });
    }

    if (!name && !avatarSeed && !hasParentId && !hasLocked && !hasTelegramBotToken && !hasAvatarImageUrl && !hasN8nWorkflowIds && !hasSortOrder) {
      return NextResponse.json(
        { error: "Tile update requires at least one field." },
        { status: 400 }
      );
    }
    if (body?.avatarSeed !== undefined && !avatarSeed) {
      return NextResponse.json({ error: "Avatar seed is invalid." }, { status: 400 });
    }

    const resolved = await resolveProjectTileFromParams(context.params);
    if (!resolved.ok) {
      return resolved.response;
    }
    const { store, projectId: resolvedProjectId, tileId: resolvedTileId, tile } = resolved;

    // Lock enforcement: when locked, only the `locked` field itself can be toggled
    // sortOrder is exempt from lock (allows drag reorder of locked agents)
    if (tile.locked && !hasLocked) {
      const hasProtectedField = name || avatarSeed || hasParentId || hasTelegramBotToken || hasAvatarImageUrl || hasN8nWorkflowIds;
      if (hasProtectedField) {
        return NextResponse.json({ error: "Agent is locked." }, { status: 403 });
      }
    }
    if (tile.locked && hasLocked && !body.locked) {
      // Unlocking is always allowed — fall through
    } else if (tile.locked) {
      const hasProtectedField = name || avatarSeed || hasParentId || hasTelegramBotToken || hasAvatarImageUrl || hasN8nWorkflowIds;
      if (hasProtectedField) {
        return NextResponse.json({ error: "Agent is locked." }, { status: 403 });
      }
    }

    if (hasParentId && parentId !== undefined) {
      if (parentId === resolvedTileId) {
        return NextResponse.json({ error: "A tile cannot be its own parent." }, { status: 400 });
      }
      if (parentId !== null) {
        const project = store.projects.find((p) => p.id === resolvedProjectId);
        if (!project?.tiles.some((t) => t.id === parentId)) {
          return NextResponse.json({ error: "Parent tile not found in project." }, { status: 400 });
        }
        // Walk parent chain to detect cycles
        let cursor: string | null = parentId;
        const visited = new Set<string>([resolvedTileId]);
        while (cursor) {
          if (visited.has(cursor)) {
            return NextResponse.json({ error: "Circular parent chain detected." }, { status: 400 });
          }
          visited.add(cursor);
          const parentTile = project.tiles.find((t) => t.id === cursor);
          cursor = parentTile?.parentId ?? null;
        }
      }
    }

    const warnings: string[] = [];
    if (name) {
      const nextWorkspaceDir = resolveAgentWorkspaceDir(
        resolvedProjectId,
        tile.agentId
      );
      const { warnings: configWarnings } = updateClawdbotConfig((config) =>
        upsertAgentEntry(config, {
          agentId: tile.agentId,
          agentName: name,
          workspaceDir: nextWorkspaceDir,
        })
      );
      warnings.push(...configWarnings);
    }

    // Wire Telegram bot token into moltbot gateway config
    if (hasTelegramBotToken) {
      const { warnings: tgWarnings } = updateClawdbotConfig((config) => {
        const channels = (config.channels ?? {}) as Record<string, unknown>;
        const telegram = (channels.telegram ?? {}) as Record<string, unknown>;
        if (telegramBotToken) {
          telegram.botToken = telegramBotToken;
        } else {
          delete telegram.botToken;
        }
        channels.telegram = telegram;
        config.channels = channels;
        return true;
      });
      warnings.push(...tgWarnings);
    }

    const patch: Record<string, unknown> = {
      ...(name ? { name } : {}),
      ...(avatarSeed ? { avatarSeed } : {}),
      ...(hasParentId ? { parentId: parentId ?? null } : {}),
      ...(hasLocked ? { locked: body.locked } : {}),
      ...(hasTelegramBotToken ? { telegramBotToken: telegramBotToken ?? null } : {}),
      ...(hasAvatarImageUrl ? { avatarImageUrl: avatarImageUrl ?? null } : {}),
      ...(hasN8nWorkflowIds ? { n8nWorkflowIds } : {}),
      ...(hasSortOrder ? { sortOrder: sortOrder ?? null } : {}),
    };
    const nextStore = updateTileInProject(
      store,
      resolvedProjectId,
      resolvedTileId,
      patch
    );
    saveStore(nextStore);

    // Mask telegramBotToken in response
    const responseStore = {
      ...nextStore,
      projects: nextStore.projects.map((p) => ({
        ...p,
        tiles: p.tiles.map((t) => {
          if (!t.telegramBotToken) return t;
          const masked = t.telegramBotToken.length > 4
            ? "•".repeat(t.telegramBotToken.length - 4) + t.telegramBotToken.slice(-4)
            : "•".repeat(t.telegramBotToken.length);
          return { ...t, telegramBotToken: masked };
        }),
      })),
    };
    return NextResponse.json({ store: responseStore, warnings });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to update tile.";
    logger.error(message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
