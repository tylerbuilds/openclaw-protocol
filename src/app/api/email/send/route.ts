import { NextResponse } from "next/server";
import { sendAgentEmail, verifySmtpConnection } from "@/lib/email/sendAgentEmail";
import type { ProjectEmailConfig } from "@/lib/projects/types";

export const runtime = "nodejs";

type SendPayload = {
  config: ProjectEmailConfig;
  agentName: string;
  subject: string;
  body: string;
  html?: string;
};

type VerifyPayload = {
  action: "verify";
  config: ProjectEmailConfig;
};

function isValidConfig(c: unknown): c is ProjectEmailConfig {
  if (!c || typeof c !== "object") return false;
  const o = c as Record<string, unknown>;
  return (
    typeof o.smtpHost === "string" && o.smtpHost.length > 0 &&
    typeof o.smtpPort === "number" && o.smtpPort > 0 && o.smtpPort < 65536 &&
    typeof o.smtpUser === "string" && o.smtpUser.length > 0 &&
    typeof o.smtpPass === "string" && o.smtpPass.length > 0 &&
    typeof o.rootDomain === "string" && o.rootDomain.length > 0 &&
    typeof o.rootPrefix === "string" && o.rootPrefix.length > 0 &&
    typeof o.notifyEmail === "string" && o.notifyEmail.includes("@") &&
    typeof o.enabled === "boolean" &&
    typeof o.useTls === "boolean"
  );
}

function isVerifyPayload(body: unknown): body is VerifyPayload {
  if (!body || typeof body !== "object") return false;
  const b = body as Record<string, unknown>;
  return b.action === "verify" && isValidConfig(b.config);
}

function isSendPayload(body: unknown): body is SendPayload {
  if (!body || typeof body !== "object") return false;
  const b = body as Record<string, unknown>;
  return (
    typeof b.agentName === "string" && b.agentName.length > 0 &&
    typeof b.subject === "string" &&
    typeof b.body === "string" &&
    isValidConfig(b.config)
  );
}

export async function POST(request: Request) {
  try {
    const body = await request.json();

    // Verify SMTP connection
    if (isVerifyPayload(body)) {
      const result = await verifySmtpConnection(body.config);
      if (result.ok) {
        return NextResponse.json({ ok: true });
      }
      return NextResponse.json(
        { ok: false, error: "SMTP connection failed. Check your settings." },
        { status: 400 },
      );
    }

    // Send email
    if (isSendPayload(body)) {
      const result = await sendAgentEmail(body.config, {
        agentName: body.agentName,
        subject: body.subject,
        body: body.body,
        html: body.html,
      });
      if (result.ok) {
        return NextResponse.json({ ok: true, messageId: result.messageId });
      }
      return NextResponse.json(
        { ok: false, error: "Email send failed. Check your SMTP settings." },
        { status: 500 },
      );
    }

    return NextResponse.json(
      { ok: false, error: "Invalid payload." },
      { status: 400 },
    );
  } catch {
    return NextResponse.json(
      { ok: false, error: "Internal server error." },
      { status: 500 },
    );
  }
}
