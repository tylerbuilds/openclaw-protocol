import nodemailer from "nodemailer";
import type { ProjectEmailConfig } from "@/lib/projects/types";

export type AgentEmailPayload = {
  agentName: string;
  subject: string;
  body: string;
  html?: string;
};

/** Strip characters that could be used for header injection or display spoofing. */
const sanitizeDisplayName = (name: string): string =>
  name.replace(/[\r\n"<>]/g, "").trim().slice(0, 64) || "Agent";

/**
 * Derive a per-agent "from" address from the project email config.
 * e.g. rootPrefix = "agentui", rootDomain = "morpheus.dev", agentName = "Coder1"
 *  → coder1.agentui@morpheus.dev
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

/**
 * Resolve the `secure` nodemailer option from port.
 * Port 465 = implicit TLS (secure: true).
 * Port 587 / others = STARTTLS upgrade (secure: false).
 */
const resolveSecure = (port: number): boolean => port === 465;

/**
 * Send an email from an agent to the configured notify address.
 */
export async function sendAgentEmail(
  config: ProjectEmailConfig,
  payload: AgentEmailPayload,
): Promise<{ ok: true; messageId: string } | { ok: false; error: string }> {
  if (!config.enabled) {
    return { ok: false, error: "Email is not enabled for this project." };
  }

  const from = deriveAgentEmail(config, payload.agentName);
  const displayName = sanitizeDisplayName(payload.agentName);

  const transporter = nodemailer.createTransport({
    host: config.smtpHost,
    port: config.smtpPort,
    secure: resolveSecure(config.smtpPort),
    auth: {
      user: config.smtpUser,
      pass: config.smtpPass,
    },
  });

  try {
    const info = await transporter.sendMail({
      from: `"${displayName}" <${from}>`,
      to: config.notifyEmail,
      subject: payload.subject.replace(/[\r\n]/g, " ").slice(0, 200),
      text: payload.body,
      html: payload.html,
    });
    return { ok: true, messageId: info.messageId };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { ok: false, error: msg };
  }
}

/**
 * Verify SMTP connection is valid.
 */
export async function verifySmtpConnection(
  config: ProjectEmailConfig,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const transporter = nodemailer.createTransport({
    host: config.smtpHost,
    port: config.smtpPort,
    secure: resolveSecure(config.smtpPort),
    auth: {
      user: config.smtpUser,
      pass: config.smtpPass,
    },
  });

  try {
    await transporter.verify();
    return { ok: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { ok: false, error: msg };
  }
}
