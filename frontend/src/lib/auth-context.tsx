"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { AuthUser, UserRole } from "@/types/auth";
import { authApi, tokenStorage } from "./api-client";
import { CONSULTANCY_ENABLED } from "./features";

export function getDashboardRouteForRole(role: UserRole): string {
  switch (role) {
    case "SUPER_ADMIN":
      return "/super-admin";
    case "COLLEGE_ADMIN":
      return "/college-admin";
    case "CONSULTANCY_ADMIN":
      return CONSULTANCY_ENABLED ? "/consultancy" : "/login";
    case "CONSULTANCY_STAFF":
      return CONSULTANCY_ENABLED ? "/staff" : "/login";
    case "STUDENT":
    default:
      return "/login";
  }
}

interface AuthContextValue {
  user: AuthUser | null;
  isLoading: boolean;
  login: (
    portal: "unified" | "super-admin" | "college-admin" | "consultancy" | "staff",
    credentials: { email: string; password: string }
  ) => Promise<AuthUser>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const router = useRouter();

  const refreshProfile = useCallback(async () => {
    const token = tokenStorage.getAccessToken();
    if (!token) {
      setUser(null);
      setIsLoading(false);
      return;
    }
    try {
      const res = await authApi.me();
      tokenStorage.setUser(res.data);
      setUser(res.data);
    } catch {
      tokenStorage.clear();
      setUser(null);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    const cached = tokenStorage.getUser();
    if (cached) {
      setUser(cached);
    }
    void refreshProfile();
  }, [refreshProfile]);

  const login = useCallback(
    async (
      portal: "unified" | "super-admin" | "college-admin" | "consultancy" | "staff",
      credentials: { email: string; password: string }
    ) => {
      const res = await authApi.login(portal, credentials);
      tokenStorage.setSession(res.data);
      setUser(res.data.user);
      return res.data.user;
    },
    []
  );

  const logout = useCallback(async () => {
    try {
      await authApi.logout();
    } catch {
      // Clear local session regardless of network outcome
    } finally {
      tokenStorage.clear();
      setUser(null);
      router.push("/login");
    }
  }, [router]);

  return (
    <AuthContext.Provider value={{ user, isLoading, login, logout, refreshProfile }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside AuthProvider");
  }
  return ctx;
}

