'use client';

import Link from 'next/link';
import { BrandWordmark } from '../components/brand';
import { FormEvent, useEffect, useState } from 'react';

export default function ResetPasswordPage() {
  const [token, setToken] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [success, setSuccess] = useState(false);

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const linkToken = new URLSearchParams(window.location.hash.slice(1)).get('token');
      if (linkToken && /^[A-Za-z0-9_-]{43}$/.test(linkToken)) setToken(linkToken);
      else setError('Sıfırlama bağlantısı geçersiz. Yeni bir bağlantı iste.');
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    if (password !== confirmPassword) {
      setError('Şifreler eşleşmiyor.');
      return;
    }
    setSubmitting(true);
    try {
      const response = await fetch('/api/auth/password-reset/complete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, password }),
        cache: 'no-store',
      });
      const body = await response.json().catch(() => null) as { message?: string | string[] } | null;
      if (!response.ok) throw new Error(Array.isArray(body?.message) ? body.message.join(', ') : body?.message ?? 'Şifre güncellenemedi.');
      window.history.replaceState(null, '', window.location.pathname);
      setPassword('');
      setConfirmPassword('');
      setSuccess(true);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Şifre güncellenemedi.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-6 py-12">
      <section className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
        <p><BrandWordmark className="text-xl" /></p>
        <h1 className="mt-3 text-2xl font-bold text-slate-900">{success ? 'Şifren güncellendi' : 'Yeni şifre belirle'}</h1>
        <p className="mt-2 text-sm text-slate-600">{success ? 'Eski oturumların kapatıldı. Yeni şifrenle giriş yapabilirsin.' : 'Yeni şifreni gir. Bu bağlantı yalnızca bir kez kullanılabilir.'}</p>
        {error ? <p className="mt-6 rounded-lg bg-red-50 p-3 text-sm text-red-700" role="alert">{error}</p> : null}
        {!success && token ? (
          <form className="mt-8 space-y-5" onSubmit={submit}>
            <div>
              <label className="text-sm font-medium text-slate-700" htmlFor="newPassword">Yeni şifre</label>
              <input autoComplete="new-password" className="mt-2 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100" id="newPassword" maxLength={128} minLength={8} onChange={(event) => setPassword(event.target.value)} required type="password" value={password} />
              <p className="mt-1.5 text-xs text-slate-500">En az 8, en fazla 128 karakter.</p>
            </div>
            <div>
              <label className="text-sm font-medium text-slate-700" htmlFor="confirmPassword">Yeni şifre tekrar</label>
              <input autoComplete="new-password" className="mt-2 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100" id="confirmPassword" maxLength={128} minLength={8} onChange={(event) => setConfirmPassword(event.target.value)} required type="password" value={confirmPassword} />
            </div>
            <button className="w-full rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60" disabled={submitting} type="submit">{submitting ? 'Güncelleniyor...' : 'Şifremi güncelle'}</button>
          </form>
        ) : null}
        <div className="mt-6 flex flex-wrap gap-x-5 gap-y-2 text-sm font-semibold">
          {success ? <Link className="text-blue-700 hover:text-blue-800" href="/login">Giriş yap</Link> : <Link className="text-blue-700 hover:text-blue-800" href="/forgot-password">Yeni bağlantı iste</Link>}
        </div>
      </section>
    </main>
  );
}
