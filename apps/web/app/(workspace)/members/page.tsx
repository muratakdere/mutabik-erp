'use client';

import { FormEvent, useEffect, useState } from 'react';
import { useAuth } from '../../providers';

type Member = {
  membershipId: string;
  userId: string;
  email: string;
  firstName: string;
  lastName: string;
  role: string;
  status: 'ACTIVE' | 'SUSPENDED';
  joinedAt: string;
};

type PageState =
  | { organizationId: string; status: 'loading' }
  | { organizationId: string; status: 'error'; message: string }
  | { organizationId: string; status: 'success'; members: Member[] };

type Invitation = {
  id: string;
  email: string;
  role: string;
  status: 'PENDING' | 'EXPIRED';
  createdAt: string;
  expiresAt: string;
};

type InvitationsState =
  | { organizationId: string; page: number; status: 'error'; message: string }
  | { organizationId: string; page: number; status: 'success'; data: Invitation[]; totalPages: number; total: number };

const roleLabels: Record<string, string> = {
  OWNER: 'Şirket sahibi',
  ADMIN: 'Yönetici',
  SALES_MANAGER: 'Satış yöneticisi',
  SALES_REP: 'Satış temsilcisi',
  PURCHASE_MANAGER: 'Satın alma yöneticisi',
  WAREHOUSE_MANAGER: 'Depo yöneticisi',
  ACCOUNTANT: 'Muhasebe',
  VIEWER: 'Görüntüleyici',
};

const joinedAtFormatter = new Intl.DateTimeFormat('tr-TR', {
  dateStyle: 'medium',
});

export default function MembersPage() {
  const { user, organizations, activeOrganizationId } = useAuth();
  const [state, setState] = useState<PageState | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [roleDrafts, setRoleDrafts] = useState<Record<string, string>>({});
  const [pendingMembershipId, setPendingMembershipId] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState('VIEWER');
  const [isInviting, setIsInviting] = useState(false);
  const [invitationPageState, setInvitationPageState] = useState<{ organizationId: string | null; page: number }>({
    organizationId: null, page: 1,
  });
  const [invitationsState, setInvitationsState] = useState<InvitationsState | null>(null);
  const [invitationsRefreshKey, setInvitationsRefreshKey] = useState(0);
  const [pendingInvitationId, setPendingInvitationId] = useState<string | null>(null);
  const activeRole = organizations.find((organization) => organization.id === activeOrganizationId)?.role;
  const invitationPage = invitationPageState.organizationId === activeOrganizationId
    ? invitationPageState.page : 1;
  const selectedInviteRole = activeRole !== 'OWNER' && (inviteRole === 'OWNER' || inviteRole === 'ADMIN')
    ? 'VIEWER'
    : inviteRole;

  useEffect(() => {
    if (!activeOrganizationId) return;
    const organizationId = activeOrganizationId;
    const controller = new AbortController();

    async function loadMembers() {
      try {
        const response = await fetch('/api/organizations/members', {
          cache: 'no-store',
          signal: controller.signal,
        });
        const body = await response.json().catch(() => null) as
          | Member[]
          | { message?: string | string[] }
          | null;
        if (!response.ok || !Array.isArray(body)) {
          const message = body && !Array.isArray(body) ? body.message : undefined;
          const readableMessage = Array.isArray(message) ? message.join(', ') : message;
          throw new Error(readableMessage ?? 'Üye listesi alınamadı.');
        }
        setState({ organizationId, status: 'success', members: body });
      } catch (error) {
        if (!controller.signal.aborted) {
          setState({
            organizationId,
            status: 'error',
            message: error instanceof Error ? error.message : 'Üye listesi alınamadı.',
          });
        }
      }
    }

    void loadMembers();
    return () => controller.abort();
  }, [activeOrganizationId, refreshKey]);

  useEffect(() => {
    if (!activeOrganizationId || (activeRole !== 'OWNER' && activeRole !== 'ADMIN')) return;
    const organizationId = activeOrganizationId;
    const controller = new AbortController();
    void (async () => {
      try {
        const response = await fetch(`/api/organizations/invitations?page=${invitationPage}`, {
          cache: 'no-store', signal: controller.signal,
        });
        const body = await response.json().catch(() => null) as
          | { data: Invitation[]; meta: { total: number; totalPages: number } }
          | { message?: string | string[] }
          | null;
        if (!response.ok || !body || !('data' in body) || !Array.isArray(body.data)) {
          const message = body && 'message' in body ? body.message : undefined;
          throw new Error(Array.isArray(message) ? message.join(', ') : message ?? 'Davetler alınamadı.');
        }
        if (!controller.signal.aborted) {
          setInvitationsState({ organizationId, page: invitationPage, status: 'success',
            data: body.data, total: body.meta.total, totalPages: body.meta.totalPages });
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          setInvitationsState({ organizationId, page: invitationPage, status: 'error',
            message: error instanceof Error ? error.message : 'Davetler alınamadı.' });
        }
      }
    })();
    return () => controller.abort();
  }, [activeOrganizationId, activeRole, invitationPage, invitationsRefreshKey]);

  async function updateMember(
    member: Member,
    change: 'role' | 'status',
    value: string,
  ) {
    if (pendingMembershipId) return;
    if (change === 'status' && value === 'SUSPENDED' &&
        !window.confirm(`${member.firstName} ${member.lastName} kullanıcısını askıya almak istiyor musun?`)) {
      return;
    }

    setPendingMembershipId(member.membershipId);
    setActionMessage(null);
    try {
      const response = await fetch(
        `/api/organizations/members/${encodeURIComponent(member.membershipId)}/${change}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ [change]: value }),
          cache: 'no-store',
        },
      );
      const body = await response.json().catch(() => null) as
        | { message?: string | string[] }
        | null;
      if (!response.ok) {
        const message = Array.isArray(body?.message)
          ? body.message.join(', ')
          : body?.message;
        throw new Error(message ?? 'Kullanıcı güncellenemedi.');
      }

      setRoleDrafts((drafts) => {
        const nextDrafts = { ...drafts };
        delete nextDrafts[member.membershipId];
        return nextDrafts;
      });
      setActionMessage({ kind: 'success', text: 'Kullanıcı bilgileri güncellendi.' });
      setRefreshKey((value) => value + 1);
    } catch (error) {
      setActionMessage({
        kind: 'error',
        text: error instanceof Error ? error.message : 'Kullanıcı güncellenemedi.',
      });
    } finally {
      setPendingMembershipId(null);
    }
  }

  async function sendInvitation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isInviting || !activeOrganizationId) return;
    setIsInviting(true);
    setActionMessage(null);
    try {
      const response = await fetch('/api/organizations/invitations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: inviteEmail, role: selectedInviteRole }),
        cache: 'no-store',
      });
      const body = await response.json().catch(() => null) as { message?: string | string[] } | null;
      if (!response.ok) {
        const message = Array.isArray(body?.message) ? body.message.join(', ') : body?.message;
        throw new Error(response.status === 409
          ? 'Bu e-posta zaten şirketin üyesi.'
          : message ?? 'Davet gönderilemedi.');
      }
      setInviteEmail('');
      setActionMessage({ kind: 'success', text: 'Davet e-postası gönderildi. Kişi kabul edince üye listesinde görünecek.' });
      setInvitationPageState({ organizationId: activeOrganizationId, page: 1 });
      setInvitationsState(null);
      setInvitationsRefreshKey((value) => value + 1);
    } catch (error) {
      setActionMessage({ kind: 'error', text: error instanceof Error ? error.message : 'Davet gönderilemedi.' });
    } finally {
      setIsInviting(false);
    }
  }

  async function manageInvitation(invitation: Invitation, action: 'resend' | 'revoke') {
    if (pendingInvitationId) return;
    if (action === 'revoke' && !window.confirm(`${invitation.email} adresine gönderilen daveti iptal etmek istiyor musun?`)) return;
    setPendingInvitationId(invitation.id);
    setActionMessage(null);
    try {
      const response = await fetch(
        `/api/organizations/invitations/${encodeURIComponent(invitation.id)}${action === 'resend' ? '/resend' : ''}`,
        { method: action === 'resend' ? 'POST' : 'DELETE', cache: 'no-store' },
      );
      const body = await response.json().catch(() => null) as { message?: string | string[] } | null;
      if (!response.ok) {
        const message = Array.isArray(body?.message) ? body.message.join(', ') : body?.message;
        throw new Error(response.status === 404 ? 'Bu davet artık bulunmuyor. Listeyi yenile.' : message ?? 'İşlem tamamlanamadı.');
      }
      setActionMessage({ kind: 'success', text: action === 'resend'
        ? 'Yeni davet bağlantısı gönderildi. Önceki bağlantı artık geçersiz.'
        : 'Davet iptal edildi. Eski bağlantı artık kullanılamaz.' });
      setInvitationPageState({ organizationId: activeOrganizationId, page: 1 });
      setInvitationsState(null);
      setInvitationsRefreshKey((value) => value + 1);
    } catch (error) {
      setActionMessage({ kind: 'error', text: error instanceof Error ? error.message : 'İşlem tamamlanamadı.' });
    } finally {
      setPendingInvitationId(null);
    }
  }

  const current = state?.organizationId === activeOrganizationId
    ? state
    : activeOrganizationId
      ? ({ organizationId: activeOrganizationId, status: 'loading' } satisfies PageState)
      : null;
  const currentInvitations = invitationsState?.organizationId === activeOrganizationId && invitationsState.page === invitationPage
    ? invitationsState : null;

  return (
    <div className="px-4 py-8 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-5xl">
        <header className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <p className="text-sm font-semibold uppercase tracking-[0.2em] text-blue-600">Mutabık · Şirket</p>
          <h1 className="mt-2 text-2xl font-bold text-slate-900">Kullanıcılar</h1>
          <p className="mt-1 text-sm text-slate-600">Seçili şirketteki kullanıcıları ve rollerini görüntüle.</p>
        </header>

        {actionMessage ? (
          <p className={`mt-4 rounded-lg px-4 py-3 text-sm ${actionMessage.kind === 'success' ? 'bg-emerald-50 text-emerald-800' : 'bg-red-50 text-red-700'}`} role={actionMessage.kind === 'error' ? 'alert' : 'status'}>
            {actionMessage.text}
          </p>
        ) : null}

        {!activeOrganizationId ? (
          <p className="mt-6 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            Kullanıcıları görüntülemek için üst menüden bir şirket seç.
          </p>
        ) : (
          <>
          {(activeRole === 'OWNER' || activeRole === 'ADMIN') ? (
            <>
            <section aria-label="Kullanıcı daveti" className="mt-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="font-semibold text-slate-900">Yeni kullanıcı davet et</h2>
              <p className="mt-1 text-sm text-slate-600">Davet e-postası 7 gün geçerlidir. Kabul edilene kadar erişim verilmez.</p>
              <form className="mt-4 flex flex-wrap items-end gap-3" onSubmit={sendInvitation}>
                <div className="min-w-[220px] flex-1">
                  <label className="text-sm font-medium text-slate-700" htmlFor="inviteEmail">E-posta</label>
                  <input className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm text-slate-900" id="inviteEmail" maxLength={255} onChange={(event) => setInviteEmail(event.target.value)} placeholder="ornek@sirket.com" required type="email" value={inviteEmail} />
                </div>
                <div className="min-w-[180px]">
                  <label className="text-sm font-medium text-slate-700" htmlFor="inviteRole">Rol</label>
                  <select className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900" id="inviteRole" onChange={(event) => setInviteRole(event.target.value)} value={selectedInviteRole}>
                    {Object.entries(roleLabels)
                      .filter(([role]) => (role !== 'OWNER' && role !== 'ADMIN') || activeRole === 'OWNER')
                      .map(([role, label]) => <option key={role} value={role}>{label}</option>)}
                  </select>
                </div>
                <button className="rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60" disabled={isInviting} type="submit">{isInviting ? 'Gönderiliyor...' : 'Davet gönder'}</button>
              </form>
            </section>
            <section aria-label="Gönderilmiş davetler" className="mt-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="font-semibold text-slate-900">Gönderilmiş davetler</h2>
              <p className="mt-1 text-sm text-slate-600">Kabul edilmemiş davetleri yönet. Süresi dolan davetler yeniden gönderilebilir.</p>
              {!currentInvitations ? <p className="mt-4 text-sm text-slate-600">Davetler yükleniyor...</p> : null}
              {currentInvitations?.status === 'error' ? <p className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">{currentInvitations.message}</p> : null}
              {currentInvitations?.status === 'success' && currentInvitations.data.length === 0 ? <p className="mt-4 text-sm text-slate-600">Bu sayfada bekleyen davet yok.</p> : null}
              {currentInvitations?.status === 'success' && currentInvitations.data.length > 0 ? (
                <ul className="mt-4 divide-y divide-slate-100">
                  {currentInvitations.data.map((invitation) => {
                    const canManage = activeRole === 'OWNER' || (invitation.role !== 'OWNER' && invitation.role !== 'ADMIN');
                    return <li className="flex flex-wrap items-center justify-between gap-3 py-3" key={invitation.id}>
                      <div>
                        <p className="font-medium text-slate-900">{invitation.email}</p>
                        <p className="mt-1 text-xs text-slate-600">{roleLabels[invitation.role] ?? invitation.role} · {invitation.status === 'EXPIRED' ? 'Süresi doldu' : 'Kabul bekliyor'} · Son geçerlilik: {joinedAtFormatter.format(new Date(invitation.expiresAt))}</p>
                      </div>
                      <div className="flex gap-2">
                        <button className="rounded-lg border border-blue-200 px-3 py-2 text-sm font-medium text-blue-700 hover:bg-blue-50 disabled:opacity-50" disabled={!canManage || pendingInvitationId !== null} onClick={() => void manageInvitation(invitation, 'resend')} type="button">Yeniden gönder</button>
                        <button className="rounded-lg border border-red-200 px-3 py-2 text-sm font-medium text-red-700 hover:bg-red-50 disabled:opacity-50" disabled={!canManage || pendingInvitationId !== null} onClick={() => void manageInvitation(invitation, 'revoke')} type="button">İptal et</button>
                      </div>
                    </li>;
                  })}
                </ul>
              ) : null}
              {currentInvitations?.status === 'success' && currentInvitations.totalPages > 1 ? (
                <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-4 text-sm text-slate-600">
                  <span>Sayfa {invitationPage} / {currentInvitations.totalPages} · Toplam {currentInvitations.total} davet</span>
                  <div className="flex gap-2">
                    <button className="rounded-lg border border-slate-300 px-3 py-1.5 disabled:opacity-50" disabled={invitationPage <= 1} onClick={() => setInvitationPageState({ organizationId: activeOrganizationId, page: invitationPage - 1 })} type="button">Önceki</button>
                    <button className="rounded-lg border border-slate-300 px-3 py-1.5 disabled:opacity-50" disabled={invitationPage >= currentInvitations.totalPages} onClick={() => setInvitationPageState({ organizationId: activeOrganizationId, page: invitationPage + 1 })} type="button">Sonraki</button>
                  </div>
                </div>
              ) : null}
            </section>
            </>
          ) : null}
          <section aria-label="Şirket kullanıcıları" className="mt-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            {current?.status === 'loading' ? (
              <p className="py-8 text-sm text-slate-600">Kullanıcılar yükleniyor...</p>
            ) : null}
            {current?.status === 'error' ? (
              <p className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700" role="alert">{current.message}</p>
            ) : null}
            {current?.status === 'success' && current.members.length === 0 ? (
              <div className="py-10 text-center">
                <h2 className="font-semibold text-slate-900">Henüz kullanıcı yok</h2>
                <p className="mt-1 text-sm text-slate-600">Şirket üyeleri burada listelenecek.</p>
              </div>
            ) : null}
            {current?.status === 'success' && current.members.length > 0 ? (
              <>
                <p className="mb-4 text-sm text-slate-600">Toplam {current.members.length} kullanıcı</p>
                <ul className="divide-y divide-slate-100">
                  {current.members.map((member) => (
                    <li className="flex flex-wrap items-center justify-between gap-4 py-4 first:pt-0 last:pb-0" key={member.membershipId}>
                      <div>
                        <h2 className="font-medium text-slate-900">{member.firstName} {member.lastName}</h2>
                        <p className="mt-1 text-sm text-slate-600">{member.email}</p>
                        <p className="mt-1 text-xs text-slate-500">Katılım: {joinedAtFormatter.format(new Date(member.joinedAt))}</p>
                      </div>
                      <div className="flex flex-wrap items-center gap-3">
                        <label className="sr-only" htmlFor={`role-${member.membershipId}`}>Rol: {member.firstName} {member.lastName}</label>
                        <select
                          className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 disabled:bg-slate-50 disabled:text-slate-500"
                          disabled={pendingMembershipId !== null || member.userId === user?.id || ((member.role === 'OWNER' || member.role === 'ADMIN') && activeRole !== 'OWNER')}
                          id={`role-${member.membershipId}`}
                          onChange={(event) => setRoleDrafts((drafts) => ({ ...drafts, [member.membershipId]: event.target.value }))}
                          value={roleDrafts[member.membershipId] ?? member.role}
                        >
                          {Object.entries(roleLabels)
                            .filter(([role]) => (role !== 'OWNER' && role !== 'ADMIN') || activeRole === 'OWNER' || member.role === role)
                            .map(([role, label]) => <option key={role} value={role}>{label}</option>)}
                        </select>
                        <button
                          className="rounded-lg border border-blue-200 px-3 py-2 text-sm font-medium text-blue-700 hover:bg-blue-50 disabled:cursor-not-allowed disabled:opacity-50"
                          disabled={pendingMembershipId !== null || member.userId === user?.id || ((member.role === 'OWNER' || member.role === 'ADMIN') && activeRole !== 'OWNER') || (roleDrafts[member.membershipId] ?? member.role) === member.role}
                          onClick={() => void updateMember(member, 'role', roleDrafts[member.membershipId] ?? member.role)}
                          type="button"
                        >
                          {pendingMembershipId === member.membershipId ? 'Kaydediliyor...' : 'Rolü kaydet'}
                        </button>
                        <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${member.status === 'ACTIVE' ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>
                          {member.status === 'ACTIVE' ? 'Aktif' : 'Askıya alınmış'}
                        </span>
                        <button
                          className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                          disabled={pendingMembershipId !== null || member.userId === user?.id || ((member.role === 'OWNER' || member.role === 'ADMIN') && activeRole !== 'OWNER')}
                          onClick={() => void updateMember(member, 'status', member.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE')}
                          type="button"
                        >
                          {member.status === 'ACTIVE' ? 'Askıya al' : 'Yeniden etkinleştir'}
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              </>
            ) : null}
          </section>
          </>
        )}
      </div>
    </div>
  );
}
