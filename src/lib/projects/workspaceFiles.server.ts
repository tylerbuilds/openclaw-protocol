import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { loadClawdbotConfig } from "@/lib/clawdbot/config";

import {
  WORKSPACE_FILE_NAMES,
  isWorkspaceFileName,
  type WorkspaceFileName,
} from "./workspaceFiles";

const ensureDir = (dir: string) => {
  if (fs.existsSync(dir)) {
    const stat = fs.statSync(dir);
    if (!stat.isDirectory()) {
      throw new Error(`${dir} exists and is not a directory.`);
    }
    return;
  }
  fs.mkdirSync(dir, { recursive: true });
};

const ensureFile = (filePath: string, contents: string) => {
  if (fs.existsSync(filePath)) {
    return;
  }
  fs.writeFileSync(filePath, contents, "utf8");
};

const deleteFileIfExists = (filePath: string) => {
  if (!fs.existsSync(filePath)) {
    return;
  }
  const stat = fs.statSync(filePath);
  if (!stat.isFile()) {
    return;
  }
  fs.rmSync(filePath);
};

export const readWorkspaceFile = (workspaceDir: string, name: WorkspaceFileName) => {
  const filePath = path.join(workspaceDir, name);
  if (!fs.existsSync(filePath)) {
    return { name, content: "", exists: false };
  }
  const stat = fs.statSync(filePath);
  if (!stat.isFile()) {
    throw new Error(`${name} exists but is not a file.`);
  }
  return { name, content: fs.readFileSync(filePath, "utf8"), exists: true };
};

export const readWorkspaceFiles = (workspaceDir: string) =>
  WORKSPACE_FILE_NAMES.map((name) => readWorkspaceFile(workspaceDir, name));

export type WorkspaceFilesWriteResult =
  | { ok: true; files: Array<{ name: WorkspaceFileName; content: string; exists: boolean }> }
  | { ok: false; error: string };

export const writeWorkspaceFiles = (
  workspaceDir: string,
  files: Array<{ name: string; content: unknown }>
): WorkspaceFilesWriteResult => {
  for (const entry of files) {
    const name = typeof entry?.name === "string" ? entry.name.trim() : "";
    if (!name || !isWorkspaceFileName(name)) {
      return { ok: false, error: `Invalid file name: ${entry?.name ?? ""}` };
    }
    if (typeof entry.content !== "string") {
      return { ok: false, error: `Invalid content for ${name}.` };
    }
  }

  for (const entry of files) {
    const name = entry.name as WorkspaceFileName;
    const filePath = path.join(workspaceDir, name);
    fs.writeFileSync(filePath, entry.content as string, "utf8");
  }

  return { ok: true, files: readWorkspaceFiles(workspaceDir) };
};

/**
 * Write-back sync: write workspace files to a clawbuilder state directory.
 * Checks both flat layout (stateDir/SOUL.md) and workspace/ subdirectory
 * (stateDir/workspace/SOUL.md) and writes to whichever layout exists.
 */
export const syncWorkspaceFilesToStateDir = (
  stateDir: string,
  files: Array<{ name: string; content: unknown }>
): { warnings: string[] } => {
  const warnings: string[] = [];
  const resolved = path.resolve(stateDir);
  const clawdbotPrefix = path.resolve(os.homedir(), ".clawdbot-");
  if (!resolved.startsWith(clawdbotPrefix)) {
    warnings.push(`Refusing to sync: stateDir must be within ~/.clawdbot-*`);
    return { warnings };
  }
  if (!fs.existsSync(resolved) || !fs.statSync(resolved).isDirectory()) {
    return { warnings };
  }

  const workspaceSubdir = path.join(resolved, "workspace");
  const hasWorkspaceSubdir =
    fs.existsSync(workspaceSubdir) && fs.statSync(workspaceSubdir).isDirectory();
  const targetDir = hasWorkspaceSubdir ? workspaceSubdir : resolved;

  for (const entry of files) {
    const name = typeof entry?.name === "string" ? entry.name.trim() : "";
    if (!name || !isWorkspaceFileName(name)) continue;
    if (typeof entry.content !== "string") continue;
    try {
      fs.writeFileSync(path.join(targetDir, name), entry.content, "utf8");
    } catch (err) {
      warnings.push(
        `Failed to sync ${name}: ${err instanceof Error ? err.message : "unknown"}`
      );
    }
  }

  return { warnings };
};

const resolveCanonicalWorkspace = (): string | null => {
  try {
    const { config } = loadClawdbotConfig();
    const agents = config.agents as Record<string, unknown> | undefined;
    const workspace = agents?.workspace;
    if (typeof workspace === "string" && workspace.trim()) {
      const resolved = workspace.trim();
      if (fs.existsSync(resolved) && fs.statSync(resolved).isDirectory()) {
        return resolved;
      }
    }
  } catch {
    // Config missing or unreadable — fall through
  }
  return null;
};

const readCanonicalFile = (canonicalDir: string | null, name: string): string => {
  if (!canonicalDir) return "";
  try {
    const filePath = path.join(canonicalDir, name);
    if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
      return fs.readFileSync(filePath, "utf8");
    }
  } catch {
    // Unreadable — fall through
  }
  return "";
};

export const provisionWorkspaceFiles = (workspaceDir: string): { warnings: string[] } => {
  const warnings: string[] = [];
  ensureDir(workspaceDir);
  deleteFileIfExists(path.join(workspaceDir, "BOOTSTRAP.md"));

  const canonical = resolveCanonicalWorkspace();
  for (const name of WORKSPACE_FILE_NAMES) {
    ensureFile(path.join(workspaceDir, name), readCanonicalFile(canonical, name));
  }

  ensureDir(path.join(workspaceDir, "memory"));
  return { warnings };
};
