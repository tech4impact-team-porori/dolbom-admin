"use client"

import { useEffect, useState } from "react"

import { Badge } from "@/components/ui/badge"
import { StatusBadge } from "@/components/status-badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { db } from "@/lib/data"
import { CHANGE_STATUS_META, REQUEST_TYPE_LABEL } from "@/lib/status"
import type { ScheduleChangeRow } from "@/lib/types"

const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"]

function formatWhen(iso: string) {
  return new Intl.DateTimeFormat("ko-KR", {
    timeZone: "Asia/Seoul", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
  }).format(new Date(iso))
}

function describe(row: ScheduleChangeRow) {
  const parts: string[] = []
  if (row.kind === "OCCURRENCE") {
    parts.push("이번 돌봄")
    if (row.date) parts.push(row.date)
  } else {
    parts.push("정기 일정")
    if (row.weekdays.length > 0) parts.push(row.weekdays.map((d) => WEEKDAYS[d]).join("·"))
  }
  if (row.time) parts.push(row.time)
  if (row.careType) parts.push(REQUEST_TYPE_LABEL[row.careType as keyof typeof REQUEST_TYPE_LABEL] ?? row.careType)
  if (row.location) parts.push(row.location)
  return parts.join(" · ")
}

export default function ScheduleChangesPage() {
  const [rows, setRows] = useState<ScheduleChangeRow[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)

  function fetchRows() {
    setError(null)
    setRows(null)
    setAttempt((n) => n + 1)
  }

  useEffect(() => {
    let active = true
    db.listScheduleChanges()
      .then((data) => {
        if (active) setRows(data)
      })
      .catch((err: unknown) => {
        if (active) setError(err instanceof Error ? err.message : "일정 변경 요청을 불러오지 못했습니다")
      })
    return () => {
      active = false
    }
  }, [attempt])

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold">일정 변경 요청</h1>
        <p className="text-sm text-muted-foreground">
          요청자와 매니저가 주고받은 정기 일정 변경 요청입니다. 승인·거절은 당사자만 할 수 있어 이 화면은 읽기 전용입니다.
        </p>
      </div>

      {error && (
        <Card>
          <CardContent className="flex items-center justify-between gap-3 py-4">
            <p className="text-sm text-destructive">{error}</p>
            <Button variant="outline" size="sm" onClick={fetchRows}>다시 시도</Button>
          </CardContent>
        </Card>
      )}

      {!error && rows === null && <p className="py-10 text-center text-sm text-muted-foreground">불러오는 중입니다…</p>}

      {!error && rows !== null && rows.length === 0 && (
        <Card>
          <CardContent className="py-10 text-center text-sm text-muted-foreground">
            아직 접수된 일정 변경 요청이 없습니다.
          </CardContent>
        </Card>
      )}

      {!error && rows !== null && rows.length > 0 && (
        <Card>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>접수 일시</TableHead>
                <TableHead>요청자</TableHead>
                <TableHead>범위</TableHead>
                <TableHead>변경 내용</TableHead>
                <TableHead>사유</TableHead>
                <TableHead>상태</TableHead>
                <TableHead>결정 일시</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => (
                <TableRow key={row.id}>
                  <TableCell className="whitespace-nowrap tabular-nums">{formatWhen(row.createdAt)}</TableCell>
                  <TableCell>{row.requestedByName ?? "-"}</TableCell>
                  <TableCell>
                    <Badge variant="outline">{row.kind === "OCCURRENCE" ? "일회" : "정기"}</Badge>
                  </TableCell>
                  <TableCell className="max-w-56 whitespace-normal">{describe(row)}</TableCell>
                  <TableCell className="max-w-56 whitespace-normal">{row.reason}</TableCell>
                  <TableCell>
                    <StatusBadge
                      label={CHANGE_STATUS_META[row.status].label}
                      tone={CHANGE_STATUS_META[row.status].tone}
                    />
                  </TableCell>
                  <TableCell className="whitespace-nowrap tabular-nums">
                    {row.decidedAt ? formatWhen(row.decidedAt) : "-"}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}
    </div>
  )
}
