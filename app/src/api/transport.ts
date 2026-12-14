/**
 * Taşıma katmanı. UI her zaman `client.ts` üzerinden konuşur; client da bir Transport kullanır.
 *  - httpTransport: gerçek backend (fetch)
 *  - mockTransport: aynı HTTP semantiğini (durum kodu, hata gövdesi, başlıklar) tarayıcı içinde taklit eder
 * Böylece backend hazır olduğunda yalnızca VITE_API_MODE=http yapmak yeterlidir.
 */
import type { ApiErrorBody } from "./types";

export type HttpMethod = "GET" | "POST" | "PUT" | "DELETE";

export interface TransportRequest {
  method: HttpMethod;
  path: string; // "/route/optimize" (taban URL /api hariç)
  body?: unknown;
  headers: Record<string, string>;
}

export interface TransportResponse {
  status: number;
  body: unknown; // 204 için null
}

export interface Transport {
  name: "http" | "mock";
  request(req: TransportRequest): Promise<TransportResponse>;
}

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details: Record<string, unknown> = {},
  ) {
    super(message);
    this.name = "ApiError";
  }

  static fromBody(status: number, body: unknown): ApiError {
    const e = (body as ApiErrorBody | null)?.error;
    if (e && typeof e.code === "string") return new ApiError(status, e.code, e.message, e.details ?? {});
    return new ApiError(status, "UNKNOWN", `HTTP ${status}`);
  }
}

/** Ağa ulaşılamadığında (offline) atılan hata. */
export class NetworkError extends Error {
  constructor(message = "Ağ bağlantısı yok") {
    super(message);
    this.name = "NetworkError";
  }
}

export function createHttpTransport(baseUrl: string): Transport {
  const base = baseUrl.replace(/\/$/, "");
  return {
    name: "http",
    async request({ method, path, body, headers }) {
      let res: Response;
      try {
        res = await fetch(`${base}${path}`, {
          method,
          headers: { "Content-Type": "application/json; charset=utf-8", ...headers },
          body: body === undefined ? undefined : JSON.stringify(body),
        });
      } catch {
        throw new NetworkError();
      }
      const text = res.status === 204 ? "" : await res.text();
      let parsed: unknown = null;
      if (text) {
        try {
          parsed = JSON.parse(text);
        } catch {
          parsed = { error: { code: "BAD_RESPONSE", message: text.slice(0, 200), details: {} } };
        }
      }
      return { status: res.status, body: parsed };
    },
  };
}
