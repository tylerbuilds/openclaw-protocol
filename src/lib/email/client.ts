import type { ProjectEmailConfig } from "@/lib/projects/types";

export async function sendEmail(payload: {
  config: ProjectEmailConfig;
  agentName: string;
  subject: string;
  body: string;
  html?: string;
}): Promise<{ ok: true; messageId: string } | { ok: false; error: string }> {
  try {
    const res = await fetch("/api/email/send", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => null);
      return { ok: false, error: data?.error ?? `HTTP ${res.status}` };
    }
    return res.json();
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Network error" };
  }
}

export async function verifySmtp(
  config: ProjectEmailConfig,
): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const res = await fetch("/api/email/send", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "verify", config }),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => null);
      return { ok: false, error: data?.error ?? `HTTP ${res.status}` };
    }
    return res.json();
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Network error" };
  }
}

/**
 * Derive the per-agent email address (client-side mirror of server util).
 */
export function deriveAgentEmail(
  config: ProjectEmailConfig,
  agentName: string,
): string {
  const slug = agentName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "")
    .slice(0, 30) || "agent";
  return `${slug}.${config.rootPrefix}@${config.rootDomain}`;
}
