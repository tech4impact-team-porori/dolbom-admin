import { apiFetch } from "../api/client"
import { BOOKING_TYPES, REQUEST_STATUS, USER_ROLE, type RequestType, type UserRole } from "../status"
import { allPages } from "./pages"

export type PhoneBooking = {
  careType: typeof BOOKING_TYPES[number]
  localTime: string
  exactTimeRequired: boolean
  notes: string
}

export type PendingBooking = {
  id: string
  createdBy: UserRole | null
  careType: RequestType
  requestedFor: string
  proposedFor: string | null
}

type Receipt = { id: string; helper: { id: string; name: string } | null }

export const phoneIntake = {
  record(recipientId: string, booking: PhoneBooking, key: string) {
    return apiFetch<Receipt>(`/admin/recipients/${recipientId}/requests`, {
      method: "POST",
      headers: { "Idempotency-Key": key },
      body: JSON.stringify({
        careType: booking.careType,
        requestedFor: new Date(`${booking.localTime}+09:00`).toISOString(),
        exactTimeRequired: booking.exactTimeRequired,
        notes: booking.notes.trim() || null,
      }),
    })
  },

  link(recipientId: string, code: string) {
    return apiFetch(`/admin/recipients/${recipientId}/link-requester`, {
      method: "POST", body: JSON.stringify({ code, verifiedInPerson: true }),
    })
  },

  unlink(recipientId: string, userId: string) {
    return apiFetch(`/admin/recipients/${recipientId}/unlink-requester`, {
      method: "POST", body: JSON.stringify({ userId }),
    })
  },

  async pending(recipientId: string) {
    const status = [REQUEST_STATUS.PROPOSED, REQUEST_STATUS.REQUESTED].join(",")
    const pending = await allPages<PendingBooking>("/admin/requests", new URLSearchParams({ recipientId, status }))
    return pending.filter(booking => booking.createdBy === USER_ROLE.ADMIN)
  },

  confirm(id: string, proposedFor: string) {
    return apiFetch(`/admin/requests/${id}/confirm-time`, {
      method: "POST", body: JSON.stringify({ proposedFor, confirmedByPhone: true }),
    })
  },

  cancel(id: string) {
    return apiFetch(`/admin/requests/${id}/cancel`, {
      method: "POST", body: JSON.stringify({ confirmedByPhone: true }),
    })
  },
}
