'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useAuth } from '../../../providers';

type SalesOrderStatus = 'DRAFT' | 'CONFIRMED' | 'SHIPPED' | 'INVOICED' | 'CANCELLED';
type SalesOrderDetail = {
  id: string;
  orderNumber: string;
  status: SalesOrderStatus;
  customer: { id: string; code: string; name: string };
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
    unitPrice: string;
    taxRate: string | null;
    lineSubtotal: string;
    lineTax: string;
    lineTotal: string;
  }>;
  invoice: {
    id: string;
    invoiceNumber: string;
    status: string;
    grandTotal: string;
    issuedAt: string;
  } | null;
  customerReturns: Array<{
    id: string;
    returnNumber: string;
    status: string;
    reason: string | null;
    createdAt: string;
    items: Array<{ productId: string; quantity: string }>;
  }>;
};
type PageState =
  | { key: string; status: 'error'; message: string }
  | { key: string; status: 'success'; order: SalesOrderDetail };

const statusLabels: Record<SalesOrderStatus, string> = {
  DRAFT: 'Taslak',
  CONFIRMED: 'Onaylandı',
  SHIPPED: 'Sevk edildi',
  INVOICED: 'Faturalandı',
  CANCELLED: 'İptal edildi',
};
const statusStyles: Record<SalesOrderStatus, string> = {
  DRAFT: 'bg-slate-100 text-slate-700',
  CONFIRMED: 'bg-blue-50 text-blue-700',
  SHIPPED: 'bg-amber-50 text-amber-800',
  INVOICED: 'bg-emerald-50 text-emerald-700',
  CANCELLED: 'bg-red-50 text-red-700',
};
const money = new Intl.NumberFormat('tr-TR', { style: 'currency', currency: 'TRY' });
const quantityFormat = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 3 });

function getErrorMessage(body: unknown) {
  if (!body || typeof body !== 'object' || !('message' in body)) return 'Satış siparişi alınamadı.';
  const message = body.message;
  return Array.isArray(message) ? message.join(', ') : typeof message === 'string' ? message : 'Satış siparişi alınamadı.';
}

export default function SalesOrderDetailPage() {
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
        const response = await fetch(`/api/sales-orders/${encodeURIComponent(id)}`, {
          cache: 'no-store',
          signal: controller.signal,
        });
        const body = await response.json().catch(() => null) as SalesOrderDetail | { message?: string | string[] } | null;
        if (!response.ok || !body || !('items' in body) || !Array.isArray(body.items) || !('customer' in body) || !('warehouse' in body)) {
          throw new Error(getErrorMessage(body));
        }
        setState({ key: requestKey, status: 'success', order: body });
      } catch (cause) {
        if (!controller.signal.aborted) {
          setState({ key: requestKey, status: 'error', message: cause instanceof Error ? cause.message : 'Satış siparişi alınamadı.' });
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
        <Link className="text-sm font-medium text-blue-700 hover:underline" href="/sales-orders">← Satış siparişlerine dön</Link>
        {!activeOrganizationId ? (
          <p className="mt-5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">Siparişi görüntülemek için üst menüden bir şirket seç.</p>
        ) : current === null ? (
          <p aria-live="polite" className="mt-5 rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600">Sipariş detayı yükleniyor...</p>
        ) : current.status === 'error' ? (
          <div className="mt-5 rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-800" role="alert">
            <p>{current.message}</p>
            <button className="mt-2 font-semibold underline" onClick={() => setRetryKey((value) => value + 1)} type="button">Tekrar dene</button>
          </div>
        ) : (
          <OrderDetails order={current.order} onOrderUpdated={() => setRetryKey((value) => value + 1)} />
        )}
      </div>
    </div>
  );
}

function OrderDetails({ order, onOrderUpdated }: { order: SalesOrderDetail; onOrderUpdated: () => void }) {
  const [isConfirming, setIsConfirming] = useState(false);
  const [isConfirmingOrder, setIsConfirmingOrder] = useState(false);
  const [actionError, setActionError] = useState('');
  const [isConfirmingShipment, setIsConfirmingShipment] = useState(false);
  const [isShipping, setIsShipping] = useState(false);
  const [shipmentError, setShipmentError] = useState('');
  const [isConfirmingInvoice, setIsConfirmingInvoice] = useState(false);
  const [isCreatingInvoice, setIsCreatingInvoice] = useState(false);
  const [invoiceError, setInvoiceError] = useState('');
  const [returnQuantities, setReturnQuantities] = useState<Record<string, string>>({});
  const [returnReason, setReturnReason] = useState('');
  const [isConfirmingReturn, setIsConfirmingReturn] = useState(false);
  const [isCreatingReturn, setIsCreatingReturn] = useState(false);
  const [returnError, setReturnError] = useState('');
  const [isReturnHistoryExpanded, setIsReturnHistoryExpanded] = useState(false);
  const steps = ['Taslak', 'Onay', 'Sevkiyat', 'Fatura'];
  const activeStep = order.status === 'INVOICED' ? 4
    : order.status === 'SHIPPED' ? 3
      : order.status === 'CONFIRMED' ? 2
        : 0;

  async function confirmOrder() {
    if (isConfirmingOrder) return;
    setActionError('');
    setIsConfirmingOrder(true);
    try {
      const response = await fetch(`/api/sales-orders/${encodeURIComponent(order.id)}/confirm`, {
        method: 'PATCH',
        cache: 'no-store',
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) {
        if (response.status === 403) throw new Error('Bu siparişi onaylama iznin yok. sales.approve izni gerekir.');
        if (response.status === 409) throw new Error('Kullanılabilir stok yetersiz. Sipariş taslak olarak kaldı; stok durumunu kontrol et.');
        throw new Error(getErrorMessage(body));
      }
      setIsConfirming(false);
      onOrderUpdated();
    } catch (cause) {
      setActionError(cause instanceof Error ? cause.message : 'Satış siparişi onaylanamadı.');
    } finally {
      setIsConfirmingOrder(false);
    }
  }

  async function shipOrder() {
    if (isShipping) return;
    setShipmentError('');
    setIsShipping(true);
    try {
      const response = await fetch(`/api/sales-orders/${encodeURIComponent(order.id)}/ship`, {
        method: 'PATCH',
        cache: 'no-store',
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) {
        if (response.status === 403) throw new Error('Bu siparişi sevk etme iznin yok. sales.approve izni gerekir.');
        if (response.status === 409) throw new Error('Sevkiyat için beklenen stok rezervasyonu bulunamadı. Stok ve sipariş durumunu kontrol et; sipariş sevk edilmedi.');
        throw new Error(getErrorMessage(body));
      }
      setIsConfirmingShipment(false);
      onOrderUpdated();
    } catch (cause) {
      setShipmentError(cause instanceof Error ? cause.message : 'Satış siparişi sevk edilemedi.');
    } finally {
      setIsShipping(false);
    }
  }

  async function createInvoice() {
    if (isCreatingInvoice) return;
    setInvoiceError('');
    setIsCreatingInvoice(true);
    try {
      const response = await fetch(`/api/sales-orders/${encodeURIComponent(order.id)}/invoice`, {
        method: 'POST',
        cache: 'no-store',
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) {
        if (response.status === 403) throw new Error('Bu sipariş için fatura oluşturma iznin yok. sales.approve izni gerekir.');
        if (response.status === 409) throw new Error('Bu sipariş için zaten fatura oluşturulmuş. Sipariş bilgilerini yenile.');
        throw new Error(getErrorMessage(body));
      }
      setIsConfirmingInvoice(false);
      onOrderUpdated();
    } catch (cause) {
      setInvoiceError(cause instanceof Error ? cause.message : 'Satış faturası oluşturulamadı.');
    } finally {
      setIsCreatingInvoice(false);
    }
  }

  const returnedByProduct = new Map<string, number>();
  for (const customerReturn of order.customerReturns ?? []) {
    if (customerReturn.status !== 'COMPLETED') continue;
    for (const item of customerReturn.items) {
      returnedByProduct.set(item.productId, (returnedByProduct.get(item.productId) ?? 0) + Math.round(Number(item.quantity) * 1000));
    }
  }

  async function createReturn() {
    if (isCreatingReturn) return;
    const items: Array<{ productId: string; quantity: number }> = [];
    let hasInvalidQuantity = false;
    for (const item of order.items) {
      const rawQuantity = returnQuantities[item.productId] ?? '';
      if (!rawQuantity.trim()) continue;
      const quantity = Number(rawQuantity);
      const remainingMilliUnits = Math.round(Number(item.quantity) * 1000) - (returnedByProduct.get(item.productId) ?? 0);
      if (!Number.isFinite(quantity) || quantity <= 0 || Math.round(quantity * 1000) > remainingMilliUnits) {
        hasInvalidQuantity = true;
        break;
      }
      items.push({ productId: item.productId, quantity: Math.round(quantity * 1000) / 1000 });
    }
    if (hasInvalidQuantity) {
      setReturnError('Girilen miktarları kontrol edin; her iade miktarı sıfırdan büyük ve kalan miktarı aşmamalı.');
      return;
    }
    if (items.length === 0) {
      setReturnError('En az bir ürün için kalan miktarı aşmayan bir iade miktarı girin.');
      return;
    }
    setReturnError('');
    setIsCreatingReturn(true);
    try {
      const response = await fetch(`/api/sales-orders/${encodeURIComponent(order.id)}/returns`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items, ...(returnReason.trim() ? { reason: returnReason.trim() } : {}) }),
        cache: 'no-store',
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) {
        if (response.status === 403) throw new Error('Bu iade için inventory.adjust izni gerekir.');
        if (response.status === 409) throw new Error('İade miktarı siparişte kalan miktarı aşıyor. Sipariş detayını yenileyip tekrar deneyin.');
        throw new Error(getErrorMessage(body));
      }
      setIsConfirmingReturn(false);
      setReturnQuantities({});
      setReturnReason('');
      onOrderUpdated();
    } catch (cause) {
      setReturnError(cause instanceof Error ? cause.message : 'Müşteri iadesi kaydedilemedi.');
    } finally {
      setIsCreatingReturn(false);
    }
  }

  return (
    <>
      <header className="mt-4 flex flex-wrap items-start justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div>
          <p className="text-sm font-semibold uppercase tracking-[0.2em] text-blue-600">Mutabık · Satış</p>
          <h1 className="mt-2 text-2xl font-bold text-slate-900">{order.orderNumber}</h1>
          <p className="mt-1 text-sm text-slate-600">Satış siparişi detayı</p>
        </div>
        <span className={`rounded-full px-3 py-1.5 text-sm font-medium ${statusStyles[order.status]}`}>{statusLabels[order.status]}</span>
      </header>

      {order.status === 'CANCELLED' ? (
        <section aria-label="Satış siparişi süreci" className="mt-4 rounded-2xl border border-slate-200 bg-white p-5">
          <h2 className="text-sm font-semibold text-slate-900">Satış süreci</h2>
          <p className="mt-2 text-sm text-slate-600">Bu sipariş iptal edildi.</p>
        </section>
      ) : (
        <section aria-label="Satış siparişi süreci" className="mt-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-900">Satış süreci</h2>
            <p aria-live="polite" className="text-xs font-medium text-slate-500">{order.status === 'INVOICED' ? 'Süreç tamamlandı' : `Sıradaki: ${steps[activeStep]}`}</p>
          </div>
          <ol className="grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3">
            {steps.map((step, index) => {
              const isComplete = index < activeStep;
              const isCurrent = index === activeStep;
              return (
                <li aria-current={isCurrent ? 'step' : undefined} className={`flex min-h-12 items-center gap-2 rounded-xl border px-3 py-2 text-sm ${isComplete ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : isCurrent ? 'border-blue-300 bg-blue-50 font-semibold text-blue-900 ring-1 ring-blue-100' : 'border-slate-200 bg-slate-50 text-slate-500'}`} key={step}>
                  <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${isComplete ? 'bg-emerald-600 text-white' : isCurrent ? 'bg-blue-700 text-white' : 'bg-slate-200 text-slate-600'}`}>{isComplete ? '✓' : index + 1}</span>
                  <span>{step}</span>
                  {isCurrent ? <span className="sr-only">, sıradaki adım</span> : null}
                </li>
              );
            })}
          </ol>
        </section>
      )}

      {order.status === 'DRAFT' ? (
        <section aria-label="Sıradaki işlem: sipariş onayı" className="mt-4 rounded-2xl border border-blue-200 bg-blue-50 p-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-blue-700">Sıradaki işlem · Onay</p>
          <h2 className="mt-1 font-semibold text-blue-950">Taslak siparişi onayla</h2>
          <p className="mt-1 text-sm text-blue-900">Onayda kullanılabilir stok kontrol edilir ve sipariş miktarı rezerve edilir. Fiziksel stok sevkiyata kadar azalmaz.</p>
          {actionError ? <p className="mt-3 text-sm text-red-700" role="alert">{actionError}</p> : null}
          {!isConfirming ? (
            <button className="mt-4 rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800" onClick={() => { setActionError(''); setIsConfirming(true); }} type="button">Siparişi onayla</button>
          ) : (
            <div className="mt-4 rounded-xl border border-blue-200 bg-white p-4">
              <p className="text-sm font-semibold text-blue-950">{order.orderNumber} için {order.items.length} ürün satırındaki stok rezerve edilecek.</p>
              <p className="mt-1 text-sm text-blue-900">Onaydan sonra sipariş durumu değişir. Devam edilsin mi?</p>
              <div className="mt-4 flex flex-wrap gap-2">
                <button className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50" disabled={isConfirmingOrder} onClick={() => void confirmOrder()} type="button">{isConfirmingOrder ? 'Onaylanıyor...' : 'Evet, siparişi onayla'}</button>
                <button className="rounded-lg border border-blue-300 bg-white px-4 py-2 text-sm font-semibold text-blue-900 hover:bg-blue-100" disabled={isConfirmingOrder} onClick={() => setIsConfirming(false)} type="button">Vazgeç</button>
              </div>
            </div>
          )}
        </section>
      ) : null}

      {order.status === 'CONFIRMED' ? (
        <section aria-label="Sıradaki işlem: sevkiyat" className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 p-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-amber-700">Sıradaki işlem · Sevkiyat</p>
          <h2 className="mt-1 font-semibold text-amber-950">Onaylı siparişi sevk et</h2>
          <p className="mt-1 text-sm text-amber-900">Sevkiyatta sipariş miktarı eldeki stoktan düşer, ayrılmış rezervasyon kapatılır ve stok hareketi kaydedilir.</p>
          {shipmentError ? <p className="mt-3 text-sm text-red-700" role="alert">{shipmentError}</p> : null}
          {!isConfirmingShipment ? (
            <button className="mt-4 rounded-lg bg-amber-700 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-800" onClick={() => { setShipmentError(''); setIsConfirmingShipment(true); }} type="button">Sevkiyatı başlat</button>
          ) : (
            <div className="mt-4 rounded-xl border border-amber-200 bg-white p-4">
              <p className="text-sm font-semibold text-amber-950">{order.orderNumber} siparişi için {order.items.length} ürün satırı sevk edilecek.</p>
              <p className="mt-1 text-sm text-amber-900">Bu işlem stok bakiyesini ve sipariş durumunu günceller. Devam edilsin mi?</p>
              <div className="mt-4 flex flex-wrap gap-2">
                <button className="rounded-lg bg-amber-700 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-800 disabled:opacity-50" disabled={isShipping} onClick={() => void shipOrder()} type="button">{isShipping ? 'Sevk ediliyor...' : 'Evet, siparişi sevk et'}</button>
                <button className="rounded-lg border border-amber-300 bg-white px-4 py-2 text-sm font-semibold text-amber-950 hover:bg-amber-100" disabled={isShipping} onClick={() => setIsConfirmingShipment(false)} type="button">Vazgeç</button>
              </div>
            </div>
          )}
        </section>
      ) : null}

      {order.status === 'SHIPPED' && !order.invoice ? (
        <section aria-label="Sıradaki işlem: fatura" className="mt-4 rounded-2xl border border-violet-200 bg-violet-50 p-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-violet-700">Sıradaki işlem · Fatura</p>
          <h2 className="mt-1 font-semibold text-violet-950">Satış faturası kaydı oluştur</h2>
          <p className="mt-1 text-sm text-violet-900">Bu iç sistem kaydı, siparişte saklanan fiyat ve vergi bilgilerini kullanır. Stok miktarı değişmez; resmi e-Fatura oluşturmaz.</p>
          {invoiceError ? <p className="mt-3 text-sm text-red-700" role="alert">{invoiceError}</p> : null}
          {!isConfirmingInvoice ? (
            <button className="mt-4 rounded-lg bg-violet-700 px-4 py-2 text-sm font-semibold text-white hover:bg-violet-800" onClick={() => { setInvoiceError(''); setIsConfirmingInvoice(true); }} type="button">Fatura kaydını hazırla</button>
          ) : (
            <div className="mt-4 rounded-xl border border-violet-200 bg-white p-4">
              <p className="text-sm font-semibold text-violet-950">{order.orderNumber} için {money.format(Number(order.grandTotal))} tutarında fatura kaydı oluşturulacak.</p>
              <p className="mt-1 text-sm text-violet-900">Sipariş faturalandı durumuna geçecek ve ikinci fatura oluşturulamayacak. Devam edilsin mi?</p>
              <div className="mt-4 flex flex-wrap gap-2">
                <button className="rounded-lg bg-violet-700 px-4 py-2 text-sm font-semibold text-white hover:bg-violet-800 disabled:opacity-50" disabled={isCreatingInvoice} onClick={() => void createInvoice()} type="button">{isCreatingInvoice ? 'Fatura kaydı oluşturuluyor...' : 'Evet, fatura kaydını oluştur'}</button>
                <button className="rounded-lg border border-violet-300 bg-white px-4 py-2 text-sm font-semibold text-violet-950 hover:bg-violet-100" disabled={isCreatingInvoice} onClick={() => setIsConfirmingInvoice(false)} type="button">Vazgeç</button>
              </div>
            </div>
          )}
        </section>
      ) : null}

      {order.status === 'SHIPPED' || order.status === 'INVOICED' ? (
        <section aria-label="Müşteri iadesi" className="mt-4 rounded-2xl border border-rose-200 bg-rose-50 p-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-rose-700">Stok sonrası işlem</p>
          <h2 className="mt-1 font-semibold text-rose-950">Müşteri iadesi kaydet</h2>
          <p className="mt-1 text-sm text-rose-900">İade edilen miktar bu siparişin sevk deposuna geri alınır. Önceki iadeler düşülerek kalan miktar gösterilir.</p>
          {returnError ? <p className="mt-3 text-sm text-red-700" role="alert">{returnError}</p> : null}
          {!isConfirmingReturn ? (
            <button className="mt-4 rounded-lg bg-rose-700 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-800" onClick={() => { setReturnError(''); setIsConfirmingReturn(true); }} type="button">İade başlat</button>
          ) : (
            <div className="mt-4 rounded-xl border border-rose-200 bg-white p-4">
              <div className="space-y-3">
                {order.items.map((item) => {
                  const remaining = Math.max(0, Math.round(Number(item.quantity) * 1000) - (returnedByProduct.get(item.productId) ?? 0)) / 1000;
                  return <div className="grid gap-2 text-sm sm:grid-cols-[1fr_180px] sm:items-center" key={item.id}>
                    <label className="text-slate-800" htmlFor={`return-quantity-${item.id}`}>{item.productName} · kalan {quantityFormat.format(remaining)} {item.unit}</label>
                    <input id={`return-quantity-${item.id}`} aria-label={`${item.productName} iade miktarı`} className="block h-10 w-full min-w-0 appearance-auto rounded-lg border border-slate-400 bg-white px-3 py-2 text-slate-900 shadow-sm" type="number" min="0" max={remaining} step="0.001" value={returnQuantities[item.productId] ?? ''} onChange={(event) => setReturnQuantities((current) => ({ ...current, [item.productId]: event.target.value }))} />
                  </div>;
                })}
              </div>
              <label className="mt-4 block text-sm font-medium text-slate-700">İade nedeni (isteğe bağlı)
                <input className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" maxLength={500} value={returnReason} onChange={(event) => setReturnReason(event.target.value)} />
              </label>
              <p className="mt-3 text-xs text-rose-800">Kaydetme sırasında iade kaydı, stok hareketi ve denetim kaydı birlikte oluşturulur. Bu işlem için inventory.adjust izni gerekir.</p>
              <div className="mt-4 flex flex-wrap gap-2">
                <button className="rounded-lg bg-rose-700 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-800 disabled:opacity-50" disabled={isCreatingReturn} onClick={() => void createReturn()} type="button">{isCreatingReturn ? 'İade kaydediliyor...' : 'İadeyi kaydet'}</button>
                <button className="rounded-lg border border-rose-300 bg-white px-4 py-2 text-sm font-semibold text-rose-950 hover:bg-rose-100" disabled={isCreatingReturn} onClick={() => setIsConfirmingReturn(false)} type="button">Vazgeç</button>
              </div>
            </div>
          )}
          {order.customerReturns?.length ? (
            <div className="mt-4 border-t border-rose-200 pt-3">
              <button
                aria-controls="customer-return-history"
                aria-expanded={isReturnHistoryExpanded}
                className="flex w-full items-center justify-between gap-3 text-left text-sm font-semibold text-rose-950 hover:text-rose-700"
                onClick={() => setIsReturnHistoryExpanded((expanded) => !expanded)}
                type="button"
              >
                <span>İade geçmişi · {order.customerReturns.length} kayıt</span>
                <span className="text-xs font-medium text-rose-700">{isReturnHistoryExpanded ? 'Gizle' : 'Ayrıntıları göster'}</span>
              </button>
              <div id="customer-return-history">
                {isReturnHistoryExpanded ? <ul className="mt-3 space-y-2">
                  {order.customerReturns.map((customerReturn) => (
                    <li className="rounded-lg border border-rose-100 bg-white/70 px-3 py-2 text-sm text-rose-950" key={customerReturn.id}>
                      <p className="font-medium">{customerReturn.returnNumber} · {new Date(customerReturn.createdAt).toLocaleDateString('tr-TR')}</p>
                      <ul className="mt-1 space-y-1 text-xs text-rose-800">
                        {customerReturn.items.map((returnItem) => {
                          const orderItem = order.items.find((item) => item.productId === returnItem.productId);
                          return <li key={returnItem.productId}>{orderItem?.productName ?? 'Ürün'}: {quantityFormat.format(Number(returnItem.quantity))} {orderItem?.unit ?? ''}</li>;
                        })}
                      </ul>
                      {customerReturn.reason ? <p className="mt-1 text-xs text-slate-600">Neden: {customerReturn.reason}</p> : null}
                    </li>
                  ))}
                </ul> : null}
              </div>
            </div>
          ) : null}
        </section>
      ) : null}

      <section aria-label="Sipariş tarafları" className="mt-5 grid gap-4 md:grid-cols-2">
        <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Müşteri</h2>
          <p className="mt-2 font-semibold text-slate-900">{order.customer.name}</p>
          <p className="mt-1 text-sm text-slate-600">Kod: {order.customer.code}</p>
        </article>
        <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Sevkiyat deposu</h2>
          <p className="mt-2 font-semibold text-slate-900">{order.warehouse.name}</p>
          <p className="mt-1 text-sm text-slate-600">Kod: {order.warehouse.code}</p>
        </article>
      </section>

      <section aria-label="Sipariş kalemleri" className="mt-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-4"><h2 className="font-semibold text-slate-900">Sipariş kalemleri</h2><p className="mt-1 text-sm text-slate-600">Ürün ve fiyat bilgileri sipariş oluşturulurken kaydedilen anlık görüntüdür.</p></div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500"><tr><th className="pb-3 pr-4 font-medium">Ürün</th><th className="pb-3 pr-4 text-right font-medium">Miktar</th><th className="pb-3 pr-4 text-right font-medium">Birim fiyat</th><th className="pb-3 pr-4 text-right font-medium">Vergi</th><th className="pb-3 text-right font-medium">Satır toplamı</th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {order.items.map((item) => <tr key={item.id}><td className="py-4 pr-4"><p className="font-medium text-slate-900">{item.productName}</p><p className="text-xs text-slate-500">{item.productSku} · {item.unit}</p></td><td className="py-4 pr-4 text-right text-slate-700">{quantityFormat.format(Number(item.quantity))}</td><td className="py-4 pr-4 text-right text-slate-700">{money.format(Number(item.unitPrice))}</td><td className="py-4 pr-4 text-right text-slate-700">{item.taxRate === null ? '—' : `%${quantityFormat.format(Number(item.taxRate))}`}</td><td className="py-4 text-right font-medium text-slate-900">{money.format(Number(item.lineTotal))}</td></tr>)}
            </tbody>
          </table>
        </div>
      </section>

      {order.invoice ? (
        <section aria-label="Satış faturası" className="mt-5 rounded-2xl border border-emerald-200 bg-emerald-50 p-5">
          <h2 className="font-semibold text-emerald-950">Fatura kaydı</h2>
          <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-3">
            <div><dt className="text-emerald-800">Fatura numarası</dt><dd className="font-medium text-emerald-950">{order.invoice.invoiceNumber}</dd></div>
            <div><dt className="text-emerald-800">Durum</dt><dd className="font-medium text-emerald-950">Düzenlendi</dd></div>
            <div><dt className="text-emerald-800">Tutar</dt><dd className="font-medium text-emerald-950">{money.format(Number(order.invoice.grandTotal))}</dd></div>
          </dl>
        </section>
      ) : null}

      <section className="mt-5 grid gap-4 md:grid-cols-[1fr_320px]">
        <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><h2 className="font-semibold text-slate-900">Sipariş notu</h2><p className="mt-2 whitespace-pre-wrap text-sm text-slate-600">{order.notes || 'Not eklenmemiş.'}</p></article>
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
