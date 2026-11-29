'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { formatInventoryReason } from '@/lib/inventory-reason';
import { useAuth } from '../../providers';
import { TransferAction } from './transfer-action';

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

type AdjustmentOptions = {
  products: Array<{ id: string; sku: string; name: string }>;
  warehouses: Array<{ id: string; code: string; name: string }>;
};

type AdjustmentOptionsState =
  | { organizationId: string; status: 'loading' }
  | { organizationId: string; status: 'success'; data: AdjustmentOptions }
  | { organizationId: string; status: 'error'; message: string };

type AdjustmentResult = {
  onHand: string;
  reserved: string;
  available: string;
};

type MovementFilters = {
  warehouseId: string;
  type: string;
  from: string;
  to: string;
};

type InventoryMovementList = {
  data: Array<{
    id: string;
    type: string;
    quantity: string;
    onHandDelta: string;
    reservedDelta: string;
    reason: string | null;
    referenceType: string | null;
    referenceId: string | null;
    createdAt: string;
    product: { id: string; sku: string; name: string };
    warehouse: { id: string; code: string; name: string };
  }>;
  meta: { page: number; limit: number; total: number; totalPages: number };
};

type MovementState =
  | { organizationId: string; page: number; filtersKey: string; status: 'loading' }
  | {
      organizationId: string;
      page: number;
      filtersKey: string;
      status: 'success';
      data: InventoryMovementList;
    }
  | {
      organizationId: string;
      page: number;
      filtersKey: string;
      status: 'error';
      message: string;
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

function formatQuantity(value: string) {
  return new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 3 }).format(
    Number(value),
  );
}

function toLocalDateBoundary(value: string, endOfDay: boolean) {
  const date = new Date(`${value}T00:00:00`);
  if (endOfDay) date.setHours(23, 59, 59, 999);
  return date.toISOString();
}

export default function InventoryPage() {
  const { activeOrganizationId } = useAuth();
  const adjustmentDialogRef = useRef<HTMLDialogElement>(null);
  const [activeTab, setActiveTab] = useState<'balances' | 'movements'>('balances');
  const [page, setPage] = useState(1);
  const [movementPage, setMovementPage] = useState(1);
  const [isExportingMovements, setIsExportingMovements] = useState(false);
  const [movementExportError, setMovementExportError] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);
  const [transferMessage, setTransferMessage] = useState('');
  const [inventoryState, setInventoryState] = useState<InventoryState | null>(null);
  const [movementState, setMovementState] = useState<MovementState | null>(null);
  const [movementFilters, setMovementFilters] = useState<MovementFilters>({
    warehouseId: '',
    type: '',
    from: '',
    to: '',
  });
  const [appliedMovementFilters, setAppliedMovementFilters] =
    useState<MovementFilters>(movementFilters);
  const [productSearch, setProductSearch] = useState('');
  const [selectedProductId, setSelectedProductId] = useState('');
  const [selectedWarehouseId, setSelectedWarehouseId] = useState('');
  const [direction, setDirection] = useState<'INCREASE' | 'DECREASE'>('INCREASE');
  const [quantity, setQuantity] = useState('');
  const [reason, setReason] = useState('');
  const [optionsState, setOptionsState] = useState<AdjustmentOptionsState | null>(null);
  const [adjustmentStatus, setAdjustmentStatus] = useState<
    | { status: 'idle' }
    | { status: 'saving' }
    | { status: 'success'; message: string }
    | { status: 'error'; message: string }
  >({ status: 'idle' });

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
  }, [activeOrganizationId, page, refreshKey]);

  const filtersKey = JSON.stringify(appliedMovementFilters);

  useEffect(() => {
    if (!activeOrganizationId) {
      return;
    }

    const organizationId = activeOrganizationId;
    const requestedPage = movementPage;
    const requestedFilters = appliedMovementFilters;
    const requestedFiltersKey = filtersKey;
    const abortController = new AbortController();

    async function loadMovements() {
      try {
        const query = new URLSearchParams({ page: String(requestedPage) });
        for (const [key, value] of Object.entries(requestedFilters)) {
          if (!value) continue;
          if (key === 'from') {
            query.set(key, toLocalDateBoundary(value, false));
          } else if (key === 'to') {
            query.set(key, toLocalDateBoundary(value, true));
          } else {
            query.set(key, value);
          }
        }
        const response = await fetch(`/api/inventory/movements?${query}`, {
          cache: 'no-store',
          signal: abortController.signal,
        });
        const data = (await response.json().catch(() => null)) as
          | (InventoryMovementList & { message?: string })
          | null;

        if (!response.ok || !data) {
          throw new Error(data?.message ?? 'Stok hareketleri alınamadı.');
        }

        setMovementState({
          organizationId,
          page: requestedPage,
          filtersKey: requestedFiltersKey,
          status: 'success',
          data,
        });
      } catch (error) {
        if (!abortController.signal.aborted) {
          setMovementState({
            organizationId,
            page: requestedPage,
            filtersKey: requestedFiltersKey,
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
  }, [activeOrganizationId, appliedMovementFilters, filtersKey, movementPage, refreshKey]);

  useEffect(() => {
    if (!activeOrganizationId) {
      return;
    }

    const organizationId = activeOrganizationId;
    const abortController = new AbortController();
    const timeout = window.setTimeout(async () => {
      setOptionsState({ organizationId, status: 'loading' });
      try {
        const query = new URLSearchParams();
        if (productSearch.trim()) query.set('search', productSearch.trim());
        const response = await fetch(
          `/api/inventory/adjustment-options${query.size ? `?${query}` : ''}`,
          { cache: 'no-store', signal: abortController.signal },
        );
        const data = (await response.json().catch(() => null)) as
          | (AdjustmentOptions & { message?: string })
          | null;

        if (!response.ok || !data) {
          throw new Error(data?.message ?? 'Ürün ve depo seçenekleri alınamadı.');
        }

        setOptionsState({ organizationId, status: 'success', data });
      } catch (error) {
        if (!abortController.signal.aborted) {
          setOptionsState({
            organizationId,
            status: 'error',
            message:
              error instanceof Error
                ? error.message
                : 'Ürün ve depo seçenekleri alınamadı.',
          });
        }
      }
    }, 250);

    return () => {
      window.clearTimeout(timeout);
      abortController.abort();
    };
  }, [activeOrganizationId, productSearch]);

  const currentState =
    inventoryState?.organizationId === activeOrganizationId &&
    inventoryState.page === page
      ? inventoryState
      : activeOrganizationId
        ? ({ organizationId: activeOrganizationId, page, status: 'loading' } satisfies InventoryState)
        : null;

  const currentOptionsState =
    optionsState?.organizationId === activeOrganizationId
      ? optionsState
      : activeOrganizationId
        ? ({ organizationId: activeOrganizationId, status: 'loading' } satisfies AdjustmentOptionsState)
        : null;

  const currentMovementState =
    movementState?.organizationId === activeOrganizationId &&
    movementState.page === movementPage &&
    movementState.filtersKey === filtersKey
      ? movementState
      : activeOrganizationId
        ? ({
            organizationId: activeOrganizationId,
            page: movementPage,
            filtersKey,
            status: 'loading',
          } satisfies MovementState)
        : null;

  async function exportMovementsCsv() {
    setIsExportingMovements(true);
    setMovementExportError('');

    try {
      const params = new URLSearchParams({ page: '1', limit: '100' });
      if (appliedMovementFilters.warehouseId) params.set('warehouseId', appliedMovementFilters.warehouseId);
      if (appliedMovementFilters.type) params.set('type', appliedMovementFilters.type);
      if (appliedMovementFilters.from) params.set('from', toLocalDateBoundary(appliedMovementFilters.from, false));
      if (appliedMovementFilters.to) {
        const selectedEnd = new Date(toLocalDateBoundary(appliedMovementFilters.to, true));
        params.set('to', (selectedEnd > new Date() ? new Date() : selectedEnd).toISOString());
      } else {
        params.set('to', new Date().toISOString());
      }

      const firstResponse = await fetch(`/api/inventory/movements?${params}`, { cache: 'no-store' });
      const firstBody = await firstResponse.json().catch(() => null) as InventoryMovementList & { message?: string } | null;
      if (!firstResponse.ok || !firstBody) throw new Error(firstBody?.message ?? 'Stok hareketleri dışa aktarılamadı.');
      if (firstBody.meta.total > 10_000) {
        throw new Error('CSV dışa aktarımı en fazla 10.000 hareketi kapsar. Sonucu daraltmak için tarih, depo veya hareket türü filtresi kullan.');
      }

      const pages = [firstBody];
      for (let start = 2; start <= firstBody.meta.totalPages; start += 5) {
        const pageNumbers = Array.from(
          { length: Math.min(5, firstBody.meta.totalPages - start + 1) },
          (_, index) => start + index,
        );
        const pageResults = await Promise.all(pageNumbers.map(async (pageNumber) => {
          const pageParams = new URLSearchParams(params);
          pageParams.set('page', String(pageNumber));
          const response = await fetch(`/api/inventory/movements?${pageParams}`, { cache: 'no-store' });
          const body = await response.json().catch(() => null) as InventoryMovementList & { message?: string } | null;
          if (!response.ok || !body) throw new Error(body?.message ?? 'Stok hareketleri dışa aktarılamadı.');
          return body;
        }));
        pages.push(...pageResults);
      }

      const rows = pages.flatMap((pageResult) => pageResult.data);
      const csvCell = (value: string, protectSpreadsheetFormula = false) => {
        const safeValue = protectSpreadsheetFormula && /^[\s]*[=+@\-\t\r]/.test(value) ? `'${value}` : value;
        return `"${safeValue.replaceAll('"', '""')}"`;
      };
      const columns = ['Tarih', 'Hareket türü', 'Ürün kodu', 'Ürün', 'Depo kodu', 'Depo', 'Miktar', 'Eldeki değişimi', 'Rezervasyon değişimi', 'Neden', 'Referans türü', 'Referans'];
      const csvRows = rows.map((movement) => [
        csvCell(new Intl.DateTimeFormat('tr-TR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Europe/Istanbul' }).format(new Date(movement.createdAt))),
        csvCell(movementLabels[movement.type] ?? movement.type),
        csvCell(movement.product.sku, true),
        csvCell(movement.product.name, true),
        csvCell(movement.warehouse.code, true),
        csvCell(movement.warehouse.name, true),
        csvCell(movement.quantity),
        csvCell(movement.onHandDelta),
        csvCell(movement.reservedDelta),
        csvCell(formatInventoryReason(movement.reason) ?? '', true),
        csvCell(movement.referenceType ?? '', true),
        csvCell(movement.referenceId ?? '', true),
      ].join(','));
      const csv = `\uFEFF${[columns.map((column) => csvCell(column)).join(','), ...csvRows].join('\r\n')}`;
      const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = `mutabik-stok-hareketleri-${new Date().toISOString().slice(0, 10)}.csv`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
    } catch (error) {
      setMovementExportError(error instanceof Error ? error.message : 'CSV dışa aktarılamadı.');
    } finally {
      setIsExportingMovements(false);
    }
  }

  async function handleAdjustmentSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAdjustmentStatus({ status: 'saving' });

    try {
      const response = await fetch('/api/inventory/adjustments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          productId: selectedProductId,
          warehouseId: selectedWarehouseId,
          direction,
          quantity: Number(quantity),
          reason,
        }),
        cache: 'no-store',
      });
      const data = (await response.json().catch(() => null)) as
        | (AdjustmentResult & { message?: string })
        | null;

      if (!response.ok || !data) {
        throw new Error(data?.message ?? 'Stok düzeltmesi kaydedilemedi.');
      }

      setAdjustmentStatus({
        status: 'success',
        message: `Stok düzeltildi. Yeni eldeki miktar: ${formatQuantity(data.onHand)}.`,
      });
      adjustmentDialogRef.current?.close();
      setQuantity('');
      setReason('');
      setPage(1);
      setRefreshKey((current) => current + 1);
    } catch (error) {
      setAdjustmentStatus({
        status: 'error',
        message:
          error instanceof Error ? error.message : 'Stok düzeltmesi kaydedilemedi.',
      });
    }
  }

  return (
    <div className="px-4 py-8 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-5xl">
        <header className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div>
            <p className="text-sm font-semibold uppercase tracking-[0.2em] text-blue-600">
              Mutabık · Stok
            </p>
            <h1 className="mt-2 text-2xl font-bold text-slate-900">Stok yönetimi</h1>
            <p className="mt-1 text-sm text-slate-600">
              Depo bakiyelerini ve stok hareketlerini takip et; depolar arası transfer ve stok düzeltmesi yap.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <TransferAction
              onTransferred={(message) => {
                setTransferMessage(message);
                setPage(1);
                setRefreshKey((current) => current + 1);
              }}
              organizationId={activeOrganizationId}
            />
            <button
              className="rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
              disabled={!activeOrganizationId}
              onClick={() => {
                setAdjustmentStatus({ status: 'idle' });
                setProductSearch('');
                setSelectedProductId('');
                setSelectedWarehouseId('');
                setDirection('INCREASE');
                setQuantity('');
                setReason('');
                adjustmentDialogRef.current?.showModal();
              }}
              type="button"
            >
              Stok düzelt
            </button>
          </div>
        </header>

        {transferMessage ? (
          <p className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800" role="status">
            {transferMessage}
          </p>
        ) : null}
        {adjustmentStatus.status === 'success' ? (
          <p className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800" role="status">
            {adjustmentStatus.message}
          </p>
        ) : null}

        <dialog
          aria-labelledby="adjustment-title"
          className="fixed inset-0 m-auto max-h-[calc(100vh-2rem)] w-[calc(100%-2rem)] max-w-2xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl backdrop:bg-slate-950/50"
          onCancel={(event) => {
            if (adjustmentStatus.status === 'saving') event.preventDefault();
          }}
          ref={adjustmentDialogRef}
        >
          <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-5 py-4 sm:px-6">
            <div>
              <h2 className="text-lg font-semibold text-slate-900" id="adjustment-title">Stok düzeltmesi</h2>
              <p className="mt-1 text-sm text-slate-600">
              Sayım farkı veya başlangıç stoğu gibi düzeltmeler içindir. Satın alma teslimatlarını mal kabul akışından kaydet.
              </p>
            </div>
            <button
              aria-label="Pencereyi kapat"
              className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"
              disabled={adjustmentStatus.status === 'saving'}
              onClick={() => adjustmentDialogRef.current?.close()}
              type="button"
            >
              ✕
            </button>
          </div>
          <div className="p-5 sm:p-6">

            {currentOptionsState?.status === 'loading' ? (
              <p className="mt-4 text-sm text-slate-600">Ürün ve depolar yükleniyor...</p>
            ) : null}
            {currentOptionsState?.status === 'error' ? (
              <p className="mt-4 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">
                {currentOptionsState.message}
              </p>
            ) : null}
            {currentOptionsState?.status === 'success' ? (
              <form
                className="grid gap-4 sm:grid-cols-2"
                onSubmit={(event) => void handleAdjustmentSubmit(event)}
              >
                <label className="text-sm font-medium text-slate-700">
                  Ürün ara
                  <input
                    autoComplete="off"
                    autoFocus
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-normal text-slate-900"
                    onChange={(event) => {
                      setProductSearch(event.target.value);
                      setSelectedProductId('');
                    }}
                    placeholder="Ürün adı veya SKU"
                    value={productSearch}
                  />
                </label>
                <label className="text-sm font-medium text-slate-700">
                  Ürün
                  <select
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-normal text-slate-900"
                    onChange={(event) => setSelectedProductId(event.target.value)}
                    required
                    value={selectedProductId}
                  >
                    <option value="">Ürün seç</option>
                    {currentOptionsState.data.products.map((product) => (
                      <option key={product.id} value={product.id}>
                        {product.name} · {product.sku}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="text-sm font-medium text-slate-700">
                  Depo
                  <select
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-normal text-slate-900"
                    onChange={(event) => setSelectedWarehouseId(event.target.value)}
                    required
                    value={selectedWarehouseId}
                  >
                    <option value="">Depo seç</option>
                    {currentOptionsState.data.warehouses.map((warehouse) => (
                      <option key={warehouse.id} value={warehouse.id}>
                        {warehouse.name} · {warehouse.code}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="text-sm font-medium text-slate-700">
                  Düzeltme yönü
                  <select
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-normal text-slate-900"
                    onChange={(event) =>
                      setDirection(event.target.value as 'INCREASE' | 'DECREASE')
                    }
                    value={direction}
                  >
                    <option value="INCREASE">Stok artır</option>
                    <option value="DECREASE">Stok azalt</option>
                  </select>
                </label>
                <label className="text-sm font-medium text-slate-700">
                  Miktar
                  <input
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-normal text-slate-900"
                    min="0.001"
                    onChange={(event) => setQuantity(event.target.value)}
                    required
                    step="0.001"
                    type="number"
                    value={quantity}
                  />
                </label>
                <label className="text-sm font-medium text-slate-700 md:col-span-2">
                  Düzeltme nedeni
                  <input
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-normal text-slate-900"
                    maxLength={500}
                    minLength={1}
                    onChange={(event) => setReason(event.target.value)}
                    placeholder="Örn. İlk envanter sayımı"
                    required
                    value={reason}
                  />
                </label>
                <div className="md:col-span-2">
                  {adjustmentStatus.status === 'error' ? (
                    <p className="mb-3 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">
                      {adjustmentStatus.message}
                    </p>
                  ) : null}
                  <button
                    className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
                    disabled={
                      adjustmentStatus.status === 'saving' ||
                      currentOptionsState.data.products.length === 0 ||
                      currentOptionsState.data.warehouses.length === 0
                    }
                    type="submit"
                  >
                    {adjustmentStatus.status === 'saving'
                      ? 'Kaydediliyor...'
                      : 'Düzeltmeyi kaydet'}
                  </button>
                </div>
              </form>
            ) : null}
          </div>
        </dialog>

        {!activeOrganizationId ? (
          <p className="mt-6 rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-800">
            Stokları görüntülemek için önce dashboard’dan bir şirket seç.
          </p>
        ) : null}

        {activeOrganizationId ? (
          <div aria-label="Stok bölümleri" className="mt-6 flex gap-2 border-b border-slate-200" role="group">
            <button
              aria-pressed={activeTab === 'balances'}
              className={`border-b-2 px-4 py-3 text-sm font-semibold transition ${
                activeTab === 'balances'
                  ? 'border-blue-600 text-blue-700'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
              onClick={() => setActiveTab('balances')}
              type="button"
            >
              Bakiyeler
            </button>
            <button
              aria-pressed={activeTab === 'movements'}
              className={`border-b-2 px-4 py-3 text-sm font-semibold transition ${
                activeTab === 'movements'
                  ? 'border-blue-600 text-blue-700'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
              onClick={() => setActiveTab('movements')}
              type="button"
            >
              Hareket geçmişi
            </button>
          </div>
        ) : null}

        {activeOrganizationId && activeTab === 'balances' ? (
          <section className="mt-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="mb-4 font-semibold text-slate-900">Depo bakiyeleri</h2>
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
        ) : null}

        {activeOrganizationId && activeTab === 'movements' ? (
          <section className="mt-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="font-semibold text-slate-900">Stok hareket geçmişi</h2>
            <p className="mt-1 text-sm text-slate-600">
              Her kayıt bir stok olayını gösterir; fiziksel stok değişimi ile rezervasyon değişimi ayrı tutulur.
            </p>

            <form
              className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4"
              onSubmit={(event) => {
                event.preventDefault();
                setMovementPage(1);
                setAppliedMovementFilters({ ...movementFilters });
              }}
            >
              <label className="text-sm font-medium text-slate-700">
                Depo
                <select
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-normal text-slate-900"
                  onChange={(event) =>
                    setMovementFilters((current) => ({
                      ...current,
                      warehouseId: event.target.value,
                    }))
                  }
                  value={movementFilters.warehouseId}
                >
                  <option value="">Tüm depolar</option>
                  {currentOptionsState?.status === 'success'
                    ? currentOptionsState.data.warehouses.map((warehouse) => (
                        <option key={warehouse.id} value={warehouse.id}>
                          {warehouse.name}
                        </option>
                      ))
                    : null}
                </select>
              </label>
              <label className="text-sm font-medium text-slate-700">
                Hareket türü
                <select
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-normal text-slate-900"
                  onChange={(event) =>
                    setMovementFilters((current) => ({
                      ...current,
                      type: event.target.value,
                    }))
                  }
                  value={movementFilters.type}
                >
                  <option value="">Tüm türler</option>
                  {Object.entries(movementLabels).map(([value, label]) => (
                    <option key={value} value={value}>{label}</option>
                  ))}
                </select>
              </label>
              <label className="text-sm font-medium text-slate-700">
                Başlangıç tarihi
                <input
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-normal text-slate-900"
                  onChange={(event) =>
                    setMovementFilters((current) => ({
                      ...current,
                      from: event.target.value,
                    }))
                  }
                  type="date"
                  value={movementFilters.from}
                />
              </label>
              <label className="text-sm font-medium text-slate-700">
                Bitiş tarihi
                <input
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-normal text-slate-900"
                  onChange={(event) =>
                    setMovementFilters((current) => ({
                      ...current,
                      to: event.target.value,
                    }))
                  }
                  type="date"
                  value={movementFilters.to}
                />
              </label>
              <div className="flex gap-2 sm:col-span-2 lg:col-span-4">
                <button
                  className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-blue-700"
                  type="submit"
                >
                  Filtreleri uygula
                </button>
                <button
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
                  onClick={() => {
                    const emptyFilters = { warehouseId: '', type: '', from: '', to: '' };
                    setMovementFilters(emptyFilters);
                    setAppliedMovementFilters(emptyFilters);
                    setMovementPage(1);
                  }}
                  type="button"
                >
                  Temizle
                </button>
              </div>
            </form>

            {currentMovementState?.status === 'loading' ? (
              <p className="mt-5 text-sm text-slate-600">Stok hareketleri yükleniyor...</p>
            ) : null}
            {currentMovementState?.status === 'error' ? (
              <p className="mt-5 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">
                {currentMovementState.message}
              </p>
            ) : null}
            {currentMovementState?.status === 'success' ? (
              <>
                <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
                  <p className="text-sm text-slate-600">
                    Toplam {currentMovementState.data.meta.total} hareket · Sayfa{' '}
                    {currentMovementState.data.meta.page} / {currentMovementState.data.meta.totalPages || 1}
                  </p>
                  <button
                    className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                    disabled={isExportingMovements}
                    onClick={() => void exportMovementsCsv()}
                    type="button"
                  >
                    {isExportingMovements ? 'CSV hazırlanıyor...' : 'CSV indir'}
                  </button>
                </div>
                {movementExportError ? <p className="mt-3 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700" role="alert">{movementExportError}</p> : null}
                {currentMovementState.data.data.length === 0 ? (
                  <p className="py-8 text-center text-sm text-slate-600">
                    Seçilen filtrelerde stok hareketi bulunmuyor.
                  </p>
                ) : (
                  <div className="mt-3 overflow-x-auto">
                    <table className="w-full min-w-[940px] text-left text-sm">
                      <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                        <tr>
                          <th className="pb-3 pr-4 font-medium">Tarih</th>
                          <th className="pb-3 pr-4 font-medium">Hareket</th>
                          <th className="pb-3 pr-4 font-medium">Ürün / depo</th>
                          <th className="pb-3 pr-4 font-medium">Miktar</th>
                          <th className="pb-3 pr-4 font-medium">Eldeki Δ</th>
                          <th className="pb-3 pr-4 font-medium">Rezerve Δ</th>
                          <th className="pb-3 font-medium">Neden</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {currentMovementState.data.data.map((movement) => (
                          <tr key={movement.id}>
                            <td className="py-3 pr-4 text-slate-700">
                              {new Intl.DateTimeFormat('tr-TR', {
                                dateStyle: 'short',
                                timeStyle: 'short',
                              }).format(new Date(movement.createdAt))}
                            </td>
                            <td className="py-3 pr-4 font-medium text-slate-900">
                              {movementLabels[movement.type] ?? movement.type}
                            </td>
                            <td className="py-3 pr-4">
                              <p className="font-medium text-slate-900">{movement.product.name}</p>
                              <p className="text-xs text-slate-500">
                                {movement.product.sku} · {movement.warehouse.name}
                              </p>
                            </td>
                            <td className="py-3 pr-4 text-slate-700">{formatQuantity(movement.quantity)}</td>
                            <td className="py-3 pr-4 text-slate-700">{formatQuantity(movement.onHandDelta)}</td>
                            <td className="py-3 pr-4 text-slate-700">{formatQuantity(movement.reservedDelta)}</td>
                            <td className="py-3 text-slate-700">{formatInventoryReason(movement.reason) ?? '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-4">
                  <button
                    className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 disabled:cursor-not-allowed disabled:opacity-50"
                    disabled={currentMovementState.data.meta.page <= 1}
                    onClick={() => setMovementPage((currentPage) => currentPage - 1)}
                    type="button"
                  >
                    Önceki
                  </button>
                  <button
                    className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 disabled:cursor-not-allowed disabled:opacity-50"
                    disabled={
                      currentMovementState.data.meta.totalPages === 0 ||
                      currentMovementState.data.meta.page >= currentMovementState.data.meta.totalPages
                    }
                    onClick={() => setMovementPage((currentPage) => currentPage + 1)}
                    type="button"
                  >
                    Sonraki
                  </button>
                </div>
              </>
            ) : null}
          </section>
        ) : null}
      </div>
    </div>
  );
}
