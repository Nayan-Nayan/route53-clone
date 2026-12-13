export const API = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

export const getToken = () =>
  typeof window === "undefined" ? null : localStorage.getItem("r53_token");
export const setToken = (t: string) => localStorage.setItem("r53_token", t);
export const clearToken = () => localStorage.removeItem("r53_token");

export async function api<T = any>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getToken();
  const res = await fetch(API + path, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init.headers || {}),
    },
  });
  if (res.status === 401 && !path.startsWith("/api/auth/login")) {
    clearToken();
    window.location.href = "/login";
    throw new Error("Session expired");
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error(typeof data?.detail === "string" ? data.detail : "Invalid input");
  }
  return data as T;
}
