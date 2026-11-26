'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { useAuth } from '../../../providers';

type Supplier = {
  id: string;
  code: string;
  name: string;
  status: 'ACTIVE' | 'INACTIVE';
};

type Warehouse = {
  id: string;
  code: string;
  name: string;
  isActive: boolean;
};

type Product = {
  id: string;
  sku: string;
  name: string;
  unit: string;
  purchasePrice: string;
  taxRate: string | null;
  isActive: boolean;
};

type OrderLine = {
  key: number;
  product: Product | null;
  quantity: string;
  unitCost: string;
  taxRate: string;
};

type OptionsState =
  | { organizationId: string; status: 'error'; message: string }
  | { organizationId: string; status: 'success'; suppliers: Supplier[]; warehouses: Warehouse[] };

type ProductSearchState =
  | { status: 'idle' }
  | { status: 'loading'; query: string }
  | { status: 'error'; query: string; message: string }
  | { status: 'success'; query: string; products: Product[] };

const inputClass = 'mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100';

function errorMessage(body: unknown, fallback: string) {
  if (!body || typeof body !== 'object' || !('message' in body)) return fallback;
  const message = body.message;
  return Array.isArray(message) ? message.join(', ') : typeof message === 'string' ? message : fallback;
}

function ProductPicker({
  selectedProduct,
  onSelect,
}: {
  selectedProduct: Product | null;
  onSelect: (product: Product | null) => void;
}) {
  const [search, setSearch] = useState('');
  const [state, setState] = useState<ProductSearchState>({ status: 'idle' });

  useEffect(() => {
    const query = search.trim();
    if (query.length < 2) return;

    const controller = new AbortController();
    const timeout = setTimeout(async () => {
      setState({ status: 'loading', query });
      const params = new URLSearchParams({ search: query, limit: '100', isActive: 'true' });
      try {
        const response = await fetch(`/api/products?${params}`, {
          cache: 'no-store',
          signal: controller.signal,
        });
        const body = await response.json().catch(() => null) as
          | { data?: Product[]; message?: string | string[] }
          | null;
        if (!response.ok || !body || !Array.isArray(body.data)) {
          throw new Error(errorMessage(body, 'Ürünler alınamadı.'));
        }
        setState({ status: 'success', query, products: body.data.filter((product) => product.isActive) });
      } catch (error) {
        if (!controller.signal.aborted) {
          setState({
            status: 'error',
            query,
            message: error instanceof Error ? error.message : 'Ürünler alınamadı.',
          });
        }
      }
    }, 250);

    return () => {
      clearTimeout(timeout);
      controller.abort();
    };
  }, [search]);

  if (selectedProduct) {
    return (
      <div aria-label={`${selectedProduct.name} seçildi`} className="flex min-h-10 items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2" role="status">
        <div className="min-w-0">
          <p className="truncate text-sm font-medium text-slate-900">{selectedProduct.name}</p>
          <p className="text-xs text-emerald-800">Seçildi · {selectedProduct.sku} · {selectedProduct.unit}</p>
        </div>
        <button className="shrink-0 text-xs font-semibold text-blue-700 hover:underline" onClick={() => { setSearch(''); onSelect(null); }} type="button">
          Değiştir
        </button>
      </div>
    );
  }

  const currentSearchState = 'query' in state && state.query === search.trim() ? state : null;

  return (
    <div>
      <input
        aria-label="Ürün ara"
        className={inputClass}
        maxLength={100}
        onChange={(event) => setSearch(event.target.value)}
        placeholder="Ürün adı veya SKU yaz; sonuçtan seç"
        value={search}
      />
      {search.trim().length < 2 ? (
      <p className="mt-1 text-xs text-slate-500">En az 2 karakter yaz, sonra listede çıkan ürüne tıkla. Ürün yeşil kutuda görünüyorsa seçilmiştir.</p>
      ) : !currentSearchState || currentSearchState.status === 'loading' ? (
        <p aria-live="polite" className="mt-1 text-xs text-slate-500">Ürünler aranıyor...</p>
      ) : currentSearchState.status === 'error' ? (
        <p className="mt-1 text-xs text-red-700" role="alert">{currentSearchState.message}</p>
      ) : currentSearchState.status === 'success' ? (
        currentSearchState.products.length === 0 ? (
          <p className="mt-1 text-xs text-slate-500">Eşleşen aktif ürün bulunamadı.</p>
        ) : (
          <div className="mt-1 max-h-40 overflow-y-auto rounded-lg border border-slate-200 bg-white shadow-sm">
            {currentSearchState.products.map((product) => (
              <button
                className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm hover:bg-blue-50"
                key={product.id}
                onClick={() => { setSearch(''); onSelect(product); }}
                type="button"
              >
                <span><span className="font-medium text-slate-900">{product.name}</span><span className="ml-2 text-xs text-slate-500">{product.sku}</span></span>
                <span className="shrink-0 text-xs text-slate-500">{product.unit}</span>
              </button>
            ))}
          </div>
        )
      ) : null}
    </div>
  );
}

export default function CreatePurchaseOrderPage() {
  const { activeOrganizationId } = useAuth();
  const router = useRouter();
  const [optionsState, setOptionsState] = useState<OptionsState | null>(null);
  const [retryKey, setRetryKey] = useState(0);
  const [supplierId, setSupplierId] = useState('');
  const [warehouseId, setWarehouseId] = useState('');
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<OrderLine[]>([
    { key: 1, product: null, quantity: '1', unitCost: '', taxRate: '' },
  ]);
  const [nextLineKey, setNextLineKey] = useState(2);
  const [error, setError] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const currentOptions = optionsState?.organizationId === activeOrganizationId ? optionsState : null;

  useEffect(() => {
    if (!activeOrganizationId) return;
    const organizationId = activeOrganizationId;
    const controller = new AbortController();

    async function loadOptions() {
      try {
        const [supplierResponse, warehouseResponse] = await Promise.all([
          fetch('/api/suppliers', { cache: 'no-store', signal: controller.signal }),
          fetch('/api/warehouses', { cache: 'no-store', signal: controller.signal }),
        ]);
        const [supplierBody, warehouseBody] = await Promise.all([
          supplierResponse.json().catch(() => null) as Promise<unknown>,
          warehouseResponse.json().catch(() => null) as Promise<unknown>,
        ]);
        if (!supplierResponse.ok || !Array.isArray(supplierBody)) {
          throw new Error(errorMessage(supplierBody, 'Tedarikçiler alınamadı.'));
        }
        if (!warehouseResponse.ok || !Array.isArray(warehouseBody)) {
          throw new Error(errorMessage(warehouseBody, 'Depolar alınamadı.'));
        }
        setOptionsState({
          organizationId,
          status: 'success',
          suppliers: (supplierBody as Supplier[]).filter((supplier) => supplier.status === 'ACTIVE'),
          warehouses: (warehouseBody as Warehouse[]).filter((warehouse) => warehouse.isActive),
        });
      } catch (cause) {
        if (!controller.signal.aborted) {
          setOptionsState({
            organizationId,
            status: 'error',
            message: cause instanceof Error ? cause.message : 'Form seçenekleri alınamadı.',
          });
        }
      }
    }

    void loadOptions();
    return () => controller.abort();
  }, [activeOrganizationId, retryKey]);

  function updateLine(key: number, updates: Partial<OrderLine>) {
    setLines((current) => current.map((line) => line.key === key ? { ...line, ...updates } : line));
  }

  function selectProduct(key: number, product: Product | null) {
    updateLine(key, {
      product,
      ...(product ? {
        unitCost: product.purchasePrice,
        taxRate: product.taxRate ?? '',
      } : { unitCost: '', taxRate: '' }),
    });
  }

  function addLine() {
    setLines((current) => [
      ...current,
      { key: nextLineKey, product: null, quantity: '1', unitCost: '', taxRate: '' },
    ]);
    setNextLineKey((value) => value + 1);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    const missingFields: string[] = [];
    if (!supplierId) missingFields.push('Tedarikçi seç.');
    if (!warehouseId) missingFields.push('Teslim alınacak depoyu seç.');
    lines.forEach((line, index) => {
      if (!line.product) missingFields.push(`Ürün ${index + 1} için arama sonucundan bir ürün seç.`);
    });
    if (missingFields.length > 0) {
      setError(missingFields.join(' '));
      return;
    }
    const productIds = lines.map((line) => line.product!.id);
    if (new Set(productIds).size !== productIds.length) {
      setError('Aynı ürünü iki kez ekleyemezsin. Aynı ürün için miktarı tek kalemde belirt.');
      return;
    }

    setIsSaving(true);
    try {
      const response = await fetch('/api/purchase-orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          supplierId,
          warehouseId,
          items: lines.map((line) => ({
            productId: line.product!.id,
            quantity: Number(line.quantity),
            unitCost: Number(line.unitCost),
            ...(line.taxRate.trim() ? { taxRate: Number(line.taxRate) } : {}),
          })),
          ...(notes.trim() ? { notes: notes.trim() } : {}),
        }),
        cache: 'no-store',
      });
      const body = await response.json().catch(() => null) as
        | { orderNumber?: string; message?: string | string[] }
        | null;
      if (!response.ok) throw new Error(errorMessage(body, 'Sipariş oluşturulamadı.'));
      router.push('/purchase-orders');
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Sipariş oluşturulamadı.');
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <div className="px-4 py-8 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-5xl">
        <Link className="text-sm font-medium text-blue-700 hover:underline" href="/purchase-orders">
          ← Satın alma siparişlerine dön
        </Link>
        <header className="mt-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <p className="text-sm font-semibold uppercase tracking-[0.2em] text-blue-600">
            Mutabık · Satın alma
          </p>
          <h1 className="mt-2 text-2xl font-bold text-slate-900">Yeni satın alma siparişi</h1>
          <p className="mt-1 text-sm text-slate-600">
            Tedarikçiyi, teslim alınacak depoyu ve sipariş kalemlerini belirle.
          </p>
        </header>

        {!activeOrganizationId ? (
          <p className="mt-6 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            Sipariş oluşturmak için önce üst menüden bir şirket seç.
          </p>
        ) : !currentOptions ? (
          <p aria-live="polite" className="mt-6 rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-600">
            Tedarikçiler ve depolar yükleniyor...
          </p>
        ) : currentOptions.status === 'error' ? (
          <div className="mt-6 rounded-xl border border-red-200 bg-red-50 p-5 text-sm text-red-800" role="alert">
            <p>{currentOptions.message}</p>
            <button className="mt-2 font-semibold underline" onClick={() => setRetryKey((value) => value + 1)} type="button">
              Tekrar dene
            </button>
          </div>
        ) : (
          <form className="mt-6 space-y-6" onSubmit={handleSubmit}>
            <section className="grid gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:grid-cols-2">
              <label className="text-sm font-medium text-slate-700">
                Tedarikçi
                <select className={inputClass} onChange={(event) => setSupplierId(event.target.value)} required value={supplierId}>
                  <option value="">Tedarikçi seç</option>
                  {currentOptions.suppliers.map((supplier) => (
                    <option key={supplier.id} value={supplier.id}>{supplier.name} ({supplier.code})</option>
                  ))}
                </select>
                {currentOptions.suppliers.length === 0 ? <span className="mt-1 block text-xs text-amber-700">Aktif tedarikçi yok. Önce bir tedarikçi ekle.</span> : null}
              </label>
              <label className="text-sm font-medium text-slate-700">
                Teslim alınacak depo
                <select className={inputClass} onChange={(event) => setWarehouseId(event.target.value)} required value={warehouseId}>
                  <option value="">Depo seç</option>
                  {currentOptions.warehouses.map((warehouse) => (
                    <option key={warehouse.id} value={warehouse.id}>{warehouse.name} ({warehouse.code})</option>
                  ))}
                </select>
                {currentOptions.warehouses.length === 0 ? <span className="mt-1 block text-xs text-amber-700">Aktif depo yok. Önce bir depo ekle.</span> : null}
              </label>
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-semibold text-slate-900">Sipariş kalemleri</h2>
                  <p className="mt-1 text-xs text-slate-500">Ürün aramasında SKU veya ürün adından en az 2 karakter yaz.</p>
                </div>
                <button className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50" onClick={addLine} type="button">
                  + Ürün satırı ekle
                </button>
              </div>

              <div className="space-y-4">
                {lines.map((line, index) => (
                  <div className="rounded-xl border border-slate-200 p-4" key={line.key}>
                    <div className="mb-3 flex items-center justify-between">
                      <p className="text-sm font-semibold text-slate-700">Ürün {index + 1}</p>
                      {lines.length > 1 ? (
                        <button
                          aria-label={`Ürün ${index + 1} satırını kaldır`}
                          className="text-sm font-medium text-red-700 hover:underline"
                          onClick={() => setLines((current) => current.filter((item) => item.key !== line.key))}
                          type="button"
                        >
                          Satırı kaldır
                        </button>
                      ) : null}
                    </div>
                    <div className="grid gap-3 md:grid-cols-4">
                      <div className="md:col-span-2">
                        <label className="text-sm font-medium text-slate-700">Ürün <span className="text-red-600">*</span></label>
                        <ProductPicker
                          onSelect={(product) => selectProduct(line.key, product)}
                          selectedProduct={line.product}
                        />
                      </div>
                      <label className="text-sm font-medium text-slate-700">
                        Miktar
                        <input className={inputClass} max="999999999" min="0.001" onChange={(event) => updateLine(line.key, { quantity: event.target.value })} required step="0.001" type="number" value={line.quantity} />
                      </label>
                      <label className="text-sm font-medium text-slate-700">
                        Birim alış maliyeti (₺)
                        <input className={inputClass} max="999999999" min="0" onChange={(event) => updateLine(line.key, { unitCost: event.target.value })} required step="0.01" type="number" value={line.unitCost} />
                      </label>
                      <label className="text-sm font-medium text-slate-700">
                        Vergi oranı (%)
                        <input className={inputClass} max="100" min="0" onChange={(event) => updateLine(line.key, { taxRate: event.target.value })} step="0.01" type="number" value={line.taxRate} />
                        <span className="mt-1 block text-xs font-normal text-slate-500">Boş bırakılırsa ürünün varsayılan oranı kullanılır.</span>
                      </label>
                    </div>
                  </div>
                ))}
              </div>
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <label className="block text-sm font-medium text-slate-700">
                Sipariş notu <span className="font-normal text-slate-500">(isteğe bağlı)</span>
                <textarea className={`${inputClass} min-h-24 resize-y`} maxLength={1000} onChange={(event) => setNotes(event.target.value)} value={notes} />
              </label>
              <p className="mt-3 rounded-lg bg-blue-50 px-3 py-2 text-sm text-blue-800">
                Sipariş oluşturulunca taslak kaydı oluşur. Fiziksel stok, ürünler teslim alınıp mal kabul yapıldığında artar.
              </p>
            </section>

            {error ? <p className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700" role="alert">{error}</p> : null}

            <div className="flex flex-wrap justify-end gap-3">
              <Link className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50" href="/purchase-orders">
                Vazgeç
              </Link>
              <button
                className="rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
                disabled={isSaving || currentOptions.suppliers.length === 0 || currentOptions.warehouses.length === 0}
                type="submit"
              >
                {isSaving ? 'Sipariş oluşturuluyor...' : 'Taslak sipariş oluştur'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
