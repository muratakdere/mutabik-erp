'use client';

import Link from 'next/link';
import { BrandWordmark } from '../components/brand';
import { FormEvent, useState } from 'react';

export default function ResendVerificationPage() {
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage('');
    setError('');
    setIsSubmitting(true);
    try {
      const response = await fetch('/api/auth/verification/resend', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
        cache: 'no-store',
      });
      const body = await response.json().catch(() => null) as { message?: string } | null;
      if (!response.ok) throw new Error(body?.message ?? 'İstek gönderilemedi.');
      setMessage(body?.message ?? 'İstek alındı.');
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'İstek gönderilemedi.');
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-6 py-12">
      <section className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
        <p><BrandWordmark className="text-xl" /></p>
        <h1 className="mt-3 text-2xl font-bold text-slate-900">Doğrulama e-postasını tekrar gönder</h1>
        <p className="mt-2 text-sm text-slate-600">Kayıt sırasında kullandığın e-posta adresini gir.</p>
        <form className="mt-7 space-y-5" onSubmit={handleSubmit}>
          <div>
            <label className="text-sm font-medium text-slate-700" htmlFor="email">E-posta</label>
            <input
              autoComplete="email"
              className="mt-2 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm text-slate-900 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
              id="email"
              maxLength={255}
              onChange={(event) => setEmail(event.target.value)}
              required
              type="email"
              value={email}
            />
          </div>
          {error ? <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">{error}</p> : null}
          {message ? <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800" role="status">{message}</p> : null}
          <button className="w-full rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60" disabled={isSubmitting} type="submit">
            {isSubmitting ? 'Gönderiliyor...' : 'Bağlantı iste'}
          </button>
        </form>
        <p className="mt-5 text-center text-sm text-slate-600">
          <Link className="font-semibold text-blue-700 hover:text-blue-800" href="/login">Giriş ekranına dön</Link>
        </p>
      </section>
    </main>
  );
}
