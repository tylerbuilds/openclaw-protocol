"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  GatewayClient,
  GatewayResponseError,
  GatewayStatus,
} from "./GatewayClient";
import { env } from "@/lib/env";

const DEFAULT_GATEWAY_URL = env.NEXT_PUBLIC_GATEWAY_URL ?? "ws://localhost:18789";
const formatGatewayError = (error: unknown) => {
  if (error instanceof GatewayResponseError) {
    return `Gateway error (${error.code}): ${error.message}`;
  }
  if (error instanceof Error) {
    return error.message;
  }
  return "Unknown gateway error.";
};

export type GatewayConnectionState = {
  client: GatewayClient;
  status: GatewayStatus;
  reconnecting: boolean;
  gatewayUrl: string;
  token: string;
  error: string | null;
  connect: () => Promise<void>;
  disconnect: () => void;
  setGatewayUrl: (value: string) => void;
  setToken: (value: string) => void;
  clearError: () => void;
};

const RECONNECT_BASE_DELAY = 1000;
const RECONNECT_MAX_DELAY = 30000;
const RECONNECT_MAX_ATTEMPTS = 20;

export const useGatewayConnection = (): GatewayConnectionState => {
  const [client] = useState(() => new GatewayClient());

  const [gatewayUrl, setGatewayUrl] = useState(DEFAULT_GATEWAY_URL);
  const [token, setToken] = useState("");
  const [status, setStatus] = useState<GatewayStatus>("disconnected");
  const [error, setError] = useState<string | null>(null);
  const [configLoaded, setConfigLoaded] = useState(false);
  const [reconnecting, setReconnecting] = useState(false);

  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reconnectAttemptsRef = useRef(0);
  const intentionalDisconnectRef = useRef(false);
  const didAutoConnect = useRef(false);
  const gatewayUrlRef = useRef(gatewayUrl);
  const tokenRef = useRef(token);
  gatewayUrlRef.current = gatewayUrl;
  tokenRef.current = token;

  const clearReconnectTimer = useCallback(() => {
    if (reconnectTimerRef.current) {
      clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
    reconnectAttemptsRef.current = 0;
    setReconnecting(false);
  }, []);

  useEffect(() => {
    let cancelled = false;
    const loadConfig = async () => {
      try {
        const res = await fetch("/api/gateway", { cache: "no-store" });
        if (!res.ok) return;
        const data = (await res.json()) as { gatewayUrl?: string; token?: string };
        if (cancelled) return;
        if (typeof data.gatewayUrl === "string" && data.gatewayUrl.trim()) {
          setGatewayUrl(data.gatewayUrl);
        }
        if (typeof data.token === "string") {
          setToken(data.token);
        }
      } catch {
        if (!cancelled) {
          setError("Failed to load gateway config.");
        }
      } finally {
        if (!cancelled) {
          setConfigLoaded(true);
        }
      }
    };
    void loadConfig();
    return () => {
      cancelled = true;
    };
  }, []);

  const connect = useCallback(async () => {
    intentionalDisconnectRef.current = false;
    setError(null);
    try {
      await client.connect({ gatewayUrl, token });
    } catch (err) {
      setError(formatGatewayError(err));
    }
  }, [client, gatewayUrl, token]);

  const scheduleReconnect = useCallback(() => {
    if (intentionalDisconnectRef.current) return;
    const attempt = reconnectAttemptsRef.current;
    if (attempt >= RECONNECT_MAX_ATTEMPTS) {
      setReconnecting(false);
      setError("Auto-reconnect failed. Click Reconnect to try again.");
      return;
    }
    const baseDelay = Math.min(RECONNECT_BASE_DELAY * Math.pow(2, attempt), RECONNECT_MAX_DELAY);
    const jitter = baseDelay * 0.2 * Math.random();
    const delay = baseDelay + jitter;
    reconnectAttemptsRef.current = attempt + 1;
    setReconnecting(true);
    reconnectTimerRef.current = setTimeout(() => {
      reconnectTimerRef.current = null;
      // The onStatus("disconnected") handler triggers scheduleReconnect automatically,
      // so we only swallow the error here to avoid an unhandled rejection.
      void client.connect({ gatewayUrl: gatewayUrlRef.current, token: tokenRef.current }).catch(() => {});
    }, delay);
  }, [client]);

  useEffect(() => {
    const unsubscribe = client.onStatus((nextStatus) => {
      setStatus(nextStatus);
      if (nextStatus === "connected") {
        clearReconnectTimer();
        setError(null);
      } else if (nextStatus === "disconnected" && !intentionalDisconnectRef.current) {
        scheduleReconnect();
      }
    });
    return () => {
      unsubscribe();
      clearReconnectTimer();
    };
  }, [client, clearReconnectTimer, scheduleReconnect]);

  useEffect(() => {
    return () => {
      client.disconnect();
    };
  }, [client]);

  useEffect(() => {
    if (didAutoConnect.current) return;
    if (!configLoaded) return;
    if (!gatewayUrl.trim()) return;
    didAutoConnect.current = true;
    void connect();
  }, [connect, configLoaded, gatewayUrl]);

  const disconnect = useCallback(() => {
    intentionalDisconnectRef.current = true;
    clearReconnectTimer();
    setError(null);
    client.disconnect();
  }, [client, clearReconnectTimer]);

  const clearError = useCallback(() => {
    setError(null);
  }, []);

  useEffect(() => {
    return () => {
      clearReconnectTimer();
    };
  }, [clearReconnectTimer]);

  return {
    client,
    status,
    reconnecting,
    gatewayUrl,
    token,
    error,
    connect,
    disconnect,
    setGatewayUrl,
    setToken,
    clearError,
  };
};
