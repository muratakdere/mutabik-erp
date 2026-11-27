'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { useAuth } from '../providers';

const navigationItems = [
  { href: '/reports', label: 'Raporlar', icon: 'reports' },
  { href: '/dashboard', label: 'Genel bakış', icon: 'dashboard' },
  { href: '/products', label: 'Ürünler', icon: 'products' },
  { href: '/customers', label: 'Müşteriler', icon: 'customers' },
  { href: '/suppliers', label: 'Tedarikçiler', icon: 'suppliers' },
  { href: '/sales-orders', label: 'Satış', icon: 'sales' },
  { href: '/purchase-orders', label: 'Satın alma', icon: 'purchases' },
  { href: '/warehouses', label: 'Depolar', icon: 'warehouses' },
  { href: '/inventory', label: 'Stok ve depo', icon: 'inventory' },
] as const;

function NavigationLinks({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();

  return (
    <nav aria-label="Ana gezinme" className="space-y-1">
      {navigationItems.map((item) => {
        const isActive =
          pathname === item.href || pathname.startsWith(`${item.href}/`);

        return (
          <Link
            aria-current={isActive ? 'page' : undefined}
            className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition ${
              isActive
                ? 'bg-blue-50 text-blue-700'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
            href={item.href}
            key={item.href}
            onClick={onNavigate}
          >
            <svg
              aria-hidden="true"
              className="h-5 w-5 shrink-0"
              fill="none"
              stroke="currentColor"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="1.8"
              viewBox="0 0 24 24"
            >
              {item.icon === 'dashboard' ? (
                <>
                  <rect height="7" rx="1.5" width="8" x="3" y="3" />
                  <rect height="11" rx="1.5" width="8" x="13" y="3" />
                  <rect height="7" rx="1.5" width="8" x="3" y="14" />
                  <rect height="7" rx="1.5" width="8" x="13" y="14" />
                </>
              ) : item.icon === 'products' ? (
                <>
                  <rect height="15" rx="2" width="16" x="4" y="5" />
                  <path d="M8 10h8M8 14h5" />
                </>
              ) : item.icon === 'warehouses' ? (
                <>
                  <path d="m3 9 9-6 9 6v11H3V9Z" />
                  <path d="M8 20v-7h8v7M3 9h18" />
                </>
              ) : item.icon === 'customers' ? (
                <>
                  <circle cx="9" cy="8" r="3" />
                  <path d="M3 20v-1a6 6 0 0 1 12 0v1M16 5a3 3 0 0 1 0 6M18 14a5 5 0 0 1 3 5v1" />
                </>
              ) : item.icon === 'suppliers' ? (
                <>
                  <path d="M4 20V7l8-4 8 4v13M8 20v-5h8v5M8 9h.01M12 9h.01M16 9h.01" />
                </>
              ) : item.icon === 'purchases' ? (
                <>
                  <path d="M3 7h18M5 7l1 14h12l1-14M9 7V4h6v3M9 11v6M15 11v6" />
                </>
              ) : item.icon === 'sales' ? (
                <>
                  <path d="M4 5h16v14H4zM8 9h8M8 13h5M8 17h3" />
                  <path d="m15 15 2 2 4-5" />
                </>
              ) : item.icon === 'reports' ? (
                <>
                  <path d="M4 19h16" />
                  <path d="M7 16v-5M12 16V5M17 16V8" />
                </>
              ) : (
                <>
                  <path d="m3 7 9-4 9 4-9 4-9-4Z" />
                  <path d="M3 7v10l9 4 9-4V7" />
                  <path d="M12 11v10" />
                </>
              )}
            </svg>
            <span>{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}

function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <>
      <div className="flex h-16 items-center gap-3 border-b border-slate-200 px-5">
        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-600 text-sm font-bold text-white">
          M
        </div>
        <div>
          <p className="font-semibold tracking-tight text-slate-900">Mutabık</p>
          <p className="text-xs text-slate-500">İşletme yönetimi</p>
        </div>
      </div>
      <div className="px-3 py-6">
        <p className="mb-3 px-3 text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">
          Çalışma alanı
        </p>
        <NavigationLinks onNavigate={onNavigate} />
      </div>
      <div className="mt-auto border-t border-slate-200 p-4">
        <p className="text-xs leading-5 text-slate-500">
          Satış, satın alma ve stok süreçlerini tek yerde yönetin.
        </p>
      </div>
    </>
  );
}

export function WorkspaceShell({ children }: { children: ReactNode }) {
  const { user, organizations, activeOrganizationId, isLoading, selectOrganization, logout } =
    useAuth();
  const router = useRouter();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [organizationError, setOrganizationError] = useState('');

  useEffect(() => {
    if (!isLoading && !user) router.replace('/login');
  }, [isLoading, router, user]);

  async function handleOrganizationChange(organizationId: string) {
    if (!organizationId || organizationId === activeOrganizationId) return;
    setOrganizationError('');

    try {
      await selectOrganization(organizationId);
    } catch (error) {
      setOrganizationError(
        error instanceof Error ? error.message : 'Şirket değiştirilemedi.',
      );
    }
  }

  async function handleLogout() {
    try {
      await logout();
    } catch {
      // Auth state is cleared locally even if remote revocation fails.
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
    <div className="min-h-screen bg-slate-50 lg:flex">
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col border-r border-slate-200 bg-white lg:flex">
        <Sidebar />
      </aside>

      {mobileMenuOpen ? (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button
            aria-label="Menüyü kapat"
            className="absolute inset-0 h-full w-full bg-slate-950/40"
            onClick={() => setMobileMenuOpen(false)}
            type="button"
          />
          <aside className="relative flex h-full w-72 flex-col bg-white shadow-xl">
            <div className="flex items-center justify-end border-b border-slate-200 px-4 py-3">
              <button
                aria-label="Menüyü kapat"
                className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"
                onClick={() => setMobileMenuOpen(false)}
                type="button"
              >
                <span aria-hidden="true">✕</span>
              </button>
            </div>
            <Sidebar onNavigate={() => setMobileMenuOpen(false)} />
          </aside>
        </div>
      ) : null}

      <div className="flex min-h-screen min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
          <div className="flex min-h-16 items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
            <div className="flex min-w-0 items-center gap-3">
              <button
                aria-label="Menüyü aç"
                className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50 lg:hidden"
                onClick={() => setMobileMenuOpen(true)}
                type="button"
              >
                <svg aria-hidden="true" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                  <path d="M4 6h16M4 12h16M4 18h16" />
                </svg>
              </button>
              <label className="flex min-w-0 items-center gap-2 text-xs font-medium text-slate-500 sm:text-sm">
                <span className="hidden sm:inline">Şirket</span>
                <select
                  aria-label="Aktif şirket"
                  className="max-w-[190px] truncate rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 sm:max-w-xs"
                  onChange={(event) => void handleOrganizationChange(event.target.value)}
                  value={activeOrganizationId ?? ''}
                >
                  <option value="">Şirket seç</option>
                  {organizations.map((organization) => (
                    <option key={organization.id} value={organization.id}>
                      {organization.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="flex shrink-0 items-center gap-3">
              <div className="hidden text-right sm:block">
                <p className="text-sm font-medium text-slate-800">
                  {user.firstName} {user.lastName}
                </p>
                <p className="text-xs text-slate-500">{user.email}</p>
              </div>
              <button
                className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-600 transition hover:bg-slate-50 hover:text-slate-900"
                onClick={handleLogout}
                type="button"
              >
                Çıkış
              </button>
            </div>
          </div>
          {organizationError ? (
            <p className="border-t border-red-100 bg-red-50 px-6 py-2 text-sm text-red-700">
              {organizationError}
            </p>
          ) : null}
        </header>

        <main className="min-w-0 flex-1">{children}</main>
      </div>
    </div>
  );
}
