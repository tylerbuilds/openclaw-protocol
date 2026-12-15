type ProjectCreateOrOpenParseResult =
  | { ok: true; mode: "create"; name: string }
  | { ok: true; mode: "open"; path: string }
  | { ok: false; error: string };

export const parseProjectCreateOrOpenPayload = (
  body: unknown
): ProjectCreateOrOpenParseResult => {
  if (!body || typeof body !== "object") {
    return { ok: false, error: "Workspace name or path is required." };
  }
  const record = body as Record<string, unknown>;
  const hasName = Object.prototype.hasOwnProperty.call(record, "name");
  const hasPath = Object.prototype.hasOwnProperty.call(record, "path");
  const name = typeof record.name === "string" ? record.name.trim() : "";
  const workspacePath = typeof record.path === "string" ? record.path.trim() : "";

  if (hasName && hasPath) {
    return {
      ok: false,
      error: "Workspace name and path cannot be provided together.",
    };
  }
  if (hasName) {
    if (!name) {
      return { ok: false, error: "Workspace name is required." };
    }
    return { ok: true, mode: "create", name };
  }
  if (hasPath) {
    if (!workspacePath) {
      return { ok: false, error: "Workspace path is required." };
    }
    return { ok: true, mode: "open", path: workspacePath };
  }

  return { ok: false, error: "Workspace name or path is required." };
};
