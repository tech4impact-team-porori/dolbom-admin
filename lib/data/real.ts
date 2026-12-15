import { apiFetch } from "../api/client";
import { calcSettlementAmount, STALE_HOURS } from "../calc";
import type {
  ActivityLogCard,
  CareRequestRow,
  ScheduleChangeRow,
  DashboardData,
  LogFilter,
  Manager,
  ManagerFilter,
  ManagerWithStats,
  ManagerStatus,
  PaymentSummary,
  PayoutRow,
  Recipient,
  RecipientFilter,
  RecipientWithManager,
  Region,
  RegionStat,
  RequestFilter,
  SettlementRow,
  Settings,
  YearMonth,
} from "../types";
import {
  ACTIVITY_TYPE, API_ACTIVITY_TYPE, API_LOG_STATUS, API_SETTLEMENT_STATUS,
  LOG_STATUS, MANAGER_STATUS, PAYOUT_STATUS, REQUEST_STATUS, SETTLEMENT_STATUS,
  type ApiActivityType, type ApiLogStatus, type ApiSettlementStatus, type PayoutStatus, type RequestType,
} from "../status";
import type { ProductDataSource } from "./index";
import { allPages } from "./pages";
import { phoneIntake } from "./phone";


interface ApiBudgetDashboard {
  month: string;
  pendingReviewCount: number;
  activityUnitPrice: number | null;
  estimatedMonthlyActivityCost: number | null;
  overall: {
    totalBudget: number | null;
    paidWithdrawalAmount: number;
    approvedUnpaidSettlementAmount: number;
    pendingSettlementAmount: number;
    usageRate: number | null;
    remainingBudget: number | null;
    averageActivityPayment: number | null;
    estimatedRemainingActivityCount: number | null;
  };
  monthly: {
    monthlyBudget: number | null;
    approvedSettlementAmount: number;
    pendingSettlementAmount: number;
    remainingBudget: number | null;
    usageRate: number | null;
  };
}


interface ApiHelpersDashboard {

  month: string;
  activeHelperCount: number;
  helperPayments: ApiHelperItem[];
  regions: {
    region: string;
    activeHelperCount: number;
    assignedHelperCount: number;
    recipientCount: number;
    monthlyActivityCount: number;
    isUnderstaffed: boolean;
  }[];
}

interface ApiRecipientsDashboard {
  month: string;
  recipientCounts: {
    total: number;
    elderly: number;
    child: number;
  };
  monthlyActivity: {
    total: number;
    submitted: number;
    approved: number;
  };
  activityTrend: {
    month: string;
    submittedCount: number;
    approvedCount: number;
  }[];
  regions: {
    region: string;
    recipientCount: number;
    monthlyActivityCount: number;
    activeHelperCount: number;
    isUnderstaffed: boolean;
  }[];
}


interface ApiActivityLogItem {
  id: string;
  requestId: string;
  helper: { id: string; name: string };
  recipient: { id: string; name: string; type: ActivityLogCard["recipientType"]; region: Region };
  activityDate: string;
  startTime: string;
  endTime: string;
  activityType: ApiActivityType;
  locationText: string | null;
  participantCount: number | null;
  content: string;
  notes: string | null;
  gpsStart?: { lat: number; lng: number; at: string } | null;
  gpsEnd?: { lat: number; lng: number; at: string } | null;
  gpsDistanceMeters?: number | null;
  isManual: boolean;
  status: ApiLogStatus;
  reviewNote: string | null;
  submittedAt: string | null;
  reviewedAt?: string | null;
  photos?: { id: string; url: string }[];
  createdAt: string;
}

interface ApiRequestItem {
  id: string;
  careType: RequestType;
  requestedFor: string;
  exactTimeRequired: boolean;
  status: "REQUESTED" | "PROPOSED" | "CONFIRMED" | "COMPLETED" | "CANCELLED";
  recipient: { id: string; name: string; region: string };
  helper?: { id: string; name: string } | null;
  createdAt: string;
}

interface ApiHelperItem {
  id: string;
  name: string;
  phone: string;
  email?: string | null;
  status: "APPLIED" | "EDUCATED" | "ACTIVE" | "INACTIVE";
  residenceRegion: string;
  serviceRegions: string[];
  hasVehicle: boolean;
  assignedRecipientCount: number;
  monthlyActivityCount: number;
  lifetimeActivityCount: number;
  approvedSettlementAmount: number;
  paidWithdrawalAmount: number;
  withdrawableBalance: number;
  educationCompletedAt?: string | null;
  approvedAt?: string | null;
  createdAt?: string;
}

interface ApiRecipientItem {
  id: string;
  name: string;
  type: "CHILD" | "ELDERLY";
  age?: number | null;
  region: string;
  address: string | null;
  account?: { isLinked: boolean; userId?: string };
  phone?: string | null;
  careNeeds?: string | null;
  isArchived: boolean;
  archivedAt?: string | null;
  assignedHelper?: { id: string; name: string; status: string } | null;
  createdAt: string;
  updatedAt: string;
}

interface ApiSettlementItem {
  id: string;
  helper: { id: string; name: string };
  month: string;
  activityCount: number;
  unitPrice: number;
  amount: number;
  status: ApiSettlementStatus;
  reviewedByUserId?: string | null;
  approvedAt?: string | null;
  createdAt: string;
}


interface ApiWithdrawalItem {
  id: string;
  helper: { id: string; name: string };
  amount: number;
  status: "REQUESTED" | "PAID" | "REJECTED";
  rejectionReason?: string | null;
  reviewedByUserId?: string | null;
  requestedAt?: string;
  paidAt?: string | null;
  rejectedAt?: string | null;
  createdAt: string;
}

interface ApiSettings {
  activityUnitPrice: number;
  totalBudget: number;
  monthlyBudget: number;
  updatedAt: string;
}

function daysBetween(fromIso: string, toIso: string): number {
  const diffMs = Math.abs(new Date(toIso).getTime() - new Date(fromIso).getTime());
  return Math.floor(diffMs / (1000 * 60 * 60 * 24));
}

// Existing cards display the calendar and clock substrings of an ISO value.
function seoulTime(iso: string) {
  return new Date(Date.parse(iso) + 9 * 3_600_000).toISOString().replace("Z", "+09:00");
}

function mapPaymentSummary(data: ApiBudgetDashboard, approvedCount: number): PaymentSummary {
  const { overall, monthly, activityUnitPrice } = data;
  return {
    budget: {
      totalBudget: overall.totalBudget,
      paidTotal: overall.paidWithdrawalAmount,
      approvedUnpaid: overall.approvedUnpaidSettlementAmount,
      pendingEstimate: data.estimatedMonthlyActivityCost,
      usageRate: overall.usageRate,
      remaining: overall.remainingBudget,
      averagePerActivity: overall.averageActivityPayment,
      possibleActivities: overall.estimatedRemainingActivityCount,
    },
    monthlyBudget: {
      yearMonth: data.month,
      assigned: monthly.monthlyBudget,
      approved: monthly.approvedSettlementAmount,
      calculating: monthly.pendingSettlementAmount,
      remaining: monthly.remainingBudget,
      estimated: activityUnitPrice === null ? null : calcSettlementAmount(approvedCount, activityUnitPrice),
    },
  };
}

export async function getPaymentSummary(yearMonth: YearMonth): Promise<PaymentSummary> {
  const [budget, recipients] = await Promise.all([
    apiFetch<ApiBudgetDashboard>(`/admin/dashboard/budget?month=${yearMonth}`),
    apiFetch<ApiRecipientsDashboard>(`/admin/dashboard/recipients?month=${yearMonth}`),
  ]);
  return mapPaymentSummary(budget, recipients.monthlyActivity.approved);
}

export const realDataSource: ProductDataSource = {
  async listScheduleChanges() {
    const data = await apiFetch<{ items: ScheduleChangeRow[] }>("/admin/schedule-changes");
    return data.items;
  },
  phone: phoneIntake,
  async getDashboard(yearMonth: YearMonth): Promise<DashboardData> {
    const [
      budgetRes,
      helpersRes,
      recipientsRes,
      pendingLogsRes,
      requestedRequests,
      helpers,
      unassignedRecipients,
      requestedWithdrawals,
    ] = await Promise.all([
      apiFetch<ApiBudgetDashboard>(`/admin/dashboard/budget?month=${yearMonth}`),
      apiFetch<ApiHelpersDashboard>(`/admin/dashboard/helpers?month=${yearMonth}`),
      apiFetch<ApiRecipientsDashboard>(`/admin/dashboard/recipients?month=${yearMonth}`),
      allPages<ApiActivityLogItem>("/admin/activity-logs", new URLSearchParams({ status: API_LOG_STATUS.PENDING_REVIEW })),
      allPages<ApiRequestItem>("/admin/requests", new URLSearchParams({ status: REQUEST_STATUS.REQUESTED })),
      allPages<ApiHelperItem>("/admin/helpers", new URLSearchParams()),
      allPages<ApiRecipientItem>("/admin/recipients", new URLSearchParams({ unassignedOnly: "true" })),
      allPages<ApiWithdrawalItem>("/admin/withdrawals", new URLSearchParams({ status: PAYOUT_STATUS.REQUESTED })),
    ]);

    const nowIso = new Date().toISOString();
    const pendingLogs = pendingLogsRes.filter(l => l.status === API_LOG_STATUS.PENDING_REVIEW);

    let oldestLogDays = 0;
    if (pendingLogs.length > 0) {
      const submitted = pendingLogs.map(l => l.submittedAt ?? l.createdAt);
      oldestLogDays = daysBetween(submitted.sort()[0], nowIso);
    }

    let oldestPayoutDays = 0;
    if (requestedWithdrawals.length > 0) {
      const sortedPayouts = [...requestedWithdrawals].sort(
        (a, b) =>
          new Date(a.requestedAt || a.createdAt).getTime() -
          new Date(b.requestedAt || b.createdAt).getTime(),
      );
      oldestPayoutDays = daysBetween(
        sortedPayouts[0].requestedAt || sortedPayouts[0].createdAt,
        nowIso,
      );
    }

    const staleReqs = requestedRequests.filter(
      (r) => (Date.parse(nowIso) - Date.parse(r.createdAt)) / 3_600_000 >= STALE_HOURS,
    );

    const appliedCount = helpers.filter((h) => h.status === MANAGER_STATUS.APPLIED).length;
    const educatedCount = helpers.filter((h) => h.status === MANAGER_STATUS.EDUCATED).length;

    const unassignedMap = new Map<Region, number>();
    for (const r of unassignedRecipients) {
      const region = r.region as Region;
      unassignedMap.set(region, (unassignedMap.get(region) || 0) + 1);
    }
    const unassignedByRegion = [...unassignedMap.entries()]
      .map(([region, count]) => ({ region, count }))
      .sort((a, b) => b.count - a.count);

    const regions: RegionStat[] = (helpersRes?.regions || []).map((r) => ({
      region: r.region as Region,
      recipientCount: r.recipientCount,
      activeManagerCount: r.activeHelperCount,
      assignedManagerCount: r.assignedHelperCount,
      monthlyLogCount: r.monthlyActivityCount,
      isShortage: r.isUnderstaffed,
    }));

    const shortageRegs = regions.filter((r) => r.isShortage).map((r) => r.region);

    const managerPayments = (helpersRes?.helperPayments || []).map((p) => ({
      managerId: p.id,
      managerName: p.name,
      isRetired: p.status === MANAGER_STATUS.INACTIVE,
      monthlyLogCount: p.monthlyActivityCount ?? 0,
      approvedTotal: p.approvedSettlementAmount ?? 0,
      paidTotal: p.paidWithdrawalAmount ?? 0,
      balance: p.withdrawableBalance ?? 0,
    }));

    return {
      pendingLogCount: pendingLogs.length,
      ...mapPaymentSummary(budgetRes, recipientsRes.monthlyActivity.approved),
      activeManagerCount: helpersRes.activeHelperCount,
      managerPayments,
      recipientCount: recipientsRes.recipientCounts?.total ?? 0,
      elderCount: recipientsRes.recipientCounts?.elderly ?? 0,
      childCount: recipientsRes.recipientCounts?.child ?? 0,
      monthlyLogTotal: recipientsRes.monthlyActivity.approved,
      trend: (recipientsRes.activityTrend || []).map((t) => ({
        yearMonth: t.month,
        submitted: t.submittedCount,
        approved: t.approvedCount,
      })),
      regions,
      actions: {
        approvedUnpaid: budgetRes.overall.approvedUnpaidSettlementAmount || 0,
        requestedPayoutCount: requestedWithdrawals.length,
        pendingLogCount: pendingLogs.length,
        oldestPendingDays: oldestLogDays,
        staleRequestCount: staleReqs.length,
        pendingManagerCount: appliedCount + educatedCount,
        unassignedRecipientCount: unassignedRecipients.length,
        shortageRegions: shortageRegs,
        needsBudgetSetup: !budgetRes.monthly.monthlyBudget,
        unpaidManagerCount: managerPayments.filter((p) => p.balance > 0).length,
        oldestRequestedPayoutDays: oldestPayoutDays,
        appliedManagerCount: appliedCount,
        educatedManagerCount: educatedCount,
        unassignedByRegion,
        budgetSetupMonth: yearMonth,
      },
    };

  },

  async getRegionStats(yearMonth: YearMonth): Promise<RegionStat[]> {
    const res = await apiFetch<ApiHelpersDashboard>(`/admin/dashboard/helpers?month=${yearMonth}`);
    return (res?.regions || []).map((r) => ({
      region: r.region as Region,
      recipientCount: r.recipientCount,
      activeManagerCount: r.activeHelperCount,
      assignedManagerCount: r.assignedHelperCount,
      monthlyLogCount: r.monthlyActivityCount,
      isShortage: r.isUnderstaffed,
    }));
  },


  async listLogs(filter: LogFilter): Promise<ActivityLogCard[]> {
    const params = new URLSearchParams();
    if (filter.yearMonth) params.set("month", filter.yearMonth);
    if (filter.status) {
      params.set("status", filter.status === LOG_STATUS.PENDING ? API_LOG_STATUS.PENDING_REVIEW : filter.status);
    }
    if (filter.managerId) params.set("helperId", filter.managerId);
    const logs = await allPages<ApiActivityLogItem>("/admin/activity-logs", params);
    return logs.flatMap((l): ActivityLogCard[] => {
      if (l.status === API_LOG_STATUS.DRAFT) return [];
      return [{
      id: l.id,
      requestId: l.requestId,
      managerId: l.helper.id,
      managerName: l.helper.name,
      recipientId: l.recipient.id,
      recipientName: l.recipient.name,
      recipientType: l.recipient.type,
      region: l.recipient.region,
      activityDate: l.activityDate.slice(0, 10),
      startedAt: seoulTime(l.startTime),
      endedAt: seoulTime(l.endTime),
      activityType: l.activityType === API_ACTIVITY_TYPE.EMERGENCY ? ACTIVITY_TYPE.URGENT : l.activityType,
      place: l.locationText || "-",
      participantCount: l.participantCount ?? 1,
      content: l.content,
      note: l.notes || undefined,
      gpsStart: l.gpsStart ?? undefined,
      gpsEnd: l.gpsEnd ?? undefined,
      gpsDistance: l.gpsDistanceMeters ?? undefined,
      isManual: l.isManual,
      status: l.status === API_LOG_STATUS.PENDING_REVIEW ? LOG_STATUS.PENDING : l.status,
      rejectReason: l.reviewNote || undefined,
      reviewedAt: l.reviewedAt || undefined,
      photos: l.photos || [],
      createdAt: l.createdAt,
      }];
    });
  },

  async approveLog(id: string): Promise<void> {
    await apiFetch(`/admin/activity-logs/${id}/approve`, { method: "POST" });
  },

  async rejectLog(id: string, reason: string): Promise<void> {
    await apiFetch(`/admin/activity-logs/${id}/reject`, {
      method: "POST",
      body: JSON.stringify({ reason }),
    });
  },

  async generateSettlements(yearMonth: YearMonth): Promise<void> {
    await apiFetch(`/admin/settlements/calculate`, {
      method: "POST",
      body: JSON.stringify({ month: yearMonth }),
    });
  },

  async listSettlements(yearMonth: YearMonth): Promise<SettlementRow[]> {
    const settlements = await allPages<ApiSettlementItem>("/admin/settlements", new URLSearchParams({ month: yearMonth }));
    return settlements.map((s) => ({
      id: s.id,
      managerId: s.helper.id,
      managerName: s.helper.name || "알 수 없음",
      yearMonth: s.month,
      logCount: s.activityCount,
      unitPrice: s.unitPrice,
      amount: s.amount,
      status: s.status === API_SETTLEMENT_STATUS.PENDING ? SETTLEMENT_STATUS.CALCULATED : s.status,
      approvedBy: s.reviewedByUserId || undefined,
      approvedAt: s.approvedAt || undefined,
      createdAt: s.createdAt,
    }));
  },

  async approveSettlement(id: string): Promise<void> {
    await apiFetch(`/admin/settlements/${id}/approve`, { method: "POST" });
  },

  async cancelSettlementApproval(id: string): Promise<void> {
    await apiFetch(`/admin/settlements/${id}/cancel`, { method: "POST" });
  },

  async listPayouts(status?: PayoutStatus): Promise<PayoutRow[]> {
    const params = new URLSearchParams();
    if (status) params.set("status", status);
    const withdrawals = await allPages<ApiWithdrawalItem>("/admin/withdrawals", params);
    return withdrawals.map((w) => ({
      id: w.id,
      managerId: w.helper.id,
      managerName: w.helper?.name || "알 수 없음",
      amount: w.amount,
      status: w.status,
      rejectReason: w.rejectionReason || undefined,
      processedBy: w.reviewedByUserId || undefined,
      processedAt: (w.paidAt || w.rejectedAt) || undefined,
      createdAt: seoulTime(w.requestedAt ?? w.createdAt),
    }));
  },

  async markPayoutPaid(id: string): Promise<void> {
    await apiFetch(`/admin/withdrawals/${id}/mark-paid`, { method: "POST" });
  },

  async rejectPayout(id: string, reason: string): Promise<void> {
    await apiFetch(`/admin/withdrawals/${id}/reject`, {
      method: "POST",
      body: JSON.stringify({ reason }),
    });
  },

  async listManagers(filter: ManagerFilter): Promise<ManagerWithStats[]> {
    const params = new URLSearchParams();
    if (filter.status) params.set("status", filter.status);
    if (filter.region) params.set("region", filter.region);
    if (filter.keyword) params.set("search", filter.keyword);
    const helpers = await allPages<ApiHelperItem>("/admin/helpers", params);
    return helpers.map((h) => ({
      id: h.id,
      name: h.name,
      email: h.email || "",
      phone: h.phone,
      homeRegion: h.residenceRegion as Region,
      activityRegions: h.serviceRegions as Region[],
      hasCar: h.hasVehicle,
      status: h.status as ManagerStatus,
      createdAt: h.createdAt || h.approvedAt || new Date().toISOString(),
      recipientCount: h.assignedRecipientCount ?? 0,
      monthlyLogCount: h.monthlyActivityCount ?? 0,
      totalLogCount: h.lifetimeActivityCount ?? 0,
      approvedTotal: h.approvedSettlementAmount ?? 0,
      paidTotal: h.paidWithdrawalAmount ?? 0,
      balance: h.withdrawableBalance ?? 0,
    }));
  },

  async getManager(id: string): Promise<ManagerWithStats | null> {
    try {
      const h = await apiFetch<ApiHelperItem>(`/admin/helpers/${id}`);
      return {
        id: h.id,
        name: h.name,
        email: h.email || "",
        phone: h.phone,
        homeRegion: h.residenceRegion as Region,
        activityRegions: h.serviceRegions as Region[],
        hasCar: h.hasVehicle,
        status: h.status as ManagerStatus,
        createdAt: h.createdAt || h.approvedAt || new Date().toISOString(),
        recipientCount: h.assignedRecipientCount ?? 0,
        monthlyLogCount: h.monthlyActivityCount ?? 0,
        totalLogCount: h.lifetimeActivityCount ?? 0,
        approvedTotal: h.approvedSettlementAmount ?? 0,
        paidTotal: h.paidWithdrawalAmount ?? 0,
        balance: h.withdrawableBalance ?? 0,
      };
    } catch (e: unknown) {
      const apiErr = e as { status?: number };
      if (apiErr.status === 404) return null;
      throw e;
    }
  },

  async updateManagerStatus(id: string, status: ManagerStatus): Promise<void> {
    if (status === "EDUCATED") {
      await apiFetch(`/admin/helpers/${id}/complete-education`, { method: "POST" });
    } else if (status === "ACTIVE") {
      await apiFetch(`/admin/helpers/${id}/activate`, { method: "POST" });
    } else if (status === "INACTIVE") {
      await apiFetch(`/admin/helpers/${id}/deactivate`, { method: "POST" });
    } else {
      await apiFetch(`/admin/helpers/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
    }
  },

  async updateManager(id: string, patch: Partial<Manager>): Promise<void> {
    const payload: Record<string, unknown> = {};
    if (patch.name !== undefined) payload.name = patch.name;
    if (patch.phone !== undefined) payload.phone = patch.phone;
    if (patch.email !== undefined) payload.email = patch.email;
    if (patch.homeRegion !== undefined) payload.residenceRegion = patch.homeRegion;
    if (patch.activityRegions !== undefined) payload.serviceRegions = patch.activityRegions;
    if (patch.hasCar !== undefined) payload.hasVehicle = patch.hasCar;

    await apiFetch(`/admin/helpers/${id}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
  },

  async listRecipients(filter: RecipientFilter): Promise<RecipientWithManager[]> {
    const params = new URLSearchParams();
    if (filter.type) params.set("type", filter.type);
    if (filter.managerId) params.set("helperId", filter.managerId);
    if (filter.region) params.set("region", filter.region);
    if (filter.unassignedOnly) params.set("unassignedOnly", "true");
    if (filter.includeArchived) params.set("includeArchived", "true");
    if (filter.keyword) params.set("search", filter.keyword);
    const recipients = await allPages<ApiRecipientItem>("/admin/recipients", params);
    return recipients.map((r) => ({
      id: r.id,
      name: r.name,
      type: r.type,
      age: r.age ?? undefined,
      region: r.region as Region,
      addressDetail: r.address ?? "",
      contactId: r.account?.isLinked ? r.account.userId : undefined,
      phone: r.phone || undefined,
      careNeeds: r.careNeeds || undefined,
      managerId: r.assignedHelper?.id || undefined,
      createdAt: r.createdAt,
      deletedAt: r.isArchived ? (r.archivedAt || r.updatedAt) : undefined,
      manager: r.assignedHelper
        ? {
            id: r.assignedHelper.id,
            name: r.assignedHelper.name,
            status: r.assignedHelper.status as ManagerStatus,
          }
        : undefined,
    }));
  },

  async createRecipient(input: Omit<Recipient, "id" | "createdAt">): Promise<string> {
    const res = await apiFetch<{ id: string }>(`/admin/recipients`, {
      method: "POST",
      body: JSON.stringify({
        name: input.name,
        type: input.type,
        age: input.age,
        region: input.region,
        address: input.addressDetail.trim() || null,
        phone: input.phone,
        careNeeds: input.careNeeds,
      }),
    });

    if (input.managerId) {
      await apiFetch(`/admin/recipients/${res.id}/assign-helper`, {
        method: "POST",
        body: JSON.stringify({ helperId: input.managerId }),
      });
    }

    return res.id;
  },

  async updateRecipient(id: string, patch: Partial<Recipient>, previousManagerId: string | undefined): Promise<void> {
    const payload: Record<string, unknown> = {};
    if (patch.name !== undefined) payload.name = patch.name;
    if (patch.type !== undefined) payload.type = patch.type;
    if (patch.age !== undefined) payload.age = patch.age;
    if (patch.region !== undefined) payload.region = patch.region;
    if (patch.addressDetail !== undefined) payload.address = patch.addressDetail.trim() || null;
    if (patch.phone !== undefined) payload.phone = patch.phone;
    if (patch.careNeeds !== undefined) payload.careNeeds = patch.careNeeds;

    if (Object.keys(payload).length > 0) {
      await apiFetch(`/admin/recipients/${id}`, {
        method: "PATCH",
        body: JSON.stringify(payload),
      });
    }

    // Use the assignment shown when the form opened, not a new snapshot at save time.
    if (Object.hasOwn(patch, "managerId") && patch.managerId !== previousManagerId) {
      const action = patch.managerId ? "assign-helper" : "unassign-helper";
      await apiFetch(`/admin/recipients/${id}/${action}`, {
        method: "POST",
        body: JSON.stringify({ helperId: patch.managerId, previousHelperId: previousManagerId }),
      });
    }
  },

  async deleteRecipient(id: string): Promise<void> {
    await apiFetch(`/admin/recipients/${id}/archive`, { method: "POST" });
  },

  async restoreRecipient(id: string): Promise<void> {
    await apiFetch(`/admin/recipients/${id}/restore`, { method: "POST" });
  },

  async listRequests(filter: RequestFilter): Promise<CareRequestRow[]> {
    const params = new URLSearchParams();
    if (filter.status) params.set("status", filter.status);
    if (filter.keyword) params.set("search", filter.keyword);
    const requests = await allPages<ApiRequestItem>("/admin/requests", params);
    return requests.map((req) => ({
      id: req.id,
      recipientId: req.recipient?.id || "",
      recipientName: req.recipient?.name || "알 수 없음",
      managerId: req.helper?.id || undefined,
      managerName: req.helper?.name || undefined,
      region: (req.recipient?.region || "청도읍") as Region,
      requestType: req.careType,
      desiredAt: seoulTime(req.requestedFor),
      isTimeFixed: req.exactTimeRequired ?? false,
      status: req.status,
      createdAt: req.createdAt,
    }));
  },

  async getSettings(): Promise<Settings> {
    const res = await apiFetch<ApiSettings>(`/admin/settings`);
    return {
      unitPrice: res.activityUnitPrice,
      totalBudget: res.totalBudget,
      monthlyBudget: res.monthlyBudget,
      regionShortageThreshold: 3,
      updatedAt: res.updatedAt,
    };
  },

  async updateSettings(patch: Partial<Settings>): Promise<void> {
    const payload: Record<string, unknown> = {};
    if (patch.unitPrice !== undefined) payload.activityUnitPrice = patch.unitPrice;
    if (patch.totalBudget !== undefined) payload.totalBudget = patch.totalBudget;
    if (patch.monthlyBudget !== undefined) payload.monthlyBudget = patch.monthlyBudget;

    await apiFetch(`/admin/settings`, {
      method: "PUT",
      body: JSON.stringify(payload),
    });
  },
};
