type OrderWorkflowProps = {
  title: string;
  steps: readonly string[];
  activeStep: number;
  cancelled: boolean;
};

export function OrderWorkflow({ title, steps, activeStep, cancelled }: OrderWorkflowProps) {
  const complete = activeStep >= steps.length;

  return (
    <section aria-label={title} className="mt-4 rounded-2xl border border-slate-200 bg-white px-5 py-4 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-slate-900">{title}</h2>
        <p aria-live="polite" className="text-xs font-medium text-slate-500">
          {cancelled ? 'İptal edildi' : complete ? 'Süreç tamamlandı' : `Sıradaki: ${steps[activeStep]}`}
        </p>
      </div>
      {cancelled ? (
        <p className="mt-2 text-sm text-slate-600">Bu sipariş için yeni işlem yapılamaz.</p>
      ) : (
        <ol className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-2">
          {steps.map((step, index) => {
            const done = index < activeStep;
            const current = index === activeStep;
            return (
              <li aria-current={current ? 'step' : undefined} className="flex items-center gap-2" key={step}>
                <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${
                  done ? 'bg-blue-50 text-blue-700' : current ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-500'
                }`}>
                  {done ? '✓' : index + 1}
                </span>
                <span className={`text-sm ${current ? 'font-semibold text-slate-900' : 'text-slate-600'}`}>
                  {step}
                  <span className="sr-only">{done ? ', tamamlandı' : current ? ', sıradaki adım' : ', bekliyor'}</span>
                </span>
                {index < steps.length - 1 ? <span aria-hidden="true" className="mx-1 h-px w-4 bg-slate-200" /> : null}
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
