import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { AuthContext } from "@/auth/authContext";
import {
  clearSession,
  getSession,
  getSessionUser,
  setSession,
  subscribeSession,
} from "@/auth/session";
import { fetchMe, loginRequest, logoutRequest } from "@/services/authService";
import type { SessionUser } from "@/types/auth";

type AuthProviderProps = {
  children: ReactNode;
};

export const AuthProvider = ({ children }: AuthProviderProps) => {
  const [user, setUser] = useState<SessionUser | null>(getSessionUser());
  const [isReady, setIsReady] = useState(false);

  useEffect(() => {
    const unsubscribe = subscribeSession(() => {
      setUser(getSessionUser());
    });

    const hydrate = async () => {
      const session = getSession();
      if (!session) {
        setIsReady(true);
        return;
      }

      try {
        const { user: me } = await fetchMe({ skipAuthRedirect: true });
        setSession({ accessToken: session.accessToken, user: me });
      } catch {
        clearSession();
      } finally {
        setIsReady(true);
      }
    };

    void hydrate();
    return unsubscribe;
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    const session = await loginRequest(email, password);
    setSession(session);
  }, []);

  const logout = useCallback(async () => {
    try {
      await logoutRequest();
    } catch {
      // Clear locally even if the API call fails.
    } finally {
      clearSession();
    }
  }, []);

  const value = useMemo(
    () => ({
      user,
      isAuthenticated: Boolean(user),
      isReady,
      login,
      logout,
    }),
    [user, isReady, login, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};
