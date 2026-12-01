"use client";

import React, { useState, useEffect, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Sidebar } from "./sidebar";
import { Header } from "./header";
import { api, clearAuthSession, getAuthToken } from "@/lib/api";

export function AppShell({ children }: { children: React.ReactNode }) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isAuthLoading, setIsAuthLoading] = useState(true);
  const profileRequestRef = useRef<ReturnType<typeof api.auth.getProfile> | null>(null);
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    try {
      const saved = localStorage.getItem("icecream_sidebar_collapsed");
      if (saved !== null) {
        setIsCollapsed(saved === "true");
      }
    } catch (e) {}
  }, []);

  useEffect(() => {
    if (pathname === "/login") {
      profileRequestRef.current = null;
      setIsAuthenticated(false);
      setIsAuthLoading(false);
      return;
    }

    if (isAuthenticated) return;

    let active = true;
    const validateSession = async () => {
      setIsAuthLoading(true);
      try {
        const token = await getAuthToken();
        if (!active) return;
        if (!token) {
          clearAuthSession();
          setIsAuthenticated(false);
          router.replace("/login");
          return;
        }

        const profileRequest =
          profileRequestRef.current ?? api.auth.getProfile();
        profileRequestRef.current = profileRequest;
        const profile = await profileRequest;
        if (!active) return;
        const previousSession = localStorage.getItem("icecream_user_session");
        const session = previousSession ? JSON.parse(previousSession) : {};
        localStorage.setItem("icecream_user_session", JSON.stringify({
          ...session,
          name: profile.full_name,
          username: profile.username,
          role: profile.roles?.join(", ") || "User",
          initials: profile.full_name?.substring(0, 2).toUpperCase() || "US",
        }));
        setIsAuthenticated(true);
      } catch (error) {
        profileRequestRef.current = null;
        if (active) {
          console.error("Authentication session validation failed:", error);
          clearAuthSession();
          setIsAuthenticated(false);
          router.replace("/login");
        }
      } finally {
        if (active) setIsAuthLoading(false);
      }
    };

    void validateSession();
    return () => {
      active = false;
    };
  }, [isAuthenticated, pathname, router]);

  const handleToggleSidebar = () => {
    if (typeof window !== "undefined" && window.innerWidth < 1024) {
      setSidebarOpen((prev) => !prev);
    } else {
      setIsCollapsed((prev) => {
        const next = !prev;
        try {
          localStorage.setItem("icecream_sidebar_collapsed", String(next));
        } catch (e) {}
        return next;
      });
    }
  };

  if (pathname === "/login") {
    return <>{children}</>;
  }

  if (isAuthLoading || !isAuthenticated) {
    return (
      <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
        <header
          aria-hidden="true"
          className="h-16 border-b border-slate-200 bg-white/95 px-4 dark:border-slate-800 dark:bg-slate-900/95 lg:px-6"
        >
          <div className="flex h-full items-center justify-between">
            <div className="h-9 w-9 rounded-lg bg-slate-200 motion-safe:animate-pulse dark:bg-slate-800" />
            <div className="hidden items-center gap-3 md:flex">
              <div className="h-8 w-56 rounded-lg bg-slate-100 motion-safe:animate-pulse dark:bg-slate-800" />
              <div className="h-8 w-8 rounded-full bg-slate-100 motion-safe:animate-pulse dark:bg-slate-800" />
            </div>
            <div className="h-9 w-24 rounded-lg bg-slate-100 motion-safe:animate-pulse dark:bg-slate-800" />
          </div>
        </header>
        <div
          role="progressbar"
          aria-label="Memeriksa sesi login"
          className="h-0.5 overflow-hidden bg-cyan-100 dark:bg-cyan-950"
        >
          <span
            aria-hidden="true"
            className="auth-session-progress block h-full rounded-full bg-cyan-500"
          />
        </div>
        <main
          aria-busy="true"
          className="space-y-6 p-4 lg:p-6"
        >
          <p role="status" className="text-sm text-slate-500 dark:text-slate-400">
            Memeriksa sesi login...
          </p>
          <div className="h-8 w-64 rounded-md bg-slate-200 motion-safe:animate-pulse dark:bg-slate-800" />
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {Array.from({ length: 4 }, (_, index) => (
              <div
                key={index}
                className="h-28 rounded-xl border border-slate-200 bg-white motion-safe:animate-pulse dark:border-slate-800 dark:bg-slate-900"
              />
            ))}
          </div>
          <div className="h-72 rounded-xl border border-slate-200 bg-white motion-safe:animate-pulse dark:border-slate-800 dark:bg-slate-900" />
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex">
      {/* Sidebar Nav */}
      <Sidebar
        isOpen={sidebarOpen}
        isCollapsed={isCollapsed}
        onToggleCollapse={() => {
          setIsCollapsed((prev) => {
            const next = !prev;
            try {
              localStorage.setItem("icecream_sidebar_collapsed", String(next));
            } catch (e) {}
            return next;
          });
        }}
        onCloseMobile={() => setSidebarOpen(false)}
      />

      {/* Mobile backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/40 backdrop-blur-sm lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Main Content Area */}
      <div
        className={`flex-1 flex flex-col min-w-0 transition-all duration-300 ease-in-out ${
          isCollapsed ? "lg:pl-20" : "lg:pl-64"
        }`}
      >
        <Header onToggleSidebar={handleToggleSidebar} isCollapsed={isCollapsed} />
        <main className="flex-1 p-4 lg:p-6 overflow-y-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
