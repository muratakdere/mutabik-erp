'use client';

import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';

type AuthUser = {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
};

type Organization = {
  id: string;
  name: string;
  slug: string;
  role: string;
};

type LoginMembership = {
  organizationId: string;
  organizationName: string;
  organizationSlug: string;
  role: string;
};

type AuthContextValue = {
  user: AuthUser | null;
  organizations: Organization[];
  activeOrganizationId: string | null;
  isLoading: boolean;
  login: (email: string, password: string) => Promise<void>;
  refreshSession: () => Promise<boolean>;
  selectOrganization: (organizationId: string) => Promise<void>;
  logout: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

async function readError(response: Response) {
  const data = (await response.json().catch(() => null)) as
    | { message?: string | string[] }
    | null;
  const message = data?.message;

  return Array.isArray(message)
    ? message.join(', ')
    : message ?? 'İstek başarısız oldu.';
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [activeOrganizationId, setActiveOrganizationId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const clearAuthState = useCallback(() => {
    setUser(null);
    setOrganizations([]);
    setActiveOrganizationId(null);
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    const response = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
      cache: 'no-store',
    });

    if (!response.ok) {
      throw new Error(await readError(response));
    }

    const data = (await response.json()) as {
      user: AuthUser;
      memberships: LoginMembership[];
    };

    setUser(data.user);
    setActiveOrganizationId(null);
    setOrganizations(
      data.memberships.map((membership) => ({
        id: membership.organizationId,
        name: membership.organizationName,
        slug: membership.organizationSlug,
        role: membership.role,
      })),
    );
  }, []);

  const refreshSession = useCallback(async (): Promise<boolean> => {
    try {
      const response = await fetch('/api/auth/session', {
        cache: 'no-store',
      });

      if (!response.ok) {
        clearAuthState();
        return false;
      }

      const data = (await response.json()) as {
        user: AuthUser;
        organizations: Organization[];
        activeOrganizationId: string | null;
      };
      setUser(data.user);
      setOrganizations(data.organizations);
      setActiveOrganizationId(data.activeOrganizationId);
      return true;
    } catch {
      clearAuthState();
      return false;
    }
  }, [clearAuthState]);

  const selectOrganization = useCallback(async (organizationId: string) => {
    const response = await fetch('/api/auth/organization', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ organizationId }),
      cache: 'no-store',
    });

    if (!response.ok) {
      throw new Error(await readError(response));
    }

    const data = (await response.json()) as {
      organization: Organization;
    };
    setActiveOrganizationId(data.organization.id);
  }, []);

  const logout = useCallback(async () => {
    let response: Response | undefined;

    try {
      response = await fetch('/api/auth/logout', {
        method: 'POST',
        cache: 'no-store',
      });
    } finally {
      clearAuthState();
    }

    if (response && !response.ok) {
      throw new Error(await readError(response));
    }
  }, [clearAuthState]);

  useEffect(() => {
    let isMounted = true;

    async function initializeSession() {
      await refreshSession();

      if (isMounted) {
        setIsLoading(false);
      }
    }

    void initializeSession();

    return () => {
      isMounted = false;
    };
  }, [refreshSession]);

  const value = useMemo(
    () => ({
      user,
      organizations,
      activeOrganizationId,
      isLoading,
      login,
      refreshSession,
      selectOrganization,
      logout,
    }),
    [
      user,
      organizations,
      activeOrganizationId,
      isLoading,
      login,
      refreshSession,
      selectOrganization,
      logout,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);

  if (!context) {
    throw new Error('useAuth must be used inside AuthProvider.');
  }

  return context;
}
