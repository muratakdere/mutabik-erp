'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { useAuth } from '../providers';

export default function DashboardPage() {
  const { user, organizations, isLoading, logout } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!isLoading && !user) {
      router.replace('/login');
    }
  }, [isLoading, router, user]);

  async function handleLogout() {
    try {
      await logout();
    } catch {
      // Auth state is cleared locally even if the remote revocation fails.
    } finally {
      router.replace('/login');
    }
  }

  if (isLoading || !user) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-600">
        Oturum kontrol ediliyor...
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-slate-50 px-6 py-10">
      <div className="mx-auto max-w-5xl">
        <header className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div>
            <p className="text-sm font-semibold uppercase tracking-[0.2em] text-blue-600">
              Mutabık
            </p>
            <h1 className="mt-2 text-2xl font-bold text-slate-900">
              Hoş geldin, {user.firstName}
            </h1>
            <p className="mt-1 text-sm text-slate-600">{user.email}</p>
          </div>
          <button
            className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
            onClick={handleLogout}
            type="button"
          >
            Çıkış yap
          </button>
        </header>

        <section className="mt-8">
          <h2 className="text-lg font-semibold text-slate-900">Şirketlerin</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            {organizations.map((organization) => (
              <article
                className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
                key={organization.id}
              >
                <h3 className="font-semibold text-slate-900">{organization.name}</h3>
                <p className="mt-1 text-sm text-slate-600">{organization.slug}</p>
                <p className="mt-3 text-xs font-medium uppercase tracking-wide text-blue-700">
                  {organization.role}
                </p>
              </article>
            ))}
          </div>
        </section>
      </div>
    </main>
  );
}
