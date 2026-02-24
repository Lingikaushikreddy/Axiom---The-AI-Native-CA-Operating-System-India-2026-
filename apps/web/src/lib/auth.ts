/**
 * Axiom — Auth Store (Zustand + localStorage persistence)
 *
 * Manages authentication state across the app:
 *   - Login / logout
 *   - Token storage + injection into API client
 *   - User profile
 */

import { create } from "zustand";
import { api, setAuthToken } from "./api";

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: string;
  firmId: string;
}

interface AuthState {
  user: AuthUser | null;
  accessToken: string | null;
  refreshToken: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  error: string | null;
  login: (email: string, password: string) => Promise<boolean>;
  logout: () => void;
  hydrate: () => void;
}

export const useAuth = create<AuthState>((set, get) => ({
  user: null,
  accessToken: null,
  refreshToken: null,
  isAuthenticated: false,
  isLoading: false,
  error: null,

  login: async (email: string, password: string) => {
    set({ isLoading: true, error: null });
    try {
      const res = await api.post<{
        accessToken: string;
        refreshToken: string;
        expiresIn: number;
        tokenType: string;
        user: AuthUser;
      }>("/auth/login", { email, password });

      const { accessToken, refreshToken, user } = res.data;

      // Persist to localStorage
      localStorage.setItem("axiom_access_token", accessToken);
      localStorage.setItem("axiom_refresh_token", refreshToken);
      localStorage.setItem("axiom_user", JSON.stringify(user));

      // Set token on API client
      setAuthToken(accessToken);

      set({
        user,
        accessToken,
        refreshToken,
        isAuthenticated: true,
        isLoading: false,
        error: null,
      });

      return true;
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : "Login failed. Please check your credentials.";
      set({ isLoading: false, error: message });
      return false;
    }
  },

  logout: () => {
    // Try to call the server logout endpoint (best effort)
    const token = get().accessToken;
    if (token) {
      api.post("/auth/logout").catch(() => {});
    }

    // Clear local state
    localStorage.removeItem("axiom_access_token");
    localStorage.removeItem("axiom_refresh_token");
    localStorage.removeItem("axiom_user");
    setAuthToken(null);

    set({
      user: null,
      accessToken: null,
      refreshToken: null,
      isAuthenticated: false,
      error: null,
    });
  },

  hydrate: () => {
    if (typeof window === "undefined") return;

    const accessToken = localStorage.getItem("axiom_access_token");
    const refreshToken = localStorage.getItem("axiom_refresh_token");
    const userStr = localStorage.getItem("axiom_user");

    if (accessToken && userStr) {
      try {
        const user = JSON.parse(userStr) as AuthUser;
        setAuthToken(accessToken);
        set({
          user,
          accessToken,
          refreshToken,
          isAuthenticated: true,
        });
      } catch {
        // Invalid stored data — clear it
        localStorage.removeItem("axiom_access_token");
        localStorage.removeItem("axiom_refresh_token");
        localStorage.removeItem("axiom_user");
      }
    }
  },
}));
