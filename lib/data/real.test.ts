import { describe, expect, it, vi, beforeEach } from "vitest";

import * as client from "../api/client";
import { lastNMonths } from "../utils";
import { realDataSource } from "./real";

describe("realDataSource adapter", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("counts later queue pages and keeps the review estimate separate from calculated settlements", async () => {
    vi.spyOn(client, "apiFetch").mockImplementation(async (url: string) => {
      const second = new URL(url, "http://localhost").searchParams.has("cursor");
      const firstPage = { nextCursor: "next", hasMore: true };

      if (url.includes("/admin/dashboard/budget")) {
        return {
          month: "2026-08",
          pendingReviewCount: 1,
          activityUnitPrice: 10000,
          estimatedMonthlyActivityCost: 10000,
          overall: {
            totalBudget: 20000000,
            paidWithdrawalAmount: 5000000,
            approvedUnpaidSettlementAmount: 1000000,
            pendingSettlementAmount: 300000,
            usageRate: 0.3,
            remainingBudget: 14000000,
            averageActivityPayment: 10000,
            estimatedRemainingActivityCount: 1400,
          },
          monthly: {
            month: "2026-08",
            monthlyBudget: 3000000,
            approvedSettlementAmount: 1000000,
            pendingSettlementAmount: 200000,
            remainingBudget: 2000000,
            usageRate: 0.4,
          },
        };
      }

      if (url.includes("/admin/dashboard/helpers")) {
        return {
          month: "2026-08",
          activeHelperCount: 5,
          helperPayments: [
            {
              id: "h-1",
              name: "김도움",
              status: "ACTIVE",
              monthlyActivityCount: 10,
              lifetimeActivityCount: 20,
              approvedSettlementAmount: 100000,
              paidWithdrawalAmount: 50000,
              withdrawableBalance: 50000,
            },
          ],
          regions: [
            {
              region: "청도읍",
              recipientCount: 12,
              activeHelperCount: 4,
              assignedHelperCount: 4,
              monthlyActivityCount: 20,
              isUnderstaffed: false,
            },
          ],
        };
      }
      if (url.includes("/admin/dashboard/recipients")) {
        return {
          month: "2026-08",
          recipientCounts: {
            total: 20,
            elderly: 15,
            child: 5,
          },
          monthlyActivity: {
            total: 25,
            submitted: 25,
            approved: 20,
          },
          activityTrend: [{ month: "2026-08", submittedCount: 25, approvedCount: 20 }],
          regions: [],
        };
      }

      if (url.includes("/admin/activity-logs")) {
        return {
          items: [
            {
              id: "l-1",
              createdAt: "2026-08-20T10:00:00Z",
              status: "PENDING_REVIEW",
            },
          ],
        };
      }
      if (url.includes("/admin/requests")) {
        if (second) return { items: [{ id: "r-2", status: "REQUESTED", createdAt: "2020-01-03T00:00:00Z" }] };
        return {
          pageInfo: firstPage,
          items: [
            {
              id: "r-1",
              status: "REQUESTED",
              createdAt: new Date().toISOString(),
            },
          ],
        };
      }
      if (url.includes("/admin/helpers")) {
        if (second) return { items: [{ id: "h-3", status: "EDUCATED" }] };
        return {
          pageInfo: firstPage,
          items: [
            { id: "h-1", status: "APPLIED" },
            { id: "h-2", status: "EDUCATED" },
          ],
        };
      }
      if (url.includes("/admin/recipients")) {
        if (second) return { items: [{ id: "rec-2", region: "화양읍" }] };
        return {
          pageInfo: firstPage,
          items: [
            { id: "rec-1", region: "화양읍" },
          ],
        };
      }
      if (url.includes("/admin/withdrawals")) {
        if (second) return { items: [{ id: "w-2", status: "REQUESTED", requestedAt: "2026-08-21T10:00:00Z" }] };
        return {
          pageInfo: firstPage,
          items: [
            { id: "w-1", status: "REQUESTED", requestedAt: "2026-08-28T10:00:00Z" },
          ],
        };
      }
      return {};
    });

    const data = await realDataSource.getDashboard("2026-08");

    expect(data.budget.totalBudget).toBe(20000000);
    expect(data.activeManagerCount).toBe(5);
    expect(data.recipientCount).toBe(20);
    expect(data.monthlyLogTotal).toBe(20);
    expect(data.actions.pendingLogCount).toBe(1);
    expect.soft(data.budget.pendingEstimate).toBe(10000);
    expect.soft(data.monthlyBudget.estimated).toBe(200000);
    expect.soft(data.monthlyBudget.calculating).toBe(200000);
    expect.soft(data.actions.staleRequestCount).toBe(1);
    expect.soft(data.actions.requestedPayoutCount).toBe(2);
    expect(data.actions.appliedManagerCount).toBe(1);
    expect.soft(data.actions.educatedManagerCount).toBe(2);
    expect.soft(data.actions.unassignedRecipientCount).toBe(2);
    expect(data.actions.unassignedByRegion).toEqual([{ region: "화양읍", count: 2 }]);
  });

  it("distinguishes unconfigured rates and budgets from real zero amounts", async () => {
    vi.spyOn(client, "apiFetch").mockImplementation(async (url: string) => {
      if (url.includes("/admin/dashboard/budget")) return {
        activityUnitPrice: null, estimatedMonthlyActivityCost: null,
        overall: {
          totalBudget: null, remainingBudget: null, usageRate: null,
          paidWithdrawalAmount: 0, approvedUnpaidSettlementAmount: 0, estimatedRemainingActivityCount: null,
        },
        monthly: { monthlyBudget: 0, remainingBudget: 0, pendingSettlementAmount: 0, approvedSettlementAmount: 0 },
      };
      if (url.includes("/admin/dashboard/recipients")) return { monthlyActivity: { approved: 2 } };
      if (url.includes("/admin/dashboard/helpers")) return { activeHelperCount: 0 };
      return { items: [], pageInfo: { nextCursor: null, hasMore: false } };
    });
    const data = await realDataSource.getDashboard("2026-01");
    expect(data).toMatchObject({
      budget: { totalBudget: null, paidTotal: 0, approvedUnpaid: 0, remaining: null, pendingEstimate: null, usageRate: null },
      monthlyBudget: { assigned: 0, remaining: 0, estimated: null },
      actions: { needsBudgetSetup: true },
    });
  });

  it("uses the same Seoul month for the default settlement month and payout date", async () => {
    const instant = "2026-12-31T15:05:00Z";
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date(instant));
      expect.soft(lastNMonths(2)).toEqual(["2026-12", "2027-01"]);
    } finally {
      vi.useRealTimers();
    }
    vi.spyOn(client, "apiFetch").mockResolvedValue({
      items: [{ id: "pay", requestedAt: instant, helper: { id: "m" } }],
      pageInfo: { nextCursor: null, hasMore: false },
    });
    const [row] = await realDataSource.listPayouts();
    expect(row.createdAt.slice(0, 10)).toBe("2027-01-01");
  });

  it("includes all managers in the filtered settlement and payout tables", async () => {
    vi.spyOn(client, "apiFetch").mockImplementation(async (url: string) => {
      const { pathname, searchParams } = new URL(url, "http://localhost");
      const settlement = pathname === "/admin/settlements";
      expect(searchParams.get(settlement ? "month" : "status")).toBe(settlement ? "2026-01" : "REQUESTED");
      const second = searchParams.get("cursor") === "next";
      const helper = { id: second ? "b" : "a", name: "매니저" };
      return {
        items: [{
          id: helper.id, helper, month: "2026-01", amount: 10000, status: settlement ? "PENDING" : "REQUESTED",
          createdAt: "2026-01-01T01:00:00Z",
        }],
        pageInfo: { nextCursor: second ? null : "next", hasMore: !second },
      };
    });
    const settlements = await realDataSource.listSettlements("2026-01");
    const payouts = await realDataSource.listPayouts("REQUESTED");
    expect.soft(settlements.map(row => row.managerId)).toEqual(["a", "b"]);
    expect(payouts.map(row => row.managerId)).toEqual(["a", "b"]);
  });

  it("keeps cancelled and paid settlements distinct from rows that staff can reverse", async () => {
    vi.spyOn(client, "apiFetch").mockResolvedValue({
      items: ["PENDING", "APPROVED", "CANCELLED", "PAID"].map(status => ({
        id: status, status, month: "2026-01", helper: { id: status, name: "매니저" },
      })),
      pageInfo: { nextCursor: null, hasMore: false },
    });
    const rows = await realDataSource.listSettlements("2026-01");
    expect(rows.map(row => row.status)).toEqual(["CALCULATED", "APPROVED", "CANCELLED", "PAID"]);
  });

  it("maps listRecipients correctly", async () => {
    vi.spyOn(client, "apiFetch").mockResolvedValue({
      items: [
        {
          id: "rec-1",
          name: "김햇님",
          type: "CHILD",
          age: 11,
          region: "청도읍",
          address: "경상북도 청도군 청도읍",
          account: { isLinked: true, userId: "c-1" },
          phone: "010-1234-5678",
          careNeeds: "등하교 동행",
          assignedHelper: {
            id: "h-1",
            name: "이도움",
            status: "ACTIVE",
          },
          isArchived: false,
          createdAt: "2026-08-01T00:00:00Z",
          updatedAt: "2026-08-01T00:00:00Z",
        },
      ],
      pageInfo: { nextCursor: null, hasMore: false },
    });

    const list = await realDataSource.listRecipients({});
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({
      id: "rec-1",
      name: "김햇님",
      type: "CHILD",
      age: 11,
      region: "청도읍",
      addressDetail: "경상북도 청도군 청도읍",
      managerId: "h-1",
      contactId: "c-1",
      manager: {
        id: "h-1",
        name: "이도움",
        status: "ACTIVE",
      },
    });
  });

  it("records a phone booking in Seoul time and retries without sending staff or family IDs", async () => {
    const send = vi.spyOn(client, "apiFetch").mockResolvedValue({ id: "request-1", helper: null });
    expect(realDataSource.phone).toBeDefined();
    const result = await realDataSource.phone!.record("child", {
      careType: "PICKUP", localTime: "2027-01-01T07:30", exactTimeRequired: true, notes: " 정문 ",
    }, "retry-key");
    expect(result).toEqual({ id: "request-1", helper: null });
    expect(send).toHaveBeenCalledWith("/admin/recipients/child/requests", {
      method: "POST", headers: { "Idempotency-Key": "retry-key" },
      body: JSON.stringify({
        careType: "PICKUP", requestedFor: "2026-12-31T22:30:00.000Z", exactTimeRequired: true, notes: "정문",
      }),
    });
  });

  it("finds only phone bookings across callback pages and confirms only the proposed time", async () => {
    const proposedFor = "2027-01-10T00:30:00.000Z";
    const send = vi.spyOn(client, "apiFetch").mockResolvedValueOnce({
      items: [
        { id: "waiting", createdBy: "ADMIN", careType: "OTHER", proposedFor: null },
        { id: "app", createdBy: "REQUESTER", careType: "OTHER", proposedFor },
      ],
      pageInfo: { hasMore: true, nextCursor: "page2" },
    }).mockResolvedValue({
      items: [
        { id: "v", createdBy: "ADMIN", careType: "PICKUP", proposedFor },
        { id: "legacy", createdBy: null, careType: "OTHER", proposedFor: null },
      ],
      pageInfo: { hasMore: false, nextCursor: null },
    });
    const bookings = await realDataSource.phone!.pending("child");
    expect.soft(bookings.map(b => b.id)).toEqual(["waiting", "v"]);
    const query = new URL(send.mock.calls[1][0], "http://localhost").searchParams;
    expect(query.get("recipientId")).toBe("child");
    expect(query.get("status")?.split(",").sort()).toEqual(["PROPOSED", "REQUESTED"]);
    expect(query.get("cursor")).toBe("page2");
    await realDataSource.phone!.confirm("v", proposedFor);
    expect(send).toHaveBeenLastCalledWith("/admin/requests/v/confirm-time", {
      method: "POST", body: JSON.stringify({ proposedFor, confirmedByPhone: true }),
    });
    await realDataSource.phone!.cancel(bookings[0].id);
    expect(send).toHaveBeenLastCalledWith("/admin/requests/waiting/cancel", {
      method: "POST", body: JSON.stringify({ confirmedByPhone: true }),
    });
  });

  it("records in-person verification without sending a guessed account id", async () => {
    const send = vi.spyOn(client, "apiFetch").mockResolvedValue({});
    await realDataSource.phone!.link("child", "003456789");
    expect(send).toHaveBeenCalledWith("/admin/recipients/child/link-requester", {
      method: "POST", body: JSON.stringify({ code: "003456789", verifiedInPerson: true }),
    });
  });

  it("swaps only the manager the user saw without first removing the existing assignment", async () => {
    const send = vi.spyOn(client, "apiFetch").mockRejectedValue(new Error("assignment changed"));
    await expect(realDataSource.updateRecipient("child", { managerId: "next" }, "previous")).rejects.toThrow("assignment changed");
    expect(send.mock.calls.map(([url]) => url)).toEqual(["/admin/recipients/child/assign-helper"]);
    expect(JSON.parse(String(send.mock.calls[0][1]?.body))).toEqual({ previousHelperId: "previous", helperId: "next" });
  });

  it("round-trips a phone pickup on the Seoul calendar, including midnight", async () => {
    vi.spyOn(client, "apiFetch").mockResolvedValue({
      items: [{ id: "v", careType: "PICKUP", requestedFor: "2026-12-31T15:05:00.000Z" }],
    });
    const [row] = await realDataSource.listRequests({});
    expect(row.desiredAt).toBe("2027-01-01T00:05:00.000+09:00");
  });

  it("preserves the submitted report and local times across review pages without turning a draft into pending work", async () => {
    const log = {
      id: "entry", requestId: "visit", helper: { id: "manager", name: "김도움" },
      recipient: { id: "recipient", name: "시범아동", type: "CHILD", region: "금천면" },
      activityType: "EMERGENCY", activityDate: "2026-01-01T00:00:00.000Z",
      startTime: "2025-12-31T15:05:00.000Z", endTime: "2025-12-31T15:35:00.000Z",
      participantCount: 2, locationText: "정문", notes: "비공개", content: "안전 귀가", isManual: true,
      status: "REJECTED", reviewNote: "다시 확인해 주세요.", createdAt: "2026-01-01T02:11:00.000Z",
    };
    vi.spyOn(client, "apiFetch").mockResolvedValueOnce({
      items: [log, { ...log, id: "unfinished", status: "DRAFT" }],
      pageInfo: { hasMore: true, nextCursor: "entry" },
    }).mockResolvedValueOnce({
      items: [{ ...log, id: "second", activityType: "PICKUP", status: "PENDING_REVIEW", reviewNote: null }],
      pageInfo: { hasMore: false, nextCursor: null },
    });
    const rows = await realDataSource.listLogs({});
    expect(rows).toMatchObject([{
      id: "entry", managerId: "manager", recipientId: "recipient", recipientType: "CHILD", region: "금천면",
      status: "REJECTED", rejectReason: "다시 확인해 주세요.", participantCount: 2, note: "비공개",
      place: "정문", activityType: "URGENT", isManual: true, activityDate: "2026-01-01",
      startedAt: "2026-01-01T00:05:00.000+09:00", endedAt: "2026-01-01T00:35:00.000+09:00",
    }, { id: "second", status: "PENDING", activityType: "PICKUP" }]);
  });

  it("keeps the requested manager filter when paging through the recipients for phone intake", async () => {
    const send = vi.spyOn(client, "apiFetch").mockResolvedValueOnce({
      items: [{ id: "first" }], pageInfo: { hasMore: true, nextCursor: "first" },
    }).mockResolvedValueOnce({
      items: [{ id: "last" }], pageInfo: { hasMore: false, nextCursor: null },
    });
    const recipients = await realDataSource.listRecipients({ managerId: "manager" });
    expect(recipients.map(r => r.id)).toEqual(["first", "last"]);
    expect(send.mock.calls[1][0]).toContain("helperId=manager");
    expect(send.mock.calls[1][0]).toContain("cursor=first");
  });

  it("sends null for optional addresses and honours a deliberate unassignment", async () => {
    const send = vi.spyOn(client, "apiFetch").mockResolvedValue({ assignedHelper: { id: "helper" } });
    await realDataSource.updateRecipient("child", { addressDetail: "", managerId: undefined }, "original");
    expect(send.mock.calls[0][1]?.body).toBe('{"address":null}');
    expect(send).toHaveBeenCalledWith("/admin/recipients/child/unassign-helper", {
      method: "POST", body: JSON.stringify({ previousHelperId: "original" }),
    });
  });

  it("calls assign-helper when creating recipient with managerId", async () => {
    const postSpy = vi.spyOn(client, "apiFetch").mockImplementation(async (url: string) => {
      if (url === "/admin/recipients") {
        return { id: "new-rec-id" };
      }
      if (url.includes("/assign-helper")) {
        return {};
      }
      return {};
    });

    const id = await realDataSource.createRecipient({
      name: "새대상자",
      type: "ELDERLY",
      region: "화양읍",
      addressDetail: "화양읍 1번지",
      managerId: "h-123",
    });

    expect(id).toBe("new-rec-id");
    expect(postSpy).toHaveBeenCalledWith("/admin/recipients", expect.anything());
    expect(postSpy).toHaveBeenCalledWith("/admin/recipients/new-rec-id/assign-helper", expect.anything());
  });

  it("maps listManagers correctly", async () => {
    vi.spyOn(client, "apiFetch").mockResolvedValue({
      items: [
        {
          id: "h-1",
          name: "김도움",
          email: "helper@example.com",
          phone: "010-1234-5678",
          status: "ACTIVE",
          residenceRegion: "청도읍",
          serviceRegions: ["청도읍"],
          hasVehicle: true,
          assignedRecipientCount: 2,
          monthlyActivityCount: 3,
          lifetimeActivityCount: 10,
          approvedSettlementAmount: 100000,
          paidWithdrawalAmount: 50000,
          withdrawableBalance: 50000,
          approvedAt: "2026-08-01T00:00:00Z",
        },
      ],
      pageInfo: { nextCursor: null, hasMore: false },
    });

    const list = await realDataSource.listManagers({});
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({
      id: "h-1",
      name: "김도움",
      homeRegion: "청도읍",
      recipientCount: 2,
      monthlyLogCount: 3,
      totalLogCount: 10,
      approvedTotal: 100000,
      paidTotal: 50000,
      balance: 50000,
    });
  });
});
