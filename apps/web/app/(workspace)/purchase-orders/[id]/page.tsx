'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { OrderWorkflow } from '@/app/components/order-workflow';
import { useAuth } from '../../../providers';

type PurchaseOrderStatus =
  | 'DRAFT'
  | 'APPROVED'
  | 'PARTIALLY_RECEIVED'
  | 'RECEIVED'
  | 'CANCELLED';

type PurchaseOrderDetail = {
  id: string;
  canCreateReturn: boolean;
  orderNumber: string;
  status: PurchaseOrderStatus;
  supplier: { id: string; code: string; name: string };
  warehouse: { id: string; code: string; name: string };
  subtotal: string;
  taxTotal: string;
  grandTotal: string;
  notes: string | null;
  supplierInvoice: {
    id: string;
    invoiceNumber: string;
    supplierInvoiceNumber: string | null;
    status: string;
    grandTotal: string;
    issuedAt: string;
  } | null;
  supplierReturns: Array<{
    id: string;
    returnNumber: string;
    status: string;
    reason: string | null;
    createdAt: string;
    items: Array<{ purchaseOrderItemId: string; quantity: string }>;
  }>;
  supplierReturnCount: number;
  returnedQuantities: Array<{ purchaseOrderItemId: string; quantity: string }>;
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
const isInvalidUnit = (unit: string) => /^\d+(?:[.,]\d+)?$/.test(unit.trim());
const returnDateFormat = new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Istanbul' });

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
        if (response.status === 404) throw new Error('Satın alma siparişi bulunamadı.');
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
          <OrderDetails key={requestKey} order={current.order} onOrderUpdated={() => setRetryKey((value) => value + 1)} />
        )}
      </div>
    </div>
  );
}

function OrderDetails({
  order,
  onOrderUpdated,
}: {
  order: PurchaseOrderDetail;
  onOrderUpdated: () => void;
}) {
  const returnDialogRef = useRef<HTMLDialogElement>(null);
  const historyAbortRef = useRef<AbortController | null>(null);
  const [returnHistory, setReturnHistory] = useState(order.supplierReturns);
  const [returnHistoryTotal, setReturnHistoryTotal] = useState(order.supplierReturnCount);
  const [historyPage, setHistoryPage] = useState(1);
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);
  const [historyError, setHistoryError] = useState('');
  useEffect(() => () => historyAbortRef.current?.abort(), []);
  const [isConfirmingApproval, setIsConfirmingApproval] = useState(false);
  const [isApproving, setIsApproving] = useState(false);
  const [actionError, setActionError] = useState('');
  const [supplierInvoiceNumber, setSupplierInvoiceNumber] = useState('');
  const [isConfirmingInvoice, setIsConfirmingInvoice] = useState(false);
  const [isCreatingInvoice, setIsCreatingInvoice] = useState(false);
  const [invoiceError, setInvoiceError] = useState('');
  const [returnQuantities, setReturnQuantities] = useState<Record<string, string>>({});
  const [returnReason, setReturnReason] = useState('');
  const [isCreatingReturn, setIsCreatingReturn] = useState(false);
  const [returnError, setReturnError] = useState('');

  async function loadReturnPage(page: number) {
    if (isLoadingHistory) return;
    const controller = new AbortController();
    historyAbortRef.current = controller;
    setIsLoadingHistory(true);
    setHistoryError('');
    try {
      const response = await fetch(`/api/purchase-orders/${encodeURIComponent(order.id)}/supplier-returns?page=${page}`, { cache: 'no-store', signal: controller.signal });
      const body = await response.json().catch(() => null) as { data?: PurchaseOrderDetail['supplierReturns']; meta?: { total: number } } | null;
      if (!response.ok || !body || !Array.isArray(body.data) || !body.meta) throw new Error(getErrorMessage(body));
      setReturnHistory(body.data);
      setReturnHistoryTotal(body.meta.total);
      setHistoryPage(page);
    } catch (cause) {
      if (!controller.signal.aborted) setHistoryError(cause instanceof Error ? cause.message : 'İade geçmişi alınamadı.');
    } finally {
      if (!controller.signal.aborted) setIsLoadingHistory(false);
    }
  }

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
      onOrderUpdated();
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Sipariş onaylanamadı.');
    } finally {
      setIsApproving(false);
    }
  }

  async function createSupplierInvoice() {
    if (isCreatingInvoice) return;
    setInvoiceError('');
    setIsCreatingInvoice(true);
    try {
      const response = await fetch(`/api/purchase-orders/${encodeURIComponent(order.id)}/supplier-invoice`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(supplierInvoiceNumber.trim()
          ? { supplierInvoiceNumber: supplierInvoiceNumber.trim() }
          : {}),
        cache: 'no-store',
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) {
        if (response.status === 403) {
          throw new Error('Tedarikçi faturası oluşturma iznin yok.');
        }
        if (response.status === 409) {
          throw new Error('Bu sipariş için zaten bir fatura oluşturulmuş. Sipariş bilgilerini yenile.');
        }
        throw new Error(getErrorMessage(body));
      }
      setIsConfirmingInvoice(false);
      onOrderUpdated();
    } catch (error) {
      setInvoiceError(error instanceof Error ? error.message : 'Tedarikçi faturası oluşturulamadı.');
    } finally {
      setIsCreatingInvoice(false);
    }
  }

  const returnedByPurchaseItem = new Map<string, number>();
  for (const item of order.returnedQuantities) {
    returnedByPurchaseItem.set(item.purchaseOrderItemId, Math.round(Number(item.quantity) * 1000));
  }
  const hasReturnableItems = order.items.some((item) =>
    Math.round(Number(item.receivedQuantity) * 1000) > (returnedByPurchaseItem.get(item.id) ?? 0),
  );

  async function createSupplierReturn() {
    if (isCreatingReturn) return;
    const items: Array<{ purchaseOrderItemId: string; quantity: number }> = [];
    let hasInvalidQuantity = false;
    for (const item of order.items) {
      const rawQuantity = returnQuantities[item.id] ?? '';
      if (!rawQuantity.trim()) continue;
      const quantity = Number(rawQuantity);
      const remainingMilliUnits = Math.round(Number(item.receivedQuantity) * 1000) - (returnedByPurchaseItem.get(item.id) ?? 0);
      if (!Number.isFinite(quantity) || quantity <= 0 || Math.round(quantity * 1000) > remainingMilliUnits) {
        hasInvalidQuantity = true;
        break;
      }
      items.push({ purchaseOrderItemId: item.id, quantity: Math.round(quantity * 1000) / 1000 });
    }
    if (hasInvalidQuantity) {
      setReturnError('Girilen miktarları kontrol edin; iade miktarı teslim alınan kalan miktarı aşmamalı.');
      return;
    }
    if (items.length === 0) {
      setReturnError('En az bir kalem için iade miktarı girin.');
      return;
    }

    setReturnError('');
    setIsCreatingReturn(true);
    try {
      const response = await fetch(`/api/purchase-orders/${encodeURIComponent(order.id)}/supplier-returns`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items, ...(returnReason.trim() ? { reason: returnReason.trim() } : {}) }),
        cache: 'no-store',
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) {
        if (response.status === 403) throw new Error('Bu işlemi yapma yetkiniz yok.');
        if (response.status === 409) throw new Error('İade miktarı teslim alınan kalan miktarı aşıyor. Sipariş detayını yenileyip tekrar deneyin.');
        throw new Error(getErrorMessage(body));
      }
      returnDialogRef.current?.close();
      onOrderUpdated();
    } catch (error) {
      setReturnError(error instanceof Error ? error.message : 'Tedarikçi iadesi kaydedilemedi.');
    } finally {
      setIsCreatingReturn(false);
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
          <div className="sm:text-right">
            <p className="text-xs text-slate-500">Sipariş toplamı</p>
            <p className="text-xl font-bold text-slate-900">{money.format(Number(order.grandTotal))}</p>
          </div>
          <a className="text-sm font-medium text-blue-700 hover:underline" href="#order-actions">İşlemlere git ↓</a>
        </div>
      </header>

      <OrderWorkflow
        title="Satın alma süreci"
        steps={['Taslak', 'Onay', 'Mal kabul', 'Fatura']}
        activeStep={order.supplierInvoice ? 4 : order.status === 'DRAFT' ? 0 : order.status === 'APPROVED' ? 1 : order.status === 'PARTIALLY_RECEIVED' ? 2 : 3}
        cancelled={order.status === 'CANCELLED'}
      />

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
      <div className="mt-8 scroll-mt-6 border-t border-slate-200 pt-6" id="order-actions">
        <h2 className="text-lg font-semibold text-slate-900">İşlemler ve kayıtlar</h2>
        <p className="mt-1 text-sm text-slate-600">Siparişin durumuna göre kullanılabilen işlemler burada görünür.</p>
        {order.status === 'CANCELLED' ? <p className="mt-4 text-sm text-slate-600">İptal edilen siparişte yeni işlem yapılamaz.</p> : null}
      </div>
      {order.status === 'DRAFT' ? (
        <section aria-label="Sıradaki işlem: sipariş onayı" className="mt-4 rounded-2xl border border-blue-200 bg-white p-5 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wide text-blue-700">Sıradaki işlem · Onay</p>
          <h3 className="mt-1 font-semibold text-slate-900">Sipariş onay bekliyor</h3>
          <p className="mt-1 text-sm text-slate-600">Onay, sipariş durumunu değiştirir. Fiziksel stok mal kabul yapıldığında artar.</p>
          {actionError ? <p className="mt-3 text-sm text-red-700" role="alert">{actionError}</p> : null}
          {!isConfirmingApproval ? (
            <button
              className="mt-4 rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800"
              onClick={() => { setActionError(''); setIsConfirmingApproval(true); }}
              type="button"
            >
              Siparişi onayla
            </button>
          ) : (
            <div className="mt-4 rounded-xl border border-blue-200 bg-white p-4">
              <p className="text-sm font-semibold text-blue-950">{order.orderNumber} siparişini onaylamak üzeresin.</p>
              <div className="mt-4 flex flex-wrap gap-2">
                <button className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50" disabled={isApproving} onClick={() => void approveOrder()} type="button">
                  {isApproving ? 'Onaylanıyor...' : 'Evet, onayla'}
                </button>
                <button className="rounded-lg border border-blue-300 bg-white px-4 py-2 text-sm font-semibold text-blue-900 hover:bg-blue-100" disabled={isApproving} onClick={() => setIsConfirmingApproval(false)} type="button">
                  Vazgeç
                </button>
              </div>
            </div>
          )}
        </section>
      ) : null}

      {(order.status === 'APPROVED' || order.status === 'PARTIALLY_RECEIVED') ? (
        <div className="mt-4">
          <GoodsReceiptForm order={order} onCompleted={onOrderUpdated} />
        </div>
      ) : null}

      {order.supplierInvoice ? (
        <section aria-label="Tedarikçi faturası" className="mt-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Fatura kaydı</p>
          <h3 className="mt-1 font-semibold text-slate-900">Tedarikçi faturası kaydedildi</h3>
          <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
            <div><dt className="text-slate-500">Mutabık fatura no</dt><dd className="font-medium text-slate-900">{order.supplierInvoice.invoiceNumber}</dd></div>
            <div><dt className="text-slate-500">Tedarikçi fatura no</dt><dd className="font-medium text-slate-900">{order.supplierInvoice.supplierInvoiceNumber || 'Belirtilmedi'}</dd></div>
            <div><dt className="text-slate-500">Durum</dt><dd className="font-medium text-slate-900">Düzenlendi</dd></div>
            <div><dt className="text-slate-500">Tutar</dt><dd className="font-medium text-slate-900">{money.format(Number(order.supplierInvoice.grandTotal))}</dd></div>
          </dl>
          <p className="mt-3 text-xs text-slate-500">Bu kayıt sipariş tutarlarını belgeleyip fatura takibi sağlar; stok hareketi oluşturmaz.</p>
        </section>
      ) : order.status === 'RECEIVED' ? (
        <section aria-label="Sıradaki işlem: tedarikçi faturası" className="mt-4 rounded-2xl border border-blue-200 bg-white p-5 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wide text-blue-700">Sıradaki işlem · Fatura</p>
          <h2 className="mt-1 font-semibold text-slate-900">Tedarikçi faturası kaydet</h2>
          <p className="mt-1 text-sm text-slate-600">Sipariş tamamen teslim alındı. Tutarlar siparişten alınır; bu işlem stoğu değiştirmez.</p>
          {!isConfirmingInvoice ? (
            <form className="mt-4 flex flex-wrap items-end gap-3" onSubmit={(event) => { event.preventDefault(); setInvoiceError(''); setIsConfirmingInvoice(true); }}>
              <label className="min-w-64 flex-1 text-sm font-medium text-slate-700">
                Tedarikçinin fatura numarası <span className="font-normal text-slate-500">(isteğe bağlı)</span>
                <input className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-normal text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100" maxLength={80} onChange={(event) => setSupplierInvoiceNumber(event.target.value)} value={supplierInvoiceNumber} />
              </label>
              <button className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800" type="submit">Fatura kaydını hazırla</button>
            </form>
          ) : (
            <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
              <p className="text-sm font-semibold text-slate-900">{order.orderNumber} için {money.format(Number(order.grandTotal))} tutarında bir fatura kaydı oluşturulacak.</p>
              <p className="mt-1 text-sm text-slate-600">Bu siparişe ikinci fatura bağlanamaz. Devam edilsin mi?</p>
              {invoiceError ? <p className="mt-3 text-sm text-red-700" role="alert">{invoiceError}</p> : null}
              <div className="mt-4 flex flex-wrap gap-2">
                <button className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50" disabled={isCreatingInvoice} onClick={() => void createSupplierInvoice()} type="button">
                  {isCreatingInvoice ? 'Fatura oluşturuluyor...' : 'Evet, fatura kaydını oluştur'}
                </button>
                <button className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50" disabled={isCreatingInvoice} onClick={() => setIsConfirmingInvoice(false)} type="button">Vazgeç</button>
              </div>
            </div>
          )}
        </section>
      ) : null}

      {order.status === 'PARTIALLY_RECEIVED' || order.status === 'RECEIVED' ? (
        <details className="group mt-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2 text-sm font-semibold text-slate-900">
            <span>Tedarikçi iadeleri</span>
            <span className="flex items-center gap-2 text-xs font-medium text-slate-500">{returnHistoryTotal} kayıt · {hasReturnableItems ? 'İade edilebilir ürün var' : 'İade edilecek miktar kalmadı'} <span aria-hidden="true" className="text-lg leading-none group-open:rotate-180">⌄</span></span>
          </summary>
          <div className="mt-4 border-t border-slate-100 pt-4">
          <p className="text-sm text-slate-600">Bu işlem stok iadesidir: Yalnızca teslim alınmış ürünler iade edilir ve stok siparişin deposundan düşer. Varsa fatura tutarı değişmez; bu işlem parasal iade oluşturmaz.</p>
          <ul className="mt-3 space-y-2">
            {order.items.map((item) => {
              const received = Math.round(Number(item.receivedQuantity) * 1000);
              const returned = returnedByPurchaseItem.get(item.id) ?? 0;
              const remaining = Math.max(0, received - returned);
              return <li className="rounded-lg border border-slate-200 bg-slate-50 p-3" key={item.id}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-slate-900">{item.productName}</span>
                  <span className="text-xs text-slate-600">Birim: {item.unit}</span>
                </div>
                <dl className="mt-2 grid grid-cols-3 gap-2 text-sm">
                  <div><dt className="text-xs text-slate-500">Teslim alınan</dt><dd className="font-medium text-slate-900">{quantityFormat.format(received / 1000)}</dd></div>
                  <div><dt className="text-xs text-slate-500">İade edilen</dt><dd className="font-medium text-slate-900">{quantityFormat.format(returned / 1000)}</dd></div>
                  <div><dt className="text-xs text-slate-500">İade edilebilir</dt><dd className="font-bold text-slate-900">{quantityFormat.format(remaining / 1000)}</dd></div>
                </dl>
                {isInvalidUnit(item.unit) ? <p className="mt-2 text-xs text-amber-800">Bu siparişte birim “{item.unit}” olarak kayıtlı. Yeni siparişler için ürün kartını kontrol edin; geçmiş kayıt değişmez.</p> : null}
              </li>;
            })}
          </ul>
          {!hasReturnableItems ? (
            <p className="mt-4 text-sm text-slate-600">Teslim alınan miktarın tamamı tedarikçiye iade edilmiş.</p>
          ) : order.canCreateReturn ? (
            <button className="mt-4 rounded-lg bg-rose-700 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-800" onClick={() => { setReturnError(''); returnDialogRef.current?.showModal(); }} type="button">Yeni iade kaydet</button>
          ) : null}
          {returnHistoryTotal > 0 ? (
            <div className="mt-4 border-t border-slate-100 pt-3">
              <h3 className="text-sm font-semibold text-slate-800">İade geçmişi · {returnHistoryTotal} kayıt</h3>
              <ul className="mt-3 space-y-2">
                {returnHistory.map((supplierReturn) => (
                    <li className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900" key={supplierReturn.id}>
                      <p className="text-xs text-slate-500">{returnDateFormat.format(new Date(supplierReturn.createdAt))}</p>
                      <ul className="mt-1 space-y-1 text-sm font-medium text-slate-900">
                        {supplierReturn.items.map((returnItem) => {
                          const orderItem = order.items.find((item) => item.id === returnItem.purchaseOrderItemId);
                          return <li key={returnItem.purchaseOrderItemId}>{orderItem?.productName ?? 'Ürün'} · {quantityFormat.format(Number(returnItem.quantity))}{orderItem && !isInvalidUnit(orderItem.unit) ? ` ${orderItem.unit}` : ''} iade edildi</li>;
                        })}
                      </ul>
                      {supplierReturn.reason ? <p className="mt-1 text-xs text-slate-600">Neden: {supplierReturn.reason}</p> : null}
                      <p className="mt-1 text-xs text-slate-500">Kayıt no: {supplierReturn.returnNumber}</p>
                    </li>
                ))}
              </ul>
              {historyError ? <p className="mt-3 text-sm text-red-700" role="alert">{historyError}</p> : null}
              {returnHistoryTotal > 5 ? <div className="mt-3 flex flex-wrap items-center gap-3 text-sm text-slate-600">
                <button className="rounded-lg border border-slate-300 px-3 py-2 font-medium text-slate-700 disabled:opacity-50" disabled={isLoadingHistory || historyPage === 1} onClick={() => void loadReturnPage(historyPage - 1)} type="button">Önceki</button>
                <span>Sayfa {historyPage} / {Math.ceil(returnHistoryTotal / 5)}</span>
                <button className="rounded-lg border border-slate-300 px-3 py-2 font-medium text-slate-700 disabled:opacity-50" disabled={isLoadingHistory || historyPage >= Math.ceil(returnHistoryTotal / 5)} onClick={() => void loadReturnPage(historyPage + 1)} type="button">{isLoadingHistory ? 'Yükleniyor...' : 'Sonraki'}</button>
              </div> : null}
            </div>
          ) : null}
          </div>
        </details>
      ) : null}

      <dialog
        aria-labelledby="supplier-return-dialog-title"
        className="fixed inset-0 m-auto max-h-[calc(100vh-2rem)] w-[calc(100%-2rem)] max-w-2xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl backdrop:bg-slate-950/50"
        onCancel={(event) => { if (isCreatingReturn) event.preventDefault(); }}
        onClose={() => { setReturnQuantities({}); setReturnReason(''); setReturnError(''); }}
        ref={returnDialogRef}
      >
        <div className="border-b border-slate-200 px-5 py-4 sm:px-6">
          <h2 className="text-lg font-semibold" id="supplier-return-dialog-title">Tedarikçiye iade kaydet</h2>
          <p className="mt-1 text-sm text-slate-600">Yalnızca teslim alınan ürünler iade edilir. Stok siparişin deposundan düşer; varsa fatura tutarı değişmez.</p>
        </div>
        <form className="space-y-4 p-5 sm:p-6" noValidate onSubmit={(event) => { event.preventDefault(); void createSupplierReturn(); }}>
          <div className="space-y-3">
            {order.items.map((item) => {
              const remaining = Math.max(0, Math.round(Number(item.receivedQuantity) * 1000) - (returnedByPurchaseItem.get(item.id) ?? 0)) / 1000;
              if (remaining <= 0) return null;
              return <div className="grid gap-2 text-sm sm:grid-cols-[1fr_180px] sm:items-center" key={item.id}>
                <label className="text-slate-800" htmlFor={`supplier-return-quantity-${item.id}`}>{item.productName} · İade edilebilir: {quantityFormat.format(remaining)} · Birim: {item.unit}</label>
                <input id={`supplier-return-quantity-${item.id}`} aria-label={`${item.productName} tedarikçi iade miktarı`} className="block h-10 w-full min-w-0 rounded-lg border border-slate-400 bg-white px-3 py-2 text-slate-900 shadow-sm" type="number" min="0" max={remaining} step="0.001" value={returnQuantities[item.id] ?? ''} onChange={(event) => setReturnQuantities((current) => ({ ...current, [item.id]: event.target.value }))} />
              </div>;
            })}
          </div>
          <label className="block text-sm font-medium text-slate-700">İade nedeni (isteğe bağlı)
            <input className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-slate-900" maxLength={500} value={returnReason} onChange={(event) => setReturnReason(event.target.value)} />
          </label>
          {returnError ? <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700" role="alert">{returnError}</p> : null}
          <div className="flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-4">
            <button className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50" disabled={isCreatingReturn} onClick={() => returnDialogRef.current?.close()} type="button">Vazgeç</button>
            <button className="rounded-lg bg-rose-700 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-800 disabled:opacity-50" disabled={isCreatingReturn} type="submit">{isCreatingReturn ? 'İade kaydediliyor...' : 'İadeyi kaydet'}</button>
          </div>
        </form>
      </dialog>

    </>
  );
}

function GoodsReceiptForm({
  order,
  onCompleted,
}: {
  order: PurchaseOrderDetail;
  onCompleted: () => void;
}) {
  const [quantities, setQuantities] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const [isConfirming, setIsConfirming] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [pendingItems, setPendingItems] = useState<Array<{
    purchaseOrderItemId: string;
    productName: string;
    quantity: number;
  }> | null>(null);

  const receivableItems = order.items
    .map((item) => ({
      ...item,
      remaining: Math.max(0, Number(item.quantity) - Number(item.receivedQuantity)),
    }))
    .filter((item) => item.remaining > 0);

  function prepareReceipt(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    const items: Array<{ purchaseOrderItemId: string; productName: string; quantity: number }> = [];

    for (const item of receivableItems) {
      const rawQuantity = quantities[item.id]?.trim() ?? '';
      if (!rawQuantity) continue;
      const quantity = Number(rawQuantity);
      if (!Number.isFinite(quantity) || quantity < 0.001 || quantity > item.remaining) {
        setError(`${item.productName} için miktar 0,001 ile kalan ${quantityFormat.format(item.remaining)} arasında olmalı.`);
        return;
      }
      if (Math.abs(quantity * 1000 - Math.round(quantity * 1000)) >= 1e-8) {
        setError(`${item.productName} miktarı en fazla 3 ondalık basamak içerebilir.`);
        return;
      }
      items.push({ purchaseOrderItemId: item.id, productName: item.productName, quantity });
    }

    if (items.length === 0) {
      setError('Mal kabul için en az bir ürün miktarı girmelisin.');
      return;
    }

    setPendingItems(items);
    setIsConfirming(true);
  }

  async function confirmReceipt() {
    if (!pendingItems || isSaving) return;
    setError('');
    setIsSaving(true);
    try {
      const response = await fetch(`/api/purchase-orders/${encodeURIComponent(order.id)}/receipts`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: pendingItems.map(({ purchaseOrderItemId, quantity }) => ({ purchaseOrderItemId, quantity })),
          ...(notes.trim() ? { notes: notes.trim() } : {}),
        }),
        cache: 'no-store',
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) {
        if (response.status === 403) {
          throw new Error('Mal kabul yapma iznin yok. Bu işlem için inventory.adjust izni gerekir.');
        }
        if (response.status === 409) {
          throw new Error('Girilen miktar kalan sipariş miktarını aşıyor. Sipariş bilgilerini yenileyip tekrar dene.');
        }
        throw new Error(getErrorMessage(body));
      }

      setIsConfirming(false);
      setPendingItems(null);
      setQuantities({});
      setNotes('');
      onCompleted();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Mal kabul kaydedilemedi.');
    } finally {
      setIsSaving(false);
    }
  }

  if (receivableItems.length === 0) return null;

  return (
    <section aria-label="Mal kabul" className="mt-0 rounded-2xl border border-blue-200 bg-white p-5 shadow-sm">
      <div className="mb-4">
        <h2 className="font-semibold text-slate-900">Mal kabul</h2>
        <p className="mt-1 text-sm text-slate-600">
          Teslim gelen miktarları yaz. Kaydedince bu miktarlar seçili depodaki stoğa eklenir.
        </p>
      </div>

      {!isConfirming ? (
        <form onSubmit={prepareReceipt}>
          <div className="space-y-3">
            {receivableItems.map((item) => (
              <label className="grid items-center gap-2 rounded-xl border border-slate-200 p-3 sm:grid-cols-[1fr_180px]" key={item.id}>
                <span>
                  <span className="block text-sm font-medium text-slate-900">{item.productName}</span>
                  <span className="block text-xs text-slate-500">
                    Sipariş {quantityFormat.format(Number(item.quantity))} · Alınan {quantityFormat.format(Number(item.receivedQuantity))} · Kalan en fazla {quantityFormat.format(item.remaining)} {item.unit}
                  </span>
                </span>
                <span className="text-sm font-medium text-slate-700">
                  Gelen miktar
                  <input
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-normal outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                    max={item.remaining}
                    min="0.001"
                    onChange={(event) => setQuantities((current) => ({ ...current, [item.id]: event.target.value }))}
                    placeholder="Teslim gelen miktar"
                    step="0.001"
                    type="number"
                    value={quantities[item.id] ?? ''}
                  />
                </span>
              </label>
            ))}
          </div>
          <label className="mt-4 block text-sm font-medium text-slate-700">
            Mal kabul notu <span className="font-normal text-slate-500">(isteğe bağlı)</span>
            <textarea
              className="mt-1 min-h-20 w-full resize-y rounded-lg border border-slate-300 px-3 py-2 font-normal text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
              maxLength={1000}
              onChange={(event) => setNotes(event.target.value)}
              value={notes}
            />
          </label>
          {error ? <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">{error}</p> : null}
          <button className="mt-4 rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800" type="submit">
            Mal kabul miktarlarını kontrol et
          </button>
        </form>
      ) : (
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
          <h3 className="font-semibold text-slate-900">Stoğa eklenecek miktarları doğrula</h3>
          <ul className="mt-2 space-y-1 text-sm text-slate-700">
            {pendingItems?.map((item) => (
              <li key={item.purchaseOrderItemId}>{item.productName}: {quantityFormat.format(item.quantity)}</li>
            ))}
          </ul>
          <p className="mt-3 text-sm text-slate-600">Onayladığında stok bakiyesi ve mal kabul kaydı birlikte güncellenir.</p>
          {error ? <p className="mt-3 text-sm text-red-700" role="alert">{error}</p> : null}
          <div className="mt-4 flex flex-wrap gap-2">
            <button
              className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
              disabled={isSaving}
              onClick={() => void confirmReceipt()}
              type="button"
            >
              {isSaving ? 'Mal kabul kaydediliyor...' : 'Evet, mal kabulü kaydet'}
            </button>
            <button
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              disabled={isSaving}
              onClick={() => { setIsConfirming(false); setPendingItems(null); }}
              type="button"
            >
              Miktarları düzenle
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
