import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = {
  title: 'Mutabık | İşletmenizin operasyonları tek yerde',
  description: 'Satış, satın alma, stok ve depo süreçlerini Mutabık ile tek yerden yönetin.',
};

const features = [
  {
    number: '01', title: 'Satışları takip edin',
    description: 'Siparişten stok rezervasyonuna, sevkiyattan faturaya uzanan akışı tek yerde görün.',
    detail: 'Sipariş · Sevkiyat · İade',
  },
  {
    number: '02', title: 'Stok durumunu bilin',
    description: 'Depolarınızdaki fiziksel, ayrılmış ve satışa hazır stok miktarlarını ayrı ayrı izleyin.',
    detail: 'Eldeki · Ayrılan · Kullanılabilir',
  },
  {
    number: '03', title: 'Satın almayı yönetin',
    description: 'Tedarikçi siparişlerini, onayları ve kısmi mal kabullerini düzenli takip edin.',
    detail: 'Sipariş · Onay · Mal kabul',
  },
];

function ArrowIcon({ diagonal = false }: { diagonal?: boolean }) {
  return diagonal ? (
    <svg aria-hidden="true" className="h-4 w-4" fill="none" viewBox="0 0 24 24">
      <path d="M5 19 19 5M8 5h11v11" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" />
    </svg>
  ) : (
    <svg aria-hidden="true" className="h-4 w-4" fill="none" viewBox="0 0 24 24">
      <path d="M4 12h16m-6-6 6 6-6 6" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" />
    </svg>
  );
}

function Brand({ light = false }: { light?: boolean }) {
  return (
    <Link aria-label="Mutabık ana sayfa" className="inline-flex items-center gap-3" href="/">
      <span className="flex h-10 w-10 items-center justify-center rounded-[13px] bg-[#2459ea] text-xl font-black tracking-[-0.13em] text-white shadow-[0_8px_18px_rgba(36,89,234,0.2)]">M</span>
      <span className={`text-xl font-bold tracking-[-0.04em] ${light ? 'text-white' : 'text-[#14213d]'}`}>
        mutabık<span className="text-[#4e79f6]">.</span>
      </span>
    </Link>
  );
}

function ProductPreview() {
  const bars = [34, 48, 40, 62, 53, 74, 65, 88, 72, 96, 78, 89];
  return (
    <div className="relative mx-auto w-full max-w-[590px]" aria-label="Mutabık uygulamasından örnek görünüm">
      <div className="absolute -inset-5 rounded-[36px] bg-[#c9d8ff]/45 blur-3xl" aria-hidden="true" />
      <div className="relative overflow-hidden rounded-[22px] border border-[#dbe4f5] bg-white shadow-[0_32px_75px_-28px_rgba(29,54,104,0.35)]">
        <div className="flex items-center gap-2 border-b border-slate-100 bg-white px-5 py-3">
          <span className="h-2.5 w-2.5 rounded-full bg-[#ffb5aa]" />
          <span className="h-2.5 w-2.5 rounded-full bg-[#ffd992]" />
          <span className="h-2.5 w-2.5 rounded-full bg-[#a9e6cc]" />
          <span className="mx-auto rounded-md bg-slate-100 px-6 py-1 text-[10px] font-medium text-slate-400">mutabık / genel bakış</span>
        </div>
        <div className="flex min-h-[365px]">
          <div className="hidden w-[116px] shrink-0 flex-col bg-[#14213d] p-3 sm:flex">
            <div className="mb-7 flex items-center gap-2 px-1 py-2">
              <span className="flex h-6 w-6 items-center justify-center rounded-md bg-[#4273f6] text-xs font-black text-white">M</span>
              <span className="text-[11px] font-bold text-white">mutabık</span>
            </div>
            {['Genel bakış', 'Ürünler', 'Stok & depo', 'Satışlar', 'Satın alma', 'Raporlar'].map((item, index) => (
              <div className={`mb-1 rounded-md px-2 py-2 text-[9px] ${index === 0 ? 'bg-white/12 font-semibold text-white' : 'text-slate-400'}`} key={item}>{item}</div>
            ))}
          </div>
          <div className="min-w-0 flex-1 bg-[#f8faff] p-4 sm:p-5">
            <div className="mb-5 flex items-start justify-between gap-3">
              <div><p className="text-[9px] font-semibold uppercase tracking-[0.18em] text-[#4772e9]">İşletme paneli</p><p className="mt-1 text-lg font-bold tracking-tight text-[#172541]">Genel bakış</p></div>
              <span className="rounded-md border border-slate-200 bg-white px-2 py-1.5 text-[9px] text-slate-500">Bu ay</span>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {[
                ['Satış siparişleri', '24', '+ 6 bu ay'],
                ['Aktif ürünler', '128', '3 depoda'],
                ['Düşük stok', '4', 'İnceleme gerekli'],
              ].map(([label, value, note]) => (
                <div className="min-w-0 rounded-xl border border-[#e7ecf5] bg-white p-2.5 sm:p-3" key={label}>
                  <p className="truncate text-[8px] text-slate-500 sm:text-[9px]">{label}</p>
                  <p className="mt-2 text-lg font-bold tracking-tight text-[#172541] sm:text-xl">{value}</p>
                  <p className="mt-1 truncate text-[8px] text-[#4772e9]">{note}</p>
                </div>
              ))}
            </div>
            <div className="mt-3 grid gap-3 sm:grid-cols-[1.35fr_1fr]">
              <div className="rounded-xl border border-[#e7ecf5] bg-white p-3">
                <div className="flex items-center justify-between gap-2"><span className="text-[10px] font-semibold text-[#172541]">Satış hareketi</span><span className="text-[8px] text-slate-400">Son 12 dönem</span></div>
                <div className="mt-5 flex h-[104px] items-end gap-1.5 border-b border-slate-100 pb-1">
                  {bars.map((height, index) => <span className={`min-w-0 flex-1 rounded-t-[3px] ${index === 9 ? 'bg-[#2459ea]' : 'bg-[#dce6ff]'}`} key={index} style={{ height: `${height}%` }} />)}
                </div>
                <div className="mt-2 flex justify-between text-[8px] text-slate-400"><span>Oca</span><span>Haz</span><span>Ara</span></div>
              </div>
              <div className="rounded-xl border border-[#e7ecf5] bg-white p-3">
                <p className="text-[10px] font-semibold text-[#172541]">Stok durumu</p>
                <p className="mt-1 text-[8px] text-slate-400">Örnek ürün · İstanbul deposu</p>
                <div className="mt-5 h-2 overflow-hidden rounded-full bg-slate-100"><div className="flex h-full w-[82%]"><span className="w-3/4 bg-[#2459ea]" /><span className="w-1/4 bg-[#8eb2ff]" /></div></div>
                <div className="mt-4 space-y-2 text-[9px] text-slate-600">
                  <p className="flex justify-between"><span>Eldeki</span><strong className="text-[#172541]">50</strong></p>
                  <p className="flex justify-between"><span>Ayrılan</span><strong className="text-[#172541]">10</strong></p>
                  <p className="flex justify-between border-t border-slate-100 pt-2"><span>Kullanılabilir</span><strong className="text-[#2459ea]">40</strong></p>
                </div>
              </div>
            </div>
            <p className="mt-2 text-right text-[9px] text-slate-400">Temsili arayüz ve veriler</p>
          </div>
        </div>
      </div>
      <div className="absolute -bottom-5 -left-3 hidden items-center gap-2 rounded-xl border border-[#dfe9fb] bg-white px-4 py-3 shadow-[0_14px_36px_-18px_rgba(29,54,104,0.4)] sm:flex">
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#e7f8ef] text-[#17965c]">✓</span>
        <span className="text-[11px] font-semibold text-[#243552]">Stok hareketleri kayıt altında</span>
      </div>
    </div>
  );
}

export default function HomePage() {
  return (
    <main className="min-h-screen bg-white text-[#14213d]">
      <header className="sticky top-0 z-30 border-b border-[#e8eef7] bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex h-[76px] max-w-7xl items-center justify-between gap-4 px-5 sm:px-8 lg:px-10">
          <Brand />
          <nav aria-label="Ana menü" className="hidden items-center gap-8 text-sm font-medium text-slate-600 md:flex">
            <a className="transition hover:text-[#2459ea]" href="#ozellikler">Özellikler</a>
            <a className="transition hover:text-[#2459ea]" href="#nasil-calisir">Nasıl çalışır?</a>
            <a className="transition hover:text-[#2459ea]" href="#iletisim">İletişim</a>
          </nav>
          <div className="flex items-center gap-2 sm:gap-3">
            <Link className="rounded-lg px-2 py-2.5 text-sm font-semibold text-[#2459ea] transition hover:bg-[#eff4ff] sm:px-4" href="/login">Giriş yap</Link>
            <Link className="rounded-lg bg-[#2459ea] px-3 py-2.5 text-sm font-semibold text-white shadow-[0_8px_18px_-8px_rgba(36,89,234,0.8)] transition hover:bg-[#1949cc] sm:px-4" href="/register">Kayıt ol</Link>
          </div>
        </div>
        <nav aria-label="Mobil menü" className="flex items-center justify-center gap-6 overflow-x-auto border-t border-[#edf1f8] px-5 py-3 text-xs font-semibold text-[#536784] md:hidden">
          <a className="whitespace-nowrap" href="#ozellikler">Özellikler</a>
          <a className="whitespace-nowrap" href="#nasil-calisir">Nasıl çalışır?</a>
          <a className="whitespace-nowrap" href="#iletisim">İletişim</a>
        </nav>
      </header>

      <section className="relative overflow-hidden bg-[#f7faff]" aria-labelledby="hero-title">
        <div className="pointer-events-none absolute -right-28 -top-44 h-[520px] w-[520px] rounded-full bg-[#e8efff] blur-3xl" aria-hidden="true" />
        <div className="pointer-events-none absolute -bottom-72 left-1/4 h-[450px] w-[450px] rounded-full bg-[#eaf6f2] blur-3xl" aria-hidden="true" />
        <div className="relative mx-auto grid max-w-7xl items-center gap-14 px-5 pb-24 pt-16 sm:px-8 lg:grid-cols-[0.9fr_1.1fr] lg:gap-10 lg:px-10 lg:pb-28 lg:pt-24">
          <div className="max-w-[560px]">
            <span className="inline-flex items-center gap-2 rounded-full border border-[#d8e5ff] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#2459ea] shadow-sm"><span className="h-1.5 w-1.5 rounded-full bg-[#2459ea]" /> İşletmeler için tek çalışma alanı</span>
            <h1 id="hero-title" className="mt-7 text-4xl font-bold leading-[1.11] tracking-[-0.055em] text-[#14213d] sm:text-5xl lg:text-[62px]">İşleriniz dağılmasın. <span className="text-[#2459ea]">Hepsi Mutabık&apos;ta.</span></h1>
            <p className="mt-6 max-w-[510px] text-base leading-8 text-[#586883] sm:text-lg">Satış, satın alma, stok ve depo süreçlerinizi ayrı tablolar arasında kaybolmadan yönetin. Ekibiniz aynı bilgiyle, aynı yerden çalışsın.</p>
            <div className="mt-9 flex flex-wrap items-center gap-3">
              <Link className="inline-flex items-center gap-3 rounded-xl bg-[#2459ea] px-6 py-3.5 text-sm font-semibold text-white shadow-[0_16px_25px_-14px_rgba(36,89,234,0.9)] transition hover:-translate-y-0.5 hover:bg-[#1949cc]" href="/register">Hesap oluştur <ArrowIcon /></Link>
              <a className="inline-flex items-center gap-2 rounded-xl border border-[#d5e0f1] bg-white px-6 py-3.5 text-sm font-semibold text-[#253a5e] transition hover:border-[#9db8ed] hover:bg-[#f8fbff]" href="#nasil-calisir">Nasıl çalışır?</a>
            </div>
            <div className="mt-9 flex flex-wrap gap-x-5 gap-y-2 text-xs font-medium text-[#62728c]"><span>✓ Çoklu depo</span><span>✓ Stok hareket geçmişi</span><span>✓ Rol bazlı erişim</span></div>
          </div>
          <ProductPreview />
        </div>
      </section>

      <section className="border-y border-[#e8eef7] bg-white" aria-label="Mutabık ile yönetilen süreçler">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-center gap-x-9 gap-y-3 px-5 py-6 text-center text-xs font-bold uppercase tracking-[0.14em] text-[#70809b] sm:px-8 lg:px-10">
          <span>Satış</span><span className="text-[#c8d6ec]">✦</span><span>Satın alma</span><span className="text-[#c8d6ec]">✦</span><span>Stok ve depo</span><span className="text-[#c8d6ec]">✦</span><span>Raporlar</span>
        </div>
      </section>

      <section className="mx-auto max-w-7xl scroll-mt-32 px-5 py-20 sm:scroll-mt-20 sm:px-8 lg:px-10 lg:py-28" id="ozellikler" aria-labelledby="features-title">
        <div className="max-w-2xl">
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#2459ea]">Birbirine bağlı süreçler</p>
          <h2 className="mt-4 text-3xl font-bold leading-tight tracking-[-0.04em] text-[#14213d] sm:text-4xl" id="features-title">İşletmenizde olup biteni tek yerden görün.</h2>
          <p className="mt-4 text-base leading-7 text-[#63728b]">Siparişleri, depoları ve stok hareketlerini ayrı ayrı takip etmeye çalışmak yerine aynı akışta yönetin.</p>
        </div>
        <div className="mt-10 grid gap-5 md:grid-cols-3">
          {features.map((feature) => (
            <article className="group flex min-h-[262px] flex-col rounded-2xl border border-[#e3eaf5] bg-white p-7 transition hover:-translate-y-1 hover:border-[#bdd0f5] hover:shadow-[0_20px_50px_-32px_rgba(22,53,111,0.35)]" key={feature.number}>
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#edf3ff] text-sm font-bold text-[#2459ea]">{feature.number}</span>
              <h3 className="mt-7 text-xl font-bold tracking-tight text-[#172541]">{feature.title}</h3>
              <p className="mt-3 text-sm leading-7 text-[#65748c]">{feature.description}</p>
              <p className="mt-auto pt-7 text-xs font-semibold text-[#2459ea]">{feature.detail}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="scroll-mt-32 bg-[#f7f9fd] sm:scroll-mt-20" id="nasil-calisir" aria-labelledby="workflow-title">
        <div className="mx-auto grid max-w-7xl gap-12 px-5 py-20 sm:px-8 lg:grid-cols-[0.9fr_1.1fr] lg:items-center lg:gap-24 lg:px-10 lg:py-28">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#2459ea]">Nasıl çalışır?</p>
            <h2 className="mt-4 text-3xl font-bold leading-tight tracking-[-0.04em] sm:text-4xl" id="workflow-title">Bir işlem biter, diğeri nereden başlayacağını bilir.</h2>
            <p className="mt-5 max-w-lg text-base leading-8 text-[#63728b]">Mutabık, iş akışlarını birbirine bağlar. Böylece siparişin hangi aşamada olduğunu ve stokta ne değiştiğini takip edebilirsiniz.</p>
            <Link className="mt-8 inline-flex items-center gap-2 text-sm font-bold text-[#2459ea] hover:text-[#1949cc]" href="/register">Mutabık&apos;ı kullanmaya başlayın <ArrowIcon /></Link>
          </div>
          <ol className="space-y-4">
            {[
              ['01', 'Ürün ve depolarınızı oluşturun', 'Ürünleri, depo konumlarını ve mevcut stok durumunu tanımlayın.'],
              ['02', 'Siparişleri yönetin', 'Satın alma ve satış siparişlerini onay, mal kabul ve sevkiyat adımlarıyla takip edin.'],
              ['03', 'Hareketleri ve raporları görün', 'Stok değişimlerinin geçmişini ve işletmenizin temel raporlarını inceleyin.'],
            ].map(([step, title, description]) => (
              <li className="flex gap-5 rounded-2xl border border-[#e5ebf5] bg-white p-5 shadow-[0_12px_35px_-30px_rgba(22,53,111,0.3)] sm:p-6" key={step}>
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#edf3ff] text-sm font-bold text-[#2459ea]">{step}</span>
                <div><h3 className="font-bold text-[#172541]">{title}</h3><p className="mt-2 text-sm leading-6 text-[#65748c]">{description}</p></div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-5 py-20 sm:px-8 lg:px-10 lg:py-28" aria-labelledby="trust-title">
        <div className="grid gap-8 overflow-hidden rounded-[28px] bg-[#14213d] px-7 py-10 text-white sm:px-10 lg:grid-cols-[1.15fr_0.85fr] lg:items-center lg:px-16 lg:py-16">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#91b3ff]">Birlikte çalışmaya uygun</p>
            <h2 className="mt-4 max-w-xl text-3xl font-bold leading-tight tracking-[-0.04em] sm:text-4xl" id="trust-title">Ekibiniz aynı yerde, herkes kendi yetkisiyle.</h2>
            <p className="mt-5 max-w-xl text-sm leading-7 text-[#bdc9df] sm:text-base">Şirketinize kullanıcı davet edin, rollerini yönetin. Şirket verileri ve kritik işlemler erişim kuralları ile korunur; yapılan değişiklikler izlenebilir.</p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1">
            {['Şirket bazlı veri erişimi', 'Rol ve izin yönetimi', 'Kritik işlemler için kayıt geçmişi'].map((item) => (
              <div className="flex items-center gap-3 rounded-xl border border-white/12 bg-white/7 px-4 py-3.5 text-sm font-medium text-white" key={item}>
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#3468e9] text-sm">✓</span>{item}
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="scroll-mt-32 bg-[#edf3ff] sm:scroll-mt-20" id="iletisim" aria-labelledby="contact-title">
        <div className="mx-auto flex max-w-7xl flex-col gap-8 px-5 py-16 sm:px-8 lg:flex-row lg:items-center lg:justify-between lg:px-10 lg:py-20">
          <div className="max-w-2xl">
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#2459ea]">İletişim</p>
            <h2 className="mt-3 text-3xl font-bold tracking-[-0.04em] text-[#14213d] sm:text-4xl" id="contact-title">Mutabık hakkında konuşalım.</h2>
            <p className="mt-4 text-base leading-7 text-[#60718c]">Sorularınızı ve geri bildirimlerinizi projenin GitHub sayfası üzerinden paylaşabilirsiniz.</p>
          </div>
          <a className="inline-flex shrink-0 items-center justify-center gap-3 self-start rounded-xl bg-[#2459ea] px-6 py-3.5 text-sm font-semibold text-white transition hover:bg-[#1949cc]" href="https://github.com/muratakdere/mutabik-erp/issues" rel="noopener noreferrer" target="_blank">GitHub üzerinden iletişim <ArrowIcon diagonal /></a>
        </div>
      </section>

      <footer className="bg-[#101c34] text-[#c4cee0]">
        <div className="mx-auto grid max-w-7xl gap-10 px-5 py-14 sm:px-8 md:grid-cols-[1.4fr_1fr_1fr] lg:px-10">
          <div><Brand light /><p className="mt-5 max-w-xs text-sm leading-7 text-[#a8b7d1]">Satış, satın alma, stok ve depo süreçleri için tek çalışma alanı.</p></div>
          <div><h3 className="text-sm font-semibold text-white">Keşfedin</h3><div className="mt-5 flex flex-col items-start gap-3 text-sm"><a className="hover:text-white" href="#ozellikler">Özellikler</a><a className="hover:text-white" href="#nasil-calisir">Nasıl çalışır?</a><a className="hover:text-white" href="#iletisim">İletişim</a></div></div>
          <div><h3 className="text-sm font-semibold text-white">Hesap</h3><div className="mt-5 flex flex-col items-start gap-3 text-sm"><Link className="hover:text-white" href="/login">Giriş yap</Link><Link className="hover:text-white" href="/register">Kayıt ol</Link></div></div>
        </div>
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 border-t border-white/10 px-5 py-5 text-xs text-[#8e9db9] sm:px-8 lg:px-10"><span>© Mutabık</span><span>İşletmeniz için daha düzenli bir çalışma alanı.</span></div>
      </footer>
    </main>
  );
}
