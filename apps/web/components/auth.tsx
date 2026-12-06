"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import { getSupabase } from "@/lib/supabase";
import { api } from "@/lib/api";
import type { Me } from "@/lib/types";

type AuthState = {
  ready: boolean;
  session: Session | null;
  me: Me | null;
  meError: string | null;
  refreshMe: () => Promise<void>;
  signOut: () => Promise<void>;
};

const Ctx = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  const [me, setMe] = useState<Me | null>(null);
  const [meError, setMeError] = useState<string | null>(null);

  const refreshMe = useCallback(async () => {
    try {
      setMeError(null);
      setMe(await api.me());
    } catch (e) {
      setMeError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    const sb = getSupabase();
    sb.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setReady(true);
    });
    const { data: sub } = sb.auth.onAuthStateChange((_evt, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (session?.user?.id) refreshMe();
    else setMe(null);
  }, [session?.user?.id, refreshMe]);

  const signOut = useCallback(async () => {
    await getSupabase().auth.signOut();
    setMe(null);
  }, []);

  return <Ctx.Provider value={{ ready, session, me, meError, refreshMe, signOut }}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useAuth outside provider");
  return v;
}
