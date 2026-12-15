import { describe, expect, it, vi } from "vitest";

import { createRequestOptions, parseApiError } from "../lib/api/client";
import { loginAdmin, requireAdminSession } from "../lib/auth/session";

describe("Admin API client & session", () => {
  it("always includes credentials: include in request options", () => {
    const opts = createRequestOptions({ method: "POST", body: JSON.stringify({ a: 1 }) });
    expect(opts.credentials).toBe("include");
    expect(opts.headers).toMatchObject({
      "Content-Type": "application/json",
      Accept: "application/json",
    });
  });

  it("parses API error responses with code and reason", async () => {
    const err = await parseApiError({
      error: { code: "CONFLICT", reason: "BUDGET_NOT_CONFIGURED", message: "Budget is not set" },
    });
    expect(err).toMatchObject({
      code: "CONFLICT",
      reason: "BUDGET_NOT_CONFIGURED",
      message: "활동 단가 또는 예산이 설정되지 않았습니다. 설정 페이지에서 먼저 설정해 주세요.",
    });
  });

  it("uses the error code even if the diagnostic suggests another action, and never displays unknown diagnostics", async () => {
    const conflict = await parseApiError({
      error: { code: "CONFLICT", message: "Activity unit price not configured" },
    }, 409);
    const unknown = await parseApiError({
      error: { code: "UNKNOWN", reason: "NEW_REASON", message: "private diagnostic" },
    }, 422);
    expect.soft(conflict.message).not.toContain("단가");
    expect(unknown.message).not.toContain("private diagnostic");
    expect(unknown.message).toMatch(/[가-힣]/);
  });

  it("rejects non-admin sessions with 403 error", async () => {
    const mockFetcher = vi.fn().mockResolvedValue(Response.json({
      user: { id: "u-1", email: "user@example.com", name: "일반유저", role: "REQUESTER" },
    }));

    await expect(requireAdminSession(mockFetcher)).rejects.toMatchObject({
      status: 403,
      message: expect.stringContaining("관리자"),
    });
  });

  it("does not pass a raw network diagnostic to the login screen", async () => {
    const fetcher = vi.fn().mockRejectedValue(new TypeError("private network diagnostic"));
    await expect(loginAdmin("admin@example.com", "test", fetcher)).rejects.toMatchObject({
      code: "NETWORK_ERROR", message: expect.stringContaining("연결"),
    });
  });

  it("distinguishes a slow login from a lost connection without exposing the timeout diagnostic", async () => {
    const fetcher = vi.fn().mockRejectedValue(new DOMException("private timeout diagnostic", "TimeoutError"));
    await expect(loginAdmin("admin@example.com", "test", fetcher)).rejects.toMatchObject({
      code: "TIMEOUT", message: expect.stringContaining("다시 시도"),
    });
  });

  it("explains why an outstanding payout blocks a reversal", async () => {
    const error = await parseApiError({
      error: { code: "CONFLICT", reason: "SETTLEMENT_REVERSAL_WOULD_NEGATE_BALANCE" },
    }, 409);
    expect(error.message).toContain("출금");
  });

  it("accepts admin session", async () => {
    const mockFetcher = vi.fn().mockResolvedValue(Response.json({
      user: { id: "a-1", email: "admin@example.com", name: "관리자", role: "ADMIN" },
    }));

    const session = await requireAdminSession(mockFetcher);
    expect(session.user.role).toBe("ADMIN");
  });

  it("logs in and verifies admin role", async () => {
    const mockFetcher = vi.fn().mockResolvedValue(Response.json({
      user: { id: "a-1", email: "admin@example.com", name: "관리자", role: "ADMIN" },
    }));

    const user = await loginAdmin("admin@example.com", "password", mockFetcher);
    expect(user.role).toBe("ADMIN");
  });
});
