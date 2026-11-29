import Link from 'next/link';

type BrandIconProps = { className?: string };
type BrandWordmarkProps = { className?: string; light?: boolean };

export function BrandIcon({ className = 'h-10 w-10' }: BrandIconProps) {
  return (
    <svg aria-hidden="true" className={className} fill="none" viewBox="0 0 64 64">
      <rect fill="#2563EB" height="64" rx="14" width="64" />
      <path d="M16 46V19L32 35L48 19V46" stroke="white" strokeLinecap="round" strokeLinejoin="round" strokeWidth="6" />
    </svg>
  );
}

export function BrandWordmark({ className = '', light = false }: BrandWordmarkProps) {
  return <span className={`mutabik-wordmark ${light ? 'text-white' : 'text-[#0F172A]'} ${className}`}>mutabık</span>;
}

export function BrandLink({ light = false }: { light?: boolean }) {
  return (
    <Link aria-label="Mutabık ana sayfa" className="inline-flex items-center gap-3" href="/">
      <BrandIcon />
      <BrandWordmark className="text-xl" light={light} />
    </Link>
  );
}
