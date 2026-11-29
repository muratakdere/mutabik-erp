'use client';

import Link from 'next/link';
import { BrandWordmark } from '../components/brand';
import { FormEvent, useState } from 'react';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const response = await fetch('/api/auth/password-reset/request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
        cache: 'no-store',
      });
      const body = await response.json().catch(() => null) as { message?: string | string[] } | null;
      if (!response.ok) throw new Error(Array.isArray(body?.message) ? body.message.join(', ') : body?.message ?? 'İstek tamamlanamadı.');
      setMessage('Bu adres için bir hesap varsa sıfırlama bağlantısını e-postana gönderdik. Bağlantı 30 dakika geçerli.');
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'İstek tamamlanamadı.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-6 py-12">
      <section className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
        <p><BrandWordmark className="text-xl" /></p>
        <h1 className="mt-3 text-2xl font-bold text-slate-900">Şifremi unuttum</h1>
        <p className="mt-2 text-sm text-slate-600">Hesabının e-posta adresini yaz. Şifreni yenilemen için bağlantı göndereceğiz.</p>
        {message ? <p className="mt-6 rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900" role="status">{message}</p> : (
          <form className="mt-8 space-y-5" onSubmit={submit}>
            <div>
              <label className="text-sm font-medium text-slate-700" htmlFor="resetEmail">E-posta</label>
              <input autoComplete="email" className="mt-2 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100" id="resetEmail" maxLength={255} onChange={(event) => setEmail(event.target.value)} required type="email" value={email} />
            </div>
            <button className="w-full rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60" disabled={submitting} type="submit">{submitting ? 'Gönderiliyor...' : 'Sıfırlama bağlantısı gönder'}</button>
          </form>
        )}
        {error ? <p className="mt-5 rounded-lg bg-red-50 p-3 text-sm text-red-700" role="alert">{error}</p> : null}
        <Link className="mt-6 inline-block text-sm font-semibold text-blue-700 hover:text-blue-800" href="/login">Giriş sayfasına dön</Link>
      </section>
    </main>
  );
}
