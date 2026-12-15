"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"

import { cn } from "@/lib/utils"

const NAV_ITEMS = [
  { href: "/", label: "대시보드" },
  { href: "/requests", label: "요청 현황" },
  { href: "/admin/schedule-changes", label: "일정 변경 요청" },
  { href: "/review", label: "일지 검토" },
  { href: "/recipients", label: "대상자 관리" },
  { href: "/managers", label: "매니저 관리" },
  { href: "/payments", label: "활동비 관리" },
  { href: "/settings", label: "설정" },
] as const

export function Sidebar() {
  const pathname = usePathname()

  return (
    <aside className="border-b border-gray-200 bg-white lg:col-start-1 lg:row-span-2 lg:row-start-1 lg:overflow-y-auto lg:border-r lg:border-b-0">
      <div className="hidden h-14 items-center gap-1.5 border-b border-gray-200 px-5 lg:flex">
        <span className="text-lg font-bold text-emerald-600">다로리</span>
        <span className="text-xs text-gray-400">관리자</span>
      </div>
      <nav aria-label="관리자 메뉴" className="grid grid-cols-4 gap-1 p-1.5 text-center sm:grid-cols-7 lg:grid-cols-1 lg:p-3 lg:text-left">
        {NAV_ITEMS.map((item) => {
          const isActive =
            item.href === "/" ? pathname === "/" : pathname.startsWith(item.href)
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={isActive ? "page" : undefined}
              className={cn(
                "block rounded-md px-1 py-2 text-xs font-medium transition-colors sm:text-sm lg:px-3",
                isActive
                  ? "bg-emerald-50 text-emerald-700"
                  : "text-gray-600 hover:bg-gray-50 hover:text-gray-900",
              )}
            >
              {item.label}
            </Link>
          )
        })}
      </nav>
    </aside>
  )
}
