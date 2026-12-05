const TOKEN_KEY = "growasist_api_token";

export function getStoredToken(): string {
  return sessionStorage.getItem(TOKEN_KEY) || "";
}

export function setStoredToken(token: string): void {
  sessionStorage.setItem(TOKEN_KEY, token);
}

export function clearStoredToken(): void {
  sessionStorage.removeItem(TOKEN_KEY);
}

export async function apiGet<T>(path: string, token: string): Promise<T> {
  const res = await fetch(path, {
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }
  return (await res.json()) as T;
}

export async function apiPost<T>(path: string, body: unknown, token: string): Promise<T> {
  const res = await fetch(path, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.message || data.error || `HTTP ${res.status}`);
  }
  return data as T;
}

export interface ShellyWatchStatus {
  active: boolean;
  host?: string;
  broker?: string;
  state: "waiting" | "connected" | "timeout" | "idle" | string;
  message?: string;
}

export async function startShellyWatch(
  token: string,
  payload: { host: string; name?: string }
): Promise<{ ok: boolean; result: ShellyWatchStatus }> {
  return apiPost("/api/v1/connections/shelly-watch", payload, token);
}

export async function getShellyWatchStatus(token: string): Promise<ShellyWatchStatus> {
  return apiGet("/api/v1/connections/shelly-watch", token);
}
