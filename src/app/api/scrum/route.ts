import { NextResponse } from "next/server";

const SCRUM_BASE = process.env.SCRUM_MCP_URL ?? "http://127.0.0.1:4177";

async function proxy(path: string, init?: RequestInit) {
  try {
    const res = await fetch(`${SCRUM_BASE}${path}`, {
      ...init,
      headers: {
        "Content-Type": "application/json",
        ...init?.headers,
      },
      signal: AbortSignal.timeout(5000),
    });
    const body = await res.text();
    return new NextResponse(body, {
      status: res.status,
      headers: { "Content-Type": "application/json" },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "SCRUM-MCP unreachable";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const path = url.searchParams.get("path") ?? "/api/board";
  return proxy(path);
}

export async function POST(request: Request) {
  const url = new URL(request.url);
  const path = url.searchParams.get("path") ?? "/api/tasks";
  const body = await request.text();
  return proxy(path, { method: "POST", body });
}

export async function PATCH(request: Request) {
  const url = new URL(request.url);
  const path = url.searchParams.get("path") ?? "/tasks";
  const body = await request.text();
  return proxy(path, { method: "PATCH", body });
}
