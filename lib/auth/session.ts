import { ApiError, createRequestOptions, getApiBaseUrl, parseApiError } from "../api/client";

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

export async function requireAdminSession(
  fetcher: typeof fetch = fetch,
): Promise<SessionResponse> {
  const url = `${getApiBaseUrl()}/auth/me`;
  console.log("[Auth] Checking admin session at:", url);
  try {
    const res = await fetcher(url, createRequestOptions({ method: "GET", timeoutMs: 15000 }));

    let data: unknown = null;
    try {
      data = await res.json();
    } catch {
      // Ignore JSON parse error
    }

    if (!res.ok) {
      console.warn("[Auth] requireAdminSession non-ok status:", res.status, data);
      throw await parseApiError(data, res.status);
    }

    const sessionData = data as SessionResponse | null;
    if (!sessionData?.user || sessionData.user.role !== "ADMIN") {
      console.warn("[Auth] requireAdminSession user not ADMIN:", sessionData?.user?.role);
      throw new ApiError(
        403,
        "FORBIDDEN",
        "관리자 권한이 필요합니다. 관리자 계정으로 로그인해 주세요.",
      );
    }

    console.log("[Auth] Admin session verified for:", sessionData.user.email);
    return sessionData;
  } catch (err) {
    console.warn("[Auth] requireAdminSession error:", err);
    throw err;
  }
}

export async function loginAdmin(
  email: string,
  password: string,
  fetcher: typeof fetch = fetch,
): Promise<AdminUser> {
  const url = `${getApiBaseUrl()}/auth/login`;
  console.log("[Auth] Logging in admin at:", url, "for email:", email);
  try {
    const res = await fetcher(
      url,
      createRequestOptions({
        method: "POST",
        body: JSON.stringify({ email, password }),
        timeoutMs: 45000,
      }),
    );

    let data: unknown = null;
    try {
      data = await res.json();
    } catch {
      // Ignore JSON parse error
    }

    if (!res.ok) {
      console.error("[Auth] loginAdmin response not ok:", res.status, data);
      throw await parseApiError(data, res.status);
    }

    const sessionData = data as SessionResponse | null;
    if (!sessionData?.user || sessionData.user.role !== "ADMIN") {
      console.warn("[Auth] loginAdmin user is not ADMIN:", sessionData?.user?.role);
      // Immediately log out if non-admin
      try {
        await fetcher(`${getApiBaseUrl()}/auth/logout`, createRequestOptions({ method: "POST" }));
      } catch {
        // Ignore logout error
      }
      throw new ApiError(
        403,
        "FORBIDDEN",
        "관리자 권한이 필요합니다. 관리자 계정으로 로그인해 주세요.",
      );
    }

    console.log("[Auth] Login successful for:", sessionData.user.email);
    return sessionData.user;
  } catch (err) {
    console.error("[Auth] loginAdmin caught error:", err);
    throw err;
  }
}

export async function logoutAdmin(fetcher: typeof fetch = fetch): Promise<void> {
  const url = `${getApiBaseUrl()}/auth/logout`;
  await fetcher(url, createRequestOptions({ method: "POST" }));
}

