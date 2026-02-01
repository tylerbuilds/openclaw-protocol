/**
 * Convex Proxy API Route
 *
 * Fallback proxy for agents that can't reach Convex directly.
 * Forwards requests from agents to the Convex HTTP API.
 *
 * Security: path allowlist, method allowlist, API key auth.
 *
 * Usage:
 *   POST /api/convex { path: "/api/tasks", method: "POST", body: {...} }
 *   POST /api/convex { path: "/api/tasks?projectId=x", method: "GET" }
 */

import { NextRequest, NextResponse } from "next/server";

const CONVEX_URL = process.env.NEXT_PUBLIC_CONVEX_URL;
const MC_API_KEY = process.env.MC_API_KEY;

const ALLOWED_METHODS = new Set(["GET", "POST"]);
const ALLOWED_PATH_PREFIX = /^\/api\/(agents|tasks|messages|activities|notifications)(\/|$|\?)/;

// ─── Rate Limiting ──────────────────────────────────────────────────────────

const RATE_LIMIT_WINDOW_MS = 60_000; // 1 minute
const RATE_LIMIT_MAX = 120; // 120 requests per minute per IP

const requestCounts = new Map<string, { count: number; resetAt: number }>();

function checkRateLimit(ip: string): boolean {
  const now = Date.now();
  const entry = requestCounts.get(ip);

  if (!entry || now >= entry.resetAt) {
    requestCounts.set(ip, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return true;
  }

  entry.count++;
  return entry.count <= RATE_LIMIT_MAX;
}

// Periodic cleanup to prevent memory leak (every 5 minutes)
setInterval(() => {
  const now = Date.now();
  for (const [ip, entry] of requestCounts) {
    if (now >= entry.resetAt) requestCounts.delete(ip);
  }
}, 5 * 60_000).unref();

function getConvexSiteUrl(): string {
  if (!CONVEX_URL) {
    throw new Error("NEXT_PUBLIC_CONVEX_URL not configured");
  }
  // Convert .convex.cloud to .convex.site for HTTP API
  return CONVEX_URL.replace(".convex.cloud", ".convex.site");
}

export async function POST(request: NextRequest) {
  try {
    // Rate limit check
    const clientIp = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
    if (!checkRateLimit(clientIp)) {
      return NextResponse.json(
        { error: "Rate limit exceeded. Try again later." },
        { status: 429, headers: { "Retry-After": "60" } }
      );
    }

    // Auth check
    if (MC_API_KEY) {
      const authHeader = request.headers.get("Authorization") ?? "";
      const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";
      if (token !== MC_API_KEY) {
        return NextResponse.json(
          { error: "Unauthorized" },
          { status: 401 }
        );
      }
    }

    const { path, method = "POST", body } = await request.json();

    if (!path || typeof path !== "string") {
      return NextResponse.json(
        { error: "path is required" },
        { status: 400 }
      );
    }

    // Validate method
    const upperMethod = String(method).toUpperCase();
    if (!ALLOWED_METHODS.has(upperMethod)) {
      return NextResponse.json(
        { error: `Method not allowed: ${method}. Use GET or POST.` },
        { status: 400 }
      );
    }

    // Validate path: must start with allowed prefix and contain no traversal
    const pathOnly = path.split("?")[0];
    if (!ALLOWED_PATH_PREFIX.test(pathOnly)) {
      return NextResponse.json(
        { error: "Path not allowed" },
        { status: 400 }
      );
    }
    if (path.includes("..") || path.includes("//")) {
      return NextResponse.json(
        { error: "Invalid path" },
        { status: 400 }
      );
    }

    const siteUrl = getConvexSiteUrl();
    const targetUrl = `${siteUrl}${path}`;

    const fetchHeaders: Record<string, string> = {
      "Content-Type": "application/json",
    };
    // Forward auth to Convex
    if (MC_API_KEY) {
      fetchHeaders["Authorization"] = `Bearer ${MC_API_KEY}`;
    }

    const fetchOptions: RequestInit = {
      method: upperMethod,
      headers: fetchHeaders,
    };

    if (upperMethod !== "GET" && body) {
      fetchOptions.body = JSON.stringify(body);
    }

    const response = await fetch(targetUrl, fetchOptions);
    const data = await response.json();

    return NextResponse.json(data, { status: response.status });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Proxy request failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
