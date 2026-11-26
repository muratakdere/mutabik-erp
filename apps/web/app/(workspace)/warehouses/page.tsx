'use client';

import { useEffect, useState } from 'react';
import { useAuth } from '../../providers';
import { WarehouseFormAction, type WarehouseFormValue } from './warehouse-form-action';

type Warehouse = {
  id: string;
  code: string;
  name: string;
  description: string | null;
  isActive: boolean;
};

type PageState =
  | { organizationId: string; status: 'loading' }
  | { organizationId: string; status: 'error'; message: string }
  | { organizationId: string; status: 'success'; warehouses: Warehouse[] };

export default function WarehousesPage() {
  const { activeOrganizationId } = useAuth();
  const [state, setState] = useState<PageState | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [notice, setNotice] = useState<{ organizationId: string; message: string } | null>(null);

  useEffect(() => {
    if (!activeOrganizationId) return;
    const organizationId = activeOrganizationId;
    const controller = new AbortController();

    async function loadWarehouses() {
      try {
        const response = await fetch('/api/warehouses', {
          cache: 'no-store',
          signal: controller.signal,
        });
        const body = await response.json().catch(() => null) as
          | Warehouse[]
          | { message?: string | string[] }
          | null;
        if (!response.ok || !Array.isArray(body)) {
          const message = body && !Array.isArray(body) ? body.message : undefined;
          throw new Error(Array.isArray(message) ? message.join(', ') : message ?? 'Depolar alınamadı.');
        }
        setState({ organizationId, status: 'success', warehouses: body });
      } catch (error) {
        if (!controller.signal.aborted) {
          setState({
            organizationId,
            status: 'error',
            message: error instanceof Error ? error.message : 'Depolar alınamadı.',
          });
        }
      }
    }

    void loadWarehouses();
    return () => controller.abort();
  }, [activeOrganizationId, refreshKey]);

  function onSaved(warehouse: WarehouseFormValue, created: boolean) {
    setNotice({
      organizationId: activeOrganizationId!,
      message: created ? `${warehouse.name} deposu oluşturuldu.` : `${warehouse.name} deposu güncellendi.`,
    });
    setRefreshKey((value) => value + 1);
  }

  const current = state?.organizationId === activeOrganizationId
    ? state
    : activeOrganizationId
      ? ({ organizationId: activeOrganizationId, status: 'loading' } satisfies PageState)
      : null;

  return (
    <div className="px-4 py-8 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-5xl">
        <header className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div>
            <p className="text-sm font-semibold uppercase tracking-[0.2em] text-blue-600">Mutabık · Operasyon</p>
            <h1 className="mt-2 text-2xl font-bold text-slate-900">Depolar</h1>
            <p className="mt-1 text-sm text-slate-600">Seçili şirketin depo ve lokasyonlarını yönet.</p>
          </div>
          {activeOrganizationId ? <WarehouseFormAction key={activeOrganizationId} onSaved={onSaved} /> : null}
        </header>

        {notice?.organizationId === activeOrganizationId ? <p className="mt-4 rounded-lg bg-emerald-50 px-4 py-3 text-sm text-emerald-800" role="status">{notice.message}</p> : null}

        {!activeOrganizationId ? (
          <p className="mt-6 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">Depoları görüntülemek için üst menüden bir şirket seç.</p>
        ) : (
          <section aria-label="Depo listesi" className="mt-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            {current?.status === 'loading' ? <p className="py-8 text-sm text-slate-600">Depolar yükleniyor...</p> : null}
            {current?.status === 'error' ? <p className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700" role="alert">{current.message}</p> : null}
            {current?.status === 'success' ? current.warehouses.length === 0 ? (
              <div className="py-10 text-center">
                <h2 className="font-semibold text-slate-900">Henüz depo yok</h2>
                <p className="mt-1 text-sm text-slate-600">Şirket için depo oluşturulduğunda burada listelenecek.</p>
              </div>
            ) : (
              <>
                <p className="mb-4 text-sm text-slate-600">Toplam {current.warehouses.length} depo</p>
                <ul className="divide-y divide-slate-100">
                  {current.warehouses.map((warehouse) => (
                    <li className="flex flex-wrap items-start justify-between gap-3 py-4 first:pt-0 last:pb-0" key={warehouse.id}>
                      <div>
                        <h2 className="font-medium text-slate-900">{warehouse.name}</h2>
                        <p className="mt-1 text-sm text-slate-600">Kod: {warehouse.code}</p>
                        {warehouse.description ? <p className="mt-1 text-sm text-slate-500">{warehouse.description}</p> : null}
                      </div>
                      <div className="flex items-center gap-3">
                        <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${warehouse.isActive ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>
                          {warehouse.isActive ? 'Aktif' : 'Pasif'}
                        </span>
                        <WarehouseFormAction
                          key={`${activeOrganizationId}-${warehouse.id}`}
                          onSaved={onSaved}
                          warehouse={warehouse}
                        />
                      </div>
                    </li>
                  ))}
                </ul>
              </>
            ) : null}
          </section>
        )}
      </div>
    </div>
  );
}
