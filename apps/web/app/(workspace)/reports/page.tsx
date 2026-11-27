'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { useAuth } from '../../providers';

type GroupBy = 'day' | 'month';
type RevenueReport = {
  data: Array<{ period: string; revenue: string; invoiceCount: number }>;
  summary: { totalRevenue: string; invoiceCount: number };
  meta: { from: string; to: string; groupBy: GroupBy };
};
type AppliedFilters = { from: string; to: string; groupBy: GroupBy };

const money = new Intl.NumberFormat('tr-TR', { style: 'currency', currency: 'TRY' });
const periodFormat = new Intl.DateTimeFormat('tr-TR', {
  year: 'numeric',
  month: 'short',
  day: '2-digit',
  timeZone: 'Europe/Istanbul',
});
const monthFormat = new Intl.DateTimeFormat('tr-TR', {
  year: 'numeric',
  month: 'long',
  timeZone: 'Europe/Istanbul',
});
const istanbulDateTimeFormat = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Istanbul',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

function formattedDateParts(date: Date) {
  return new Map(istanbulDateTimeFormat.formatToParts(date).map((part) => [part.type, part.value]));
}

function dateInputValue(year: number, month: number, day: number) {
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function getInitialFilters(): AppliedFilters {
  const parts = formattedDateParts(new Date());
  const year = Number(parts.get('year'));
  const month = Number(parts.get('month'));
  const day = Number(parts.get('day'));
  const start = new Date(Date.UTC(year, month - 1, day));
  start.setUTCDate(start.getUTCDate() - 29);
  return {
    from: dateInputValue(start.getUTCFullYear(), start.getUTCMonth() + 1, start.getUTCDate()),
    to: dateInputValue(year, month, day),
    groupBy: 'day',
  };
}

function toApiDate(value: string, endOfDay = false) {
  const [year, month, day] = value.split('-').map(Number);
  const wallClock = Date.UTC(
    year,
    month - 1,
    day,
    endOfDay ? 23 : 0,
    endOfDay ? 59 : 0,
    endOfDay ? 59 : 0,
    endOfDay ? 999 : 0,
  );
  let instant = wallClock;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const parts = formattedDateParts(new Date(instant));
    const localAsUtc = Date.UTC(
      Number(parts.get('year')),
      Number(parts.get('month')) - 1,
      Number(parts.get('day')),
      Number(parts.get('hour')),
      Number(parts.get('minute')),
      Number(parts.get('second')),
    );
    const offset = localAsUtc - Math.floor(instant / 1000) * 1000;
    instant = wallClock - offset;
  }
  return new Date(instant).toISOString();
}

function formatPeriod(value: string, groupBy: GroupBy) {
  const date = new Date(value);
  return groupBy === 'month' ? monthFormat.format(date) : periodFormat.format(date);
}

function getErrorMessage(body: unknown) {
  if (!body || typeof body !== 'object' || !('message' in body)) return 'Rapor yüklenemedi.';
  const message = body.message;
  return Array.isArray(message) ? message.join(', ') : typeof message === 'string' ? message : 'Rapor yüklenemedi.';
}

export default function ReportsPage() {
  const { activeOrganizationId } = useAuth();
  const [initialFilters] = useState<AppliedFilters>(getInitialFilters);
  const [from, setFrom] = useState(initialFilters.from);
  const [to, setTo] = useState(initialFilters.to);
  const [groupBy, setGroupBy] = useState<GroupBy>(initialFilters.groupBy);
  const [appliedFilters, setAppliedFilters] = useState<AppliedFilters | null>(initialFilters);
  const [report, setReport] = useState<RevenueReport | null>(null);
  const [error, setError] = useState('');
  const [formError, setFormError] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    const requestFilters = appliedFilters;
    if (!activeOrganizationId || !requestFilters) return;
    const requestFrom = requestFilters.from;
    const requestTo = requestFilters.to;
    const requestGroupBy = requestFilters.groupBy;
    const controller = new AbortController();

    async function loadReport() {
      setReport(null);
      setError('');
      setIsLoading(true);
      try {
        const params = new URLSearchParams({
          from: toApiDate(requestFrom),
          to: toApiDate(requestTo, true),
          groupBy: requestGroupBy,
        });
        const response = await fetch(`/api/reports/revenue-by-period?${params}`, {
          cache: 'no-store',
          signal: controller.signal,
        });
        const body = await response.json().catch(() => null);
        if (!response.ok) {
          if (response.status === 403) throw new Error('Bu raporu görüntüleme iznin yok. reports.read izni gerekir.');
          throw new Error(getErrorMessage(body));
        }
        if (!body || typeof body !== 'object' || !('data' in body) || !Array.isArray(body.data) || !('meta' in body)) {
          throw new Error('Rapor yanıtı beklenen biçimde değil.');
        }
        setReport(body as RevenueReport);
      } catch (cause) {
        if (!controller.signal.aborted) {
          setError(cause instanceof Error ? cause.message : 'Rapor şu anda yüklenemiyor.');
        }
      } finally {
        if (!controller.signal.aborted) setIsLoading(false);
      }
    }

    void loadReport();
    return () => controller.abort();
  }, [activeOrganizationId, appliedFilters]);

  function submitFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError('');
    if (!from || !to) {
      setFormError('Başlangıç ve bitiş tarihlerini seç.');
      return;
    }
    if (from > to) {
      setFormError('Başlangıç tarihi bitiş tarihinden sonra olamaz.');
      return;
    }
    setAppliedFilters({ from, to, groupBy });
  }

  const maxRevenue = Math.max(0, ...(report?.data.map((row) => Number(row.revenue)) ?? []));
  const hasMultiplePeriods = (report?.data.length ?? 0) > 1;

  return (
    <div className="px-4 py-8 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-7xl">
        <header className="mb-6">
          <p className="text-sm font-semibold uppercase tracking-[0.18em] text-blue-600">Analiz</p>
          <h1 className="mt-2 text-2xl font-bold text-slate-900">Raporlar</h1>
          <p className="mt-1 text-sm text-slate-600">Dönemlere göre Mutabık içindeki satış faturası tutarlarını incele.</p>
        </header>

        <section aria-labelledby="revenue-report-title" className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="mb-5">
            <h2 className="font-semibold text-slate-900" id="revenue-report-title">Dönemsel fatura tutarı</h2>
            <p className="mt-1 text-sm text-slate-600">Yalnızca düzenlenmiş iç sistem satış faturalarını içerir; müşteri iadeleri tutardan düşülmez.</p>
          </div>

          <form className="grid gap-3 rounded-xl bg-slate-50 p-4 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_180px_auto] lg:items-end" onSubmit={submitFilters}>
            <label className="text-sm font-medium text-slate-700">Başlangıç tarihi
              <input className="mt-1 block h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-slate-900" onChange={(event) => setFrom(event.target.value)} type="date" value={from} />
            </label>
            <label className="text-sm font-medium text-slate-700">Bitiş tarihi
              <input className="mt-1 block h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-slate-900" onChange={(event) => setTo(event.target.value)} type="date" value={to} />
            </label>
            <label className="text-sm font-medium text-slate-700">Gruplama
              <select className="mt-1 block h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-slate-900" onChange={(event) => setGroupBy(event.target.value as GroupBy)} value={groupBy}>
                <option value="day">Günlük</option>
                <option value="month">Aylık</option>
              </select>
            </label>
            <button className="h-10 rounded-lg bg-blue-700 px-4 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50" disabled={!activeOrganizationId || isLoading} type="submit">{isLoading ? 'Yükleniyor...' : 'Raporu görüntüle'}</button>
          </form>
          {formError ? <p className="mt-3 text-sm text-red-700" role="alert">{formError}</p> : null}

          {!activeOrganizationId ? (
            <p className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Raporu görüntülemek için önce bir şirket seç.</p>
          ) : isLoading ? (
            <p aria-live="polite" className="mt-5 rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600">Fatura verileri yükleniyor...</p>
          ) : error ? (
            <div className="mt-5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800" role="alert">
              <p>{error}</p>
              <button className="mt-2 font-semibold underline" onClick={() => setAppliedFilters((current) => current ? { ...current } : null)} type="button">Tekrar dene</button>
            </div>
          ) : report ? (
            <>
              <div className="mt-5 grid gap-3 sm:grid-cols-2">
                <article className="rounded-xl border border-slate-200 bg-white p-4">
                  <p className="text-sm text-slate-600">Dönem toplamı</p>
                  <p className="mt-1 text-xl font-bold tabular-nums text-slate-900">{money.format(Number(report.summary.totalRevenue))}</p>
                </article>
                <article className="rounded-xl border border-slate-200 bg-white p-4">
                  <p className="text-sm text-slate-600">Fatura adedi</p>
                  <p className="mt-1 text-xl font-bold tabular-nums text-slate-900">{new Intl.NumberFormat('tr-TR').format(report.summary.invoiceCount)}</p>
                </article>
              </div>
              {report.data.length === 0 ? (
                <p className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-6 text-sm text-slate-600">Seçilen dönemde düzenlenmiş satış faturası bulunmuyor.</p>
              ) : (
                <div className="mt-4 overflow-hidden rounded-xl border border-slate-200">
                  <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-3">
                    <p className="text-sm font-semibold text-slate-800">{report.data.length} dönem</p>
                    <p className="text-xs text-slate-500">Tutarlar TRY cinsindendir.</p>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[620px] text-left text-sm">
                      <thead className="border-b border-slate-200 bg-white text-xs uppercase tracking-wide text-slate-500">
                        <tr>
                          <th className="px-4 py-3 font-medium">Dönem</th>
                          {hasMultiplePeriods ? <th className="w-1/3 px-4 py-3 font-medium">Dağılım</th> : null}
                          <th className="px-4 py-3 text-right font-medium">Fatura adedi</th>
                          <th className="px-4 py-3 text-right font-medium">Fatura tutarı</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {report.data.map((row) => {
                          const amount = Number(row.revenue);
                          const width = maxRevenue > 0 ? Math.max(3, (amount / maxRevenue) * 100) : 0;
                          return <tr key={row.period}>
                            <th className="whitespace-nowrap px-4 py-3 font-medium text-slate-800" scope="row">{formatPeriod(row.period, report.meta.groupBy)}</th>
                            {hasMultiplePeriods ? <td className="px-4 py-3"><div aria-hidden="true" className="h-2.5 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-blue-600" style={{ width: `${width}%` }} /></div></td> : null}
                            <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums text-slate-700">{new Intl.NumberFormat('tr-TR').format(row.invoiceCount)}</td>
                            <td className="whitespace-nowrap px-4 py-3 text-right font-semibold tabular-nums text-slate-900">{money.format(amount)}</td>
                          </tr>;
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </>
          ) : null}
        </section>
      </div>
    </div>
  );
}
