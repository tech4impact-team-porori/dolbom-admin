"use client";

import React, { createContext, useContext, useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { ADMIN_SESSION_ENDED, ApiError } from "../api/client";
import { AdminUser, logoutAdmin, requireAdminSession } from "./session";

interface AuthContextValue {
  user: AdminUser | null;
  loading: boolean;
  logout: () => Promise<void>;
  refreshSession: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue>({
  user: null,
  loading: true,
  logout: async () => {},
  refreshSession: async () => {},
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  if (usePathname() === "/login") return children;
  return <AdminSession>{children}</AdminSession>;
}

function AdminSession({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AdminUser | null>(null);
  const [checkError, setCheckError] = useState<string | null>(null);
  const router = useRouter();

  const endSession = React.useCallback(() => {
    setUser(null);
    router.replace("/login");
  }, [router]);

  const refreshSession = React.useCallback((signal?: AbortSignal) =>
    requireAdminSession().then(
      session => { if (!signal?.aborted) setUser(session.user); },
      (error: unknown) => {
        if (signal?.aborted) return;
        if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
          endSession();
          return;
        }
        setUser(null);
        setCheckError(error instanceof ApiError ? error.message : "로그인 상태를 확인하지 못했습니다.");
      },
    ), [endSession]);

  useEffect(() => {
    const controller = new AbortController();
    window.addEventListener(ADMIN_SESSION_ENDED, endSession);
    void refreshSession(controller.signal);
    return () => {
      controller.abort();
      window.removeEventListener(ADMIN_SESSION_ENDED, endSession);
    };
  }, [endSession, refreshSession]);

  const handleLogout = async () => {
    try {
      await logoutAdmin();
    } finally {
      endSession();
    }
  };

  if (!user) {
    return (
      <div className="flex h-screen w-screen items-center justify-center bg-gray-50">
        <div className="p-4 text-center text-sm text-gray-600">
          {checkError ? (
            <>
              <p role="alert" className="mb-3">{checkError}</p>
              <Button onClick={() => { setCheckError(null); void refreshSession(); }}>다시 시도</Button>
            </>
          ) : (
            <>
              <div className="inline-block h-8 w-8 animate-spin rounded-full border-4 border-emerald-600 border-r-transparent"></div>
              <p role="status" className="mt-3">로그인 상태를 확인하고 있습니다...</p>
            </>
          )}
        </div>
      </div>
    );
  }

  return (
    <AuthContext.Provider
      value={{
        user,
        loading: false,
        logout: handleLogout,
        refreshSession,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
