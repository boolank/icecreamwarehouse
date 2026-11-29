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
      const token = await getAuthToken();
      if (!active) return;
      if (!token) {
        clearAuthSession();
        router.replace("/login");
        setIsAuthenticated(false);
        setIsAuthLoading(false);
        return;
      }

      try {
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
      } catch {
        profileRequestRef.current = null;
        if (active) {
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
      <div className="min-h-screen flex items-center justify-center bg-slate-950 text-slate-300 text-sm">
        Memeriksa sesi login...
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
