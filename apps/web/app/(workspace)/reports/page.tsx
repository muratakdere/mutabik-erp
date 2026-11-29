'use client';

import { Fragment, useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useAuth } from '../../providers';

type GroupBy = 'day' | 'month';
type ReportKind = 'revenue' | 'top-products' | 'sales-by-customer' | 'purchases-by-supplier' | 'inventory-valuation' | 'low-stock';
const reportGroups: Array<{ title: string; options: Array<{ value: ReportKind; label: string }> }> = [
  { title: 'Satış', options: [
    { value: 'revenue', label: 'Dönemsel fatura tutarı' },
    { value: 'top-products', label: 'En çok satılan ürünler' },
    { value: 'sales-by-customer', label: 'Müşteriye göre satış' },
  ] },
  { title: 'Satın alma', options: [
    { value: 'purchases-by-supplier', label: 'Tedarikçiye göre satın alma' },
  ] },
  { title: 'Stok', options: [
    { value: 'inventory-valuation', label: 'Tahmini stok değeri' },
    { value: 'low-stock', label: 'Düşük stok' },
  ] },
];
type ProductSortBy = 'quantity' | 'revenue';
type SupplierSortBy = 'quantity' | 'cost';
type RevenueReport = {
  data: Array<{ period: string; revenue: string; invoiceCount: number }>;
  summary: { totalRevenue: string; invoiceCount: number };
  meta: { from: string; to: string; groupBy: GroupBy };
};
type TopProductsReport = {
  data: Array<{ productId: string; sku: string; name: string; soldQuantity: string; revenue: string }>;
  meta: { limit: number; sortBy: ProductSortBy; from: string | null; to: string | null };
};
type SalesByCustomerReport = {
  data: Array<{ customerId: string; code: string; name: string; salesCount: number; soldQuantity: string; revenue: string }>;
  meta: { limit: number; sortBy: ProductSortBy; from: string | null; to: string | null };
};
type PurchasesBySupplierReport = {
  data: Array<{ supplierId: string; code: string; name: string; invoiceCount: number; purchasedQuantity: string; cost: string }>;
  meta: { limit: number; sortBy: SupplierSortBy; from: string | null; to: string | null };
};
type InventoryValuationReport = {
  data: Array<{
    productId: string;
    sku: string;
    productName: string;
    warehouseId: string;
    warehouseCode: string;
    warehouseName: string;
    onHand: string;
    reserved: string;
    available: string;
    unitCost: string;
    onHandValue: string;
    availableValue: string;
  }>;
  meta: { page: number; limit: number; total: number; totalPages: number; totalOnHandValue: string; totalAvailableValue: string };
};
type LowStockReport = {
  data: Array<{
    productId: string;
    sku: string;
    productName: string;
    warehouseId: string;
    warehouseCode: string;
    warehouseName: string;
    onHand: string;
    reserved: string;
    available: string;
    reorderPoint: string;
    shortage: string;
  }>;
  meta: { page: number; limit: number; total: number; totalPages: number };
};
type WarehouseOption = { id: string; code: string; name: string; isActive: boolean };
type RevenuePeriodInvoices = {
  data: Array<{
    invoiceId: string;
    invoiceNumber: string;
    issuedAt: string;
    customerName: string;
    salesOrderId: string;
    salesOrderNumber: string;
    grandTotal: string;
  }>;
  meta: { page: number; limit: number; total: number; totalPages: number };
};
type AppliedFilters = { from: string; to: string; groupBy: GroupBy };

const money = new Intl.NumberFormat('tr-TR', { style: 'currency', currency: 'TRY' });
const periodFormat = new Intl.DateTimeFormat('tr-TR', {
  year: 'numeric',
  month: 'short',
  day: '2-digit',
  timeZone: 'Europe/Istanbul',
});
const monthFormat = new Intl.DateTimeFormat('tr-TR', {
  year: 'numeric',
  month: 'long',
  timeZone: 'Europe/Istanbul',
});
const istanbulDateTimeFormat = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Istanbul',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

function formattedDateParts(date: Date) {
  return new Map(istanbulDateTimeFormat.formatToParts(date).map((part) => [part.type, part.value]));
}

function dateInputValue(year: number, month: number, day: number) {
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function getInitialFilters(): AppliedFilters {
  const parts = formattedDateParts(new Date());
  const year = Number(parts.get('year'));
  const month = Number(parts.get('month'));
  const day = Number(parts.get('day'));
  const start = new Date(Date.UTC(year, month - 1, day));
  start.setUTCDate(start.getUTCDate() - 29);
  return {
    from: dateInputValue(start.getUTCFullYear(), start.getUTCMonth() + 1, start.getUTCDate()),
    to: dateInputValue(year, month, day),
    groupBy: 'day',
  };
}

function toApiDate(value: string, endOfDay = false) {
  const [year, month, day] = value.split('-').map(Number);
  const wallClock = Date.UTC(
    year,
    month - 1,
    day,
    endOfDay ? 23 : 0,
    endOfDay ? 59 : 0,
    endOfDay ? 59 : 0,
    endOfDay ? 999 : 0,
  );
  let instant = wallClock;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const parts = formattedDateParts(new Date(instant));
    const localAsUtc = Date.UTC(
      Number(parts.get('year')),
      Number(parts.get('month')) - 1,
      Number(parts.get('day')),
      Number(parts.get('hour')),
      Number(parts.get('minute')),
      Number(parts.get('second')),
    );
    const offset = localAsUtc - Math.floor(instant / 1000) * 1000;
    instant = wallClock - offset;
  }
  return new Date(instant).toISOString();
}

function formatPeriod(value: string, groupBy: GroupBy) {
  const date = new Date(value);
  return groupBy === 'month' ? monthFormat.format(date) : periodFormat.format(date);
}

function getErrorMessage(body: unknown) {
  if (!body || typeof body !== 'object' || !('message' in body)) return 'Rapor yüklenemedi.';
  const message = body.message;
  return Array.isArray(message) ? message.join(', ') : typeof message === 'string' ? message : 'Rapor yüklenemedi.';
}

export default function ReportsPage() {
  const { activeOrganizationId } = useAuth();
  const [initialFilters] = useState<AppliedFilters>(getInitialFilters);
  const [from, setFrom] = useState(initialFilters.from);
  const [to, setTo] = useState(initialFilters.to);
  const [groupBy, setGroupBy] = useState<GroupBy>(initialFilters.groupBy);
  const [reportKind, setReportKind] = useState<ReportKind>('revenue');
  const [sortBy, setSortBy] = useState<ProductSortBy>('quantity');
  const [supplierSortBy, setSupplierSortBy] = useState<SupplierSortBy>('cost');
  const [warehouseSelection, setWarehouseSelection] = useState<{ organizationId: string | null; warehouseId: string }>({ organizationId: null, warehouseId: '' });
  const [appliedFilters, setAppliedFilters] = useState<AppliedFilters | null>(initialFilters);
  const [appliedReportKind, setAppliedReportKind] = useState<ReportKind>('revenue');
  const [appliedSortBy, setAppliedSortBy] = useState<ProductSortBy>('quantity');
  const [appliedSupplierSortBy, setAppliedSupplierSortBy] = useState<SupplierSortBy>('cost');
  const [appliedWarehouseSelection, setAppliedWarehouseSelection] = useState<{ organizationId: string | null; warehouseId: string }>({ organizationId: null, warehouseId: '' });
  const [inventoryPage, setInventoryPage] = useState(1);
  const [lowStockPage, setLowStockPage] = useState(1);
  const [report, setReport] = useState<RevenueReport | null>(null);
  const [topProducts, setTopProducts] = useState<TopProductsReport | null>(null);
  const [salesByCustomer, setSalesByCustomer] = useState<SalesByCustomerReport | null>(null);
  const [purchasesBySupplier, setPurchasesBySupplier] = useState<PurchasesBySupplierReport | null>(null);
  const [inventoryValuation, setInventoryValuation] = useState<InventoryValuationReport | null>(null);
  const [lowStock, setLowStock] = useState<LowStockReport | null>(null);
  const [warehouses, setWarehouses] = useState<WarehouseOption[]>([]);
  const [warehouseError, setWarehouseError] = useState('');
  const [isLoadingWarehouses, setIsLoadingWarehouses] = useState(false);
  const [error, setError] = useState('');
  const [formError, setFormError] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [expandedPeriod, setExpandedPeriod] = useState<string | null>(null);
  const [invoicePage, setInvoicePage] = useState(1);
  const [periodInvoices, setPeriodInvoices] = useState<RevenuePeriodInvoices | null>(null);
  const [isLoadingInvoices, setIsLoadingInvoices] = useState(false);
  const [invoiceError, setInvoiceError] = useState('');
  const [invoiceRetry, setInvoiceRetry] = useState(0);
  const warehouseId = warehouseSelection.organizationId === activeOrganizationId ? warehouseSelection.warehouseId : '';
  const appliedWarehouseId = appliedWarehouseSelection.organizationId === activeOrganizationId ? appliedWarehouseSelection.warehouseId : '';

  useEffect(() => {
    const requestFilters = appliedFilters;
    if (!activeOrganizationId || !requestFilters) return;
    const requestFrom = requestFilters.from;
    const requestTo = requestFilters.to;
    const requestGroupBy = requestFilters.groupBy;
    const requestReportKind = appliedReportKind;
    const requestSortBy = appliedSortBy;
    const requestSupplierSortBy = appliedSupplierSortBy;
    const requestInventoryPage = inventoryPage;
    const requestLowStockPage = lowStockPage;
    const requestWarehouseId = appliedWarehouseId;
    const controller = new AbortController();

    async function loadReport() {
      setReport(null);
      setTopProducts(null);
      setSalesByCustomer(null);
      setPurchasesBySupplier(null);
      setInventoryValuation(null);
      setLowStock(null);
      setError('');
      setIsLoading(true);
      try {
        const params = new URLSearchParams();
        if (requestReportKind !== 'inventory-valuation' && requestReportKind !== 'low-stock') {
          params.set('from', toApiDate(requestFrom));
          params.set('to', toApiDate(requestTo, true));
        }
        let endpoint: string;
        if (requestReportKind === 'revenue') {
          params.set('groupBy', requestGroupBy);
          endpoint = '/api/reports/revenue-by-period';
        } else if (requestReportKind === 'top-products') {
          params.set('sortBy', requestSortBy);
          params.set('limit', '10');
          endpoint = '/api/reports/top-products';
        } else if (requestReportKind === 'sales-by-customer') {
          params.set('sortBy', requestSortBy);
          params.set('limit', '10');
          endpoint = '/api/reports/sales-by-customer';
        } else if (requestReportKind === 'purchases-by-supplier') {
          params.set('sortBy', requestSupplierSortBy);
          params.set('limit', '10');
          endpoint = '/api/reports/purchases-by-supplier';
        } else if (requestReportKind === 'inventory-valuation') {
          params.set('page', String(requestInventoryPage));
          params.set('limit', '20');
          if (requestWarehouseId) params.set('warehouseId', requestWarehouseId);
          endpoint = '/api/reports/inventory-valuation';
        } else {
          params.set('page', String(requestLowStockPage));
          params.set('limit', '20');
          if (requestWarehouseId) params.set('warehouseId', requestWarehouseId);
          endpoint = '/api/reports/low-stock';
        }
        const response = await fetch(`${endpoint}?${params}`, {
          cache: 'no-store',
          signal: controller.signal,
        });
        const body = await response.json().catch(() => null);
        if (!response.ok) {
          if (response.status === 403) throw new Error('Bu raporu görüntüleme iznin yok. reports.read izni gerekir.');
          throw new Error(getErrorMessage(body));
        }
        if (!body || typeof body !== 'object' || !('data' in body) || !Array.isArray(body.data) || !('meta' in body)) {
          throw new Error('Rapor yanıtı beklenen biçimde değil.');
        }
        if (requestReportKind === 'revenue') setReport(body as RevenueReport);
        else if (requestReportKind === 'top-products') setTopProducts(body as TopProductsReport);
        else if (requestReportKind === 'sales-by-customer') setSalesByCustomer(body as SalesByCustomerReport);
        else if (requestReportKind === 'purchases-by-supplier') setPurchasesBySupplier(body as PurchasesBySupplierReport);
        else if (requestReportKind === 'inventory-valuation') setInventoryValuation(body as InventoryValuationReport);
        else setLowStock(body as LowStockReport);
      } catch (cause) {
        if (!controller.signal.aborted) {
          setError(cause instanceof Error ? cause.message : 'Rapor şu anda yüklenemiyor.');
        }
      } finally {
        if (!controller.signal.aborted) setIsLoading(false);
      }
    }

    void loadReport();
    return () => controller.abort();
  }, [activeOrganizationId, appliedFilters, appliedReportKind, appliedSortBy, appliedSupplierSortBy, appliedWarehouseId, inventoryPage, lowStockPage]);

  useEffect(() => {
    if (!activeOrganizationId || (reportKind !== 'inventory-valuation' && reportKind !== 'low-stock')) return;
    const controller = new AbortController();

    async function loadWarehouses() {
      setWarehouses([]);
      setWarehouseError('');
      setIsLoadingWarehouses(true);
      try {
        const response = await fetch('/api/warehouses', { cache: 'no-store', signal: controller.signal });
        const body = await response.json().catch(() => null);
        if (!response.ok) throw new Error(getErrorMessage(body));
        if (!Array.isArray(body)) throw new Error('Depo listesi beklenen biçimde değil.');
        setWarehouses(body as WarehouseOption[]);
      } catch (cause) {
        if (!controller.signal.aborted) {
          setWarehouseError(cause instanceof Error ? cause.message : 'Depolar şu anda yüklenemiyor.');
        }
      } finally {
        if (!controller.signal.aborted) setIsLoadingWarehouses(false);
      }
    }

    void loadWarehouses();
    return () => controller.abort();
  }, [activeOrganizationId, reportKind]);

  useEffect(() => {
    if (!activeOrganizationId || !appliedFilters || appliedReportKind !== 'revenue' || !expandedPeriod) return;
    const requestFilters = appliedFilters;
    const requestPeriod = expandedPeriod;
    const controller = new AbortController();

    async function loadPeriodInvoices() {
      setPeriodInvoices(null);
      setInvoiceError('');
      setIsLoadingInvoices(true);
      try {
        const params = new URLSearchParams({
          from: toApiDate(requestFilters.from),
          to: toApiDate(requestFilters.to, true),
          period: requestPeriod,
          groupBy: requestFilters.groupBy,
          page: String(invoicePage),
          limit: '20',
        });
        const response = await fetch(`/api/reports/revenue-by-period/invoices?${params}`, {
          cache: 'no-store',
          signal: controller.signal,
        });
        const body = await response.json().catch(() => null);
        if (!response.ok) {
          if (response.status === 403) throw new Error('Bu raporu görüntüleme iznin yok. reports.read izni gerekir.');
          throw new Error(getErrorMessage(body));
        }
        if (!body || typeof body !== 'object' || !('data' in body) || !Array.isArray(body.data) || !('meta' in body)) {
          throw new Error('Fatura detayı beklenen biçimde değil.');
        }
        setPeriodInvoices(body as RevenuePeriodInvoices);
      } catch (cause) {
        if (!controller.signal.aborted) {
          setInvoiceError(cause instanceof Error ? cause.message : 'Fatura detayları şu anda yüklenemiyor.');
        }
      } finally {
        if (!controller.signal.aborted) setIsLoadingInvoices(false);
      }
    }

    void loadPeriodInvoices();
    return () => controller.abort();
  }, [activeOrganizationId, appliedFilters, appliedReportKind, expandedPeriod, invoicePage, invoiceRetry]);

  function submitFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError('');
    const isCurrentInventoryReport = reportKind === 'inventory-valuation' || reportKind === 'low-stock';
    if (!isCurrentInventoryReport && (!from || !to)) {
      setFormError('Başlangıç ve bitiş tarihlerini seç.');
      return;
    }
    if (!isCurrentInventoryReport && from > to) {
      setFormError('Başlangıç tarihi bitiş tarihinden sonra olamaz.');
      return;
    }
    setExpandedPeriod(null);
    setInvoicePage(1);
    setAppliedFilters({ from, to, groupBy });
    setAppliedReportKind(reportKind);
    setAppliedSortBy(sortBy);
    setAppliedSupplierSortBy(supplierSortBy);
    setAppliedWarehouseSelection({ organizationId: activeOrganizationId, warehouseId });
    setInventoryPage(1);
    setLowStockPage(1);
  }

  const maxRevenue = Math.max(0, ...(report?.data.map((row) => Number(row.revenue)) ?? []));
  const hasMultiplePeriods = (report?.data.length ?? 0) > 1;

  return (
    <div className="px-4 py-8 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-7xl">
        <header className="mb-6">
          <p className="text-sm font-semibold uppercase tracking-[0.18em] text-blue-600">Analiz</p>
          <h1 className="mt-2 text-2xl font-bold text-slate-900">Raporlar</h1>
          <p className="mt-1 text-sm text-slate-600">Satış, satın alma ve stok verilerini şirketinize göre inceleyin.</p>
        </header>

        <section aria-labelledby="report-title" className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <fieldset className="mb-6">
            <legend className="mb-3 text-sm font-semibold text-slate-900">Rapor seç</legend>
            <div className="grid gap-3 lg:grid-cols-3">
              {reportGroups.map((group) => (
                <div className="rounded-xl border border-slate-200 p-3" key={group.title}>
                  <p className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">{group.title}</p>
                  <div className="space-y-1">
                    {group.options.map((option) => (
                      <label className={`flex cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-sm ${reportKind === option.value ? 'bg-blue-50 font-semibold text-blue-900' : 'text-slate-700 hover:bg-slate-50'}`} key={option.value}>
                        <input checked={reportKind === option.value} className="accent-blue-700" name="report-kind" onChange={() => setReportKind(option.value)} type="radio" value={option.value} />
                        <span>{option.label}</span>
                      </label>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </fieldset>
          <div className="mb-5">
            <h2 className="font-semibold text-slate-900" id="report-title">
              {appliedReportKind === 'revenue'
                ? 'Dönemsel fatura tutarı'
                : appliedReportKind === 'top-products' ? 'En çok satılan ürünler'
                  : appliedReportKind === 'sales-by-customer' ? 'Müşteriye göre satış'
                    : appliedReportKind === 'purchases-by-supplier' ? 'Tedarikçiye göre satın alma'
                      : appliedReportKind === 'inventory-valuation' ? 'Tahmini stok değeri' : 'Düşük stok'}
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              {appliedReportKind === 'revenue'
                ? 'Yalnızca düzenlenmiş iç sistem satış faturalarını içerir; müşteri iadeleri tutardan düşülmez.'
                : appliedReportKind === 'top-products'
                  ? 'Seçilen tarih aralığındaki satış faturalarına göre en çok satılan ürünleri gösterir.'
                  : appliedReportKind === 'sales-by-customer'
                    ? 'Düzenlenmiş satış faturalarına göre müşteri başına fatura adedi, miktar ve tutarı gösterir.'
                    : appliedReportKind === 'purchases-by-supplier'
                      ? 'Düzenlenmiş tedarikçi faturalarına göre tedarikçi başına fatura adedi, alınan miktar ve tutarı gösterir.'
                      : appliedReportKind === 'inventory-valuation'
                        ? 'Mevcut stok bakiyesini ürün kartındaki güncel alış fiyatıyla yaklaşık olarak değerler.'
                        : 'Kullanılabilir miktarı yeniden sipariş eşiğinin altında kalan ürünleri listeler.'}
            </p>
          </div>

          <form className={`grid gap-3 rounded-xl bg-slate-50 p-4 sm:grid-cols-2 ${reportKind === 'inventory-valuation' || reportKind === 'low-stock' ? 'lg:grid-cols-[minmax(0,1fr)_auto]' : 'lg:grid-cols-[1fr_1fr_190px_auto]'} lg:items-end`} onSubmit={submitFilters}>
            {reportKind !== 'inventory-valuation' && reportKind !== 'low-stock' ? <>
              <label className="text-sm font-medium text-slate-700">Başlangıç tarihi
                <input className="mt-1 block h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-slate-900" onChange={(event) => setFrom(event.target.value)} type="date" value={from} />
              </label>
              <label className="text-sm font-medium text-slate-700">Bitiş tarihi
                <input className="mt-1 block h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-slate-900" onChange={(event) => setTo(event.target.value)} type="date" value={to} />
              </label>
            </> : null}
            {reportKind === 'revenue' ? <label className="text-sm font-medium text-slate-700">Gruplama
              <select className="mt-1 block h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-slate-900" onChange={(event) => setGroupBy(event.target.value as GroupBy)} value={groupBy}>
                <option value="day">Günlük</option>
                <option value="month">Aylık</option>
              </select>
            </label> : reportKind === 'purchases-by-supplier' ? <label className="text-sm font-medium text-slate-700">Sıralama
              <select className="mt-1 block h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-slate-900" onChange={(event) => setSupplierSortBy(event.target.value as SupplierSortBy)} value={supplierSortBy}>
                <option value="cost">Satın alma maliyeti</option>
                <option value="quantity">Alınan miktar</option>
              </select>
            </label> : reportKind === 'inventory-valuation' || reportKind === 'low-stock' ? <label className="text-sm font-medium text-slate-700">Depo
              <select className="mt-1 block h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-slate-900" disabled={isLoadingWarehouses} onChange={(event) => setWarehouseSelection({ organizationId: activeOrganizationId, warehouseId: event.target.value })} value={warehouseId}>
                <option value="">Tüm depolar</option>
                {warehouses.map((warehouse) => <option key={warehouse.id} value={warehouse.id}>{warehouse.name} ({warehouse.code}){warehouse.isActive ? '' : ' · Pasif'}</option>)}
              </select>
              {warehouseError ? <span className="mt-1 block text-xs font-normal text-amber-800">Depo listesi yüklenemedi; rapor tüm depoları gösterecek.</span> : null}
            </label> : <label className="text-sm font-medium text-slate-700">Sıralama
              <select className="mt-1 block h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-slate-900" onChange={(event) => setSortBy(event.target.value as ProductSortBy)} value={sortBy}>
                <option value="quantity">Satılan miktar</option>
                <option value="revenue">Satış tutarı</option>
              </select>
            </label>}
            <button className="h-10 rounded-lg bg-blue-700 px-4 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50" disabled={!activeOrganizationId || isLoading} type="submit">{isLoading ? 'Yükleniyor...' : 'Raporu görüntüle'}</button>
          </form>
          {formError ? <p className="mt-3 text-sm text-red-700" role="alert">{formError}</p> : null}
          {reportKind !== appliedReportKind ? <p aria-live="polite" className="mt-3 text-sm text-amber-800">Yeni bir rapor seçtiniz. Aşağıda önceki rapor gösteriliyor; yenisini açmak için “Raporu görüntüle”ye basın.</p> : null}

          {!activeOrganizationId ? (
            <p className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Raporu görüntülemek için önce bir şirket seç.</p>
          ) : isLoading ? (
            <p aria-live="polite" className="mt-5 rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600">Rapor verileri yükleniyor...</p>
          ) : error ? (
            <div className="mt-5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800" role="alert">
              <p>{error}</p>
              <button className="mt-2 font-semibold underline" onClick={() => setAppliedFilters((current) => current ? { ...current } : null)} type="button">Tekrar dene</button>
            </div>
          ) : appliedReportKind === 'revenue' && report ? (
            <>
              <div className="mt-5 grid gap-3 sm:grid-cols-2">
                <article className="rounded-xl border border-slate-200 bg-white p-4">
                  <p className="text-sm text-slate-600">Dönem toplamı</p>
                  <p className="mt-1 text-xl font-bold tabular-nums text-slate-900">{money.format(Number(report.summary.totalRevenue))}</p>
                </article>
                <article className="rounded-xl border border-slate-200 bg-white p-4">
                  <p className="text-sm text-slate-600">Fatura adedi</p>
                  <p className="mt-1 text-xl font-bold tabular-nums text-slate-900">{new Intl.NumberFormat('tr-TR').format(report.summary.invoiceCount)}</p>
                </article>
              </div>
              {report.data.length === 0 ? (
                <p className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-6 text-sm text-slate-600">Seçilen dönemde düzenlenmiş satış faturası bulunmuyor.</p>
              ) : (
                <div className="mt-4 overflow-hidden rounded-xl border border-slate-200">
                  <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-3">
                    <p className="text-sm font-semibold text-slate-800">{report.data.length} dönem</p>
                    <p className="text-xs text-slate-500">Tutarlar TRY cinsindendir.</p>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[620px] text-left text-sm">
                      <thead className="border-b border-slate-200 bg-white text-xs uppercase tracking-wide text-slate-500">
                        <tr>
                          <th className="px-4 py-3 font-medium">Dönem</th>
                          {hasMultiplePeriods ? <th className="w-1/3 px-4 py-3 font-medium">Dağılım</th> : null}
                          <th className="px-4 py-3 text-right font-medium">Fatura adedi</th>
                          <th className="px-4 py-3 text-right font-medium">Fatura tutarı</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {report.data.map((row) => {
                          const amount = Number(row.revenue);
                          const width = maxRevenue > 0 ? Math.max(3, (amount / maxRevenue) * 100) : 0;
                          const isExpanded = expandedPeriod === row.period;
                          return <Fragment key={row.period}>
                          <tr key={row.period}>
                            <th className="whitespace-nowrap px-4 py-3 font-medium text-slate-800" scope="row">
                              <button
                                aria-expanded={isExpanded}
                                className="text-left text-blue-700 underline-offset-4 hover:underline focus-visible:rounded focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-700"
                                onClick={() => {
                                  setExpandedPeriod(isExpanded ? null : row.period);
                                  setInvoicePage(1);
                                }}
                                type="button"
                              >
                                {formatPeriod(row.period, report.meta.groupBy)}
                              </button>
                            </th>
                            {hasMultiplePeriods ? <td className="px-4 py-3"><div aria-hidden="true" className="h-2.5 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-blue-600" style={{ width: `${width}%` }} /></div></td> : null}
                            <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums text-slate-700">{new Intl.NumberFormat('tr-TR').format(row.invoiceCount)}</td>
                            <td className="whitespace-nowrap px-4 py-3 text-right font-semibold tabular-nums text-slate-900">{money.format(amount)}</td>
                          </tr>
                          {isExpanded ? <tr key={`${row.period}-invoices`}>
                            <td className="bg-slate-50 px-4 py-4" colSpan={hasMultiplePeriods ? 4 : 3}>
                              <div className="rounded-lg border border-slate-200 bg-white p-4">
                                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                                  <h3 className="font-semibold text-slate-900">{formatPeriod(row.period, report.meta.groupBy)} faturaları</h3>
                                  {periodInvoices ? <p className="text-sm text-slate-500">{new Intl.NumberFormat('tr-TR').format(periodInvoices.meta.total)} fatura</p> : null}
                                </div>
                                {isLoadingInvoices ? <p aria-live="polite" className="py-4 text-sm text-slate-600">Faturalar yükleniyor...</p> : null}
                                {invoiceError ? <div className="rounded-lg bg-red-50 p-3 text-sm text-red-800" role="alert">
                                  <p>{invoiceError}</p>
                                  <button className="mt-2 font-semibold underline" onClick={() => setInvoiceRetry((retry) => retry + 1)} type="button">Tekrar dene</button>
                                </div> : null}
                                {!isLoadingInvoices && !invoiceError && periodInvoices?.data.length === 0 ? <p className="py-4 text-sm text-slate-600">Bu dönemde listelenecek fatura yok.</p> : null}
                                {!isLoadingInvoices && !invoiceError && periodInvoices && periodInvoices.data.length > 0 ? <>
                                  <div className="overflow-x-auto">
                                    <table className="w-full min-w-[560px] text-left text-sm">
                                      <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                                        <tr>
                                          <th className="px-3 py-2 font-medium">Fatura / sipariş</th>
                                          <th className="px-3 py-2 font-medium">Tarih</th>
                                          <th className="px-3 py-2 font-medium">Müşteri</th>
                                          <th className="px-3 py-2 text-right font-medium">Tutar</th>
                                        </tr>
                                      </thead>
                                      <tbody className="divide-y divide-slate-100">
                                        {periodInvoices.data.map((invoice) => <tr key={invoice.invoiceId}>
                                          <td className="whitespace-nowrap px-3 py-2">
                                            <Link className="font-medium text-blue-700 underline-offset-4 hover:underline focus-visible:rounded focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-700" href={`/sales-orders/${encodeURIComponent(invoice.salesOrderId)}#sales-invoice`}>{invoice.invoiceNumber} <span className="sr-only">fatura kaydını aç</span></Link>
                                            <p className="mt-0.5 text-xs text-slate-500">Sipariş {invoice.salesOrderNumber}</p>
                                          </td>
                                          <td className="whitespace-nowrap px-3 py-2 text-slate-600">{periodFormat.format(new Date(invoice.issuedAt))}</td>
                                          <td className="px-3 py-2 text-slate-700">{invoice.customerName}</td>
                                          <td className="whitespace-nowrap px-3 py-2 text-right font-semibold tabular-nums text-slate-900">{money.format(Number(invoice.grandTotal))}</td>
                                        </tr>)}
                                      </tbody>
                                    </table>
                                  </div>
                                  {periodInvoices.meta.totalPages > 1 ? <div className="mt-3 flex items-center justify-between gap-3 text-sm">
                                    <p className="text-slate-600">Sayfa {periodInvoices.meta.page} / {periodInvoices.meta.totalPages}</p>
                                    <div className="flex gap-2">
                                      <button className="rounded-lg border border-slate-300 px-3 py-1.5 disabled:opacity-50" disabled={invoicePage <= 1 || isLoadingInvoices} onClick={() => setInvoicePage((page) => page - 1)} type="button">Önceki</button>
                                      <button className="rounded-lg border border-slate-300 px-3 py-1.5 disabled:opacity-50" disabled={invoicePage >= periodInvoices.meta.totalPages || isLoadingInvoices} onClick={() => setInvoicePage((page) => page + 1)} type="button">Sonraki</button>
                                    </div>
                                  </div> : null}
                                </> : null}
                              </div>
                            </td>
                          </tr> : null}
                          </Fragment>;
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </>
          ) : appliedReportKind === 'top-products' && topProducts ? (
            topProducts.data.length === 0 ? (
              <p className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-6 text-sm text-slate-600">Seçilen tarih aralığında satış faturası bulunmuyor.</p>
            ) : (
              <div className="mt-5 overflow-hidden rounded-xl border border-slate-200">
                <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-3">
                  <p className="text-sm font-semibold text-slate-800">İlk {topProducts.data.length} ürün</p>
                  <p className="text-xs text-slate-500">{topProducts.meta.sortBy === 'quantity' ? 'Satılan miktara göre sıralandı' : 'Satış tutarına göre sıralandı'} · Tutarlar TRY cinsindendir.</p>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[620px] text-left text-sm">
                    <thead className="border-b border-slate-200 bg-white text-xs uppercase tracking-wide text-slate-500">
                      <tr>
                        <th className="px-4 py-3 font-medium">Sıra</th>
                        <th className="px-4 py-3 font-medium">SKU</th>
                        <th className="px-4 py-3 font-medium">Ürün</th>
                        <th className="px-4 py-3 text-right font-medium">Satılan miktar</th>
                        <th className="px-4 py-3 text-right font-medium">Satış tutarı</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {topProducts.data.map((product, index) => (
                        <tr key={product.productId}>
                          <td className="whitespace-nowrap px-4 py-3 text-slate-500">{index + 1}</td>
                          <td className="whitespace-nowrap px-4 py-3 font-medium text-slate-700">{product.sku}</td>
                          <th className="px-4 py-3 font-medium text-slate-900" scope="row">{product.name}</th>
                          <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums text-slate-700">{new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 3 }).format(Number(product.soldQuantity))}</td>
                          <td className="whitespace-nowrap px-4 py-3 text-right font-semibold tabular-nums text-slate-900">{money.format(Number(product.revenue))}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )
          ) : appliedReportKind === 'sales-by-customer' && salesByCustomer ? (
            salesByCustomer.data.length === 0 ? (
              <p className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-6 text-sm text-slate-600">Seçilen tarih aralığında satış faturası bulunmuyor.</p>
            ) : (
              <div className="mt-5 overflow-hidden rounded-xl border border-slate-200">
                <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-3">
                  <p className="text-sm font-semibold text-slate-800">İlk {salesByCustomer.data.length} müşteri</p>
                  <p className="text-xs text-slate-500">{salesByCustomer.meta.sortBy === 'quantity' ? 'Satılan miktara göre sıralandı' : 'Satış tutarına göre sıralandı'} · Tutarlar TRY cinsindendir.</p>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[760px] text-left text-sm">
                    <thead className="border-b border-slate-200 bg-white text-xs uppercase tracking-wide text-slate-500">
                      <tr>
                        <th className="px-4 py-3 font-medium">Sıra</th>
                        <th className="px-4 py-3 font-medium">Müşteri kodu</th>
                        <th className="px-4 py-3 font-medium">Müşteri</th>
                        <th className="px-4 py-3 text-right font-medium">Fatura adedi</th>
                        <th className="px-4 py-3 text-right font-medium">Satılan miktar</th>
                        <th className="px-4 py-3 text-right font-medium">Satış tutarı</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {salesByCustomer.data.map((customer, index) => (
                        <tr key={customer.customerId}>
                          <td className="whitespace-nowrap px-4 py-3 text-slate-500">{index + 1}</td>
                          <td className="whitespace-nowrap px-4 py-3 font-medium text-slate-700">{customer.code}</td>
                          <th className="px-4 py-3 font-medium text-slate-900" scope="row">{customer.name}</th>
                          <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums text-slate-700">{new Intl.NumberFormat('tr-TR').format(customer.salesCount)}</td>
                          <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums text-slate-700">{new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 3 }).format(Number(customer.soldQuantity))}</td>
                          <td className="whitespace-nowrap px-4 py-3 text-right font-semibold tabular-nums text-slate-900">{money.format(Number(customer.revenue))}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )
          ) : appliedReportKind === 'purchases-by-supplier' && purchasesBySupplier ? (
            purchasesBySupplier.data.length === 0 ? (
              <p className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-6 text-sm text-slate-600">Seçilen tarih aralığında düzenlenmiş tedarikçi faturası bulunmuyor.</p>
            ) : (
              <div className="mt-5 overflow-hidden rounded-xl border border-slate-200">
                <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-3">
                  <p className="text-sm font-semibold text-slate-800">İlk {purchasesBySupplier.data.length} tedarikçi</p>
                  <p className="text-xs text-slate-500">{purchasesBySupplier.meta.sortBy === 'quantity' ? 'Alınan miktara göre sıralandı' : 'Satın alma faturası tutarına göre sıralandı'} · Tutarlar TRY cinsindendir.</p>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[760px] text-left text-sm">
                    <thead className="border-b border-slate-200 bg-white text-xs uppercase tracking-wide text-slate-500">
                      <tr>
                        <th className="px-4 py-3 font-medium">Sıra</th>
                        <th className="px-4 py-3 font-medium">Tedarikçi kodu</th>
                        <th className="px-4 py-3 font-medium">Tedarikçi</th>
                        <th className="px-4 py-3 text-right font-medium">Fatura adedi</th>
                        <th className="px-4 py-3 text-right font-medium">Alınan miktar</th>
                        <th className="px-4 py-3 text-right font-medium">Satın alma faturası tutarı</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {purchasesBySupplier.data.map((supplier, index) => (
                        <tr key={supplier.supplierId}>
                          <td className="whitespace-nowrap px-4 py-3 text-slate-500">{index + 1}</td>
                          <td className="whitespace-nowrap px-4 py-3 font-medium text-slate-700">{supplier.code}</td>
                          <th className="px-4 py-3 font-medium text-slate-900" scope="row">{supplier.name}</th>
                          <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums text-slate-700">{new Intl.NumberFormat('tr-TR').format(supplier.invoiceCount)}</td>
                          <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums text-slate-700">{new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 3 }).format(Number(supplier.purchasedQuantity))}</td>
                          <td className="whitespace-nowrap px-4 py-3 text-right font-semibold tabular-nums text-slate-900">{money.format(Number(supplier.cost))}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )
          ) : appliedReportKind === 'inventory-valuation' && inventoryValuation ? (
            <>
              <div className="mt-5 grid gap-3 sm:grid-cols-2">
                <article className="rounded-xl border border-slate-200 bg-white p-4">
                  <p className="text-sm text-slate-600">Tahmini eldeki stok değeri</p>
                  <p className="mt-1 text-xl font-bold tabular-nums text-slate-900">{money.format(Number(inventoryValuation.meta.totalOnHandValue))}</p>
                </article>
                <article className="rounded-xl border border-slate-200 bg-white p-4">
                  <p className="text-sm text-slate-600">Tahmini kullanılabilir stok değeri</p>
                  <p className="mt-1 text-xl font-bold tabular-nums text-slate-900">{money.format(Number(inventoryValuation.meta.totalAvailableValue))}</p>
                </article>
              </div>
              <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
                Tahmin, ürün kartındaki güncel alış fiyatı × stok miktarı formülüyle hesaplanır. Ağırlıklı ortalama maliyet veya resmî muhasebe değerlemesi değildir.
              </p>
              {inventoryValuation.data.length === 0 ? (
                <p className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-6 text-sm text-slate-600">Henüz stok bakiyesi olan ürün bulunmuyor.</p>
              ) : (
                <div className="mt-4 overflow-hidden rounded-xl border border-slate-200">
                  <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-3">
                    <p className="text-sm font-semibold text-slate-800">{new Intl.NumberFormat('tr-TR').format(inventoryValuation.meta.total)} ürün/depo bakiyesi</p>
                    <p className="text-xs text-slate-500">Sayfa {inventoryValuation.meta.page} / {inventoryValuation.meta.totalPages}</p>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[1050px] text-left text-sm">
                      <thead className="border-b border-slate-200 bg-white text-xs uppercase tracking-wide text-slate-500">
                        <tr>
                          <th className="px-4 py-3 font-medium">Ürün</th>
                          <th className="px-4 py-3 font-medium">Depo</th>
                          <th className="px-4 py-3 text-right font-medium">Eldeki</th>
                          <th className="px-4 py-3 text-right font-medium">Rezerve</th>
                          <th className="px-4 py-3 text-right font-medium">Kullanılabilir</th>
                          <th className="px-4 py-3 text-right font-medium">Güncel alış fiyatı</th>
                          <th className="px-4 py-3 text-right font-medium">Eldeki değer</th>
                          <th className="px-4 py-3 text-right font-medium">Kullanılabilir değer</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {inventoryValuation.data.map((row) => (
                          <tr key={`${row.productId}-${row.warehouseId}`}>
                            <th className="px-4 py-3 font-medium text-slate-900" scope="row">
                              <span className="block">{row.productName}</span>
                              <span className="mt-0.5 block text-xs font-normal text-slate-500">{row.sku}</span>
                            </th>
                            <td className="whitespace-nowrap px-4 py-3 text-slate-700">{row.warehouseName}<span className="ml-1 text-xs text-slate-500">({row.warehouseCode})</span></td>
                            <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums text-slate-700">{new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 3 }).format(Number(row.onHand))}</td>
                            <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums text-slate-700">{new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 3 }).format(Number(row.reserved))}</td>
                            <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums text-slate-700">{new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 3 }).format(Number(row.available))}</td>
                            <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums text-slate-700">{money.format(Number(row.unitCost))}</td>
                            <td className="whitespace-nowrap px-4 py-3 text-right font-medium tabular-nums text-slate-900">{money.format(Number(row.onHandValue))}</td>
                            <td className="whitespace-nowrap px-4 py-3 text-right font-semibold tabular-nums text-slate-900">{money.format(Number(row.availableValue))}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {inventoryValuation.meta.totalPages > 1 ? <div className="flex items-center justify-between gap-3 border-t border-slate-200 px-4 py-3 text-sm">
                    <p className="text-slate-600">Sayfa {inventoryValuation.meta.page} / {inventoryValuation.meta.totalPages}</p>
                    <div className="flex gap-2">
                      <button className="rounded-lg border border-slate-300 px-3 py-1.5 disabled:opacity-50" disabled={inventoryPage <= 1 || isLoading} onClick={() => setInventoryPage((page) => page - 1)} type="button">Önceki</button>
                      <button className="rounded-lg border border-slate-300 px-3 py-1.5 disabled:opacity-50" disabled={inventoryPage >= inventoryValuation.meta.totalPages || isLoading} onClick={() => setInventoryPage((page) => page + 1)} type="button">Sonraki</button>
                    </div>
                  </div> : null}
                </div>
              )}
            </>
          ) : appliedReportKind === 'low-stock' && lowStock ? (
            lowStock.data.length === 0 ? (
              <div className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50 p-6">
                <p className="font-semibold text-emerald-900">Şu anda düşük stok uyarısı yok.</p>
                <p className="mt-1 text-sm text-emerald-800">Seçilen depodaki ürünlerin kullanılabilir miktarı yeniden sipariş eşiklerinin üzerinde.</p>
              </div>
            ) : (
              <div className="mt-5 overflow-hidden rounded-xl border border-slate-200">
                <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-3">
                  <p className="text-sm font-semibold text-slate-800">{new Intl.NumberFormat('tr-TR').format(lowStock.meta.total)} düşük stok satırı</p>
                  <p className="text-xs text-slate-500">Miktarlar ürün birimindedir.</p>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[850px] text-left text-sm">
                    <thead className="border-b border-slate-200 bg-white text-xs uppercase tracking-wide text-slate-500">
                      <tr>
                        <th className="px-4 py-3 font-medium">Ürün</th>
                        <th className="px-4 py-3 font-medium">Depo</th>
                        <th className="px-4 py-3 text-right font-medium">Eldeki</th>
                        <th className="px-4 py-3 text-right font-medium">Rezerve</th>
                        <th className="px-4 py-3 text-right font-medium">Kullanılabilir</th>
                        <th className="px-4 py-3 text-right font-medium">Yeniden sipariş eşiği</th>
                        <th className="px-4 py-3 text-right font-medium">Eşik altındaki miktar</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {lowStock.data.map((row) => (
                        <tr key={`${row.productId}-${row.warehouseId}`}>
                          <th className="px-4 py-3 font-medium text-slate-900" scope="row">
                            <span className="block">{row.productName}</span>
                            <span className="mt-0.5 block text-xs font-normal text-slate-500">{row.sku}</span>
                          </th>
                          <td className="whitespace-nowrap px-4 py-3 text-slate-700">{row.warehouseName}<span className="ml-1 text-xs text-slate-500">({row.warehouseCode})</span></td>
                          <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums text-slate-700">{new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 3 }).format(Number(row.onHand))}</td>
                          <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums text-slate-700">{new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 3 }).format(Number(row.reserved))}</td>
                          <td className="whitespace-nowrap px-4 py-3 text-right font-semibold tabular-nums text-amber-800">{new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 3 }).format(Number(row.available))}</td>
                          <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums text-slate-700">{new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 3 }).format(Number(row.reorderPoint))}</td>
                          <td className="whitespace-nowrap px-4 py-3 text-right font-semibold tabular-nums text-red-700">{new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 3 }).format(Number(row.shortage))}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {lowStock.meta.totalPages > 1 ? <div className="flex items-center justify-between gap-3 border-t border-slate-200 px-4 py-3 text-sm">
                  <p className="text-slate-600">Sayfa {lowStock.meta.page} / {lowStock.meta.totalPages}</p>
                  <div className="flex gap-2">
                    <button className="rounded-lg border border-slate-300 px-3 py-1.5 disabled:opacity-50" disabled={lowStockPage <= 1 || isLoading} onClick={() => setLowStockPage((page) => page - 1)} type="button">Önceki</button>
                    <button className="rounded-lg border border-slate-300 px-3 py-1.5 disabled:opacity-50" disabled={lowStockPage >= lowStock.meta.totalPages || isLoading} onClick={() => setLowStockPage((page) => page + 1)} type="button">Sonraki</button>
                  </div>
                </div> : null}
              </div>
            )
          ) : null}
        </section>
      </div>
    </div>
  );
}
