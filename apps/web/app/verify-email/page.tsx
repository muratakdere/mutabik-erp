'use client';

import Link from 'next/link';
import { BrandWordmark } from '../components/brand';
import { FormEvent, useEffect, useState } from 'react';

type RegistrationDetails = {
  email: string;
  firstName: string;
  lastName: string;
  organizationName: string;
};
type PageState = 'loading' | 'ready' | 'submitting' | 'success' | 'error';

async function responseMessage(response: Response) {
  const body = await response.json().catch(() => null) as { message?: string | string[] } | null;
  return Array.isArray(body?.message) ? body.message.join(', ') : body?.message ?? 'İşlem tamamlanamadı.';
}

export default function VerifyEmailPage() {
  const [token, setToken] = useState('');
  const [details, setDetails] = useState<RegistrationDetails | null>(null);
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState('');
  const [state, setState] = useState<PageState>('loading');

  useEffect(() => {
    void (async () => {
      const verificationToken = new URLSearchParams(window.location.hash.slice(1)).get('token');
      if (!verificationToken) {
        setMessage('Doğrulama bağlantısında token bulunamadı.');
        setState('error');
        return;
      }
      setToken(verificationToken);
      try {
        const response = await fetch('/api/auth/registration-details', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token: verificationToken }),
          cache: 'no-store',
        });
        if (!response.ok) throw new Error(await responseMessage(response));
        setDetails(await response.json() as RegistrationDetails);
        setState('ready');
      } catch (error) {
        setMessage(error instanceof Error ? error.message : 'Doğrulama bağlantısı açılamadı.');
        setState('error');
      }
    })();
  }, []);

  async function completeRegistration(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!details) return;
    setState('submitting');
    setMessage('');
    try {
      const response = await fetch('/api/auth/verify-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token,
          password,
          firstName: details.firstName,
          lastName: details.lastName,
          organizationName: details.organizationName,
        }),
        cache: 'no-store',
      });
      if (!response.ok) throw new Error(await responseMessage(response));
      setState('success');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Hesap oluşturulamadı.');
      setState('ready');
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-6 py-12">
      <section className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
        <p><BrandWordmark className="text-xl" /></p>
        <h1 className="mt-3 text-2xl font-bold text-slate-900">
          {state === 'success' ? 'E-posta doğrulandı' : 'Hesabını tamamla'}
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          {state === 'success'
            ? 'Hesabın ve şirket alanın oluşturuldu. Giriş yaparak devam edebilirsin.'
            : 'E-posta bağlantın doğrulandı. Bilgilerini kontrol et ve hesabın için bir şifre belirle.'}
        </p>

        {state === 'loading' ? <p className="mt-6 text-sm text-slate-600">Kayıt bilgileri yükleniyor...</p> : null}
        {message ? <p className="mt-5 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">{message}</p> : null}
        {state === 'success' ? (
          <Link className="mt-6 inline-flex rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700" href="/login">Giriş yap</Link>
        ) : null}
        {(state === 'ready' || state === 'submitting') && details ? (
          <form className="mt-6 space-y-5" onSubmit={completeRegistration}>
            <div>
              <label className="text-sm font-medium text-slate-700" htmlFor="verifiedEmail">Doğrulanan e-posta</label>
              <input className="mt-2 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-600" id="verifiedEmail" readOnly value={details.email} />
            </div>
            <div className="grid gap-5 sm:grid-cols-2">
              <div>
                <label className="text-sm font-medium text-slate-700" htmlFor="firstName">Ad</label>
                <input autoComplete="given-name" className="mt-2 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100" id="firstName" maxLength={80} minLength={2} onChange={(event) => setDetails({ ...details, firstName: event.target.value })} required value={details.firstName} />
              </div>
              <div>
                <label className="text-sm font-medium text-slate-700" htmlFor="lastName">Soyad</label>
                <input autoComplete="family-name" className="mt-2 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100" id="lastName" maxLength={80} minLength={2} onChange={(event) => setDetails({ ...details, lastName: event.target.value })} required value={details.lastName} />
              </div>
            </div>
            <div>
              <label className="text-sm font-medium text-slate-700" htmlFor="organizationName">Şirket adı</label>
              <input autoComplete="organization" className="mt-2 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100" id="organizationName" maxLength={120} minLength={2} onChange={(event) => setDetails({ ...details, organizationName: event.target.value })} required value={details.organizationName} />
            </div>
            <div>
              <label className="text-sm font-medium text-slate-700" htmlFor="password">Şifre belirle</label>
              <input autoComplete="new-password" className="mt-2 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100" id="password" maxLength={128} minLength={8} onChange={(event) => setPassword(event.target.value)} required type="password" value={password} />
              <p className="mt-1.5 text-xs text-slate-500">En az 8, en fazla 128 karakter.</p>
            </div>
            <button className="w-full rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60" disabled={state === 'submitting'} type="submit">
              {state === 'submitting' ? 'Hesap oluşturuluyor...' : 'Hesabı oluştur'}
            </button>
          </form>
        ) : null}
        {state === 'error' ? <p className="mt-5 text-sm text-slate-600">Yeni bağlantı iste? <Link className="font-semibold text-blue-700 hover:text-blue-800" href="/resend-verification">Tekrar gönder</Link></p> : null}
      </section>
    </main>
  );
}
