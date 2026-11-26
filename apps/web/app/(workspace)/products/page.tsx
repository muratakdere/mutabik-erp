'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { useAuth } from '../../providers';
import { CreateProductAction } from './create-product-action';
import { EditProductAction } from './edit-product-action';

type ProductList = {
  data: Array<{
    id: string;
    sku: string;
    name: string;
    category: string | null;
    unit: string;
    purchasePrice: string;
    salePrice: string;
    isActive: boolean;
  }>;
  meta: { page: number; limit: number; total: number; totalPages: number };
};

type ProductState =
  | { organizationId: string; page: number; search: string; status: 'loading' }
  | { organizationId: string; page: number; search: string; status: 'error'; message: string }
  | { organizationId: string; page: number; search: string; status: 'success'; data: ProductList };

const money = new Intl.NumberFormat('tr-TR', { style: 'currency', currency: 'TRY' });

export default function ProductsPage() {
  const { activeOrganizationId } = useAuth();
  const [draftSearch, setDraftSearch] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [state, setState] = useState<ProductState | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [notice, setNotice] = useState<{ organizationId: string; message: string } | null>(null);

  useEffect(() => {
    if (!activeOrganizationId) return;
    const organizationId = activeOrganizationId;
    const abortController = new AbortController();
    const query = new URLSearchParams({ page: String(page) });
    if (search) query.set('search', search);

    async function loadProducts() {
      try {
        const response = await fetch(`/api/products?${query}`, {
          cache: 'no-store',
          signal: abortController.signal,
        });
        const body = (await response.json().catch(() => null)) as
          | (ProductList & { message?: string | string[] })
          | null;
        if (!response.ok || !body) {
          const message = body?.message;
          throw new Error(Array.isArray(message) ? message.join(', ') : message ?? 'Ürünler alınamadı.');
        }
        setState({ organizationId, page, search, status: 'success', data: body });
      } catch (error) {
        if (!abortController.signal.aborted) {
          setState({
            organizationId,
            page,
            search,
            status: 'error',
            message: error instanceof Error ? error.message : 'Ürünler alınamadı.',
          });
        }
      }
    }

    void loadProducts();
    return () => abortController.abort();
  }, [activeOrganizationId, page, search, refreshKey]);

  const current =
    state?.organizationId === activeOrganizationId && state.page === page && state.search === search
      ? state
      : activeOrganizationId
        ? ({ organizationId: activeOrganizationId, page, search, status: 'loading' } satisfies ProductState)
        : null;

  function applySearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPage(1);
    setSearch(draftSearch.trim());
  }

  return (
    <div className="px-4 py-8 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-5xl">
        <header className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div>
            <p className="text-sm font-semibold uppercase tracking-[0.2em] text-blue-600">Mutabık · Katalog</p>
            <h1 className="mt-2 text-2xl font-bold text-slate-900">Ürünler</h1>
            <p className="mt-1 text-sm text-slate-600">Şirketin ürünlerini, SKU kodlarını ve fiyatlarını yönet.</p>
          </div>
          {activeOrganizationId ? (
            <CreateProductAction
              key={activeOrganizationId}
              onCreated={(name) => {
                setNotice({ organizationId: activeOrganizationId, message: `${name} ürünü oluşturuldu.` });
                setDraftSearch('');
                setSearch('');
                setPage(1);
                setRefreshKey((value) => value + 1);
              }}
            />
          ) : null}
        </header>

        {notice?.organizationId === activeOrganizationId ? (
          <p className="mt-4 rounded-lg bg-emerald-50 px-4 py-3 text-sm text-emerald-800" role="status">{notice.message}</p>
        ) : null}

        {!activeOrganizationId ? (
          <p className="mt-6 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            Ürünleri görmek için üst menüden bir şirket seç.
          </p>
        ) : (
          <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <form className="flex flex-wrap items-end gap-3" onSubmit={applySearch} role="search">
              <label className="min-w-0 flex-1 text-sm font-medium text-slate-700">
                Ürün ara
                <input
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-normal text-slate-900"
                  maxLength={100}
                  onChange={(event) => setDraftSearch(event.target.value)}
                  placeholder="Ürün adı veya SKU"
                  type="search"
                  value={draftSearch}
                />
              </label>
              <button className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700" type="submit">
                Ara
              </button>
              {search ? (
                <button
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                  onClick={() => { setDraftSearch(''); setSearch(''); setPage(1); }}
                  type="button"
                >
                  Temizle
                </button>
              ) : null}
            </form>

            {current?.status === 'loading' ? <p className="mt-6 text-sm text-slate-600">Ürünler yükleniyor...</p> : null}
            {current?.status === 'error' ? (
              <p className="mt-6 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700" role="alert">{current.message}</p>
            ) : null}
        {current?.status === 'success' ? (
              <>
                <div className="mt-6 flex flex-wrap justify-between gap-2 text-sm text-slate-600">
                  <span>Toplam {current.data.meta.total} ürün</span>
                  <span>Sayfa {current.data.meta.page} / {current.data.meta.totalPages || 1}</span>
                </div>
                {current.data.data.length === 0 ? (
                  <p className="py-10 text-center text-sm text-slate-600">
                    {search ? 'Aramayla eşleşen ürün bulunamadı.' : 'Bu şirkette henüz ürün bulunmuyor.'}
                  </p>
                ) : (
                  <div className="mt-4 overflow-x-auto">
                    <table className="w-full min-w-[760px] text-left text-sm">
                      <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                        <tr>
                          <th className="pb-3 pr-4 font-medium">Ürün / SKU</th>
                          <th className="pb-3 pr-4 font-medium">Kategori</th>
                          <th className="pb-3 pr-4 font-medium">Birim</th>
                          <th className="pb-3 pr-4 font-medium">Alış</th>
                          <th className="pb-3 pr-4 font-medium">Satış</th>
                          <th className="pb-3 font-medium">Durum</th>
                          <th className="pb-3 font-medium">İşlem</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {current.data.data.map((product) => (
                          <tr key={product.id}>
                            <td className="py-3 pr-4"><p className="font-medium text-slate-900">{product.name}</p><p className="text-xs text-slate-500">{product.sku}</p></td>
                            <td className="py-3 pr-4 text-slate-700">{product.category ?? '—'}</td>
                            <td className="py-3 pr-4 text-slate-700">{product.unit}</td>
                            <td className="py-3 pr-4 text-slate-700">{money.format(Number(product.purchasePrice))}</td>
                            <td className="py-3 pr-4 font-medium text-slate-900">{money.format(Number(product.salePrice))}</td>
                            <td className="py-3">{product.isActive ? 'Aktif' : 'Pasif'}</td>
                            <td className="py-3">
                              <EditProductAction
                                key={`${activeOrganizationId}-${product.id}`}
                                productId={product.id}
                                onUpdated={(name) => {
                                  setNotice({ organizationId: activeOrganizationId!, message: `${name} ürünü güncellendi.` });
                                  setRefreshKey((value) => value + 1);
                                }}
                              />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
                <div className="mt-5 flex justify-between border-t border-slate-100 pt-4">
                  <button className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-700 disabled:opacity-50" disabled={page <= 1} onClick={() => setPage((value) => value - 1)} type="button">Önceki</button>
                  <button className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-700 disabled:opacity-50" disabled={page >= current.data.meta.totalPages} onClick={() => setPage((value) => value + 1)} type="button">Sonraki</button>
                </div>
              </>
            ) : null}
          </section>
        )}
      </div>
    </div>
  );
}
