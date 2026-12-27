import { STORAGE_KEYS } from "@/constants/storage";
import type { AuthSession, SessionUser } from "@/types/auth";

const SESSION_KEY = STORAGE_KEYS.SESSION;

const listeners = new Set<() => void>();

export const subscribeSession = (listener: () => void) => {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key === SESSION_KEY || event.key === null) listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
};

const notifySession = () => {
  listeners.forEach((listener) => listener());
};

export const getSession = (): AuthSession | null => {
  try {
    return JSON.parse(
      localStorage.getItem(SESSION_KEY) || "null",
    ) as AuthSession | null;
  } catch {
    return null;
  }
};

export const setSession = (session: AuthSession) => {
  localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  notifySession();
};

export const clearSession = () => {
  localStorage.removeItem(SESSION_KEY);
  notifySession();
};

export const getAccessToken = () => getSession()?.accessToken;

export const getSessionUser = (): SessionUser | null =>
  getSession()?.user ?? null;
