"use client"

import { useRef, useState, type FormEvent } from "react"
import { Phone } from "lucide-react"

import { ConfirmDialog } from "@/components/confirm-dialog"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import type { DataSource } from "@/lib/data"
import type { PendingBooking, PhoneBooking } from "@/lib/data/phone"
import { BOOKING_TYPES, REQUEST_TYPE_LABEL } from "@/lib/status"
import type { RecipientWithManager } from "@/lib/types"

const when = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul", year: "numeric", month: "long", day: "numeric",
  hour: "2-digit", minute: "2-digit", hourCycle: "h23",
})

type Props = {
  recipient: RecipientWithManager
  phone: NonNullable<DataSource["phone"]>
  onClose: () => void
  onContactChange: () => void
}

export function PhoneIntake({ recipient, phone, onClose, onContactChange }: Props) {
  const [tab, setTab] = useState("intake")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [receipt, setReceipt] = useState("")
  const [bookings, setBookings] = useState<PendingBooking[] | null>(null)
  const [decision, setDecision] = useState<{ booking: PendingBooking; cancel: boolean } | null>(null)
  const key = useRef<string | null>(null)

  async function run(work: () => Promise<void>) {
    if (busy) return
    setBusy(true)
    setError("")
    try {
      await work()
    } catch (err) {
      setError(err instanceof Error ? err.message : "처리하지 못했습니다. 다시 시도해 주세요.")
    } finally {
      setBusy(false)
    }
  }

  function record(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    void run(async () => {
      const localTime = String(fields.get("when"))
      if (Date.parse(`${localTime}+09:00`) <= Date.now()) {
        throw new Error("현재 시각 이후로 희망 일시를 선택해 주세요.")
      }
      key.current ??= crypto.randomUUID()
      const result = await phone.record(recipient.id, {
        localTime,
        careType: fields.get("careType") as PhoneBooking["careType"],
        exactTimeRequired: fields.has("exact"),
        notes: String(fields.get("notes")),
      }, key.current)
      const assignee = result.helper ? `담당 매니저: ${result.helper.name}` : "미배정입니다. 대상자 수정에서 매니저를 배정해 주세요."
      setReceipt(`${when.format(new Date(`${localTime}+09:00`))} 요청을 접수했습니다. ${assignee}`)
    })
  }

  function contact(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const code = new FormData(event.currentTarget).get("code")
    void run(async () => {
      if (recipient.contactId) {
        await phone.unlink(recipient.id, recipient.contactId)
        setReceipt("계정 연결을 해제했습니다. 기존 요청은 다른 계정에 넘어가지 않습니다.")
      } else {
        await phone.link(recipient.id, String(code))
        setReceipt("계정을 연결했습니다. 이전에 계정 없이 접수한 전화 요청도 앱에 표시됩니다.")
      }
      onContactChange()
    })
  }

  function loadBookings() {
    setBookings(null)
    void run(async () => setBookings(await phone.pending(recipient.id)))
  }

  function recordCallback() {
    if (!decision) return
    const { booking, cancel } = decision
    setDecision(null)
    void run(async () => {
      if (cancel) {
        await phone.cancel(booking.id)
        setReceipt("통화로 확인한 요청을 취소했습니다.")
      } else if (booking.proposedFor) {
        await phone.confirm(booking.id, booking.proposedFor)
        setReceipt("통화로 확인한 일정을 확정했습니다.")
      }
    })
  }

  return (
    <Dialog open onOpenChange={open => { if (!open && !busy) onClose() }}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Phone className="size-4 text-emerald-700" /> {recipient.name} · 전화 접수
          </DialogTitle>
          <DialogDescription>
            {recipient.region} · {recipient.manager?.name ?? "매니저 미배정"} · {recipient.contactId ? "계정 연결됨" : "전화 이용"}
          </DialogDescription>
        </DialogHeader>
        {receipt ? (
          <>
            <p role="status" className="rounded-lg bg-emerald-50 p-4 leading-relaxed text-emerald-900">{receipt}</p>
            <Button onClick={onClose}>닫기</Button>
          </>
        ) : (
          <Tabs value={tab} onValueChange={value => {
            if (busy || typeof value !== "string") return
            setTab(value)
            setError("")
            if (value === "callback") loadBookings()
          }}>
            <TabsList className="mb-2 w-full" aria-label="전화 업무">
              <TabsTrigger disabled={busy} value="intake">새 요청</TabsTrigger>
              <TabsTrigger disabled={busy} value="callback">일정 확인·취소</TabsTrigger>
              <TabsTrigger disabled={busy} value="account">계정 연결</TabsTrigger>
            </TabsList>
            <TabsContent value="intake" keepMounted>
              <form onSubmit={record} className="grid gap-4">
                {!recipient.manager && (
                  <p className="rounded-lg bg-amber-50 p-3 text-amber-900">접수 후 매니저를 배정해야 요청이 전달됩니다.</p>
                )}
                <label className="grid gap-1.5 font-medium">돌봄 유형
                  <select required name="careType" defaultValue="" className="h-9 rounded-lg border bg-background px-2">
                    <option disabled value="">유형 선택</option>
                    {BOOKING_TYPES.map(value => <option key={value} value={value}>{REQUEST_TYPE_LABEL[value]}</option>)}
                  </select>
                </label>
                <label className="grid gap-1.5 font-medium">희망 일시 (한국 시간)
                  <Input required name="when" type="datetime-local" />
                </label>
                <label className="flex items-center gap-2"><input type="checkbox" name="exact" /> 이 시간에만 가능 (다른 시간 제안 불가)</label>
                <label className="grid gap-1.5 font-medium">전달 사항 (선택)
                  <textarea name="notes" maxLength={1000} rows={3} className="rounded-lg border p-2 font-normal"
                    placeholder="요청자와 담당 매니저가 함께 볼 내용만 입력하세요." />
                </label>
                <Button type="submit" className="bg-emerald-700 text-white hover:bg-emerald-800" disabled={busy}>
                  {busy ? "접수 중..." : "전화 요청 접수"}
                </Button>
              </form>
            </TabsContent>
            <TabsContent value="callback" className="grid gap-3">
              {busy && !bookings && <p role="status">요청을 불러오는 중입니다.</p>}
              {!busy && (!bookings || error) && <Button onClick={loadBookings}>다시 불러오기</Button>}
              {bookings?.length === 0 && <p className="py-5 text-center text-muted-foreground">확정 전인 요청이 없습니다.</p>}
              {bookings?.map(item => (
                <div key={item.id} data-offer={item.id} className="grid gap-2 rounded-lg border p-3">
                  <strong>{REQUEST_TYPE_LABEL[item.careType]}</strong>
                  <p>희망 일시 · {when.format(new Date(item.requestedFor))}</p>
                  {item.proposedFor && <p className="font-semibold text-emerald-800">제안 일시 · {when.format(new Date(item.proposedFor))}</p>}
                  <div className="flex justify-end gap-2">
                    <Button variant="outline" className="text-rose-700" disabled={busy}
                      onClick={() => setDecision({ booking: item, cancel: true })}>통화 후 취소</Button>
                    {item.proposedFor && <Button disabled={busy}
                      onClick={() => setDecision({ booking: item, cancel: false })}>통화 후 확정</Button>}
                  </div>
                </div>
              ))}
            </TabsContent>
            <TabsContent value="account">
              <form onSubmit={contact} className="grid gap-4">
                {recipient.contactId ? (
                  <p>연결을 해제하면 이 계정은 대상자의 요청과 대화를 바로 볼 수 없게 됩니다.</p>
                ) : (
                  <>
                    <p>방문한 분이 본인 또는 지정 보호자인지 확인한 뒤 앱 화면의 번호를 입력하세요. 전화로는 연결할 수 없습니다. 이전 전화 접수 내역도 이 계정에 표시됩니다.</p>
                    <label className="grid gap-1.5 font-medium">연결 번호 9자리
                      <Input required name="code" autoComplete="off" inputMode="numeric" pattern="[0-9]{9}" maxLength={9} />
                    </label>
                  </>
                )}
                <label className="flex items-center gap-2">
                  <input type="checkbox" required />
                  {recipient.contactId ? "지정 연락처의 연결 해제 요청을 확인했습니다." : "대면으로 본인 또는 지정 보호자임을 확인했습니다."}
                </label>
                <Button type="submit" variant={recipient.contactId ? "destructive" : "default"} disabled={busy}>
                  {recipient.contactId ? "연결 해제" : "계정 연결하기"}
                </Button>
              </form>
            </TabsContent>
            {error && <p role="alert" className="text-rose-700">{error}</p>}
          </Tabs>
        )}
        <ConfirmDialog
          open={decision !== null}
          onOpenChange={open => { if (!open) setDecision(null) }}
          title={decision?.cancel ? "다시 전화해 취소 의사를 확인했나요?" : "통화로 확인한 시간인가요?"}
          description={decision && `${recipient.name} · ${REQUEST_TYPE_LABEL[decision.booking.careType]} · ${
            when.format(new Date(decision.cancel ? decision.booking.requestedFor : decision.booking.proposedFor!))
          } ${decision.cancel ? "요청을 취소합니다. 되돌릴 수 없습니다." : "일정에 동의한 경우에만 확정하세요."}`}
          destructive={decision?.cancel}
          confirmLabel={decision?.cancel ? "취소 기록" : "확정 기록"}
          cancelLabel="돌아가기"
          submitting={busy}
          onConfirm={recordCallback}
        />
      </DialogContent>
    </Dialog>
  )
}
