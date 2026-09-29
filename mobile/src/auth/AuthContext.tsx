import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { api, ApiError, configureAuth, setSession } from "../api/client";
import { clearTokens, loadTokens, saveTokens } from "../api/tokenStorage";
import { DEV_AUTO_LOGIN } from "./devBypass";
import type {
  AuthResponse,
  OnboardingInput,
  OnboardingResponse,
  SignupInput,
  SignupResponse,
  User,
} from "../api/types";

type AuthState = {
  status: "loading" | "signedOut" | "onboarding" | "signedIn";
  user: User | null;
};

type AuthContextValue = AuthState & {
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (input: SignupInput) => Promise<SignupResponse>;
  resendCode: (email: string) => Promise<SignupResponse>;
  verifyEmail: (email: string, code: string) => Promise<void>;
  completeOnboarding: (input: OnboardingInput) => Promise<void>;
  finishOnboarding: () => void;
  updateUser: (user: User) => void;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<AuthState>({
    status: "loading",
    user: null,
  });

  const signOut = useCallback(async () => {
    setSession(null, null);
    await clearTokens();
    setState({ status: "signedOut", user: null });
  }, []);

  const signIn = useCallback(async (email: string, password: string) => {
    const auth = await api<AuthResponse>("/auth/login", {
      method: "POST",
      body: { email, password },
    });
    await saveTokens(auth.accessToken, auth.refreshToken);
    setSession(auth.accessToken, auth.refreshToken);
    setState({ status: "signedIn", user: auth.user });
  }, []);

  useEffect(() => {
    configureAuth({
      persist: saveTokens,
      onUnauthorized: () => {
        // A real API rejection means the stored session is no longer valid.
        void signOut();
      },
    });

    // Restore the session from the secure store on cold start. Returning users
    // skip onboarding entirely (they already went through it).
    (async () => {
      const tokens = await loadTokens();
      if (!tokens) {
        // DEV AUTO-LOGIN: first launch (or cleared session) signs in with the
        // seeded demo credentials so the app runs as a real account. See devBypass.ts.
        if (DEV_AUTO_LOGIN) {
          try {
            await signIn(DEV_AUTO_LOGIN.email, DEV_AUTO_LOGIN.password);
          } catch {
            setState({ status: "signedOut", user: null });
          }
          return;
        }
        setState({ status: "signedOut", user: null });
        return;
      }
      setSession(tokens.access, tokens.refresh);
      try {
        const { user } = await api<{ user: User }>("/auth/me");
        setState({ status: "signedIn", user });
      } catch (err) {
        // Only a 401 proves the stored session is invalid (refresh failed on
        // the server). Network failures — airplane mode, cold start offline,
        // server blip — must keep the session: signing out here would erase a
        // perfectly good login for anyone who opened the app before going
        // online, which is exactly the first-run experience for a new tester.
        if (err instanceof ApiError && err.status === 401) {
          await signOut();
        } else {
          // Offline with a stored session: enter the app and let the offline
          // queue / retry paths surface connectivity problems per screen.
          setState({ status: "signedIn", user: null });
        }
      }
    })();
  }, [signIn, signOut]);

  // Step 1: create the account (no tokens yet) — returns the
  // `pending_verification` payload so the UI can move to the code step.
  const signUp = useCallback(async (input: SignupInput) => {
    const res = await api<SignupResponse>("/auth/signup", {
      method: "POST",
      body: input,
    });
    return res;
  }, []);

  const resendCode = useCallback(async (email: string) => {
    const res = await api<SignupResponse>("/auth/resend-code", {
      method: "POST",
      body: { email },
    });
    return res;
  }, []);

  // Step 2: confirm the 6-digit code. Tokens are only issued here; the user
  // then lands in the role-specific onboarding flow (status "onboarding").
  const verifyEmail = useCallback(async (email: string, code: string) => {
    const auth = await api<AuthResponse>("/auth/verify", {
      method: "POST",
      body: { email, code },
    });
    await saveTokens(auth.accessToken, auth.refreshToken);
    setSession(auth.accessToken, auth.refreshToken);
    setState({ status: "onboarding", user: auth.user });
  }, []);

  // Step 3: commit onboarding metrics/goals/coach code in one Save.
  const completeOnboarding = useCallback(async (input: OnboardingInput) => {
    const res = await api<OnboardingResponse>("/onboarding", {
      method: "POST",
      body: input,
    });
    setState((s) => ({ ...s, user: res.user }));
  }, []);

  const finishOnboarding = useCallback(() => {
    setState((s) => ({ ...s, status: "signedIn" }));
  }, []);

  // Apply an updated profile (e.g. avatar photo) to the in-memory user.
  const updateUser = useCallback((user: User) => {
    setState((s) => ({ ...s, user }));
  }, []);

  const value = useMemo(
    () => ({
      ...state,
      signIn,
      signUp,
      resendCode,
      verifyEmail,
      completeOnboarding,
      finishOnboarding,
      updateUser,
      signOut,
    }),
    [
      state,
      signIn,
      signUp,
      resendCode,
      verifyEmail,
      completeOnboarding,
      finishOnboarding,
      updateUser,
      signOut,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
