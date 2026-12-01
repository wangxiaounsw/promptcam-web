import Link from 'next/link';

/**
 * 管理员在三块地方之间跳的一排链接：后台（客户、选题库、公司…）、口播工作台（日历、口播库…）、审稿页。
 * 只给管理员看；三处用同一个，免得各页各放各的入口。current 是现在所在的那一块。
 */
const PLACES = [
  { id: 'admin', href: '/admin', label: '后台' },
  { id: 'studio', href: '/studio/calendar', label: '口播工作台' },
  { id: 'confirm', href: '/confirm', label: '审稿页' },
] as const;

export type AdminPlace = (typeof PLACES)[number]['id'];

export default function AdminNav({ current }: { current: AdminPlace }) {
  return (
    <nav aria-label="管理员导航" className="flex items-center gap-1">
      {PLACES.map((p) => (
        <Link
          key={p.id}
          href={p.href}
          aria-current={p.id === current ? 'page' : undefined}
          className={`flex h-9 items-center rounded-lg px-3 text-[14px] ${
            p.id === current ? 'bg-[var(--accent-tint)] font-bold text-[var(--accent)]' : 'text-[var(--muted)] hover:text-[var(--ink)]'
          }`}
        >
          {p.label}
        </Link>
      ))}
    </nav>
  );
}
