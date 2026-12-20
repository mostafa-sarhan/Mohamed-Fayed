/** Shape every error response from the server uses. */
export type ApiErrorBody = {
  error: {
    code: string;
    message: string;
    issues?: { path: string; message: string }[];
  };
};

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly issues?: { path: string; message: string }[],
  ) {
    super(message);
    this.name = "ApiError";
  }
}

// Empty in development: Vite proxies /api to the server, so cookies stay first-party.
const BASE_URL = ((import.meta.env["VITE_API_BASE_URL"] as string | undefined) ?? "").replace(
  /\/$/,
  "",
);

function isApiErrorBody(value: unknown): value is ApiErrorBody {
  if (typeof value !== "object" || value === null || !("error" in value)) return false;
  const { error } = value;
  return (
    typeof error === "object" &&
    error !== null &&
    typeof (error as { code?: unknown }).code === "string" &&
    typeof (error as { message?: unknown }).message === "string"
  );
}

/**
 * The one way the client talks to the API. Always sends credentials, always
 * throws ApiError on a non-2xx answer.
 */
export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const hasBody = init.body !== undefined;
  let response: Response;

  try {
    response = await fetch(`${BASE_URL}/api${path}`, {
      ...init,
      credentials: "include",
      headers: {
        Accept: "application/json",
        ...(hasBody ? { "Content-Type": "application/json" } : {}),
        ...init.headers,
      },
    });
  } catch {
    throw new ApiError(0, "NETWORK_ERROR", "Could not reach the server. Check your connection.");
  }

  if (response.status === 204) return undefined as T;

  const payload: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    if (isApiErrorBody(payload)) {
      const { code, message, issues } = payload.error;
      throw new ApiError(response.status, code, message, issues);
    }
    throw new ApiError(response.status, "UNEXPECTED_ERROR", `Request failed (${response.status}).`);
  }

  return payload as T;
}

export const apiGet = <T>(path: string): Promise<T> => api<T>(path, { method: "GET" });
