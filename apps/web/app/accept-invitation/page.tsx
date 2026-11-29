'use client';

import Link from 'next/link';
import { BrandWordmark } from '../components/brand';
import { useRouter } from 'next/navigation';
import { FormEvent, useEffect, useState } from 'react';
import { useAuth } from '../providers';

type Invitation = { email: string; organizationName: string; role: string };
type PageState = 'loading' | 'ready' | 'submitting' | 'success' | 'error';

const roleLabels: Record<string, string> = {
  OWNER: 'Şirket sahibi', ADMIN: 'Yönetici', SALES_MANAGER: 'Satış yöneticisi',
  SALES_REP: 'Satış temsilcisi', PURCHASE_MANAGER: 'Satın alma yöneticisi',
  WAREHOUSE_MANAGER: 'Depo yöneticisi', ACCOUNTANT: 'Muhasebe', VIEWER: 'Görüntüleyici',
};

async function readError(response: Response): Promise<string> {
  const body = await response.json().catch(() => null) as { message?: string | string[] } | null;
  if (response.status === 400) return 'Davet bağlantısı geçersiz veya süresi dolmuş.';
  if (response.status === 409) return 'Bu e-posta için zaten bir hesap veya şirket üyeliği var. Hesabınla giriş yapmayı dene.';
  const message = body?.message;
  return Array.isArray(message) ? message.join(', ') : message ?? 'İşlem tamamlanamadı.';
}

export default function AcceptInvitationPage() {
  const router = useRouter();
  const { user, isLoading, login, logout, refreshSession, selectOrganization } = useAuth();
  const [token, setToken] = useState('');
  const [invitation, setInvitation] = useState<Invitation | null>(null);
  const [state, setState] = useState<PageState>('loading');
  const [mode, setMode] = useState<'existing' | 'new'>('existing');
  const [password, setPassword] = useState('');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      const invitationToken = new URLSearchParams(window.location.hash.slice(1)).get('token');
      if (!invitationToken) {
        setMessage('Davet bağlantısında gerekli bilgi bulunamadı.');
        setState('error');
        return;
      }
      setToken(invitationToken);
      try {
        const response = await fetch('/api/organizations/invitations/details', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token: invitationToken }),
          cache: 'no-store',
          signal: controller.signal,
        });
        if (!response.ok) throw new Error(await readError(response));
        const details = await response.json() as Invitation;
        if (!controller.signal.aborted) {
          setInvitation(details);
          setState('ready');
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          setMessage(error instanceof Error ? error.message : 'Davet açılamadı.');
          setState('error');
        }
      }
    })();
    return () => controller.abort();
  }, []);

  async function enterOrganization(organizationId: string) {
    window.history.replaceState(null, '', '/accept-invitation');
    setToken('');
    setPassword('');
    setState('success');
    try {
      await refreshSession();
      await selectOrganization(organizationId);
      router.replace('/dashboard');
    } catch {
      setMessage('Davet kabul edildi. Şirketini seçmek için uygulamaya geçebilirsin.');
    }
  }

  async function acceptExisting(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!invitation || !token || state !== 'ready') return;
    setState('submitting');
    setMessage('');
    try {
      if (!user) await login(invitation.email, password);
      const response = await fetch('/api/organizations/invitations/accept', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token }),
        cache: 'no-store',
      });
      if (!response.ok) throw new Error(await readError(response));
      const body = await response.json() as { organizationId: string };
      await enterOrganization(body.organizationId);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Davet kabul edilemedi.');
      setState('ready');
    }
  }

  async function acceptNew(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!invitation || !token || state !== 'ready') return;
    setState('submitting');
    setMessage('');
    try {
      const response = await fetch('/api/organizations/invitations/accept-new', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, firstName, lastName, password }),
        cache: 'no-store',
      });
      if (!response.ok) throw new Error(await readError(response));
      const body = await response.json() as { organizationId: string };
      window.history.replaceState(null, '', '/accept-invitation');
      setToken('');
      setState('success');
      try {
        await login(invitation.email, password);
        await enterOrganization(body.organizationId);
      } catch {
        setPassword('');
        setMessage('Hesabın oluşturuldu ve davet kabul edildi. Giriş yaparak devam edebilirsin.');
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Hesap oluşturulamadı.');
      setState('ready');
    }
  }

  const accountMismatch = user && invitation && user.email.toLowerCase() !== invitation.email.toLowerCase();

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-5 py-12">
      <section className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-7 shadow-sm sm:p-8">
        <p><BrandWordmark className="text-xl" /></p>
        <h1 className="mt-3 text-2xl font-bold text-slate-900">Şirket daveti</h1>
        {state === 'loading' ? <p className="mt-5 text-sm text-slate-600">Davet yükleniyor...</p> : null}
        {invitation && state !== 'error' ? (
          <div className="mt-5 rounded-xl border border-blue-100 bg-blue-50 px-4 py-3 text-sm text-slate-800">
            <p><strong>{invitation.organizationName}</strong> şirketine davet edildin.</p>
            <p className="mt-1">E-posta: {invitation.email}</p>
            <p className="mt-1">Rol: {roleLabels[invitation.role] ?? invitation.role}</p>
          </div>
        ) : null}
        {message ? <p className={`mt-5 rounded-lg px-3 py-2 text-sm ${state === 'success' ? 'bg-emerald-50 text-emerald-800' : 'bg-red-50 text-red-700'}`} role={state === 'success' ? 'status' : 'alert'}>{message}</p> : null}
        {state === 'error' ? <p className="mt-5 text-sm text-slate-600">Yeni bir davet bağlantısı için şirket yöneticinle iletişime geç.</p> : null}
        {state === 'success' ? <Link className="mt-6 inline-flex rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white" href={user ? '/dashboard' : '/login'}>{user ? 'Uygulamaya geç' : 'Giriş yap'}</Link> : null}

        {state === 'ready' || state === 'submitting' ? (
          isLoading ? <p className="mt-6 text-sm text-slate-600">Oturum kontrol ediliyor...</p> : accountMismatch ? (
            <div className="mt-6 space-y-3 text-sm text-slate-700">
              <p><strong>{user.email}</strong> hesabıyla giriş yapmışsın. Bu davet <strong>{invitation?.email}</strong> adresine ait.</p>
              <button className="rounded-lg border border-slate-300 px-4 py-2 font-medium text-slate-800" onClick={() => void logout().catch(() => setMessage('Çıkış işlemi tamamlanamadı. Tekrar dene.'))} type="button">Çıkış yap ve doğru hesapla devam et</button>
            </div>
          ) : user ? (
            <form className="mt-6" onSubmit={acceptExisting}>
              <p className="mb-4 text-sm text-slate-600">{user.email} hesabınla daveti kabul edebilirsin.</p>
              <button className="w-full rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60" disabled={state === 'submitting'} type="submit">{state === 'submitting' ? 'Kabul ediliyor...' : 'Daveti kabul et'}</button>
            </form>
          ) : (
            <>
              <div className="mt-6 flex gap-2 border-b border-slate-200 pb-3 text-sm">
                <button aria-pressed={mode === 'existing'} className={`rounded-lg px-3 py-2 font-medium ${mode === 'existing' ? 'bg-blue-50 text-blue-800' : 'text-slate-600'}`} onClick={() => { setMode('existing'); setPassword(''); setMessage(''); }} type="button">Hesabım var</button>
                <button aria-pressed={mode === 'new'} className={`rounded-lg px-3 py-2 font-medium ${mode === 'new' ? 'bg-blue-50 text-blue-800' : 'text-slate-600'}`} onClick={() => { setMode('new'); setPassword(''); setMessage(''); }} type="button">Yeni hesap oluştur</button>
              </div>
              {mode === 'existing' ? (
                <form className="mt-5 space-y-4" onSubmit={acceptExisting}>
                  <p className="text-sm text-slate-600">Bu e-postaya ait Mutabık hesabının şifresiyle giriş yap.</p>
                  <input aria-label="E-posta" className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-700" readOnly value={invitation?.email ?? ''} />
                  <label className="block text-sm font-medium text-slate-700" htmlFor="existingPassword">Şifre</label>
                  <input autoComplete="current-password" className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm text-slate-900" id="existingPassword" onChange={(event) => setPassword(event.target.value)} required type="password" value={password} />
                  <button className="w-full rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60" disabled={state === 'submitting'} type="submit">{state === 'submitting' ? 'Kabul ediliyor...' : 'Giriş yap ve kabul et'}</button>
                </form>
              ) : (
                <form className="mt-5 space-y-4" onSubmit={acceptNew}>
                  <p className="text-sm text-slate-600">Bu davete bağlı yeni bir hesap oluştur. Şirket bilgileri davetten alınır.</p>
                  <input aria-label="E-posta" className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-700" readOnly value={invitation?.email ?? ''} />
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div><label className="text-sm font-medium text-slate-700" htmlFor="firstName">Ad</label><input autoComplete="given-name" className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm text-slate-900" id="firstName" maxLength={80} minLength={2} onChange={(event) => setFirstName(event.target.value)} required value={firstName} /></div>
                    <div><label className="text-sm font-medium text-slate-700" htmlFor="lastName">Soyad</label><input autoComplete="family-name" className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm text-slate-900" id="lastName" maxLength={80} minLength={2} onChange={(event) => setLastName(event.target.value)} required value={lastName} /></div>
                  </div>
                  <label className="block text-sm font-medium text-slate-700" htmlFor="newPassword">Şifre belirle</label>
                  <input autoComplete="new-password" className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm text-slate-900" id="newPassword" maxLength={128} minLength={8} onChange={(event) => setPassword(event.target.value)} required type="password" value={password} />
                  <p className="text-xs text-slate-500">En az 8, en fazla 128 karakter.</p>
                  <button className="w-full rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60" disabled={state === 'submitting'} type="submit">{state === 'submitting' ? 'Hesap oluşturuluyor...' : 'Hesap oluştur ve daveti kabul et'}</button>
                </form>
              )}
            </>
          )
        ) : null}
      </section>
    </main>
  );
}
