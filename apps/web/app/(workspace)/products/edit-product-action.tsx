'use client';

import { useRef, useState, type FormEvent } from 'react';

type Product = {
  id: string;
  sku: string;
  name: string;
  description: string | null;
  category: string | null;
  unit: string;
  purchasePrice: string;
  salePrice: string;
  reorderPoint: string;
  taxRate: string | null;
  isActive: boolean;
};

type Props = { productId: string; onUpdated: (name: string) => void };
const inputClass = 'mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-normal text-slate-900';

export function EditProductAction({ productId, onUpdated }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [product, setProduct] = useState<Product | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function openDialog() {
    setError('');
    setProduct(null);
    setLoading(true);
    dialogRef.current?.showModal();
    try {
      const response = await fetch(`/api/products/${encodeURIComponent(productId)}`, { cache: 'no-store' });
      const data = await response.json().catch(() => null) as (Product & { message?: string | string[] }) | null;
      if (!response.ok || !data) {
        const message = data?.message;
        throw new Error(Array.isArray(message) ? message.join(', ') : message ?? 'Ürün bilgisi alınamadı.');
      }
      setProduct(data);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Ürün bilgisi alınamadı.');
    } finally {
      setLoading(false);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!product) return;
    setSaving(true);
    setError('');
    const fields = new FormData(event.currentTarget);
    const text = (key: string) => String(fields.get(key) ?? '').trim();
    const optionalNumber = (key: string, oldValue: string | null) => {
      const value = text(key);
      return value === '' ? (oldValue === null ? null : 0) : Number(value);
    };
    const updatedName = text('name');
    try {
      const response = await fetch(`/api/products/${encodeURIComponent(product.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sku: text('sku'), name: updatedName, unit: text('unit'),
          description: text('description'), category: text('category'),
          purchasePrice: Number(text('purchasePrice')), salePrice: Number(text('salePrice')),
          reorderPoint: optionalNumber('reorderPoint', product.reorderPoint),
          taxRate: optionalNumber('taxRate', product.taxRate),
          isActive: fields.get('isActive') === 'on',
        }),
        cache: 'no-store',
      });
      const data = await response.json().catch(() => null) as { message?: string | string[] } | null;
      if (!response.ok) {
        const message = data?.message;
        if (response.status === 409 && typeof message === 'string' && message.includes('SKU')) {
          throw new Error('Bu SKU bu şirkette başka bir üründe kullanılıyor.');
        }
        throw new Error(Array.isArray(message) ? message.join(', ') : message ?? 'Ürün güncellenemedi.');
      }
      dialogRef.current?.close();
      onUpdated(updatedName);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Ürün güncellenemedi.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <button className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50" onClick={() => void openDialog()} type="button">Düzenle</button>
      <dialog aria-labelledby={`edit-product-title-${productId}`} className="fixed inset-0 m-auto max-h-[calc(100vh-2rem)] w-[calc(100%-2rem)] max-w-2xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl backdrop:bg-slate-950/50" onCancel={(event) => { if (saving) event.preventDefault(); }} ref={dialogRef}>
        <div className="border-b border-slate-200 px-5 py-4 sm:px-6">
          <h2 className="text-lg font-semibold" id={`edit-product-title-${productId}`}>Ürünü düzenle</h2>
          <p className="mt-1 text-sm text-slate-600">Form, güncel ürün detayları yüklendikten sonra açılır.</p>
        </div>
        {loading ? <p className="p-6 text-sm text-slate-600">Ürün bilgileri yükleniyor...</p> : null}
        {error && !product ? <p className="m-5 rounded-lg bg-red-50 p-4 text-sm text-red-700" role="alert">{error}</p> : null}
        {product ? (
          <form className="grid gap-4 p-5 sm:grid-cols-2 sm:p-6" onSubmit={(event) => void handleSubmit(event)}>
            <label className="text-sm font-medium text-slate-700">SKU<input className={inputClass} maxLength={80} name="sku" required defaultValue={product.sku} /></label>
            <label className="text-sm font-medium text-slate-700">Ürün adı<input className={inputClass} maxLength={160} name="name" required defaultValue={product.name} /></label>
            <label className="text-sm font-medium text-slate-700">Birim<input className={inputClass} maxLength={30} name="unit" required defaultValue={product.unit} /></label>
            <label className="text-sm font-medium text-slate-700">Kategori<input className={inputClass} maxLength={120} name="category" defaultValue={product.category ?? ''} /></label>
            <label className="text-sm font-medium text-slate-700">Alış fiyatı (₺)<input className={inputClass} min="0" name="purchasePrice" required step="0.01" type="number" defaultValue={product.purchasePrice} /></label>
            <label className="text-sm font-medium text-slate-700">Satış fiyatı (₺)<input className={inputClass} min="0" name="salePrice" required step="0.01" type="number" defaultValue={product.salePrice} /></label>
            <label className="text-sm font-medium text-slate-700">Düşük stok eşiği<input className={inputClass} min="0" name="reorderPoint" step="0.001" type="number" defaultValue={product.reorderPoint} /></label>
            <label className="text-sm font-medium text-slate-700">Vergi oranı (%)<input className={inputClass} max="100" min="0" name="taxRate" step="0.01" type="number" defaultValue={product.taxRate ?? ''} /></label>
            <label className="text-sm font-medium text-slate-700 sm:col-span-2">Açıklama<textarea className={inputClass} maxLength={2000} name="description" rows={3} defaultValue={product.description ?? ''} /></label>
            <label className="flex items-center gap-2 text-sm font-medium text-slate-700 sm:col-span-2"><input defaultChecked={product.isActive} name="isActive" type="checkbox" /> Ürün aktif</label>
            {error ? <p className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700 sm:col-span-2" role="alert">{error}</p> : null}
            <div className="flex justify-end gap-3 sm:col-span-2">
              <button className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-700" disabled={saving} onClick={() => dialogRef.current?.close()} type="button">Vazgeç</button>
              <button className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50" disabled={saving} type="submit">{saving ? 'Kaydediliyor...' : 'Değişiklikleri kaydet'}</button>
            </div>
          </form>
        ) : null}
      </dialog>
    </>
  );
}
