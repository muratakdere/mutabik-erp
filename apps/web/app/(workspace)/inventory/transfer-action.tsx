'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';

type Options = {
  products: Array<{ id: string; sku: string; name: string }>;
  warehouses: Array<{ id: string; code: string; name: string }>;
};

type TransferActionProps = {
  organizationId: string | null;
  onTransferred: (message: string) => void;
};

export function TransferAction({ organizationId, onTransferred }: TransferActionProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [options, setOptions] = useState<Options | null>(null);
  const [optionsError, setOptionsError] = useState('');
  const [productId, setProductId] = useState('');
  const [sourceWarehouseId, setSourceWarehouseId] = useState('');
  const [destinationWarehouseId, setDestinationWarehouseId] = useState('');
  const [quantity, setQuantity] = useState('');
  const [reason, setReason] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [submitError, setSubmitError] = useState('');

  useEffect(() => {
    if (!isOpen || !organizationId) return;

    const abortController = new AbortController();
    const timeout = window.setTimeout(async () => {
      try {
        const query = new URLSearchParams();
        if (search.trim()) query.set('search', search.trim());
        const response = await fetch(
          `/api/inventory/adjustment-options${query.size ? `?${query}` : ''}`,
          { cache: 'no-store', signal: abortController.signal },
        );
        const data = (await response.json().catch(() => null)) as
          | (Options & { message?: string })
          | null;
        if (!response.ok || !data) {
          throw new Error(data?.message ?? 'Ürün ve depolar yüklenemedi.');
        }
        setOptions(data);
        setOptionsError('');
      } catch (error) {
        if (!abortController.signal.aborted) {
          setOptionsError(
            error instanceof Error ? error.message : 'Ürün ve depolar yüklenemedi.',
          );
        }
      }
    }, 250);

    return () => {
      window.clearTimeout(timeout);
      abortController.abort();
    };
  }, [isOpen, organizationId, search]);

  function openDialog() {
    setSearch('');
    setOptions(null);
    setOptionsError('');
    setProductId('');
    setSourceWarehouseId('');
    setDestinationWarehouseId('');
    setQuantity('');
    setReason('');
    setSubmitError('');
    setIsOpen(true);
    dialogRef.current?.showModal();
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitError('');
    setIsSaving(true);
    try {
      const response = await fetch('/api/inventory/transfers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          productId,
          sourceWarehouseId,
          destinationWarehouseId,
          quantity: Number(quantity),
          reason,
        }),
        cache: 'no-store',
      });
      const data = (await response.json().catch(() => null)) as
        | { quantity?: string; message?: string | string[] }
        | null;
      if (!response.ok || !data) {
        const message = data?.message;
        throw new Error(
          Array.isArray(message)
            ? message.join(', ')
            : message ?? 'Stok transferi kaydedilemedi.',
        );
      }

      dialogRef.current?.close();
      onTransferred(`${data.quantity ?? quantity} adet ürün transfer edildi.`);
    } catch (error) {
      setSubmitError(
        error instanceof Error ? error.message : 'Stok transferi kaydedilemedi.',
      );
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <>
      <button
        className="rounded-lg border border-blue-200 bg-blue-50 px-4 py-2.5 text-sm font-semibold text-blue-700 transition hover:bg-blue-100 disabled:cursor-not-allowed disabled:opacity-50"
        disabled={!organizationId}
        onClick={openDialog}
        type="button"
      >
        Depolar arası transfer
      </button>

      <dialog
        aria-labelledby="transfer-title"
        className="fixed inset-0 m-auto max-h-[calc(100vh-2rem)] w-[calc(100%-2rem)] max-w-2xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl backdrop:bg-slate-950/50"
        onCancel={(event) => {
          if (isSaving) event.preventDefault();
        }}
        onClose={() => setIsOpen(false)}
        ref={dialogRef}
      >
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-5 py-4 sm:px-6">
          <div>
            <h2 className="text-lg font-semibold text-slate-900" id="transfer-title">
              Depolar arası transfer
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Stok kaynak depodan düşer ve hedef depoya aynı işlemde eklenir.
            </p>
          </div>
          <button
            aria-label="Pencereyi kapat"
            className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"
            disabled={isSaving}
            onClick={() => dialogRef.current?.close()}
            type="button"
          >
            ✕
          </button>
        </div>

        <div className="p-5 sm:p-6">
          {optionsError ? (
            <p className="mb-4 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">
              {optionsError}
            </p>
          ) : null}
          {!options && !optionsError ? (
            <p className="text-sm text-slate-600">Ürün ve depolar yükleniyor...</p>
          ) : null}
          {options ? (
            <form className="grid gap-4 sm:grid-cols-2" onSubmit={(event) => void handleSubmit(event)}>
              <label className="text-sm font-medium text-slate-700">
                Ürün ara
                <input
                  autoComplete="off"
                  autoFocus
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-normal text-slate-900"
                  onChange={(event) => {
                    setSearch(event.target.value);
                    setProductId('');
                  }}
                  placeholder="Ürün adı veya SKU"
                  value={search}
                />
              </label>
              <label className="text-sm font-medium text-slate-700">
                Ürün
                <select
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-normal text-slate-900"
                  onChange={(event) => setProductId(event.target.value)}
                  required
                  value={productId}
                >
                  <option value="">Ürün seç</option>
                  {options.products.map((product) => (
                    <option key={product.id} value={product.id}>
                      {product.name} · {product.sku}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-sm font-medium text-slate-700">
                Kaynak depo
                <select
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-normal text-slate-900"
                  onChange={(event) => {
                    setSourceWarehouseId(event.target.value);
                    setDestinationWarehouseId('');
                  }}
                  required
                  value={sourceWarehouseId}
                >
                  <option value="">Kaynak depo seç</option>
                  {options.warehouses.map((warehouse) => (
                    <option key={warehouse.id} value={warehouse.id}>
                      {warehouse.name} · {warehouse.code}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-sm font-medium text-slate-700">
                Hedef depo
                <select
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-normal text-slate-900"
                  onChange={(event) => setDestinationWarehouseId(event.target.value)}
                  required
                  value={destinationWarehouseId}
                >
                  <option value="">Hedef depo seç</option>
                  {options.warehouses
                    .filter((warehouse) => warehouse.id !== sourceWarehouseId)
                    .map((warehouse) => (
                      <option key={warehouse.id} value={warehouse.id}>
                        {warehouse.name} · {warehouse.code}
                      </option>
                    ))}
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
              <label className="text-sm font-medium text-slate-700 sm:col-span-2">
                Transfer nedeni
                <input
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-normal text-slate-900"
                  maxLength={500}
                  onChange={(event) => setReason(event.target.value)}
                  placeholder="Örn. Ankara deposunu tamamlama"
                  required
                  value={reason}
                />
              </label>
              {submitError ? (
                <p className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700 sm:col-span-2">
                  {submitError}
                </p>
              ) : null}
              <button
                className="rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50 sm:col-span-2"
                disabled={isSaving || options.products.length === 0 || options.warehouses.length < 2}
                type="submit"
              >
                {isSaving ? 'Aktarılıyor...' : 'Transferi tamamla'}
              </button>
            </form>
          ) : null}
        </div>
      </dialog>
    </>
  );
}
