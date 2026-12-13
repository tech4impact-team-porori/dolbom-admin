import { ApiError, apiFetch } from "../api/client";

export interface AdminUser {
  id: string;
  email: string;
  name: string;
  role: "ADMIN" | "HELPER" | "REQUESTER";
}

export interface SessionResponse {
  user: AdminUser;
  helper?: { status: string };
}

function checkAdmin(session: SessionResponse) {
  if (session?.user?.role !== "ADMIN") {
    throw new ApiError(403, "FORBIDDEN", "관리자 권한이 필요합니다. 관리자 계정으로 로그인해 주세요.");
  }
  return session;
}

export async function requireAdminSession(fetcher: typeof fetch = fetch): Promise<SessionResponse> {
  return checkAdmin(await apiFetch<SessionResponse>("/auth/me", { method: "GET", timeoutMs: 15000 }, fetcher));
}

export async function loginAdmin(
  email: string,
  password: string,
  fetcher: typeof fetch = fetch,
): Promise<AdminUser> {
  const session = await apiFetch<SessionResponse>("/auth/login", {
    method: "POST", body: JSON.stringify({ email, password }), timeoutMs: 45000,
  }, fetcher);
  if (session?.user?.role !== "ADMIN") {
    await logoutAdmin(fetcher).catch(() => undefined);
  }
  return checkAdmin(session).user;
}

export async function logoutAdmin(fetcher: typeof fetch = fetch): Promise<void> {
  await apiFetch("/auth/logout", { method: "POST" }, fetcher);
}
