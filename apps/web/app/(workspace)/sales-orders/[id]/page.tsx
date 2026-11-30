'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { OrderWorkflow } from '@/app/components/order-workflow';
import { useAuth } from '../../../providers';

type SalesOrderStatus = 'DRAFT' | 'CONFIRMED' | 'SHIPPED' | 'INVOICED' | 'CANCELLED';
type SalesOrderDetail = {
  id: string;
  canCreateReturn: boolean;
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
  customerReturnCount: number;
  returnedQuantities: Array<{ productId: string; quantity: string }>;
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
const isInvalidUnit = (unit: string) => /^\d+(?:[.,]\d+)?$/.test(unit.trim());
const returnDateFormat = new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Istanbul' });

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
        if (response.status === 404) throw new Error('Satış siparişi bulunamadı.');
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
          <OrderDetails key={requestKey} order={current.order} onOrderUpdated={() => setRetryKey((value) => value + 1)} />
        )}
      </div>
    </div>
  );
}

function OrderDetails({ order, onOrderUpdated }: { order: SalesOrderDetail; onOrderUpdated: () => void }) {
  const returnDialogRef = useRef<HTMLDialogElement>(null);
  const historyAbortRef = useRef<AbortController | null>(null);
  const [returnHistory, setReturnHistory] = useState(order.customerReturns);
  const [returnHistoryTotal, setReturnHistoryTotal] = useState(order.customerReturnCount);
  const [historyPage, setHistoryPage] = useState(1);
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);
  const [historyError, setHistoryError] = useState('');
  useEffect(() => () => historyAbortRef.current?.abort(), []);
  useEffect(() => {
    if (window.location.hash === '#sales-invoice' && order.invoice) {
      document.getElementById('sales-invoice')?.scrollIntoView({ block: 'start' });
    }
  }, [order.id, order.invoice]);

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
  const [isCreatingReturn, setIsCreatingReturn] = useState(false);
  const [returnError, setReturnError] = useState('');

  async function loadReturnPage(page: number) {
    if (isLoadingHistory) return;
    const controller = new AbortController();
    historyAbortRef.current = controller;
    setIsLoadingHistory(true);
    setHistoryError('');
    try {
      const response = await fetch(`/api/sales-orders/${encodeURIComponent(order.id)}/returns?page=${page}`, { cache: 'no-store', signal: controller.signal });
      const body = await response.json().catch(() => null) as { data?: SalesOrderDetail['customerReturns']; meta?: { total: number } } | null;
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
  for (const item of order.returnedQuantities) {
    returnedByProduct.set(item.productId, Math.round(Number(item.quantity) * 1000));
  }
  const hasReturnableItems = order.items.some((item) =>
    Math.round(Number(item.quantity) * 1000) > (returnedByProduct.get(item.productId) ?? 0),
  );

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
        if (response.status === 403) throw new Error('Bu işlemi yapma yetkiniz yok.');
        if (response.status === 409) throw new Error('İade miktarı siparişte kalan miktarı aşıyor. Sipariş detayını yenileyip tekrar deneyin.');
        throw new Error(getErrorMessage(body));
      }
      returnDialogRef.current?.close();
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
        <div className="flex flex-col items-start gap-2 sm:items-end">
          <span className={`rounded-full px-3 py-1.5 text-sm font-medium ${statusStyles[order.status]}`}>{statusLabels[order.status]}</span>
          <div className="sm:text-right">
            <p className="text-xs text-slate-500">Sipariş toplamı</p>
            <p className="text-xl font-bold text-slate-900">{money.format(Number(order.grandTotal))}</p>
          </div>
          <a className="text-sm font-medium text-blue-700 hover:underline" href="#order-actions">İşlemlere git ↓</a>
        </div>
      </header>

      <OrderWorkflow title="Satış süreci" steps={steps} activeStep={activeStep} cancelled={order.status === 'CANCELLED'} />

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
        <section aria-label="Satış faturası" className="mt-5 scroll-mt-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm" id="sales-invoice">
          <h2 className="font-semibold text-slate-900">Fatura kaydı</h2>
          <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-3">
            <div><dt className="text-slate-500">Fatura numarası</dt><dd className="font-medium text-slate-900">{order.invoice.invoiceNumber}</dd></div>
            <div><dt className="text-slate-500">Durum</dt><dd className="font-medium text-slate-900">Düzenlendi</dd></div>
            <div><dt className="text-slate-500">Tutar</dt><dd className="font-medium text-slate-900">{money.format(Number(order.invoice.grandTotal))}</dd></div>
            <div><dt className="text-slate-500">Düzenlenme tarihi</dt><dd className="font-medium text-slate-900">{new Date(order.invoice.issuedAt).toLocaleDateString('tr-TR', { timeZone: 'Europe/Istanbul' })}</dd></div>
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
      <div className="mt-8 scroll-mt-6 border-t border-slate-200 pt-6" id="order-actions">
        <h2 className="text-lg font-semibold text-slate-900">İşlemler ve kayıtlar</h2>
        <p className="mt-1 text-sm text-slate-600">Siparişin durumuna göre kullanılabilen işlemler burada görünür.</p>
        {order.status === 'CANCELLED' ? <p className="mt-4 text-sm text-slate-600">İptal edilen siparişte yeni işlem yapılamaz.</p> : null}
      </div>
      {order.status === 'DRAFT' ? (
        <section aria-label="Sıradaki işlem: sipariş onayı" className="mt-4 rounded-2xl border border-blue-200 bg-white p-5 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wide text-blue-700">Sıradaki işlem · Onay</p>
          <h3 className="mt-1 font-semibold text-slate-900">Taslak siparişi onayla</h3>
          <p className="mt-1 text-sm text-slate-600">Onayda kullanılabilir stok kontrol edilir ve sipariş miktarı rezerve edilir. Fiziksel stok sevkiyata kadar azalmaz.</p>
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
        <section aria-label="Sıradaki işlem: sevkiyat" className="mt-4 rounded-2xl border border-blue-200 bg-white p-5 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wide text-blue-700">Sıradaki işlem · Sevkiyat</p>
          <h3 className="mt-1 font-semibold text-slate-900">Onaylı siparişi sevk et</h3>
          <p className="mt-1 text-sm text-slate-600">Sevkiyatta sipariş miktarı eldeki stoktan düşer, ayrılmış rezervasyon kapatılır ve stok hareketi kaydedilir.</p>
          {shipmentError ? <p className="mt-3 text-sm text-red-700" role="alert">{shipmentError}</p> : null}
          {!isConfirmingShipment ? (
            <button className="mt-4 rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800" onClick={() => { setShipmentError(''); setIsConfirmingShipment(true); }} type="button">Sevkiyatı başlat</button>
          ) : (
            <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
              <p className="text-sm font-semibold text-slate-900">{order.orderNumber} siparişi için {order.items.length} ürün satırı sevk edilecek.</p>
              <p className="mt-1 text-sm text-slate-600">Bu işlem stok bakiyesini ve sipariş durumunu günceller. Devam edilsin mi?</p>
              <div className="mt-4 flex flex-wrap gap-2">
                <button className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50" disabled={isShipping} onClick={() => void shipOrder()} type="button">{isShipping ? 'Sevk ediliyor...' : 'Evet, siparişi sevk et'}</button>
                <button className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50" disabled={isShipping} onClick={() => setIsConfirmingShipment(false)} type="button">Vazgeç</button>
              </div>
            </div>
          )}
        </section>
      ) : null}

      {order.status === 'SHIPPED' && !order.invoice ? (
        <section aria-label="Sıradaki işlem: fatura" className="mt-4 rounded-2xl border border-blue-200 bg-white p-5 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wide text-blue-700">Sıradaki işlem · Fatura</p>
          <h3 className="mt-1 font-semibold text-slate-900">Satış faturası kaydı oluştur</h3>
          <p className="mt-1 text-sm text-slate-600">Bu iç sistem kaydı, siparişte saklanan fiyat ve vergi bilgilerini kullanır. Stok miktarı değişmez; resmi e-Fatura oluşturmaz.</p>
          {invoiceError ? <p className="mt-3 text-sm text-red-700" role="alert">{invoiceError}</p> : null}
          {!isConfirmingInvoice ? (
            <button className="mt-4 rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800" onClick={() => { setInvoiceError(''); setIsConfirmingInvoice(true); }} type="button">Fatura kaydını hazırla</button>
          ) : (
            <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
              <p className="text-sm font-semibold text-slate-900">{order.orderNumber} için {money.format(Number(order.grandTotal))} tutarında fatura kaydı oluşturulacak.</p>
              <p className="mt-1 text-sm text-slate-600">Sipariş faturalandı durumuna geçecek ve ikinci fatura oluşturulamayacak. Devam edilsin mi?</p>
              <div className="mt-4 flex flex-wrap gap-2">
                <button className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50" disabled={isCreatingInvoice} onClick={() => void createInvoice()} type="button">{isCreatingInvoice ? 'Fatura kaydı oluşturuluyor...' : 'Evet, fatura kaydını oluştur'}</button>
                <button className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50" disabled={isCreatingInvoice} onClick={() => setIsConfirmingInvoice(false)} type="button">Vazgeç</button>
              </div>
            </div>
          )}
        </section>
      ) : null}

      {order.status === 'SHIPPED' || order.status === 'INVOICED' ? (
        <details className="group mt-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2 text-sm font-semibold text-slate-900">
            <span>Müşteri iadeleri</span>
            <span className="flex items-center gap-2 text-xs font-medium text-slate-500">{returnHistoryTotal} kayıt · {hasReturnableItems ? 'İade edilebilir ürün var' : 'İade edilecek miktar kalmadı'} <span aria-hidden="true" className="text-lg leading-none group-open:rotate-180">⌄</span></span>
          </summary>
          <div className="mt-4 border-t border-slate-100 pt-4">
          <p className="text-sm text-slate-600">Bu işlem stok iadesidir: Ürünler sevk deposuna geri alınır. Varsa fatura tutarı değişmez; bu işlem parasal iade oluşturmaz.</p>
          <ul className="mt-3 space-y-2">
            {order.items.map((item) => {
              const shipped = Math.round(Number(item.quantity) * 1000);
              const returned = returnedByProduct.get(item.productId) ?? 0;
              const remaining = Math.max(0, shipped - returned);
              return <li className="rounded-lg border border-slate-200 bg-slate-50 p-3" key={item.id}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-slate-900">{item.productName}</span>
                  <span className="text-xs text-slate-600">Birim: {item.unit}</span>
                </div>
                <dl className="mt-2 grid grid-cols-3 gap-2 text-sm">
                  <div><dt className="text-xs text-slate-500">Sevk edilen</dt><dd className="font-medium text-slate-900">{quantityFormat.format(shipped / 1000)}</dd></div>
                  <div><dt className="text-xs text-slate-500">İade edilen</dt><dd className="font-medium text-slate-900">{quantityFormat.format(returned / 1000)}</dd></div>
                  <div><dt className="text-xs text-slate-500">İade edilebilir</dt><dd className="font-bold text-slate-900">{quantityFormat.format(remaining / 1000)}</dd></div>
                </dl>
                {isInvalidUnit(item.unit) ? <p className="mt-2 text-xs text-amber-800">Bu siparişte birim “{item.unit}” olarak kayıtlı. Yeni siparişler için ürün kartını kontrol edin; geçmiş kayıt değişmez.</p> : null}
              </li>;
            })}
          </ul>
          {!hasReturnableItems ? (
            <p className="mt-4 text-sm text-slate-600">Sevk edilen miktarın tamamı iade edilmiş.</p>
          ) : order.canCreateReturn ? (
            <button className="mt-4 rounded-lg bg-rose-700 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-800" onClick={() => { setReturnError(''); returnDialogRef.current?.showModal(); }} type="button">Yeni iade kaydet</button>
          ) : null}
          {returnHistoryTotal > 0 ? (
            <div className="mt-4 border-t border-slate-100 pt-3">
              <h3 className="text-sm font-semibold text-slate-800">İade geçmişi · {returnHistoryTotal} kayıt</h3>
              <ul className="mt-3 space-y-2">
                {returnHistory.map((customerReturn) => (
                    <li className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900" key={customerReturn.id}>
                      <p className="text-xs text-slate-500">{returnDateFormat.format(new Date(customerReturn.createdAt))}</p>
                      <ul className="mt-1 space-y-1 text-sm font-medium text-slate-900">
                        {customerReturn.items.map((returnItem) => {
                          const orderItem = order.items.find((item) => item.productId === returnItem.productId);
                          return <li key={returnItem.productId}>{orderItem?.productName ?? 'Ürün'} · {quantityFormat.format(Number(returnItem.quantity))}{orderItem && !isInvalidUnit(orderItem.unit) ? ` ${orderItem.unit}` : ''} iade edildi</li>;
                        })}
                      </ul>
                      {customerReturn.reason ? <p className="mt-1 text-xs text-slate-600">Neden: {customerReturn.reason}</p> : null}
                      <p className="mt-1 text-xs text-slate-500">Kayıt no: {customerReturn.returnNumber}</p>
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
        aria-labelledby="customer-return-dialog-title"
        className="fixed inset-0 m-auto max-h-[calc(100vh-2rem)] w-[calc(100%-2rem)] max-w-2xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl backdrop:bg-slate-950/50"
        onCancel={(event) => { if (isCreatingReturn) event.preventDefault(); }}
        onClose={() => { setReturnQuantities({}); setReturnReason(''); setReturnError(''); }}
        ref={returnDialogRef}
      >
        <div className="border-b border-slate-200 px-5 py-4 sm:px-6">
          <h2 className="text-lg font-semibold" id="customer-return-dialog-title">Müşteri iadesi kaydet</h2>
          <p className="mt-1 text-sm text-slate-600">İade edilen ürünler sevk deposuna geri alınır. Bu işlem varsa fatura tutarını değiştirmez.</p>
        </div>
        <form className="space-y-4 p-5 sm:p-6" noValidate onSubmit={(event) => { event.preventDefault(); void createReturn(); }}>
          <div className="space-y-3">
            {order.items.map((item) => {
              const remaining = Math.max(0, Math.round(Number(item.quantity) * 1000) - (returnedByProduct.get(item.productId) ?? 0)) / 1000;
              if (remaining <= 0) return null;
              return <div className="grid gap-2 text-sm sm:grid-cols-[1fr_180px] sm:items-center" key={item.id}>
                <label className="text-slate-800" htmlFor={`return-quantity-${item.id}`}>{item.productName} · İade edilebilir: {quantityFormat.format(remaining)} · Birim: {item.unit}</label>
                <input id={`return-quantity-${item.id}`} aria-label={`${item.productName} iade miktarı`} className="block h-10 w-full min-w-0 rounded-lg border border-slate-400 bg-white px-3 py-2 text-slate-900 shadow-sm" type="number" min="0" max={remaining} step="0.001" value={returnQuantities[item.productId] ?? ''} onChange={(event) => setReturnQuantities((current) => ({ ...current, [item.productId]: event.target.value }))} />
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
