'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useAuth } from '../providers';

type InventoryBalanceList = {
  data: Array<{
    id: string;
    product: { id: string; sku: string; name: string };
    warehouse: { id: string; code: string; name: string };
    onHand: string;
    reserved: string;
    available: string;
  }>;
  meta: { page: number; limit: number; total: number; totalPages: number };
};

type InventoryState =
  | { organizationId: string; page: number; status: 'loading' }
  | {
      organizationId: string;
      page: number;
      status: 'success';
      data: InventoryBalanceList;
    }
  | {
      organizationId: string;
      page: number;
      status: 'error';
      message: string;
    };

function formatQuantity(value: string) {
  return new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 3 }).format(
    Number(value),
  );
}

export default function InventoryPage() {
  const { user, activeOrganizationId, isLoading } = useAuth();
  const router = useRouter();
  const [page, setPage] = useState(1);
  const [inventoryState, setInventoryState] = useState<InventoryState | null>(null);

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
    const requestedPage = page;
    const abortController = new AbortController();

    async function loadBalances() {
      try {
        const response = await fetch(
          `/api/inventory/balances?page=${requestedPage}`,
          { cache: 'no-store', signal: abortController.signal },
        );
        const data = (await response.json().catch(() => null)) as
          | (InventoryBalanceList & { message?: string })
          | null;

        if (!response.ok || !data) {
          throw new Error(data?.message ?? 'Stok bakiyeleri alınamadı.');
        }

        setInventoryState({
          organizationId,
          page: requestedPage,
          status: 'success',
          data,
        });
      } catch (error) {
        if (!abortController.signal.aborted) {
          setInventoryState({
            organizationId,
            page: requestedPage,
            status: 'error',
            message:
              error instanceof Error
                ? error.message
                : 'Stok bakiyeleri alınamadı.',
          });
        }
      }
    }

    void loadBalances();
    return () => abortController.abort();
  }, [activeOrganizationId, page]);

  const currentState =
    inventoryState?.organizationId === activeOrganizationId &&
    inventoryState.page === page
      ? inventoryState
      : activeOrganizationId
        ? ({ organizationId: activeOrganizationId, page, status: 'loading' } satisfies InventoryState)
        : null;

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
        <header className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div>
            <p className="text-sm font-semibold uppercase tracking-[0.2em] text-blue-600">
              Mutabık · Stok
            </p>
            <h1 className="mt-2 text-2xl font-bold text-slate-900">Stok bakiyeleri</h1>
            <p className="mt-1 text-sm text-slate-600">
              Depo bazında eldeki, rezerve ve kullanılabilir miktarları görüntüle.
            </p>
          </div>
          <Link
            className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
            href="/dashboard"
          >
            Dashboard’a dön
          </Link>
        </header>

        {!activeOrganizationId ? (
          <p className="mt-6 rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-800">
            Stokları görüntülemek için önce dashboard’dan bir şirket seç.
          </p>
        ) : (
          <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            {currentState?.status === 'loading' ? (
              <p className="text-sm text-slate-600">Stok bakiyeleri yükleniyor...</p>
            ) : null}
            {currentState?.status === 'error' ? (
              <p className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">
                {currentState.message}
              </p>
            ) : null}
            {currentState?.status === 'success' ? (
              <>
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                  <p className="text-sm text-slate-600">
                    Toplam {currentState.data.meta.total} bakiye kaydı
                  </p>
                  <p className="text-sm text-slate-600">
                    Sayfa {currentState.data.meta.page} / {currentState.data.meta.totalPages || 1}
                  </p>
                </div>

                {currentState.data.data.length === 0 ? (
                  <p className="py-8 text-center text-sm text-slate-600">
                    Bu şirkette henüz stok bakiyesi bulunmuyor.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[720px] text-left text-sm">
                      <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                        <tr>
                          <th className="pb-3 pr-4 font-medium">Ürün</th>
                          <th className="pb-3 pr-4 font-medium">Depo</th>
                          <th className="pb-3 pr-4 font-medium">Eldeki</th>
                          <th className="pb-3 pr-4 font-medium">Rezerve</th>
                          <th className="pb-3 font-medium">Kullanılabilir</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {currentState.data.data.map((balance) => (
                          <tr key={balance.id}>
                            <td className="py-3 pr-4">
                              <p className="font-medium text-slate-900">{balance.product.name}</p>
                              <p className="text-xs text-slate-500">{balance.product.sku}</p>
                            </td>
                            <td className="py-3 pr-4">
                              <p className="text-slate-900">{balance.warehouse.name}</p>
                              <p className="text-xs text-slate-500">{balance.warehouse.code}</p>
                            </td>
                            <td className="py-3 pr-4 text-slate-700">{formatQuantity(balance.onHand)}</td>
                            <td className="py-3 pr-4 text-slate-700">{formatQuantity(balance.reserved)}</td>
                            <td className="py-3 font-medium text-slate-900">{formatQuantity(balance.available)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-4">
                  <button
                    className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 disabled:cursor-not-allowed disabled:opacity-50"
                    disabled={currentState.data.meta.page <= 1}
                    onClick={() => setPage((currentPage) => currentPage - 1)}
                    type="button"
                  >
                    Önceki
                  </button>
                  <button
                    className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 disabled:cursor-not-allowed disabled:opacity-50"
                    disabled={
                      currentState.data.meta.totalPages === 0 ||
                      currentState.data.meta.page >= currentState.data.meta.totalPages
                    }
                    onClick={() => setPage((currentPage) => currentPage + 1)}
                    type="button"
                  >
                    Sonraki
                  </button>
                </div>
              </>
            ) : null}
          </section>
        )}
      </div>
    </main>
  );
}
