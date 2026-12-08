import { Fragment, type ReactNode } from 'react';
import { toBlocks, type Inline } from '@/lib/studio/site-markdown';
import { sitePreview } from '@/lib/studio/web-articles';
import { MARK_RE, stripMarks, type Claim } from '@/lib/studio/l-claims';
import { ClaimMark } from './ClaimsBox';

/**
 * 审稿页里文章「网站上的样子」：照 Bizzy 网站的文章页排（bizzy-website 的 ArticleView + RemoteArticleBody），
 * 深色页头、横版封面、发布日期、正文、Sources。颜色和字号抄网站的；改网站的文章页时这里一起改。
 * 正文转换和公开接口给网站的是同一个函数，所以角标编号、去掉的署名都和网站一致。
 * 要 Tony 确认的句子（[L]）用红底标出来（ClaimMark），网站上没有这个。
 */

const C = { brand: '#fcd246', charcoal: '#3c3c3c', ink: '#18181b', muted: '#52525b', line: '#e4e4e7' };

function inline(parts: Inline[], ids: Set<number>): ReactNode {
  return parts.map((p, i) => {
    switch (p.t) {
      case 'text':
        return <Fragment key={i}>{stripMarks(p.v)}</Fragment>;
      case 'strong':
        return <strong key={i} className="font-semibold" style={{ color: C.ink }}>{inline(p.children, ids)}</strong>;
      case 'em':
        return <em key={i}>{inline(p.children, ids)}</em>;
      case 'footnote':
        return ids.has(p.n) ? (
          <sup key={i} className="ml-0.5 text-xs">
            <a href={`#site-source-${p.n}`} className="font-semibold underline underline-offset-2" style={{ color: C.ink }} aria-label={`Source ${p.n}`}>[{p.n}]</a>
          </sup>
        ) : null;
      case 'link':
        return (
          <a key={i} href={p.href} target="_blank" rel="noopener noreferrer" className="font-semibold underline underline-offset-4" style={{ color: C.ink }}>
            {inline(p.children, ids)}
          </a>
        );
    }
  });
}

/** 一段里有要确认的句子：记号前照常，记号后到这段结束包进 ClaimMark */
function withClaims(parts: Inline[], ids: Set<number>, claims: Claim[]): ReactNode {
  const at = parts.findIndex((p) => p.t === 'text' && MARK_RE.test(p.v));
  if (at < 0) return inline(parts, ids);
  const node = parts[at] as { t: 'text'; v: string };
  const m = MARK_RE.exec(node.v)!;
  const n = Number(m[1]);
  return (
    <>
      {inline(parts.slice(0, at), ids)}
      {node.v.slice(0, m.index)}
      <ClaimMark n={n} claim={claims.find((c) => c.n === n)}>
        {stripMarks(node.v.slice(m.index + m[0].length))}
        {inline(parts.slice(at + 1), ids)}
      </ClaimMark>
    </>
  );
}

const longDate = (iso: string) =>
  new Date(iso).toLocaleDateString('en-AU', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Australia/Sydney' });
const shortUrl = (url: string) => url.replace(/^https:\/\//, '').replace(/\/$/, '');

type Props = { title: string; body: string; sources: unknown; webOn: string | null; covers: { wide: string | null; tall: string | null } | null; claims?: Claim[] };

export default function SitePreview({ title, body, sources, webOn, covers, claims = [] }: Props) {
  const a = sitePreview({ title, body, sources, webOn, cover: covers?.wide ?? null });
  const ids = new Set(a.sources.map((s) => s.n));
  const show = (parts: Inline[]) => withClaims(parts, ids, claims);
  const text = 'text-lg leading-relaxed';
  const muted = { color: C.muted };
  const at = a.publishedAt && Number.isFinite(Date.parse(a.publishedAt)) ? a.publishedAt : null;

  return (
    <div lang="en" className="overflow-hidden rounded-2xl border bg-white" style={{ borderColor: C.line }}>
      <section className="px-6 pb-12 pt-10 text-white md:px-10" style={{ background: C.charcoal }}>
        <p className="flex items-center gap-3 text-xs font-semibold uppercase tracking-[0.12em] sm:text-sm" style={{ color: C.brand }}>
          <span aria-hidden="true" className="h-0.5 w-8" style={{ background: C.brand }} />
          Guide
        </p>
        <h2 className="mt-5 max-w-3xl text-[32px] font-semibold leading-[1.1] tracking-[-0.02em] md:text-[44px]">{a.title}</h2>
        {a.description && <p className="mt-5 max-w-2xl text-lg leading-relaxed text-white/80">{a.description}</p>}
      </section>
      <article className="max-w-3xl space-y-10 px-6 py-12 md:px-10">
        {a.cover && (
          // eslint-disable-next-line @next/next/no-img-element -- public storage file, same as the site shows
          <img src={a.cover} alt="" width={1200} height={630} className="aspect-[1200/630] w-full rounded-2xl border object-cover" style={{ borderColor: C.line }} />
        )}
        <p className="text-sm" style={muted}>
          Published {at ? <time dateTime={at}>{longDate(at)}</time> : <span>（还没排日子，上线那天显示日期）</span>}
        </p>
        <div className="space-y-5">
          {toBlocks(a.body).map((b, i) => {
            switch (b.type) {
              case 'h2':
                return <h3 key={i} className="pt-5 text-2xl font-semibold" style={{ color: C.ink }}>{show(b.inline)}</h3>;
              case 'h3':
                return <h4 key={i} className="pt-2 text-xl font-semibold" style={{ color: C.ink }}>{show(b.inline)}</h4>;
              case 'p':
                return <p key={i} className={text} style={muted}>{show(b.inline)}</p>;
              case 'ul':
              case 'ol': {
                const List = b.type;
                return (
                  <List key={i} className={`${text} space-y-2 pl-5 ${b.type === 'ul' ? 'list-disc' : 'list-decimal'} marker:text-[#fcd246]`} style={muted}>
                    {b.items.map((item, j) => <li key={j}>{show(item)}</li>)}
                  </List>
                );
              }
              case 'table':
                return (
                  <div key={i} className="overflow-x-auto">
                    <table className="w-full border-collapse text-left text-base" style={muted}>
                      <thead>
                        <tr>{b.head.map((c, j) => <th key={j} className="border-b-2 px-3 py-2 font-semibold" style={{ borderColor: C.line, color: C.ink }}>{show(c)}</th>)}</tr>
                      </thead>
                      <tbody>
                        {b.rows.map((r, j) => (
                          <tr key={j}>{r.map((c, k) => <td key={k} className="border-b px-3 py-2 align-top" style={{ borderColor: C.line }}>{show(c)}</td>)}</tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                );
              case 'hr':
                return <hr key={i} style={{ borderColor: C.line }} />;
            }
          })}
        </div>
        {a.sources.length > 0 && (
          <section className="border-t pt-8" style={{ borderColor: C.line }}>
            <h3 className="text-xl font-semibold" style={{ color: C.ink }}>Sources</h3>
            <ol className="mt-4 list-decimal space-y-2 pl-5 text-base" style={muted}>
              {a.sources.map((s) => (
                <li key={s.n} id={`site-source-${s.n}`} className="scroll-mt-24 break-words">
                  <a href={s.url} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">{shortUrl(s.url)}</a>
                </li>
              ))}
            </ol>
          </section>
        )}
        {covers?.tall && (
          <figure lang="zh" className="flex items-end gap-4 rounded-xl p-4" style={{ background: '#f8f7f4' }}>
            <a href={covers.tall} target="_blank" rel="noreferrer" className="block w-[120px] shrink-0 overflow-hidden rounded-lg border" style={{ borderColor: C.line }}>
              {/* eslint-disable-next-line @next/next/no-img-element -- public storage file */}
              <img src={covers.tall} alt={`「${title}」竖版封面`} loading="lazy" className="block w-full" />
            </a>
            <figcaption className="text-[13px] leading-[1.6]" style={muted}>竖版封面：网站上不出现，发社交媒体时用。点开看原图。</figcaption>
          </figure>
        )}
      </article>
    </div>
  );
}
