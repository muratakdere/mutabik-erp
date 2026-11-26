'use client';

import { useRef, useState, type FormEvent } from 'react';

type Props = {
  onCreated: (name: string) => void;
};

const inputClass = 'mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-normal text-slate-900';

export function CreateProductAction({ onCreated }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState('');

  function openDialog() {
    setError('');
    dialogRef.current?.showModal();
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setIsSaving(true);
    const form = event.currentTarget;
    const fields = new FormData(form);
    const name = String(fields.get('name') ?? '').trim();
    const optionalNumber = (key: string) => {
      const value = String(fields.get(key) ?? '').trim();
      return value === '' ? {} : { [key]: Number(value) };
    };

    try {
      const response = await fetch('/api/products', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sku: String(fields.get('sku') ?? '').trim(),
          name,
          unit: String(fields.get('unit') ?? '').trim(),
          purchasePrice: Number(fields.get('purchasePrice')),
          salePrice: Number(fields.get('salePrice')),
          description: String(fields.get('description') ?? '').trim(),
          category: String(fields.get('category') ?? '').trim(),
          ...optionalNumber('reorderPoint'),
          ...optionalNumber('taxRate'),
        }),
        cache: 'no-store',
      });
      const body = (await response.json().catch(() => null)) as
        | { message?: string | string[] }
        | null;
      if (!response.ok) {
        const message = body?.message;
        if (response.status === 409 && typeof message === 'string' && message.includes('SKU')) {
          throw new Error('Bu SKU bu şirkette zaten kullanılıyor.');
        }
        throw new Error(Array.isArray(message) ? message.join(', ') : message ?? 'Ürün kaydedilemedi.');
      }

      form.reset();
      dialogRef.current?.close();
      onCreated(name);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Ürün kaydedilemedi.');
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <>
      <button
        className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
        onClick={openDialog}
        type="button"
      >
        Yeni ürün
      </button>
      <dialog
        aria-labelledby="create-product-title"
        className="fixed inset-0 m-auto max-h-[calc(100vh-2rem)] w-[calc(100%-2rem)] max-w-2xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl backdrop:bg-slate-950/50"
        onCancel={(event) => { if (isSaving) event.preventDefault(); }}
        ref={dialogRef}
      >
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-5 py-4 sm:px-6">
          <div>
            <h2 className="text-lg font-semibold" id="create-product-title">Yeni ürün</h2>
            <p className="mt-1 text-sm text-slate-600">Seçili şirketin kataloğuna ürün ekle.</p>
          </div>
          <button
            aria-label="Pencereyi kapat"
            className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"
            disabled={isSaving}
            onClick={() => dialogRef.current?.close()}
            type="button"
          >✕</button>
        </div>
        <form className="grid gap-4 p-5 sm:grid-cols-2 sm:p-6" onSubmit={(event) => void handleSubmit(event)}>
          <label className="text-sm font-medium text-slate-700">
            SKU <span className="text-red-600">*</span>
            <input autoFocus className={inputClass} maxLength={80} name="sku" placeholder="Örn. KLM-001" required />
          </label>
          <label className="text-sm font-medium text-slate-700">
            Ürün adı <span className="text-red-600">*</span>
            <input className={inputClass} maxLength={160} name="name" required />
          </label>
          <label className="text-sm font-medium text-slate-700">
            Birim <span className="text-red-600">*</span>
            <input className={inputClass} maxLength={30} name="unit" placeholder="adet, kg..." required />
          </label>
          <label className="text-sm font-medium text-slate-700">
            Kategori
            <input className={inputClass} maxLength={120} name="category" />
          </label>
          <label className="text-sm font-medium text-slate-700">
            Alış fiyatı (₺) <span className="text-red-600">*</span>
            <input className={inputClass} min="0" name="purchasePrice" required step="0.01" type="number" />
          </label>
          <label className="text-sm font-medium text-slate-700">
            Satış fiyatı (₺) <span className="text-red-600">*</span>
            <input className={inputClass} min="0" name="salePrice" required step="0.01" type="number" />
          </label>
          <label className="text-sm font-medium text-slate-700">
            Düşük stok eşiği
            <input className={inputClass} min="0" name="reorderPoint" step="0.001" type="number" />
          </label>
          <label className="text-sm font-medium text-slate-700">
            Vergi oranı (%)
            <input className={inputClass} max="100" min="0" name="taxRate" step="0.01" type="number" />
          </label>
          <label className="text-sm font-medium text-slate-700 sm:col-span-2">
            Açıklama
            <textarea className={inputClass} maxLength={2000} name="description" rows={3} />
          </label>
          {error ? <p className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700 sm:col-span-2" role="alert">{error}</p> : null}
          <div className="flex justify-end gap-3 sm:col-span-2">
            <button className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-700" disabled={isSaving} onClick={() => dialogRef.current?.close()} type="button">Vazgeç</button>
            <button className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50" disabled={isSaving} type="submit">{isSaving ? 'Kaydediliyor...' : 'Ürünü kaydet'}</button>
          </div>
        </form>
      </dialog>
    </>
  );
}
