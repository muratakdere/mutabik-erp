'use client';

import { useRef, useState, type FormEvent } from 'react';

type Supplier = {
  id: string;
  code: string;
  name: string;
  email: string | null;
  phone: string | null;
  notes: string | null;
  status: 'ACTIVE' | 'INACTIVE';
};

type Props = { supplier: Supplier; onUpdated: (name: string) => void };
const inputClass = 'mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-normal text-slate-900';

export function EditSupplierAction({ supplier, onUpdated }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  function openDialog() {
    setError('');
    dialogRef.current?.showModal();
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const name = String(fields.get('name') ?? '').trim();
    setSaving(true);
    setError('');
    try {
      const response = await fetch(`/api/suppliers/${encodeURIComponent(supplier.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: String(fields.get('code') ?? '').trim(),
          name,
          email: String(fields.get('email') ?? '').trim() || null,
          phone: String(fields.get('phone') ?? '').trim() || null,
          notes: String(fields.get('notes') ?? '').trim() || null,
          status: fields.get('status') === 'on' ? 'ACTIVE' : 'INACTIVE',
        }),
        cache: 'no-store',
      });
      const body = await response.json().catch(() => null) as { message?: string | string[] } | null;
      if (!response.ok) {
        const message = body?.message;
        if (response.status === 409 && typeof message === 'string' && message.toLowerCase().includes('code')) {
          throw new Error('Bu tedarikçi kodu şirkette başka bir tedarikçide kullanılıyor.');
        }
        if (response.status === 404) throw new Error('Tedarikçi bulunamadı; listeyi yenileyip tekrar dene.');
        throw new Error(Array.isArray(message) ? message.join(', ') : message ?? 'Tedarikçi güncellenemedi.');
      }
      dialogRef.current?.close();
      onUpdated(name);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Tedarikçi güncellenemedi.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <button className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50" onClick={openDialog} type="button">Düzenle</button>
      <dialog aria-labelledby={`edit-supplier-title-${supplier.id}`} className="fixed inset-0 m-auto max-h-[calc(100vh-2rem)] w-[calc(100%-2rem)] max-w-xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl backdrop:bg-slate-950/50" onCancel={(event) => { if (saving) event.preventDefault(); }} ref={dialogRef}>
        <div className="border-b border-slate-200 px-5 py-4 sm:px-6">
          <h2 className="text-lg font-semibold" id={`edit-supplier-title-${supplier.id}`}>Tedarikçiyi düzenle</h2>
          <p className="mt-1 text-sm text-slate-600">İletişim bilgilerini ve tedarikçi durumunu güncelle.</p>
        </div>
        <form className="grid gap-4 p-5 sm:p-6" onSubmit={(event) => void submit(event)}>
          <label className="text-sm font-medium text-slate-700">Tedarikçi kodu<input autoFocus className={inputClass} defaultValue={supplier.code} maxLength={30} name="code" required /></label>
          <label className="text-sm font-medium text-slate-700">Tedarikçi adı<input className={inputClass} defaultValue={supplier.name} maxLength={160} name="name" required /></label>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="text-sm font-medium text-slate-700">E-posta<input className={inputClass} defaultValue={supplier.email ?? ''} maxLength={160} name="email" type="email" /></label>
            <label className="text-sm font-medium text-slate-700">Telefon<input className={inputClass} defaultValue={supplier.phone ?? ''} maxLength={40} name="phone" type="tel" /></label>
          </div>
          <label className="text-sm font-medium text-slate-700">Notlar<textarea className={inputClass} defaultValue={supplier.notes ?? ''} maxLength={1000} name="notes" rows={3} /></label>
          <label className="flex items-center gap-2 text-sm font-medium text-slate-700"><input defaultChecked={supplier.status === 'ACTIVE'} name="status" type="checkbox" /> Tedarikçi aktif</label>
          {error ? <p className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700" role="alert">{error}</p> : null}
          <div className="flex justify-end gap-3">
            <button className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-700" disabled={saving} onClick={() => dialogRef.current?.close()} type="button">Vazgeç</button>
            <button className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50" disabled={saving} type="submit">{saving ? 'Kaydediliyor...' : 'Değişiklikleri kaydet'}</button>
          </div>
        </form>
      </dialog>
    </>
  );
}
