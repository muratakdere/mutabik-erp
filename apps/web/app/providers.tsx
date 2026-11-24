'use client';

import { createContext, ReactNode, useContext, useEffect, useMemo, useState } from 'react';

const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3000/api';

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

type LoginResponse = {
  accessToken: string;
  user: AuthUser;
  memberships: LoginMembership[];
};

type AuthContextValue = {
  accessToken: string | null;
  user: AuthUser | null;
  organizations: Organization[];
  isLoading: boolean;
  login: (email: string, password: string) => Promise<void>;
  refreshSession: () => Promise<boolean>;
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
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  async function login(email: string, password: string) {
    const response = await fetch(`${apiUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ email, password }),
    });

    if (!response.ok) {
      throw new Error(await readError(response));
    }

    const data = (await response.json()) as LoginResponse;
    setAccessToken(data.accessToken);
    setUser(data.user);
    setOrganizations(
      data.memberships.map((membership) => ({
        id: membership.organizationId,
        name: membership.organizationName,
        slug: membership.organizationSlug,
        role: membership.role,
      })),
    );
  }

  async function refreshSession() {
    const response = await fetch(`${apiUrl}/auth/refresh`, {
      method: 'POST',
      credentials: 'include',
    });

    if (!response.ok) {
      setAccessToken(null);
      setUser(null);
      setOrganizations([]);
      return false;
    }

    const data = (await response.json()) as { accessToken: string };
    const authHeaders = {
      Authorization: `Bearer ${data.accessToken}`,
    };
    const [userResponse, organizationsResponse] = await Promise.all([
      fetch(`${apiUrl}/auth/me`, { headers: authHeaders }),
      fetch(`${apiUrl}/organizations`, { headers: authHeaders }),
    ]);

    if (!userResponse.ok || !organizationsResponse.ok) {
      setAccessToken(null);
      setUser(null);
      setOrganizations([]);
      return false;
    }

    setAccessToken(data.accessToken);
    setUser((await userResponse.json()) as AuthUser);
    setOrganizations((await organizationsResponse.json()) as Organization[]);
    return true;
  }

  async function logout() {
    await fetch(`${apiUrl}/auth/logout`, {
      method: 'POST',
      credentials: 'include',
    });
    setAccessToken(null);
    setUser(null);
    setOrganizations([]);
  }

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
  }, []);

  const value = useMemo(
    () => ({
      accessToken,
      user,
      organizations,
      isLoading,
      login,
      refreshSession,
      logout,
    }),
    [accessToken, user, organizations, isLoading],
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
