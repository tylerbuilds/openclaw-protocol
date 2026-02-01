#!/usr/bin/env node

/**
 * Notification Daemon
 *
 * Polls Convex HTTP API for undelivered notifications and forwards them
 * to local agent gateway WebSocket endpoints. Remote agents and "user"
 * targets are skipped -- they handle their own polling.
 *
 * Usage:
 *   CONVEX_URL=https://your-project.convex.cloud node notification-daemon.js
 *
 * Or place CONVEX_URL in ../.env.local
 */

import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

function timestamp() {
  return new Date().toISOString();
}

function log(...args) {
  console.log(`[${timestamp()}]`, ...args);
}

function logError(...args) {
  console.error(`[${timestamp()}] ERROR`, ...args);
}

// ---------------------------------------------------------------------------
// Load environment
// ---------------------------------------------------------------------------

function loadConvexUrl() {
  // 1. Prefer explicit env var
  if (process.env.CONVEX_URL) {
    return process.env.CONVEX_URL;
  }

  // 2. Try reading ../.env.local
  const envPath = resolve(__dirname, "..", ".env.local");
  try {
    const contents = readFileSync(envPath, "utf-8");
    for (const line of contents.split("\n")) {
      const trimmed = line.trim();
      if (trimmed.startsWith("#") || !trimmed.includes("=")) continue;
      const eqIdx = trimmed.indexOf("=");
      const key = trimmed.slice(0, eqIdx).trim();
      const value = trimmed.slice(eqIdx + 1).trim();
      if (key === "CONVEX_URL" || key === "NEXT_PUBLIC_CONVEX_URL") {
        return value;
      }
    }
  } catch {
    // file not found -- fall through
  }

  return null;
}

function loadApiKey() {
  if (process.env.MC_API_KEY) {
    return process.env.MC_API_KEY;
  }

  const envPath = resolve(__dirname, "..", ".env.local");
  try {
    const contents = readFileSync(envPath, "utf-8");
    for (const line of contents.split("\n")) {
      const trimmed = line.trim();
      if (trimmed.startsWith("#") || !trimmed.includes("=")) continue;
      const eqIdx = trimmed.indexOf("=");
      const key = trimmed.slice(0, eqIdx).trim();
      const value = trimmed.slice(eqIdx + 1).trim();
      if (key === "MC_API_KEY") {
        return value;
      }
    }
  } catch {
    // file not found -- fall through
  }

  return "";
}

function maskUrl(url) {
  try {
    const u = new URL(url);
    const parts = u.hostname.split(".");
    if (parts.length >= 3) {
      return `${u.protocol}//${parts[0].slice(0, 8)}***.${parts.slice(-2).join(".")}`;
    }
    return `${u.protocol}//${u.hostname.slice(0, 8)}***`;
  } catch {
    return "[invalid-url]";
  }
}

// ---------------------------------------------------------------------------
// Load squad roster
// ---------------------------------------------------------------------------

function loadRoster() {
  const rosterPath = resolve(__dirname, "squad-roster.json");
  const raw = readFileSync(rosterPath, "utf-8");
  return JSON.parse(raw);
}

// ---------------------------------------------------------------------------
// Derive HTTP URL from Convex deployment URL
// e.g. https://foo-bar-123.convex.cloud -> https://foo-bar-123.convex.site
// ---------------------------------------------------------------------------

function deriveHttpUrl(convexUrl) {
  return convexUrl.replace(/\.convex\.cloud\/?$/, ".convex.site");
}

// ---------------------------------------------------------------------------
// WebSocket helper -- conditionally import `ws` or use global WebSocket
// ---------------------------------------------------------------------------

let WebSocketImpl = null;

async function getWebSocket() {
  if (WebSocketImpl) return WebSocketImpl;

  // Node 22+ has a global WebSocket
  if (typeof globalThis.WebSocket !== "undefined") {
    WebSocketImpl = globalThis.WebSocket;
    return WebSocketImpl;
  }

  // Fall back to `ws` npm package
  try {
    const ws = await import("ws");
    WebSocketImpl = ws.default || ws.WebSocket || ws;
    return WebSocketImpl;
  } catch {
    throw new Error(
      "No WebSocket implementation found. Install the 'ws' package or use Node 22+."
    );
  }
}

// ---------------------------------------------------------------------------
// Send a message to an agent via its local gateway WebSocket
// ---------------------------------------------------------------------------

async function sendToAgent(agent, message, timeoutMs = 10_000) {
  const WS = await getWebSocket();
  const url = `ws://127.0.0.1:${agent.port}/ws`;

  return new Promise((resolveP, rejectP) => {
    let settled = false;

    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        try { ws.close(); } catch { /* ignore */ }
        rejectP(new Error(`WebSocket timeout after ${timeoutMs}ms for ${agent.slug} at ${url}`));
      }
    }, timeoutMs);

    const ws = new WS(url);

    ws.addEventListener("open", () => {
      const payload = JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "chat.send",
        params: {
          sessionKey: agent.sessionKey,
          message: message,
          deliver: false,
        },
      });
      ws.send(payload);
    });

    ws.addEventListener("message", (event) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        try { ws.close(); } catch { /* ignore */ }
        const data = typeof event.data === "string" ? event.data : event.data.toString();
        resolveP(data);
      }
    });

    ws.addEventListener("error", (err) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        try { ws.close(); } catch { /* ignore */ }
        rejectP(new Error(`WebSocket error for ${agent.slug}: ${err.message || err}`));
      }
    });

    ws.addEventListener("close", () => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        rejectP(new Error(`WebSocket closed unexpectedly for ${agent.slug}`));
      }
    });
  });
}

// ---------------------------------------------------------------------------
// Format notification into a human-readable message
// ---------------------------------------------------------------------------

function formatNotification(notification) {
  const source = notification.sourceAgentId || "system";
  const type = notification.type || "info";
  const body = notification.message || JSON.stringify(notification.payload || {});
  return `[Notification] @${source} (${type}): ${body}`;
}

// ---------------------------------------------------------------------------
// Mark notification as delivered
// ---------------------------------------------------------------------------

async function markDelivered(httpUrl, notificationId, apiKey) {
  const url = `${httpUrl}/api/notifications/delivered`;
  const headers = { "Content-Type": "application/json" };
  if (apiKey) headers["Authorization"] = `Bearer ${apiKey}`;
  const res = await fetch(url, {
    method: "POST",
    headers,
    body: JSON.stringify({ id: notificationId }),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`Failed to mark delivered (${res.status}): ${text}`);
  }
}

// ---------------------------------------------------------------------------
// Poll loop
// ---------------------------------------------------------------------------

async function poll(httpUrl, projectId, agentMap, apiKey) {
  const url = `${httpUrl}/api/notifications?projectId=${encodeURIComponent(projectId)}&delivered=false`;
  const headers = {};
  if (apiKey) headers["Authorization"] = `Bearer ${apiKey}`;

  let res;
  try {
    res = await fetch(url, { headers });
  } catch (err) {
    logError(`Fetch failed: ${err.message}`);
    return;
  }

  if (!res.ok) {
    logError(`API returned ${res.status}: ${await res.text().catch(() => "")}`);
    return;
  }

  let notifications;
  try {
    notifications = await res.json();
  } catch (err) {
    logError(`Failed to parse response JSON: ${err.message}`);
    return;
  }

  // Normalize -- API may return an array or { notifications: [...] }
  if (!Array.isArray(notifications)) {
    notifications = notifications.notifications || notifications.data || [];
  }

  if (notifications.length === 0) return;

  log(`Received ${notifications.length} undelivered notification(s)`);

  for (const notification of notifications) {
    const targetId = notification.targetAgentId;
    const notifId = notification._id || notification.id;

    // Skip user-targeted notifications -- UI handles those
    if (targetId === "user") {
      log(`  Skipping user notification ${notifId}`);
      continue;
    }

    const agent = agentMap.get(targetId);

    if (!agent) {
      log(`  No roster entry for agent "${targetId}", skipping`);
      continue;
    }

    // Skip remote agents or agents with no port -- they poll themselves
    if (agent.isRemote || !agent.port) {
      log(`  Skipping remote/portless agent "${agent.slug}"`);
      continue;
    }

    const message = formatNotification(notification);

    try {
      log(`  Delivering to ${agent.slug} (port ${agent.port})...`);
      await sendToAgent(agent, message);
      log(`  Delivered to ${agent.slug}`);
    } catch (err) {
      logError(`  Delivery to ${agent.slug} failed: ${err.message}`);
      // Don't mark as delivered if send failed
      continue;
    }

    // Mark delivered
    try {
      await markDelivered(httpUrl, notifId, apiKey);
      log(`  Marked ${notifId} as delivered`);
    } catch (err) {
      logError(`  Failed to mark ${notifId} delivered: ${err.message}`);
    }
  }
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main() {
  const POLL_INTERVAL_MS = 2_000;

  // Load config
  const convexUrl = loadConvexUrl();
  if (!convexUrl) {
    logError(
      "CONVEX_URL not found. Set it as an environment variable or in ../.env.local"
    );
    process.exit(1);
  }

  const httpUrl = deriveHttpUrl(convexUrl);
  const apiKey = loadApiKey();
  const roster = loadRoster();
  const projectId = roster.projectId;

  if (!projectId) {
    logError("No projectId found in squad-roster.json");
    process.exit(1);
  }

  // Build slug -> agent lookup map
  const agentMap = new Map();
  for (const agent of roster.agents) {
    agentMap.set(agent.slug, agent);
  }

  log("=== Notification Daemon Starting ===");
  log(`  Convex URL : ${maskUrl(convexUrl)}`);
  log(`  HTTP URL   : ${maskUrl(httpUrl)}`);
  log(`  Project ID : ${projectId}`);
  log(`  Auth       : ${apiKey ? "API key configured" : "NO API KEY (dev mode)"}`);
  log(`  Agents     : ${roster.agents.map((a) => a.slug).join(", ")}`);
  log(`  Poll every : ${POLL_INTERVAL_MS}ms`);
  log("====================================");

  // Pre-warm WebSocket implementation
  try {
    await getWebSocket();
    log("WebSocket implementation loaded");
  } catch (err) {
    logError(err.message);
    process.exit(1);
  }

  // Poll loop
  let running = true;
  let pollTimer = null;

  function scheduleNext() {
    if (!running) return;
    pollTimer = setTimeout(async () => {
      await poll(httpUrl, projectId, agentMap, apiKey);
      scheduleNext();
    }, POLL_INTERVAL_MS);
  }

  // Initial poll immediately
  await poll(httpUrl, projectId, agentMap, apiKey);
  scheduleNext();

  // Graceful shutdown
  function shutdown(signal) {
    log(`Received ${signal}, shutting down...`);
    running = false;
    if (pollTimer) clearTimeout(pollTimer);
    log("Notification daemon stopped.");
    process.exit(0);
  }

  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));
}

main().catch((err) => {
  logError(`Fatal: ${err.message}`);
  process.exit(1);
});
