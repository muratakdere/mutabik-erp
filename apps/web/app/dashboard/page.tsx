'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useAuth } from '../providers';

type DashboardSummary = {
  revenue: { amount: string; currency: string };
  salesOrders: { total: number };
  purchaseOrders: { total: number };
  inventory: {
    estimatedValue: string;
    productCount: number;
    lowStockCount: number;
  };
};

type SummaryState = {
  organizationId: string;
  status: 'loading' | 'success' | 'error';
  data?: DashboardSummary;
  message?: string;
};

type LowStockReport = {
  data: Array<{
    productId: string;
    sku: string;
    productName: string;
    warehouseId: string;
    warehouseName: string;
    onHand: string;
    reserved: string;
    available: string;
    reorderPoint: string;
    shortage: string;
  }>;
  meta: { total: number };
};

type LowStockState = {
  organizationId: string;
  status: 'loading' | 'success' | 'error';
  data?: LowStockReport;
  message?: string;
};

type InventoryMovements = {
  data: Array<{
    id: string;
    type: string;
    quantity: string;
    onHandDelta: string;
    reservedDelta: string;
    reason: string | null;
    createdAt: string;
    product: { id: string; sku: string; name: string };
    warehouse: { id: string; code: string; name: string };
  }>;
  meta: { total: number };
};

type MovementState = {
  organizationId: string;
  status: 'loading' | 'success' | 'error';
  data?: InventoryMovements;
  message?: string;
};

const movementLabels: Record<string, string> = {
  PURCHASE_RECEIPT: 'Satın alma kabulü',
  SALE_SHIPMENT: 'Satış sevkiyatı',
  CUSTOMER_RETURN: 'Müşteri iadesi',
  SUPPLIER_RETURN: 'Tedarikçi iadesi',
  TRANSFER_IN: 'Depo transfer girişi',
  TRANSFER_OUT: 'Depo transfer çıkışı',
  ADJUSTMENT: 'Stok düzeltmesi',
  RESERVATION: 'Stok rezervasyonu',
  RESERVATION_RELEASE: 'Rezervasyon kaldırma',
};

export default function DashboardPage() {
  const {
    user,
    organizations,
    activeOrganizationId,
    isLoading,
    selectOrganization,
    logout,
  } = useAuth();
  const router = useRouter();
  const [organizationError, setOrganizationError] = useState('');
  const [summaryState, setSummary] = useState<SummaryState | null>(null);
  const [lowStockState, setLowStock] = useState<LowStockState | null>(null);
  const [movementState, setMovementState] = useState<MovementState | null>(null);
  const [period, setPeriod] = useState<'30d' | '90d' | 'all'>('30d');

  useEffect(() => {
    if (!isLoading && !user) {
      router.replace('/login');
    }
  }, [isLoading, router, user]);

  useEffect(() => {
    if (!activeOrganizationId) {
      return;
    }

    const organizationId = activeOrganizationId;
    const selectedPeriod = period;
    const abortController = new AbortController();
    async function loadSummary() {
      try {
        const query = new URLSearchParams();
        if (selectedPeriod !== 'all') {
          const days = selectedPeriod === '30d' ? 30 : 90;
          const to = new Date();
          const from = new Date(to.getTime() - days * 24 * 60 * 60 * 1000);
          query.set('from', from.toISOString());
          query.set('to', to.toISOString());
        }
        const queryString = query.toString();
        const response = await fetch(
          `/api/dashboard/summary${queryString ? `?${queryString}` : ''}`,
          {
            cache: 'no-store',
            signal: abortController.signal,
          },
        );
        const data = (await response.json().catch(() => null)) as
          | (DashboardSummary & { message?: string })
          | null;

        if (!response.ok || !data) {
          throw new Error(data?.message ?? 'Dashboard verileri alınamadı.');
        }

        setSummary({
          organizationId,
          status: 'success',
          data,
        });
      } catch (error) {
        if (!abortController.signal.aborted) {
          setSummary({
            organizationId,
            status: 'error',
            message:
              error instanceof Error
                ? error.message
                : 'Dashboard verileri alınamadı.',
          });
        }
      }
    }

    void loadSummary();
    return () => abortController.abort();
  }, [activeOrganizationId, period]);

  useEffect(() => {
    if (!activeOrganizationId) {
      return;
    }

    const organizationId = activeOrganizationId;
    const abortController = new AbortController();

    async function loadLowStock() {
      try {
        const response = await fetch('/api/dashboard/low-stock', {
          cache: 'no-store',
          signal: abortController.signal,
        });
        const data = (await response.json().catch(() => null)) as
          | (LowStockReport & { message?: string })
          | null;

        if (!response.ok || !data) {
          throw new Error(data?.message ?? 'Düşük stok raporu alınamadı.');
        }

        setLowStock({ organizationId, status: 'success', data });
      } catch (error) {
        if (!abortController.signal.aborted) {
          setLowStock({
            organizationId,
            status: 'error',
            message:
              error instanceof Error
                ? error.message
                : 'Düşük stok raporu alınamadı.',
          });
        }
      }
    }

    void loadLowStock();
    return () => abortController.abort();
  }, [activeOrganizationId]);

  useEffect(() => {
    if (!activeOrganizationId) {
      return;
    }

    const organizationId = activeOrganizationId;
    const abortController = new AbortController();

    async function loadMovements() {
      try {
        const response = await fetch('/api/dashboard/recent-movements', {
          cache: 'no-store',
          signal: abortController.signal,
        });
        const data = (await response.json().catch(() => null)) as
          | (InventoryMovements & { message?: string })
          | null;

        if (!response.ok || !data) {
          throw new Error(data?.message ?? 'Stok hareketleri alınamadı.');
        }

        setMovementState({ organizationId, status: 'success', data });
      } catch (error) {
        if (!abortController.signal.aborted) {
          setMovementState({
            organizationId,
            status: 'error',
            message:
              error instanceof Error
                ? error.message
                : 'Stok hareketleri alınamadı.',
          });
        }
      }
    }

    void loadMovements();
    return () => abortController.abort();
  }, [activeOrganizationId]);

  const currentSummaryState =
    summaryState?.organizationId === activeOrganizationId
      ? summaryState
      : activeOrganizationId
        ? ({ organizationId: activeOrganizationId, status: 'loading' } satisfies SummaryState)
        : null;
  const summary = currentSummaryState?.data;
  const currentLowStockState =
    lowStockState?.organizationId === activeOrganizationId
      ? lowStockState
      : activeOrganizationId
        ? ({ organizationId: activeOrganizationId, status: 'loading' } satisfies LowStockState)
        : null;
  const currentMovementState =
    movementState?.organizationId === activeOrganizationId
      ? movementState
      : activeOrganizationId
        ? ({ organizationId: activeOrganizationId, status: 'loading' } satisfies MovementState)
        : null;

  async function handleLogout() {
    try {
      await logout();
    } catch {
      // Auth state is cleared locally even if the remote revocation fails.
    } finally {
      router.replace('/login');
    }
  }

  async function handleSelectOrganization(organizationId: string) {
    setOrganizationError('');

    try {
      await selectOrganization(organizationId);
    } catch (error) {
      setOrganizationError(
        error instanceof Error ? error.message : 'Şirket seçilemedi.',
      );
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
          <div className="flex items-center gap-3">
            <Link
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
              href="/inventory"
            >
              Stokları görüntüle
            </Link>
            <button
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
              onClick={handleLogout}
              type="button"
            >
              Çıkış yap
            </button>
          </div>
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
                <button
                  className="mt-4 rounded-lg bg-blue-600 px-3 py-2 text-sm font-medium text-white transition hover:bg-blue-700 disabled:cursor-default disabled:bg-emerald-600"
                  disabled={activeOrganizationId === organization.id}
                  onClick={() => void handleSelectOrganization(organization.id)}
                  type="button"
                >
                  {activeOrganizationId === organization.id
                    ? 'Seçili şirket'
                    : 'Bu şirkete geç'}
                </button>
              </article>
            ))}
          </div>
          {organizationError ? (
            <p className="mt-4 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">
              {organizationError}
            </p>
          ) : null}
        </section>

        {activeOrganizationId ? (
          <section className="mt-8">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-lg font-semibold text-slate-900">Genel bakış</h2>
              <label className="flex items-center gap-2 text-sm text-slate-600">
                Dönem
                <select
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900"
                  onChange={(event) =>
                    setPeriod(event.target.value as '30d' | '90d' | 'all')
                  }
                  value={period}
                >
                  <option value="30d">Son 30 gün</option>
                  <option value="90d">Son 90 gün</option>
                  <option value="all">Tüm zamanlar</option>
                </select>
              </label>
            </div>
            {currentSummaryState?.status === 'loading' ? (
              <p className="mt-4 text-sm text-slate-600">Özet bilgiler yükleniyor...</p>
            ) : null}
            {currentSummaryState?.status === 'error' ? (
              <p className="mt-4 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">
                {currentSummaryState.message}
              </p>
            ) : null}
            {summary ? (
              <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                  <p className="text-sm text-slate-600">Ciro</p>
                  <p className="mt-2 text-2xl font-bold text-slate-900">
                    {new Intl.NumberFormat('tr-TR', {
                      style: 'currency',
                      currency: summary.revenue.currency,
                    }).format(Number(summary.revenue.amount))}
                  </p>
                </article>
                <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                  <p className="text-sm text-slate-600">Satış siparişleri</p>
                  <p className="mt-2 text-2xl font-bold text-slate-900">
                    {summary.salesOrders.total}
                  </p>
                </article>
                <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                  <p className="text-sm text-slate-600">Satın alma siparişleri</p>
                  <p className="mt-2 text-2xl font-bold text-slate-900">
                    {summary.purchaseOrders.total}
                  </p>
                </article>
                <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                  <p className="text-sm text-slate-600">Stok değeri (tahmini)</p>
                  <p className="mt-2 text-2xl font-bold text-slate-900">
                    {new Intl.NumberFormat('tr-TR', {
                      style: 'currency',
                      currency: 'TRY',
                    }).format(Number(summary.inventory.estimatedValue))}
                  </p>
                  <p className="mt-2 text-xs text-slate-500">
                    {summary.inventory.productCount} ürün · {summary.inventory.lowStockCount} düşük stok
                  </p>
                </article>
              </div>
            ) : null}

            <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h3 className="font-semibold text-slate-900">Düşük stoktaki ürünler</h3>
                  {currentLowStockState?.status === 'success' ? (
                    <p className="mt-1 text-sm text-slate-600">
                      Toplam {currentLowStockState.data?.meta.total ?? 0} stok kaydı · İlk 5 gösteriliyor
                    </p>
                  ) : null}
                </div>
              </div>

              {currentLowStockState?.status === 'loading' ? (
                <p className="mt-4 text-sm text-slate-600">Stok raporu yükleniyor...</p>
              ) : null}
              {currentLowStockState?.status === 'error' ? (
                <p className="mt-4 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">
                  {currentLowStockState.message}
                </p>
              ) : null}
              {currentLowStockState?.status === 'success' &&
              currentLowStockState.data?.data.length === 0 ? (
                <p className="mt-4 text-sm text-slate-600">
                  Yeniden sipariş seviyesinin altında ürün bulunmuyor.
                </p>
              ) : null}
              {currentLowStockState?.status === 'success' &&
              currentLowStockState.data?.data.length ? (
                <div className="mt-4 overflow-x-auto">
                  <table className="w-full min-w-[640px] text-left text-sm">
                    <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                      <tr>
                        <th className="pb-3 pr-4 font-medium">Ürün</th>
                        <th className="pb-3 pr-4 font-medium">Depo</th>
                        <th className="pb-3 pr-4 font-medium">Eldeki</th>
                        <th className="pb-3 pr-4 font-medium">Rezerve</th>
                        <th className="pb-3 pr-4 font-medium">Kullanılabilir</th>
                        <th className="pb-3 font-medium">Eksik</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {currentLowStockState.data.data.map((item) => (
                        <tr key={`${item.productId}-${item.warehouseId}`}>
                          <td className="py-3 pr-4">
                            <p className="font-medium text-slate-900">{item.productName}</p>
                            <p className="text-xs text-slate-500">{item.sku}</p>
                          </td>
                          <td className="py-3 pr-4 text-slate-700">{item.warehouseName}</td>
                          <td className="py-3 pr-4 text-slate-700">{item.onHand}</td>
                          <td className="py-3 pr-4 text-slate-700">{item.reserved}</td>
                          <td className="py-3 pr-4 font-medium text-slate-900">{item.available}</td>
                          <td className="py-3 font-medium text-amber-700">{item.shortage}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : null}
            </section>

            <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div>
                <h3 className="font-semibold text-slate-900">Son stok hareketleri</h3>
                {currentMovementState?.status === 'success' ? (
                  <p className="mt-1 text-sm text-slate-600">
                    Toplam {currentMovementState.data?.meta.total ?? 0} hareket · Son 5 hareket gösteriliyor
                  </p>
                ) : null}
              </div>

              {currentMovementState?.status === 'loading' ? (
                <p className="mt-4 text-sm text-slate-600">Stok hareketleri yükleniyor...</p>
              ) : null}
              {currentMovementState?.status === 'error' ? (
                <p className="mt-4 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">
                  {currentMovementState.message}
                </p>
              ) : null}
              {currentMovementState?.status === 'success' &&
              currentMovementState.data?.data.length === 0 ? (
                <p className="mt-4 text-sm text-slate-600">Henüz stok hareketi bulunmuyor.</p>
              ) : null}
              {currentMovementState?.status === 'success' &&
              currentMovementState.data?.data.length ? (
                <div className="mt-4 overflow-x-auto">
                  <table className="w-full min-w-[720px] text-left text-sm">
                    <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                      <tr>
                        <th className="pb-3 pr-4 font-medium">İşlem</th>
                        <th className="pb-3 pr-4 font-medium">Ürün / depo</th>
                        <th className="pb-3 pr-4 font-medium">Miktar</th>
                        <th className="pb-3 pr-4 font-medium">Neden</th>
                        <th className="pb-3 font-medium">Tarih</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {currentMovementState.data.data.map((movement) => (
                        <tr key={movement.id}>
                          <td className="py-3 pr-4 font-medium text-slate-900">
                            {movementLabels[movement.type] ?? movement.type}
                          </td>
                          <td className="py-3 pr-4">
                            <p className="font-medium text-slate-900">{movement.product.name}</p>
                            <p className="text-xs text-slate-500">
                              {movement.product.sku} · {movement.warehouse.name}
                            </p>
                          </td>
                          <td className="py-3 pr-4 text-slate-700">{movement.quantity}</td>
                          <td className="py-3 pr-4 text-slate-700">{movement.reason ?? '—'}</td>
                          <td className="py-3 text-slate-700">
                            {new Intl.DateTimeFormat('tr-TR', {
                              dateStyle: 'short',
                              timeStyle: 'short',
                            }).format(new Date(movement.createdAt))}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : null}
            </section>
          </section>
        ) : null}
      </div>
    </main>
  );
}
