'use client';

import { useEffect, useState } from 'react';
import { useAuth } from '../../providers';
import { CreateCustomerAction } from './create-customer-action';
import { EditCustomerAction } from './edit-customer-action';

type Customer = {
  id: string;
  code: string;
  name: string;
  email: string | null;
  phone: string | null;
  notes: string | null;
  status: 'ACTIVE' | 'INACTIVE';
};

type PageState =
  | { organizationId: string; status: 'loading' }
  | { organizationId: string; status: 'error'; message: string }
  | { organizationId: string; status: 'success'; customers: Customer[] };

export default function CustomersPage() {
  const { activeOrganizationId } = useAuth();
  const [state, setState] = useState<PageState | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [notice, setNotice] = useState<{ organizationId: string; message: string } | null>(null);

  useEffect(() => {
    if (!activeOrganizationId) return;
    const organizationId = activeOrganizationId;
    const controller = new AbortController();

    async function loadCustomers() {
      try {
        const response = await fetch('/api/customers', {
          cache: 'no-store',
          signal: controller.signal,
        });
        const body = await response.json().catch(() => null) as
          | Customer[]
          | { message?: string | string[] }
          | null;
        if (!response.ok || !Array.isArray(body)) {
          const message = body && !Array.isArray(body) ? body.message : undefined;
          throw new Error(Array.isArray(message) ? message.join(', ') : message ?? 'Müşteriler alınamadı.');
        }
        setState({ organizationId, status: 'success', customers: body });
      } catch (error) {
        if (!controller.signal.aborted) {
          setState({
            organizationId,
            status: 'error',
            message: error instanceof Error ? error.message : 'Müşteriler alınamadı.',
          });
        }
      }
    }

    void loadCustomers();
    return () => controller.abort();
  }, [activeOrganizationId, refreshKey]);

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
            <p className="text-sm font-semibold uppercase tracking-[0.2em] text-blue-600">Mutabık · İlişkiler</p>
            <h1 className="mt-2 text-2xl font-bold text-slate-900">Müşteriler</h1>
            <p className="mt-1 text-sm text-slate-600">Seçili şirketin müşterilerini ve iletişim bilgilerini yönet.</p>
          </div>
          {activeOrganizationId ? <CreateCustomerAction key={activeOrganizationId} onCreated={(name) => {
            setNotice({ organizationId: activeOrganizationId, message: `${name} müşterisi oluşturuldu.` });
            setRefreshKey((value) => value + 1);
          }} /> : null}
        </header>

        {notice?.organizationId === activeOrganizationId ? <p className="mt-4 rounded-lg bg-emerald-50 px-4 py-3 text-sm text-emerald-800" role="status">{notice.message}</p> : null}

        {!activeOrganizationId ? (
          <p className="mt-6 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">Müşterileri görüntülemek için üst menüden bir şirket seç.</p>
        ) : (
          <section aria-label="Müşteri listesi" className="mt-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            {current?.status === 'loading' ? <p className="py-8 text-sm text-slate-600">Müşteriler yükleniyor...</p> : null}
            {current?.status === 'error' ? <p className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700" role="alert">{current.message}</p> : null}
            {current?.status === 'success' ? current.customers.length === 0 ? (
              <div className="py-10 text-center">
                <h2 className="font-semibold text-slate-900">Henüz müşteri yok</h2>
                <p className="mt-1 text-sm text-slate-600">Müşteriler eklendiğinde burada listelenecek.</p>
              </div>
            ) : (
              <>
                <p className="mb-4 text-sm text-slate-600">Toplam {current.customers.length} müşteri</p>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[680px] text-left text-sm">
                    <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                      <tr>
                        <th className="pb-3 pr-4 font-medium">Müşteri / Kod</th>
                        <th className="pb-3 pr-4 font-medium">E-posta</th>
                        <th className="pb-3 pr-4 font-medium">Telefon</th>
                        <th className="pb-3 font-medium">Durum</th>
                        <th className="pb-3 font-medium">İşlem</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {current.customers.map((customer) => (
                        <tr key={customer.id}>
                          <td className="py-3 pr-4"><p className="font-medium text-slate-900">{customer.name}</p><p className="text-xs text-slate-500">{customer.code}</p></td>
                          <td className="py-3 pr-4 text-slate-700">{customer.email ?? '—'}</td>
                          <td className="py-3 pr-4 text-slate-700">{customer.phone ?? '—'}</td>
                          <td className="py-3"><span className={`rounded-full px-2.5 py-1 text-xs font-medium ${customer.status === 'ACTIVE' ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>{customer.status === 'ACTIVE' ? 'Aktif' : 'Pasif'}</span></td>
                          <td className="py-3"><EditCustomerAction key={`${activeOrganizationId}-${customer.id}`} customer={customer} onUpdated={(name) => {
                            setNotice({ organizationId: activeOrganizationId!, message: `${name} müşterisi güncellendi.` });
                            setRefreshKey((value) => value + 1);
                          }} /></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            ) : null}
          </section>
        )}
      </div>
    </div>
  );
}
