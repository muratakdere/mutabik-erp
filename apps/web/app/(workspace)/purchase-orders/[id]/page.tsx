'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useAuth } from '../../../providers';

type PurchaseOrderStatus =
  | 'DRAFT'
  | 'APPROVED'
  | 'PARTIALLY_RECEIVED'
  | 'RECEIVED'
  | 'CANCELLED';

type PurchaseOrderDetail = {
  id: string;
  orderNumber: string;
  status: PurchaseOrderStatus;
  supplier: { id: string; code: string; name: string };
  warehouse: { id: string; code: string; name: string };
  subtotal: string;
  taxTotal: string;
  grandTotal: string;
  notes: string | null;
  items: Array<{
    id: string;
    productId: string;
    productSku: string;
    productName: string;
    unit: string;
    quantity: string;
    receivedQuantity: string;
    unitCost: string;
    taxRate: string | null;
    lineSubtotal: string;
    lineTax: string;
    lineTotal: string;
  }>;
};

type PageState =
  | { key: string; status: 'error'; message: string }
  | { key: string; status: 'success'; order: PurchaseOrderDetail };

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

const money = new Intl.NumberFormat('tr-TR', { style: 'currency', currency: 'TRY' });
const quantityFormat = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 3 });

function getErrorMessage(body: unknown) {
  if (!body || typeof body !== 'object' || !('message' in body)) {
    return 'Satın alma siparişi alınamadı.';
  }
  const message = body.message;
  return Array.isArray(message)
    ? message.join(', ')
    : typeof message === 'string'
      ? message
      : 'Satın alma siparişi alınamadı.';
}

export default function PurchaseOrderDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { activeOrganizationId } = useAuth();
  const [retryKey, setRetryKey] = useState(0);
  const [state, setState] = useState<PageState | null>(null);
  const requestKey = `${activeOrganizationId ?? ''}|${id}|${retryKey}`;

  useEffect(() => {
    if (!activeOrganizationId || !id) return;
    const controller = new AbortController();

    async function loadOrder() {
      try {
        const response = await fetch(`/api/purchase-orders/${encodeURIComponent(id)}`, {
          cache: 'no-store',
          signal: controller.signal,
        });
        const body = await response.json().catch(() => null) as
          | PurchaseOrderDetail
          | { message?: string | string[] }
          | null;
        if (
          !response.ok || !body || !('items' in body) ||
          !Array.isArray(body.items) || !('supplier' in body) || !('warehouse' in body)
        ) {
          throw new Error(getErrorMessage(body));
        }
        setState({ key: requestKey, status: 'success', order: body });
      } catch (error) {
        if (!controller.signal.aborted) {
          setState({
            key: requestKey,
            status: 'error',
            message: error instanceof Error ? error.message : 'Satın alma siparişi alınamadı.',
          });
        }
      }
    }

    void loadOrder();
    return () => controller.abort();
  }, [activeOrganizationId, id, requestKey]);

  const current = state?.key === requestKey ? state : null;

  return (
    <div className="px-4 py-8 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-7xl">
        <Link className="text-sm font-medium text-blue-700 hover:underline" href="/purchase-orders">
          ← Satın alma siparişlerine dön
        </Link>

        {!activeOrganizationId ? (
          <p className="mt-5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            Siparişi görüntülemek için üst menüden bir şirket seç.
          </p>
        ) : current === null ? (
          <p aria-live="polite" className="mt-5 rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600">
            Sipariş detayı yükleniyor...
          </p>
        ) : current.status === 'error' ? (
          <div className="mt-5 rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-800" role="alert">
            <p>{current.message}</p>
            <button className="mt-2 font-semibold underline" onClick={() => setRetryKey((value) => value + 1)} type="button">
              Tekrar dene
            </button>
          </div>
        ) : (
          <OrderDetails order={current.order} onApproved={() => setRetryKey((value) => value + 1)} />
        )}
      </div>
    </div>
  );
}

function OrderDetails({
  order,
  onApproved,
}: {
  order: PurchaseOrderDetail;
  onApproved: () => void;
}) {
  const [isConfirmingApproval, setIsConfirmingApproval] = useState(false);
  const [isApproving, setIsApproving] = useState(false);
  const [actionError, setActionError] = useState('');

  async function approveOrder() {
    if (isApproving) return;
    setActionError('');
    setIsApproving(true);
    try {
      const response = await fetch(`/api/purchase-orders/${encodeURIComponent(order.id)}/approve`, {
        method: 'PATCH',
        cache: 'no-store',
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) {
        if (response.status === 403) {
          throw new Error('Bu satın alma siparişini onaylama iznin yok.');
        }
        throw new Error(getErrorMessage(body));
      }
      setIsConfirmingApproval(false);
      onApproved();
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Sipariş onaylanamadı.');
    } finally {
      setIsApproving(false);
    }
  }

  return (
    <>
      <header className="mt-4 flex flex-wrap items-start justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div>
          <p className="text-sm font-semibold uppercase tracking-[0.2em] text-blue-600">Mutabık · Satın alma</p>
          <h1 className="mt-2 text-2xl font-bold text-slate-900">{order.orderNumber}</h1>
          <p className="mt-1 text-sm text-slate-600">Satın alma siparişi detayı</p>
        </div>
        <div className="flex flex-col items-start gap-3 sm:items-end">
          <span className={`rounded-full px-3 py-1.5 text-sm font-medium ${statusStyles[order.status]}`}>
            {statusLabels[order.status]}
          </span>
          {order.status === 'DRAFT' ? (
            <button
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
              onClick={() => { setActionError(''); setIsConfirmingApproval(true); }}
              type="button"
            >
              Siparişi onayla
            </button>
          ) : null}
        </div>
      </header>

      {isConfirmingApproval ? (
        <section aria-label="Sipariş onayını doğrula" className="mt-4 rounded-xl border border-blue-200 bg-blue-50 p-4">
          <p className="text-sm font-semibold text-blue-950">{order.orderNumber} siparişini onaylamak üzeresin.</p>
          <p className="mt-1 text-sm text-blue-900">Onay, taslak durumunu değiştirir; fiziksel stok ancak mal kabul yapıldığında artar.</p>
          {actionError ? <p className="mt-3 text-sm text-red-700" role="alert">{actionError}</p> : null}
          <div className="mt-4 flex flex-wrap gap-2">
            <button
              className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
              disabled={isApproving}
              onClick={() => void approveOrder()}
              type="button"
            >
              {isApproving ? 'Onaylanıyor...' : 'Evet, onayla'}
            </button>
            <button
              className="rounded-lg border border-blue-300 bg-white px-4 py-2 text-sm font-semibold text-blue-900 hover:bg-blue-100"
              disabled={isApproving}
              onClick={() => setIsConfirmingApproval(false)}
              type="button"
            >
              Vazgeç
            </button>
          </div>
        </section>
      ) : null}

      <section aria-label="Sipariş tarafları" className="mt-5 grid gap-4 md:grid-cols-2">
        <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Tedarikçi</h2>
          <p className="mt-2 font-semibold text-slate-900">{order.supplier.name}</p>
          <p className="mt-1 text-sm text-slate-600">Kod: {order.supplier.code}</p>
        </article>
        <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Teslim alınacak depo</h2>
          <p className="mt-2 font-semibold text-slate-900">{order.warehouse.name}</p>
          <p className="mt-1 text-sm text-slate-600">Kod: {order.warehouse.code}</p>
        </article>
      </section>

      <section aria-label="Sipariş kalemleri" className="mt-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-4">
          <h2 className="font-semibold text-slate-900">Sipariş kalemleri</h2>
          <p className="mt-1 text-sm text-slate-600">Teslim alınan miktarlar ve kalan miktar burada takip edilir.</p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px] text-left text-sm">
            <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="pb-3 pr-4 font-medium">Ürün</th>
                <th className="pb-3 pr-4 text-right font-medium">Sipariş miktarı</th>
                <th className="pb-3 pr-4 text-right font-medium">Teslim alınan</th>
                <th className="pb-3 pr-4 text-right font-medium">Kalan</th>
                <th className="pb-3 pr-4 text-right font-medium">Birim maliyet</th>
                <th className="pb-3 text-right font-medium">Satır toplamı</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {order.items.map((item) => {
                const remaining = Math.max(0, Number(item.quantity) - Number(item.receivedQuantity));
                return (
                  <tr key={item.id}>
                    <td className="py-4 pr-4">
                      <p className="font-medium text-slate-900">{item.productName}</p>
                      <p className="text-xs text-slate-500">{item.productSku} · {item.unit}</p>
                    </td>
                    <td className="py-4 pr-4 text-right text-slate-700">{quantityFormat.format(Number(item.quantity))}</td>
                    <td className="py-4 pr-4 text-right text-slate-700">{quantityFormat.format(Number(item.receivedQuantity))}</td>
                    <td className="py-4 pr-4 text-right font-medium text-slate-900">{quantityFormat.format(remaining)}</td>
                    <td className="py-4 pr-4 text-right text-slate-700">{money.format(Number(item.unitCost))}</td>
                    <td className="py-4 text-right font-medium text-slate-900">{money.format(Number(item.lineTotal))}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section className="mt-5 grid gap-4 md:grid-cols-[1fr_320px]">
        <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="font-semibold text-slate-900">Sipariş notu</h2>
          <p className="mt-2 whitespace-pre-wrap text-sm text-slate-600">{order.notes || 'Not eklenmemiş.'}</p>
        </article>
        <article aria-label="Sipariş toplamları" className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="mb-3 font-semibold text-slate-900">Toplamlar</h2>
          <dl className="space-y-2 text-sm">
            <div className="flex justify-between gap-4"><dt className="text-slate-600">Ara toplam</dt><dd className="font-medium text-slate-900">{money.format(Number(order.subtotal))}</dd></div>
            <div className="flex justify-between gap-4"><dt className="text-slate-600">Vergi</dt><dd className="font-medium text-slate-900">{money.format(Number(order.taxTotal))}</dd></div>
            <div className="flex justify-between gap-4 border-t border-slate-100 pt-3"><dt className="font-semibold text-slate-900">Genel toplam</dt><dd className="font-bold text-slate-900">{money.format(Number(order.grandTotal))}</dd></div>
          </dl>
        </article>
      </section>
    </>
  );
}
