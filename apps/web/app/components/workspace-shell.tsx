'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useAuth } from '../providers';

const navigationItems = [
  { href: '/members', label: 'Kullanıcılar', icon: 'members' },
  { href: '/reports', label: 'Raporlar', icon: 'reports' },
  { href: '/dashboard', label: 'Genel bakış', icon: 'dashboard' },
  { href: '/products', label: 'Ürünler', icon: 'products' },
  { href: '/customers', label: 'Müşteriler', icon: 'customers' },
  { href: '/suppliers', label: 'Tedarikçiler', icon: 'suppliers' },
  { href: '/sales-orders', label: 'Satış', icon: 'sales' },
  { href: '/purchase-orders', label: 'Satın alma', icon: 'purchases' },
  { href: '/warehouses', label: 'Depolar', icon: 'warehouses' },
  { href: '/inventory', label: 'Stok yönetimi', icon: 'inventory' },
] as const;

function NavigationLinks({ onNavigate, collapsed = false }: { onNavigate?: () => void; collapsed?: boolean }) {
  const pathname = usePathname();
  const { organizations, activeOrganizationId } = useAuth();
  const activeRole = organizations.find((organization) => organization.id === activeOrganizationId)?.role;
  const visibleItems = navigationItems.filter(
    (item) => item.href !== '/members' || activeRole === 'OWNER' || activeRole === 'ADMIN',
  );

  return (
    <nav aria-label="Ana gezinme" className="space-y-1">
      {visibleItems.map((item) => {
        const isActive =
          pathname === item.href || pathname.startsWith(`${item.href}/`);

        return (
          <Link
            aria-current={isActive ? 'page' : undefined}
            className={`flex items-center rounded-xl py-2.5 text-sm font-medium transition ${collapsed ? 'justify-center px-2' : 'gap-3 px-3'} ${
              isActive
                ? 'bg-blue-50 text-blue-700'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
            href={item.href}
            key={item.href}
            onClick={onNavigate}
            title={collapsed ? item.label : undefined}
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
              ) : item.icon === 'members' ? (
                <>
                  <circle cx="9" cy="8" r="3" />
                  <path d="M3 20v-1a6 6 0 0 1 12 0v1M16 11a3 3 0 1 0 0-6M18 14a5 5 0 0 1 3 5v1" />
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
            <span className={collapsed ? 'sr-only' : undefined}>{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}

function Sidebar({ onNavigate, collapsed = false, onToggle }: { onNavigate?: () => void; collapsed?: boolean; onToggle?: () => void }) {
  return (
    <>
      <div className={`flex h-16 items-center border-b border-slate-200 ${collapsed ? 'gap-1 px-1' : 'gap-3 px-5'}`}>
        <div className={`flex shrink-0 items-center justify-center rounded-xl bg-blue-600 text-sm font-bold text-white ${collapsed ? 'h-8 w-8' : 'h-9 w-9'}`} title={collapsed ? 'Mutabık' : undefined}>
          M
        </div>
        {!collapsed ? <div className="min-w-0 flex-1">
          <p className="font-semibold tracking-tight text-slate-900">Mutabık</p>
          <p className="text-xs text-slate-500">İşletme yönetimi</p>
        </div> : null}
        {onToggle ? (
          <button
            aria-label={collapsed ? 'Menüyü genişlet' : 'Menüyü daralt'}
            aria-expanded={!collapsed}
            className={`flex shrink-0 items-center justify-center rounded-lg text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-100 ${collapsed ? 'h-6 w-6' : 'h-8 w-8'}`}
            onClick={onToggle}
            title={collapsed ? 'Menüyü genişlet' : 'Menüyü daralt'}
            type="button"
          >
            <svg aria-hidden="true" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
              <rect height="16" rx="2" width="18" x="3" y="4" />
              <path d="M9 4v16" />
              <path d={collapsed ? 'm13 9 3 3-3 3' : 'm17 9-3 3 3 3'} />
            </svg>
          </button>
        ) : null}
      </div>
      <div className={collapsed ? 'px-2 py-6' : 'px-3 py-6'}>
        {!collapsed ? <p className="mb-3 px-3 text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">
          Çalışma alanı
        </p> : null}
        <NavigationLinks collapsed={collapsed} onNavigate={onNavigate} />
      </div>
      {!collapsed ? <div className="mt-auto border-t border-slate-200 p-4">
        <p className="text-xs leading-5 text-slate-500">
          Satış, satın alma ve stok süreçlerini tek yerde yönetin.
        </p>
      </div> : null}
    </>
  );
}

export function WorkspaceShell({ children }: { children: ReactNode }) {
  const { user, organizations, activeOrganizationId, isLoading, selectOrganization, logout } =
    useAuth();
  const router = useRouter();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [organizationError, setOrganizationError] = useState('');
  const accountMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      try {
        setSidebarCollapsed(window.localStorage.getItem('mutabik:sidebar-collapsed') === 'true');
      } catch {
        // Browser storage may be disabled; the menu still works for this visit.
      }
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  function toggleSidebar() {
    const next = !sidebarCollapsed;
    setSidebarCollapsed(next);
    try {
      window.localStorage.setItem('mutabik:sidebar-collapsed', String(next));
    } catch {
      // Keep the current menu choice even if it cannot be persisted.
    }
  }

  useEffect(() => {
    function closeOnOutsideClick(event: PointerEvent) {
      if (!accountMenuRef.current?.contains(event.target as Node)) setAccountMenuOpen(false);
    }
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') setAccountMenuOpen(false);
    }
    document.addEventListener('pointerdown', closeOnOutsideClick);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsideClick);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, []);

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
    setAccountMenuOpen(false);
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
      <aside className={`sticky top-0 hidden h-screen shrink-0 flex-col border-r border-slate-200 bg-white transition-[width] duration-200 lg:flex ${sidebarCollapsed ? 'w-[72px]' : 'w-64'}`}>
        <Sidebar collapsed={sidebarCollapsed} onToggle={toggleSidebar} />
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
              <label className="flex min-w-0 items-center gap-3">
                <span className="hidden text-right sm:block">
                  <span className="block text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-400">Çalışma alanı</span>
                  <span className="block text-xs font-medium text-slate-600">Aktif şirket</span>
                </span>
                <select
                  aria-label="Aktif şirket"
                  className="min-w-0 max-w-[160px] truncate rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm font-medium text-slate-800 shadow-sm outline-none transition hover:border-slate-300 focus:border-blue-500 focus:ring-2 focus:ring-blue-100 sm:max-w-[260px]"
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

            <div className="relative shrink-0" ref={accountMenuRef}>
              <button
                aria-expanded={accountMenuOpen}
                aria-controls="account-options"
                aria-label="Hesap menüsünü aç"
                className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white p-1.5 pr-2 text-left shadow-sm transition hover:border-slate-300 hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-blue-100 sm:gap-3 sm:pr-3"
                onClick={() => setAccountMenuOpen((open) => !open)}
                type="button"
              >
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-100 text-xs font-bold uppercase text-blue-700">
                  {user.firstName.charAt(0)}{user.lastName.charAt(0)}
                </span>
                <span className="hidden max-w-36 truncate text-sm font-semibold text-slate-800 sm:block">
                  {user.firstName} {user.lastName}
                </span>
                <svg aria-hidden="true" className="h-4 w-4 text-slate-400" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                  <path d="m6 9 6 6 6-6" />
                </svg>
              </button>
              {accountMenuOpen ? (
                <div className="absolute right-0 top-[calc(100%+0.5rem)] z-50 w-[min(18rem,calc(100vw-2rem))] rounded-2xl border border-slate-200 bg-white p-2 shadow-xl" id="account-options">
                  <div className="border-b border-slate-100 px-3 py-3">
                    <p className="truncate text-sm font-semibold text-slate-900">{user.firstName} {user.lastName}</p>
                    <p className="mt-0.5 truncate text-xs text-slate-500">{user.email}</p>
                  </div>
                  <Link className="mt-1 block rounded-lg px-3 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-900" href="/profile" onClick={() => setAccountMenuOpen(false)}>
                    Profil ve güvenlik
                  </Link>
                  <button className="block w-full rounded-lg px-3 py-2.5 text-left text-sm font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-900" onClick={() => void handleLogout()} type="button">
                    Çıkış yap
                  </button>
                </div>
              ) : null}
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
