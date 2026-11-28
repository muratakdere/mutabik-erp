'use client';

import { FormEvent, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '../../providers';

export default function ProfilePage() {
  const { user } = useAuth();
  const router = useRouter();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [changed, setChanged] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    if (newPassword !== confirmPassword) {
      setError('Yeni şifreler eşleşmiyor.');
      return;
    }
    if (currentPassword === newPassword) {
      setError('Yeni şifre mevcut şifreden farklı olmalı.');
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch('/api/auth/change-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentPassword, newPassword }),
        cache: 'no-store',
      });
      const body = await response.json().catch(() => null) as { message?: string | string[] } | null;
      if (!response.ok) {
        const message = Array.isArray(body?.message) ? body.message.join(', ') : body?.message;
        throw new Error(message ?? 'Şifre değiştirilemedi.');
      }
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setChanged(true);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Şifre değiştirilemedi.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto w-full max-w-4xl px-4 py-8 sm:px-6 lg:py-10">
      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-blue-600">Hesap</p>
      <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-900">Profil ve güvenlik</h1>
      <p className="mt-2 text-sm text-slate-600">Hesap bilgilerini gör ve şifreni güvenli şekilde değiştir.</p>

      <div className="mt-8 grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]">
        <section className="h-fit rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-lg font-semibold text-slate-900">Hesap bilgileri</h2>
          <p className="mt-1 text-sm text-slate-500">Bu bilgiler şu anda yalnızca görüntülenebilir.</p>
          <dl className="mt-6 space-y-5">
            <div>
              <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">Ad soyad</dt>
              <dd className="mt-1 text-sm font-medium text-slate-900">{user?.firstName} {user?.lastName}</dd>
            </div>
            <div className="border-t border-slate-100 pt-5">
              <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">E-posta</dt>
              <dd className="mt-1 break-all text-sm font-medium text-slate-900">{user?.email}</dd>
            </div>
          </dl>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-lg font-semibold text-slate-900">Şifre değiştir</h2>
          <p className="mt-1 text-sm text-slate-600">Değişiklikten sonra bütün oturumların kapanır. Yeni şifrenle tekrar giriş yaparsın.</p>

          {changed ? (
            <div className="mt-6 rounded-xl border border-emerald-200 bg-emerald-50 p-5" role="status">
              <p className="font-semibold text-emerald-900">Şifren değiştirildi</p>
              <p className="mt-1 text-sm text-emerald-800">Yeni şifrenle tekrar giriş yapabilirsin.</p>
              <button className="mt-4 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700" onClick={() => router.replace('/login')} type="button">Giriş sayfasına git</button>
            </div>
          ) : (
            <form className="mt-6 space-y-5" onSubmit={handleSubmit}>
              <div>
                <label className="text-sm font-medium text-slate-700" htmlFor="currentPassword">Mevcut şifre</label>
                <input autoComplete="current-password" className="mt-2 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100" id="currentPassword" maxLength={128} minLength={8} onChange={(event) => setCurrentPassword(event.target.value)} required type="password" value={currentPassword} />
              </div>
              <div>
                <label className="text-sm font-medium text-slate-700" htmlFor="newPassword">Yeni şifre</label>
                <input autoComplete="new-password" className="mt-2 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100" id="newPassword" maxLength={128} minLength={8} onChange={(event) => setNewPassword(event.target.value)} required type="password" value={newPassword} />
                <p className="mt-1.5 text-xs text-slate-500">8 ile 128 karakter arasında olmalı.</p>
              </div>
              <div>
                <label className="text-sm font-medium text-slate-700" htmlFor="confirmPassword">Yeni şifre tekrar</label>
                <input autoComplete="new-password" className="mt-2 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100" id="confirmPassword" maxLength={128} minLength={8} onChange={(event) => setConfirmPassword(event.target.value)} required type="password" value={confirmPassword} />
              </div>
              {error ? <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700" role="alert">{error}</p> : null}
              <button className="rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60" disabled={submitting} type="submit">{submitting ? 'Güncelleniyor...' : 'Şifremi değiştir'}</button>
            </form>
          )}
        </section>
      </div>
    </div>
  );
}
