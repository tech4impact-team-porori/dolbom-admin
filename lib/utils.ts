import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/** 한국 시간 기준 최근 n개월 'YYYY-MM' 목록 (오래된 → 최신 순, 이번 달 포함) */
export function lastNMonths(n: number): string[] {
  const now = new Date(Date.now() + 9 * 3_600_000)
  const out: string[] = []
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1))
    out.push(d.toISOString().slice(0, 7))
  }
  return out
}
