/**
 * 审稿页文章卡片上的两张封面：横版上 bizzyfinance.com.au（文章列表、文章顶部、分享链接的预览图），
 * 竖版发社交媒体。图在 Fordexa 的公开图片桶里，点开看原图。两张都没有就不显示。
 */
type Props = { title: string; covers: { wide: string | null; tall: string | null } };

function Shot({ src, alt, caption, className }: { src: string; alt: string; caption: string; className: string }) {
  return (
    <figure className={`flex flex-col gap-1.5 ${className}`}>
      <a href={src} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-xl border border-[var(--line)]">
        {/* eslint-disable-next-line @next/next/no-img-element -- public storage file, shown as is */}
        <img src={src} alt={alt} loading="lazy" className="block w-full" />
      </a>
      <figcaption className="text-[13px] text-[var(--muted)]">{caption}</figcaption>
    </figure>
  );
}

export default function Covers({ title, covers }: Props) {
  if (!covers.wide && !covers.tall) return null;
  return (
    <section aria-label={`「${title}」的封面`} className="flex flex-wrap items-start gap-3">
      {covers.wide && <Shot src={covers.wide} alt={`「${title}」横版封面`} caption="横版：上网站和分享链接时用" className="w-full max-w-[520px]" />}
      {covers.tall && <Shot src={covers.tall} alt={`「${title}」竖版封面`} caption="竖版：发社交媒体用" className="w-[160px] md:w-[200px]" />}
    </section>
  );
}
