'use client';

import { useRef, useState, type FormEvent } from 'react';

export type WarehouseFormValue = {
  id: string;
  code: string;
  name: string;
  description: string | null;
  isActive: boolean;
};

type Props = {
  warehouse?: WarehouseFormValue;
  onSaved: (warehouse: WarehouseFormValue, created: boolean) => void;
};

const inputClass = 'mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-normal text-slate-900';

export function WarehouseFormAction({ warehouse, onSaved }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const isEditing = Boolean(warehouse);

  function openDialog() {
    setError('');
    dialogRef.current?.showModal();
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError('');
    const fields = new FormData(event.currentTarget);
    const payload = {
      code: String(fields.get('code') ?? '').trim().toUpperCase(),
      name: String(fields.get('name') ?? '').trim(),
      description: String(fields.get('description') ?? '').trim(),
      ...(isEditing ? { isActive: fields.get('isActive') === 'on' } : {}),
    };
    try {
      const response = await fetch(isEditing ? `/api/warehouses/${encodeURIComponent(warehouse!.id)}` : '/api/warehouses', {
        method: isEditing ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        cache: 'no-store',
      });
      const body = await response.json().catch(() => null) as (WarehouseFormValue & { message?: string | string[] }) | null;
      if (!response.ok || !body) {
        const message = body?.message;
        if (response.status === 409 && typeof message === 'string' && message.toLowerCase().includes('code')) {
          throw new Error('Bu depo kodu şirkette zaten kullanılıyor.');
        }
        if (response.status === 404) throw new Error('Depo bulunamadı; listeyi yenileyip tekrar dene.');
        const detail = Array.isArray(message) ? message.join(', ') : message;
        throw new Error(detail ?? 'Depo kaydedilemedi.');
      }
      dialogRef.current?.close();
      onSaved(body, !isEditing);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Depo kaydedilemedi.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <button
        className={isEditing
          ? 'rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50'
          : 'rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700'}
        onClick={openDialog}
        type="button"
      >{isEditing ? 'Düzenle' : 'Yeni depo'}</button>
      <dialog aria-labelledby="warehouse-form-title" className="fixed inset-0 m-auto max-h-[calc(100vh-2rem)] w-[calc(100%-2rem)] max-w-xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl backdrop:bg-slate-950/50" onCancel={(event) => { if (saving) event.preventDefault(); }} ref={dialogRef}>
        <div className="border-b border-slate-200 px-5 py-4 sm:px-6">
          <h2 className="text-lg font-semibold" id="warehouse-form-title">{isEditing ? 'Depoyu düzenle' : 'Yeni depo'}</h2>
          <p className="mt-1 text-sm text-slate-600">Depo kodu bu şirket içinde benzersiz olmalıdır.</p>
        </div>
        <form className="grid gap-4 p-5 sm:p-6" onSubmit={(event) => void submit(event)}>
          <label className="text-sm font-medium text-slate-700">Depo kodu<input autoFocus className={inputClass} defaultValue={warehouse?.code ?? ''} maxLength={30} name="code" placeholder="Örn. IST-01" required /></label>
          <label className="text-sm font-medium text-slate-700">Depo adı<input className={inputClass} defaultValue={warehouse?.name ?? ''} maxLength={160} name="name" required /></label>
          <label className="text-sm font-medium text-slate-700">Açıklama<textarea className={inputClass} defaultValue={warehouse?.description ?? ''} maxLength={1000} name="description" rows={3} /></label>
          {isEditing ? <label className="flex items-center gap-2 text-sm font-medium text-slate-700"><input defaultChecked={warehouse?.isActive} name="isActive" type="checkbox" /> Depo aktif</label> : null}
          {error ? <p className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700" role="alert">{error}</p> : null}
          <div className="flex justify-end gap-3">
            <button className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-700" disabled={saving} onClick={() => dialogRef.current?.close()} type="button">Vazgeç</button>
            <button className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50" disabled={saving} type="submit">{saving ? 'Kaydediliyor...' : isEditing ? 'Değişiklikleri kaydet' : 'Depoyu oluştur'}</button>
          </div>
        </form>
      </dialog>
    </>
  );
}
