'use client';

import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import Link from 'next/link';
import { useAuth } from '../../providers';

type PurchaseOrderStatus =
  | 'DRAFT'
  | 'APPROVED'
  | 'PARTIALLY_RECEIVED'
  | 'RECEIVED'
  | 'CANCELLED';

type PurchaseOrder = {
  id: string;
  orderNumber: string;
  status: PurchaseOrderStatus;
  supplier: { id: string; code: string; name: string };
  warehouse: { id: string; code: string; name: string };
  subtotal: string;
  taxTotal: string;
  grandTotal: string;
  createdAt: string;
};

type ListResponse = {
  data: PurchaseOrder[];
  meta: { page: number; limit: number; total: number; totalPages: number };
};

type PageState =
  | { key: string; status: 'error'; message: string }
  | { key: string; status: 'success'; result: ListResponse };

const statusOptions: { value: PurchaseOrderStatus | ''; label: string }[] = [
  { value: '', label: 'Tüm durumlar' },
  { value: 'DRAFT', label: 'Taslak' },
  { value: 'APPROVED', label: 'Onaylandı' },
  { value: 'PARTIALLY_RECEIVED', label: 'Kısmi teslim alındı' },
  { value: 'RECEIVED', label: 'Teslim alındı' },
  { value: 'CANCELLED', label: 'İptal edildi' },
];

const statusLabels: Record<PurchaseOrderStatus, string> = {
  DRAFT: 'Taslak',
  APPROVED: 'Onaylandı',
  PARTIALLY_RECEIVED: 'Kısmi teslim alındı',
  RECEIVED: 'Teslim alındı',
  CANCELLED: 'İptal edildi',
};

const statusStyles: Record<PurchaseOrderStatus, string> = {
  DRAFT: 'bg-slate-100 text-slate-700',
  APPROVED: 'bg-blue-50 text-blue-700',
  PARTIALLY_RECEIVED: 'bg-amber-50 text-amber-800',
  RECEIVED: 'bg-emerald-50 text-emerald-700',
  CANCELLED: 'bg-red-50 text-red-700',
};

const money = new Intl.NumberFormat('tr-TR', {
  style: 'currency',
  currency: 'TRY',
});

const date = new Intl.DateTimeFormat('tr-TR', { dateStyle: 'medium' });

export default function PurchaseOrdersPage() {
  const { activeOrganizationId } = useAuth();
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState('');
  const [statusInput, setStatusInput] = useState<PurchaseOrderStatus | ''>('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [appliedStatus, setAppliedStatus] = useState<PurchaseOrderStatus | ''>('');
  const [retryKey, setRetryKey] = useState(0);
  const [state, setState] = useState<PageState | null>(null);
  const requestKey = `${activeOrganizationId ?? ''}|${page}|${appliedStatus}|${appliedSearch}|${retryKey}`;

  useEffect(() => {
    if (!activeOrganizationId) return;
    const controller = new AbortController();

    async function loadPurchaseOrders() {
      const params = new URLSearchParams({ page: String(page), limit: '20' });
      if (appliedStatus) params.set('status', appliedStatus);
      if (appliedSearch) params.set('search', appliedSearch);

      try {
        const response = await fetch(`/api/purchase-orders?${params}`, {
          cache: 'no-store',
          signal: controller.signal,
        });
        const body = await response.json().catch(() => null) as
          | ListResponse
          | { message?: string | string[] }
          | null;
        if (!response.ok || !body || !('data' in body) || !Array.isArray(body.data)) {
          const message = body && 'message' in body ? body.message : undefined;
          throw new Error(
            Array.isArray(message)
              ? message.join(', ')
              : message ?? 'Satın alma siparişleri alınamadı.',
          );
        }
        setState({ key: requestKey, status: 'success', result: body });
      } catch (error) {
        if (!controller.signal.aborted) {
          setState({
            key: requestKey,
            status: 'error',
            message: error instanceof Error ? error.message : 'Satın alma siparişleri alınamadı.',
          });
        }
      }
    }

    void loadPurchaseOrders();
    return () => controller.abort();
  }, [activeOrganizationId, appliedSearch, appliedStatus, page, requestKey]);

  function applyFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPage(1);
    setAppliedSearch(searchInput.trim());
    setAppliedStatus(statusInput);
  }

  const current = state?.key === requestKey ? state : null;

  return (
    <div className="px-4 py-8 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-7xl">
        <header className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div>
            <p className="text-sm font-semibold uppercase tracking-[0.2em] text-blue-600">
              Mutabık · Satın alma
            </p>
            <h1 className="mt-2 text-2xl font-bold text-slate-900">Satın alma siparişleri</h1>
            <p className="mt-1 text-sm text-slate-600">
              Sipariş durumlarını ve tedarikçi teslimatlarını takip et.
            </p>
          </div>
          {activeOrganizationId ? (
            <Link className="rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-700" href="/purchase-orders/new">
              Yeni sipariş
            </Link>
          ) : null}
        </header>

        {!activeOrganizationId ? (
          <p className="mt-6 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            Siparişleri görüntülemek için üst menüden bir şirket seç.
          </p>
        ) : (
          <section
            aria-label="Satın alma siparişi listesi"
            className="mt-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
          >
            <form className="mb-5 flex flex-col gap-3 sm:flex-row" onSubmit={applyFilters}>
              <label className="flex-1 text-sm font-medium text-slate-700">
                Sipariş veya tedarikçi ara
                <input
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-normal outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                  maxLength={100}
                  onChange={(event) => setSearchInput(event.target.value)}
                  placeholder="Örn. PO-... veya tedarikçi adı"
                  value={searchInput}
                />
              </label>
              <label className="text-sm font-medium text-slate-700 sm:w-56">
                Durum
                <select
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-normal outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                  onChange={(event) => setStatusInput(event.target.value as PurchaseOrderStatus | '')}
                  value={statusInput}
                >
                  {statusOptions.map((option) => (
                    <option key={option.value || 'all'} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>
              <button
                className="self-end rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-300"
                type="submit"
              >
                Filtrele
              </button>
            </form>

            {current === null ? (
              <p aria-live="polite" className="py-8 text-sm text-slate-600">
                Satın alma siparişleri yükleniyor...
              </p>
            ) : current.status === 'error' ? (
              <div className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700" role="alert">
                <p>{current.message}</p>
                <button
                  className="mt-2 font-semibold underline"
                  onClick={() => setRetryKey((value) => value + 1)}
                  type="button"
                >
                  Tekrar dene
                </button>
              </div>
            ) : current.result.data.length === 0 ? (
              <div className="py-10 text-center">
                <h2 className="font-semibold text-slate-900">
                  {appliedSearch || appliedStatus
                    ? 'Filtrelerle eşleşen sipariş yok'
                    : 'Henüz satın alma siparişi yok'}
                </h2>
                <p className="mt-1 text-sm text-slate-600">
                  {appliedSearch || appliedStatus
                    ? 'Arama veya durum filtresini değiştirip tekrar deneyebilirsin.'
                    : 'Oluşturulan satın alma siparişleri burada görünecek.'}
                </p>
              </div>
            ) : (
              <>
                <p className="mb-4 text-sm text-slate-600">
                  Toplam {current.result.meta.total} sipariş
                </p>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[900px] text-left text-sm">
                    <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                      <tr>
                        <th className="pb-3 pr-4 font-medium">Sipariş</th>
                        <th className="pb-3 pr-4 font-medium">Tedarikçi</th>
                        <th className="pb-3 pr-4 font-medium">Depo</th>
                        <th className="pb-3 pr-4 font-medium">Durum</th>
                        <th className="pb-3 pr-4 text-right font-medium">Genel toplam</th>
                        <th className="pb-3 text-right font-medium">Oluşturulma</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {current.result.data.map((order) => (
                        <tr key={order.id}>
                          <td className="py-4 pr-4 font-semibold text-slate-900">
                            <Link className="text-blue-700 hover:underline" href={`/purchase-orders/${encodeURIComponent(order.id)}`}>
                              {order.orderNumber}
                            </Link>
                          </td>
                          <td className="py-4 pr-4">
                            <p className="font-medium text-slate-900">{order.supplier.name}</p>
                            <p className="text-xs text-slate-500">{order.supplier.code}</p>
                          </td>
                          <td className="py-4 pr-4">
                            <p className="text-slate-800">{order.warehouse.name}</p>
                            <p className="text-xs text-slate-500">{order.warehouse.code}</p>
                          </td>
                          <td className="py-4 pr-4">
                            <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${statusStyles[order.status]}`}>
                              {statusLabels[order.status]}
                            </span>
                          </td>
                          <td className="py-4 pr-4 text-right font-medium text-slate-900">
                            {money.format(Number(order.grandTotal))}
                          </td>
                          <td className="py-4 text-right text-slate-600">
                            {date.format(new Date(order.createdAt))}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <footer className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
                  <p className="text-sm text-slate-600">
                    Sayfa {current.result.meta.page} / {current.result.meta.totalPages}
                  </p>
                  <div className="flex gap-2">
                    <button
                      className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                      disabled={page <= 1}
                      onClick={() => setPage((value) => value - 1)}
                      type="button"
                    >
                      Önceki
                    </button>
                    <button
                      className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                      disabled={page >= current.result.meta.totalPages}
                      onClick={() => setPage((value) => value + 1)}
                      type="button"
                    >
                      Sonraki
                    </button>
                  </div>
                </footer>
              </>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
