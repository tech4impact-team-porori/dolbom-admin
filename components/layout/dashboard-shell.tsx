"use client";

import React from "react";
import { usePathname } from "next/navigation";

import { Sidebar } from "./sidebar";
import { Topbar } from "./topbar";

export function DashboardShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();

  if (pathname === "/login") {
    return <main className="min-h-screen w-full">{children}</main>;
  }

  return (
    <div className="grid h-full w-full grid-cols-1 grid-rows-[auto_auto_minmax(0,1fr)] lg:grid-cols-[14rem_minmax(0,1fr)] lg:grid-rows-[auto_minmax(0,1fr)]">
      <Topbar />
      <Sidebar />
      <main className="overflow-y-auto p-4 sm:p-6">{children}</main>
    </div>
  );
}
