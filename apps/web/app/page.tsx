type FeatureCardProps = {
  title: string;
  description: string;
};

const features: FeatureCardProps[] = [
  {
    title: 'Satış Yönetimi',
    description: 'Siparişten sevkiyata kadar satış sürecini takip edin.',
  },
  {
    title: 'Stok ve Depo',
    description: 'On hand, reserved ve available stokları tek ekranda görün.',
  },
  {
    title: 'Raporlama',
    description: 'İşletmenizin satış, satın alma ve stok verilerini analiz edin.',
  },
];

function FeatureCard({ title, description }: FeatureCardProps) {
  return (
    <article className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <h2 className="text-lg font-semibold text-slate-900">{title}</h2>
      <p className="mt-2 text-sm leading-6 text-slate-600">{description}</p>
    </article>
  );
}

export default function HomePage() {
  return (
    <main className="min-h-screen bg-slate-50 text-slate-900">
      <section className="mx-auto flex min-h-screen w-full max-w-6xl flex-col justify-center px-6 py-16 lg:px-8">
        <div className="max-w-3xl">
          <p className="text-sm font-semibold uppercase tracking-[0.2em] text-blue-600">
            Mutabık
          </p>
          <h1 className="mt-4 text-4xl font-bold tracking-tight sm:text-6xl">
            İşletmenizin operasyonlarını tek yerden yönetin.
          </h1>
          <p className="mt-6 max-w-2xl text-lg leading-8 text-slate-600">
            Satış, satın alma, stok, depo, müşteri ve tedarikçi süreçleri için
            sade ve güvenilir bir business management platform.
          </p>
        </div>

        <div className="mt-12 grid gap-4 md:grid-cols-3">
          {features.map((feature) => (
            <FeatureCard
              key={feature.title}
              title={feature.title}
              description={feature.description}
            />
          ))}
        </div>
      </section>
    </main>
  );
}
