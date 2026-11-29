'use client';

import Link from 'next/link';
import { BrandWordmark } from '../components/brand';
import { FormEvent, useState } from 'react';

async function readError(response: Response) {
  const data = await response.json().catch(() => null) as { message?: string | string[] } | null;
  return Array.isArray(data?.message) ? data.message.join(', ') : data?.message ?? 'Kayıt isteği tamamlanamadı.';
}

export default function RegisterPage() {
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [organizationName, setOrganizationName] = useState('');
  const [error, setError] = useState('');
  const [pendingEmail, setPendingEmail] = useState('');
  const [emailSent, setEmailSent] = useState(false);
  const [resendMessage, setResendMessage] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setIsSubmitting(true);
    try {
      const response = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ firstName, lastName, email, organizationName }),
        cache: 'no-store',
      });
      if (!response.ok) throw new Error(await readError(response));
      const result = await response.json() as { verificationEmailSent?: boolean };
      setPendingEmail(email.trim());
      setEmailSent(result.verificationEmailSent === true);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Beklenmeyen bir hata oluştu.');
    } finally {
      setIsSubmitting(false);
    }
  }

  async function resendVerificationEmail() {
    setError('');
    setResendMessage('');
    try {
      const response = await fetch('/api/auth/verification/resend', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: pendingEmail }),
        cache: 'no-store',
      });
      if (!response.ok) throw new Error(await readError(response));
      const body = await response.json() as { message?: string };
      setResendMessage(body.message ?? 'İstek alındı.');
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'E-posta isteği gönderilemedi.');
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-6 py-12">
      <section className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
        <p><BrandWordmark className="text-xl" /></p>
        <h1 className="mt-3 text-2xl font-bold text-slate-900">Şirket hesabı oluştur</h1>
        <p className="mt-2 text-sm text-slate-600">İşletme bilgilerini gir. Hesabını e-posta adresini doğruladıktan sonra tamamlayacaksın.</p>

        {pendingEmail ? (
          <div className="mt-8 space-y-5">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-5" role="status">
              <div className="flex items-start gap-3">
                <span aria-hidden="true" className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-bold ${emailSent ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}`}>
                  {emailSent ? '✓' : '!'}
                </span>
                <div className="min-w-0 flex-1">
                  <h2 className="font-semibold text-slate-900">{emailSent ? 'E-postanı kontrol et' : 'E-posta gönderilemedi'}</h2>
                  <p className="mt-2 text-sm text-slate-600">
                    {emailSent ? 'Doğrulama bağlantısını şu adrese gönderdik:' : 'Kayıt bilgilerini aldık, ancak doğrulama bağlantısı gönderilemedi:'}
                  </p>
                  <p className="mt-3 break-all rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-900">{pendingEmail}</p>
                  <p className="mt-3 text-sm text-slate-600">
                    {emailSent ? 'Bağlantıyı açıp şifreni belirleyerek hesabını tamamla.' : 'Birazdan yeniden göndermeyi deneyebilirsin.'}
                  </p>
                </div>
              </div>
            </div>
            <p className="text-sm text-slate-600">E-posta görünmüyorsa gereksiz posta klasörünü de kontrol et.</p>
            <div className="flex flex-col items-start gap-3 border-t border-slate-200 pt-5">
              <button className="text-sm font-semibold text-blue-700 underline underline-offset-4 hover:text-blue-800" onClick={() => void resendVerificationEmail()} type="button">
                Doğrulama e-postasını tekrar gönder
              </button>
              <Link className="text-sm text-slate-600 hover:text-slate-900" href="/login">Giriş sayfasına dön</Link>
            </div>
            {resendMessage ? <p className="text-sm text-slate-700" role="status">{resendMessage}</p> : null}
            {error ? <p className="text-sm text-red-700" role="alert">{error}</p> : null}
          </div>
        ) : (
          <form className="mt-8 space-y-5" onSubmit={handleSubmit}>
            <div className="grid gap-5 sm:grid-cols-2">
              <div>
                <label className="text-sm font-medium text-slate-700" htmlFor="firstName">Ad</label>
                <input autoComplete="given-name" className="mt-2 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100" id="firstName" maxLength={80} minLength={2} onChange={(event) => setFirstName(event.target.value)} required value={firstName} />
              </div>
              <div>
                <label className="text-sm font-medium text-slate-700" htmlFor="lastName">Soyad</label>
                <input autoComplete="family-name" className="mt-2 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100" id="lastName" maxLength={80} minLength={2} onChange={(event) => setLastName(event.target.value)} required value={lastName} />
              </div>
            </div>
            <div>
              <label className="text-sm font-medium text-slate-700" htmlFor="email">E-posta</label>
              <input autoComplete="email" className="mt-2 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100" id="email" maxLength={255} onChange={(event) => setEmail(event.target.value)} required type="email" value={email} />
            </div>
            <div>
              <label className="text-sm font-medium text-slate-700" htmlFor="organizationName">Şirket adı</label>
              <input autoComplete="organization" className="mt-2 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100" id="organizationName" maxLength={120} minLength={2} onChange={(event) => setOrganizationName(event.target.value)} required value={organizationName} />
            </div>
            {error ? <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">{error}</p> : null}
            <button className="w-full rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60" disabled={isSubmitting} type="submit">
              {isSubmitting ? 'Doğrulama e-postası gönderiliyor...' : 'Devam et'}
            </button>
            <p className="text-center text-sm text-slate-600">Zaten hesabın var mı? <Link className="font-semibold text-blue-700 hover:text-blue-800" href="/login">Giriş yap</Link></p>
          </form>
        )}
      </section>
    </main>
  );
}
