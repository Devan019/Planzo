export type HealthStatus = "ok" | "degraded";

export type DatabaseConnectionState =
  | "disconnected"
  | "connected"
  | "connecting"
  | "disconnecting";

export interface DatabaseHealth {
  status: DatabaseConnectionState;
  readyState: number;
  latencyMs?: number;
  error?: string;
}

export interface HealthCheckResponse {
  status: HealthStatus;
  service: string;
  timestamp: string;
  uptimeSeconds: number;
  checks: {
    app: "up";
    database: DatabaseHealth;
  };
}
