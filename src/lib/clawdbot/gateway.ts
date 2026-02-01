import fs from "node:fs";
import { resolveClawdbotEnvPath } from "./paths";

type GatewayConfig = {
  gatewayUrl: string;
  token: string;
};

export const resolveGatewayConfig = (config: Record<string, unknown>): GatewayConfig => {
  const gateway = (config.gateway ?? {}) as Record<string, unknown>;
  const port = typeof gateway.port === "number" ? gateway.port : 18789;
  const host =
    typeof gateway.host === "string" && gateway.host.trim()
      ? gateway.host.trim()
      : "localhost";
  const auth = (gateway.auth ?? {}) as Record<string, unknown>;
  let token = typeof auth.token === "string" ? auth.token : "";

  if (!token) {
    try {
      const envContent = fs.readFileSync(resolveClawdbotEnvPath(), "utf8");
      const match = envContent.match(/^OPENCLAW_GATEWAY_TOKEN=(.+)$/m);
      if (match) token = match[1].trim();
    } catch {
      // env file not available – proceed without token
    }
  }

  return { gatewayUrl: `ws://${host}:${port}`, token };
};
