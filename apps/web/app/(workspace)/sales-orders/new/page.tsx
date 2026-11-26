'use client';

import Link from 'next/link';
import { useState, useEffect } from 'react';
import type { FormEvent } from 'react';
import { useAuth } from '../../../providers';

type Customer = { id: string; code: string; name: string; status: 'ACTIVE' | 'INACTIVE' };
type Warehouse = { id: string; code: string; name: string; isActive: boolean };
type Product = {
  id: string;
  sku: string;
  name: string;
  unit: string;
  salePrice: string;
  taxRate: string | null;
  isActive: boolean;
};
type OrderLine = { key: number; product: Product | null; quantity: string };
type OptionsState =
  | { organizationId: string; status: 'error'; message: string }
  | { organizationId: string; status: 'success'; customers: Customer[]; warehouses: Warehouse[] };
type ProductSearchState =
  | { status: 'idle' }
  | { status: 'loading'; query: string; organizationId: string }
  | { status: 'error'; query: string; organizationId: string; message: string }
  | { status: 'success'; query: string; organizationId: string; products: Product[] };
type CreatedOrder = { id: string; orderNumber: string; grandTotal: string };

const inputClass = 'mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100';
const money = new Intl.NumberFormat('tr-TR', { style: 'currency', currency: 'TRY' });

function errorMessage(body: unknown, fallback: string) {
  if (!body || typeof body !== 'object' || !('message' in body)) return fallback;
  const message = body.message;
  return Array.isArray(message) ? message.join(', ') : typeof message === 'string' ? message : fallback;
}

function ProductPicker({
  selectedProduct,
  onSelect,
  organizationId,
}: {
  selectedProduct: Product | null;
  onSelect: (product: Product | null) => void;
  organizationId: string;
}) {
  const [search, setSearch] = useState('');
  const [state, setState] = useState<ProductSearchState>({ status: 'idle' });

  useEffect(() => {
    const query = search.trim();
    if (query.length < 2) return;
    const controller = new AbortController();
    const timeout = setTimeout(async () => {
      setState({ status: 'loading', query, organizationId });
      const params = new URLSearchParams({ search: query, limit: '100', isActive: 'true' });
      try {
        const response = await fetch(`/api/products?${params}`, { cache: 'no-store', signal: controller.signal });
        const body = await response.json().catch(() => null) as { data?: Product[]; message?: string | string[] } | null;
        if (!response.ok || !body || !Array.isArray(body.data)) throw new Error(errorMessage(body, 'Ürünler alınamadı.'));
        setState({ status: 'success', query, organizationId, products: body.data.filter((product) => product.isActive) });
      } catch (cause) {
        if (!controller.signal.aborted) {
          setState({ status: 'error', query, organizationId, message: cause instanceof Error ? cause.message : 'Ürünler alınamadı.' });
        }
      }
    }, 250);
    return () => { clearTimeout(timeout); controller.abort(); };
  }, [organizationId, search]);

  if (selectedProduct) {
    return (
      <div aria-label={`${selectedProduct.name} seçildi`} className="flex min-h-10 items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2" role="status">
        <div className="min-w-0">
          <p className="truncate text-sm font-medium text-slate-900">{selectedProduct.name}</p>
          <p className="text-xs text-emerald-800">{selectedProduct.sku} · {selectedProduct.unit} · {money.format(Number(selectedProduct.salePrice))}</p>
        </div>
        <button className="shrink-0 text-xs font-semibold text-blue-700 hover:underline" onClick={() => { setSearch(''); onSelect(null); }} type="button">Değiştir</button>
      </div>
    );
  }

  const current = 'query' in state && state.query === search.trim() && state.organizationId === organizationId ? state : null;
  return (
    <div>
      <input aria-label="Ürün ara" className={inputClass} maxLength={100} onChange={(event) => setSearch(event.target.value)} placeholder="Ürün adı veya SKU yaz" value={search} />
      {search.trim().length < 2 ? (
        <p className="mt-1 text-xs text-slate-500">Aramak için en az 2 karakter yaz.</p>
      ) : !current || current.status === 'loading' ? (
        <p aria-live="polite" className="mt-1 text-xs text-slate-500">Ürünler aranıyor...</p>
      ) : current.status === 'error' ? (
        <p className="mt-1 text-xs text-red-700" role="alert">{current.message}</p>
      ) : current.products.length === 0 ? (
        <p className="mt-1 text-xs text-slate-500">Eşleşen aktif ürün bulunamadı.</p>
      ) : (
        <div className="mt-1 max-h-48 overflow-y-auto rounded-lg border border-slate-200 bg-white shadow-sm">
          {current.products.map((product) => (
            <button className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm hover:bg-blue-50" key={product.id} onClick={() => { setSearch(''); onSelect(product); }} type="button">
              <span><span className="font-medium text-slate-900">{product.name}</span><span className="ml-2 text-xs text-slate-500">{product.sku}</span></span>
              <span className="shrink-0 text-xs text-slate-600">{money.format(Number(product.salePrice))}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export default function CreateSalesOrderPage() {
  const { activeOrganizationId } = useAuth();
  return (
    <CreateSalesOrderForm
      activeOrganizationId={activeOrganizationId}
      key={activeOrganizationId ?? 'no-organization'}
    />
  );
}

function CreateSalesOrderForm({ activeOrganizationId }: { activeOrganizationId: string | null }) {
  const [optionsState, setOptionsState] = useState<OptionsState | null>(null);
  const [retryKey, setRetryKey] = useState(0);
  const [customerId, setCustomerId] = useState('');
  const [warehouseId, setWarehouseId] = useState('');
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<OrderLine[]>([{ key: 1, product: null, quantity: '1' }]);
  const [nextLineKey, setNextLineKey] = useState(2);
  const [error, setError] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [createdOrder, setCreatedOrder] = useState<CreatedOrder | null>(null);
  const currentOptions = optionsState?.organizationId === activeOrganizationId ? optionsState : null;

  useEffect(() => {
    if (!activeOrganizationId) return;
    const organizationId = activeOrganizationId;
    const controller = new AbortController();
    async function loadOptions() {
      try {
        const [customerResponse, warehouseResponse] = await Promise.all([
          fetch('/api/customers', { cache: 'no-store', signal: controller.signal }),
          fetch('/api/warehouses', { cache: 'no-store', signal: controller.signal }),
        ]);
        const [customerBody, warehouseBody] = await Promise.all([
          customerResponse.json().catch(() => null) as Promise<unknown>,
          warehouseResponse.json().catch(() => null) as Promise<unknown>,
        ]);
        if (!customerResponse.ok || !Array.isArray(customerBody)) throw new Error(errorMessage(customerBody, 'Müşteriler alınamadı.'));
        if (!warehouseResponse.ok || !Array.isArray(warehouseBody)) throw new Error(errorMessage(warehouseBody, 'Depolar alınamadı.'));
        setOptionsState({
          organizationId,
          status: 'success',
          customers: (customerBody as Customer[]).filter((customer) => customer.status === 'ACTIVE'),
          warehouses: (warehouseBody as Warehouse[]).filter((warehouse) => warehouse.isActive),
        });
      } catch (cause) {
        if (!controller.signal.aborted) {
          setOptionsState({ organizationId, status: 'error', message: cause instanceof Error ? cause.message : 'Form seçenekleri alınamadı.' });
        }
      }
    }
    void loadOptions();
    return () => controller.abort();
  }, [activeOrganizationId, retryKey]);

  function updateLine(key: number, updates: Partial<OrderLine>) {
    setLines((current) => current.map((line) => line.key === key ? { ...line, ...updates } : line));
  }

  function addLine() {
    setLines((current) => [...current, { key: nextLineKey, product: null, quantity: '1' }]);
    setNextLineKey((value) => value + 1);
  }

  const estimatedTotal = lines.reduce((sum, line) => {
    if (!line.product) return sum;
    const quantity = Number(line.quantity);
    if (!Number.isFinite(quantity) || quantity <= 0) return sum;
    const subtotal = Math.round(Number(line.product.salePrice) * quantity * 100) / 100;
    const tax = Math.round(subtotal * Number(line.product.taxRate ?? 0) / 100 * 100) / 100;
    return sum + subtotal + tax;
  }, 0);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSaving) return;
    setError('');
    if (!customerId || !warehouseId || lines.some((line) => !line.product)) {
      setError('Müşteri, depo ve her sipariş kalemi için ürün seçmelisin.');
      return;
    }
    const selectedIds = lines.map((line) => line.product!.id);
    if (new Set(selectedIds).size !== selectedIds.length) {
      setError('Aynı ürünü birden fazla satıra ekleme. Ürün miktarını tek satırda birleştir.');
      return;
    }
    const quantities = lines.map((line) => Number(line.quantity));
    if (quantities.some((quantity) => !Number.isFinite(quantity) || quantity < 0.001 || quantity > 999999999 || Math.abs(quantity * 1000 - Math.round(quantity * 1000)) >= 1e-8)) {
      setError('Miktarlar 0,001 veya daha büyük olmalı ve en fazla 3 ondalık basamak içermeli.');
      return;
    }

    setIsSaving(true);
    try {
      const response = await fetch('/api/sales-orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerId,
          warehouseId,
          items: lines.map((line) => ({ productId: line.product!.id, quantity: Number(line.quantity) })),
          ...(notes.trim() ? { notes: notes.trim() } : {}),
        }),
        cache: 'no-store',
      });
      const body = await response.json().catch(() => null) as CreatedOrder & { message?: string | string[] } | null;
      if (!response.ok || !body || !body.orderNumber) {
        if (response.status === 403) throw new Error('Satış siparişi oluşturma iznin yok. sales.create izni gerekir.');
        throw new Error(errorMessage(body, 'Satış siparişi taslağı oluşturulamadı.'));
      }
      setCreatedOrder(body);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Satış siparişi taslağı oluşturulamadı.');
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <div className="px-4 py-8 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-5xl">
        <Link className="text-sm font-medium text-blue-700 hover:underline" href="/sales-orders">← Satış siparişlerine dön</Link>
        <header className="mt-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <p className="text-sm font-semibold uppercase tracking-[0.2em] text-blue-600">Mutabık · Satış</p>
          <h1 className="mt-2 text-2xl font-bold text-slate-900">Yeni satış siparişi</h1>
          <p className="mt-1 text-sm text-slate-600">Müşteriyi, sevkiyat deposunu ve satılacak ürünleri belirle.</p>
        </header>

        {!activeOrganizationId ? (
          <p className="mt-5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">Sipariş oluşturmak için üst menüden bir şirket seç.</p>
        ) : createdOrder ? (
          <section aria-live="polite" className="mt-5 rounded-2xl border border-emerald-200 bg-emerald-50 p-6">
            <p className="text-xs font-semibold uppercase tracking-wide text-emerald-700">Taslak oluşturuldu</p>
            <h2 className="mt-1 text-xl font-bold text-emerald-950">{createdOrder.orderNumber}</h2>
            <p className="mt-2 text-sm text-emerald-900">Tahmini toplam: {money.format(Number(createdOrder.grandTotal))}. Sipariş taslaktır; stok henüz rezerve edilmedi.</p>
            <div className="mt-4 flex flex-wrap gap-3">
              <Link className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800" href={`/sales-orders/${encodeURIComponent(createdOrder.id)}`}>Sipariş detayını aç</Link>
              <Link className="rounded-lg border border-emerald-300 bg-white px-4 py-2 text-sm font-semibold text-emerald-900 hover:bg-emerald-100" href="/sales-orders">Satış siparişleri listesine git</Link>
              <button className="rounded-lg border border-emerald-300 bg-white px-4 py-2 text-sm font-semibold text-emerald-900 hover:bg-emerald-100" onClick={() => { setCreatedOrder(null); setCustomerId(''); setWarehouseId(''); setNotes(''); setLines([{ key: nextLineKey, product: null, quantity: '1' }]); setNextLineKey((value) => value + 1); }} type="button">Yeni sipariş oluştur</button>
            </div>
          </section>
        ) : !currentOptions ? (
          <p aria-live="polite" className="mt-5 rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-600">Müşteriler ve depolar yükleniyor...</p>
        ) : currentOptions.status === 'error' ? (
          <div className="mt-5 rounded-xl border border-red-200 bg-red-50 p-5 text-sm text-red-800" role="alert">
            <p>{currentOptions.message}</p>
            <button className="mt-2 font-semibold underline" onClick={() => setRetryKey((value) => value + 1)} type="button">Tekrar dene</button>
          </div>
        ) : (
          <form className="mt-5 space-y-4" onSubmit={handleSubmit}>
            <section className="grid gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:grid-cols-2">
              <label className="text-sm font-medium text-slate-700">
                Müşteri
                <select className={inputClass} onChange={(event) => setCustomerId(event.target.value)} required value={customerId}>
                  <option value="">Müşteri seç</option>
                  {currentOptions.customers.map((customer) => <option key={customer.id} value={customer.id}>{customer.name} ({customer.code})</option>)}
                </select>
                {currentOptions.customers.length === 0 ? <span className="mt-1 block text-xs text-amber-700">Aktif müşteri yok. Önce müşteri ekle.</span> : null}
              </label>
              <label className="text-sm font-medium text-slate-700">
                Sevkiyat deposu
                <select className={inputClass} onChange={(event) => setWarehouseId(event.target.value)} required value={warehouseId}>
                  <option value="">Depo seç</option>
                  {currentOptions.warehouses.map((warehouse) => <option key={warehouse.id} value={warehouse.id}>{warehouse.name} ({warehouse.code})</option>)}
                </select>
                {currentOptions.warehouses.length === 0 ? <span className="mt-1 block text-xs text-amber-700">Aktif depo yok. Önce depo ekle.</span> : null}
              </label>
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <div><h2 className="font-semibold text-slate-900">Sipariş kalemleri</h2><p className="mt-1 text-xs text-slate-500">Birim fiyat ve vergi ürün kartından gelir; siparişte sabitlenir.</p></div>
                <button className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50" onClick={addLine} type="button">+ Ürün satırı ekle</button>
              </div>
              <div className="space-y-3">
                {lines.map((line, index) => (
                  <div className="rounded-xl border border-slate-200 p-4" key={line.key}>
                    <div className="mb-3 flex items-center justify-between">
                      <p className="text-sm font-semibold text-slate-700">Ürün {index + 1}</p>
                      {lines.length > 1 ? <button aria-label={`Ürün ${index + 1} satırını kaldır`} className="text-sm font-medium text-red-700 hover:underline" onClick={() => setLines((current) => current.filter((item) => item.key !== line.key))} type="button">Satırı kaldır</button> : null}
                    </div>
                    <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_180px]">
                      <div><label className="text-sm font-medium text-slate-700">Ürün <span className="text-red-600">*</span></label><ProductPicker key={`${activeOrganizationId}-${line.key}`} onSelect={(product) => updateLine(line.key, { product })} organizationId={activeOrganizationId} selectedProduct={line.product} /></div>
                      <label className="text-sm font-medium text-slate-700">Miktar<input className={inputClass} max="999999999" min="0.001" onChange={(event) => updateLine(line.key, { quantity: event.target.value })} required step="0.001" type="number" value={line.quantity} /></label>
                    </div>
                  </div>
                ))}
              </div>
            </section>

            <section className="grid gap-4 md:grid-cols-[1fr_300px]">
              <label className="rounded-2xl border border-slate-200 bg-white p-5 text-sm font-medium text-slate-700 shadow-sm">
                Sipariş notu <span className="font-normal text-slate-500">(isteğe bağlı)</span>
                <textarea className={`${inputClass} min-h-24 resize-y`} maxLength={1000} onChange={(event) => setNotes(event.target.value)} value={notes} />
                <span className="mt-2 block text-xs font-normal text-slate-500">Bu adım yalnızca taslak oluşturur. Stok uygunluğu onayda kontrol edilir ve başarılı olursa rezerve edilir.</span>
              </label>
              <aside aria-label="Sipariş özeti" className="rounded-2xl border border-blue-100 bg-blue-50 p-5">
                <h2 className="font-semibold text-slate-900">Tahmini toplam</h2>
                <p className="mt-2 text-2xl font-bold text-blue-900">{money.format(estimatedTotal)}</p>
                <p className="mt-2 text-xs text-slate-600">Kesin tutar sunucuda ürün fiyatı ve vergi oranıyla hesaplanır.</p>
              </aside>
            </section>

            {error ? <p className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700" role="alert">{error}</p> : null}
            <div className="flex flex-wrap justify-end gap-3">
              <Link className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50" href="/sales-orders">Vazgeç</Link>
              <button className="rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50" disabled={isSaving || currentOptions.customers.length === 0 || currentOptions.warehouses.length === 0} type="submit">{isSaving ? 'Taslak oluşturuluyor...' : 'Taslak satış siparişi oluştur'}</button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
