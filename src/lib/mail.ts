/**
 * 发信:
 *   1. 客户提交灵感  → 发给 Fordexa(否则没人知道队列里来了新东西)
 *   2. Fordexa 下发稿子 → 发给客户
 *   3. 申请开通 / 开通了
 *   4. 工作台里有人反馈问题 → 发给 Fordexa,截图作附件
 *
 * 没配环境变量时整个发信静默跳过 —— 发信失败绝不能让「下发稿子」这件事失败。
 * 稿子已经进了客户的口播库,他打开 App 照样看得到,只是少一封提醒。
 */

const FROM = process.env.MAIL_FROM ?? '';
const ADMIN = process.env.MAIL_ADMIN ?? '';
const KEY = process.env.RESEND_API_KEY ?? '';

export const mailReady = Boolean(FROM && KEY);

export type Attachment = { filename: string; content: Buffer };
type Mail = { to: string; subject: string; html: string; replyTo?: string; attachments?: Attachment[] };

async function send({ to, subject, html, replyTo, attachments }: Mail): Promise<boolean> {
  if (!mailReady || !to) return false;
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      signal: AbortSignal.timeout(15_000), // 卡住的请求别把接口拖到超时
      headers: {
        Authorization: `Bearer ${KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: FROM,
        to: [to],
        subject,
        html,
        ...(replyTo ? { reply_to: replyTo } : {}),
        ...(attachments?.length
          ? { attachments: attachments.map((a) => ({ filename: a.filename, content: a.content.toString('base64') })) }
          : {}),
      }),
    });
    if (!res.ok) {
      console.error('mail failed', res.status, await res.text().catch(() => ''));
      return false;
    }
    return true;
  } catch (e) {
    console.error('mail error', e);
    return false;
  }
}

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** 纯文本邮件外壳。不用图片、不用外链 CSS —— 律师的 Outlook 能原样渲染。 */
const shell = (body: string) => `
<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Helvetica Neue',Arial,'PingFang SC','Microsoft YaHei',sans-serif;
            max-width:560px;margin:0 auto;padding:28px 24px;color:#121815;line-height:1.7;font-size:15px">
${body}
<p style="margin-top:32px;padding-top:20px;border-top:1px solid #e8ecea;font-size:13px;color:#55605a">
  Fordexa 口播助手 · <a href="https://app.fordexa.com" style="color:#0f7b45;text-decoration:none">app.fordexa.com</a>
</p>
</div>`;

/** 稿子写好了,通知客户。带上标题和开头几句 —— 他在地铁上扫一眼就知道该不该现在录。 */
export function mailScriptReady(opts: {
  to: string;
  title: string;
  body: string;
}): Promise<boolean> {
  const excerpt = opts.body.replace(/\s+/g, ' ').trim().slice(0, 120);
  return send({
    to: opts.to,
    subject: `你的新口播稿到了：${opts.title}`,
    html: shell(`
<p style="margin:0 0 6px;font-size:13px;color:#0f7b45;font-weight:700">新口播稿</p>
<h1 style="margin:0 0 14px;font-size:22px;line-height:1.35">${esc(opts.title)}</h1>
<p style="margin:0 0 20px;color:#55605a">${esc(excerpt)}${opts.body.length > 120 ? '……' : ''}</p>
<p style="margin:0 0 6px">打开「Fordexa 口播助手」，它就在<strong>口播库</strong>的最上面。</p>
<p style="margin:0;color:#55605a">举起手机照着念一遍，录完发回给我们，剪辑和发布我们来。</p>`),
  });
}

/** '2026-12-05' → '12月5日（周六）'。日期是墨尔本的日历日，按 UTC 拆，不受服务器时区影响 */
function dayText(day: string): string {
  const d = new Date(`${day}T00:00:00Z`);
  return `${d.getUTCMonth() + 1}月${d.getUTCDate()}日（周${'日一二三四五六'[d.getUTCDay()]}）`;
}

/** 日历上「通知客户」：一封信列出这次要录的几条，按录制截止日排好 */
export function mailRecordList(opts: {
  to: string;
  company: string;
  items: { title: string; recordBy: string | null; isNew: boolean }[];
}): Promise<boolean> {
  const n = opts.items.length;
  const first = opts.items.find((x) => x.recordBy)?.recordBy;
  const rows = opts.items
    .map(
      (x) => `
<tr>
  <td style="padding:10px 0;border-bottom:1px solid #e8ecea;vertical-align:top">
    ${esc(x.title)}${x.isNew ? '' : ' <span style="font-size:12px;color:#b45309">（改过，以新稿为准）</span>'}
  </td>
  <td style="padding:10px 0 10px 12px;border-bottom:1px solid #e8ecea;vertical-align:top;white-space:nowrap;color:#55605a;font-size:14px">
    ${x.recordBy ? `${dayText(x.recordBy)}前` : '时间不限'}
  </td>
</tr>`,
    )
    .join('');
  return send({
    to: opts.to,
    replyTo: ADMIN || undefined, // 客户直接回信，落到管理员邮箱
    subject: first ?`有 ${n} 条口播要录，最早 ${dayText(first)}前` : `有 ${n} 条口播要录`,
    html: shell(`
<p style="margin:0 0 6px;font-size:13px;color:#0f7b45;font-weight:700">${esc(opts.company)} · 要录的口播</p>
<h1 style="margin:0 0 16px;font-size:22px;line-height:1.35">这次有 ${n} 条稿子写好了</h1>
<table style="width:100%;border-collapse:collapse;margin:0 0 20px;font-size:15px">
  <tr>
    <th style="text-align:left;padding:0 0 6px;font-size:13px;color:#55605a;font-weight:600">稿子</th>
    <th style="text-align:left;padding:0 0 6px 12px;font-size:13px;color:#55605a;font-weight:600">录完时间</th>
  </tr>${rows}
</table>
<p style="margin:0 0 6px">打开「Fordexa 口播助手」，它们都在<strong>口播库</strong>里。</p>
<p style="margin:0;color:#55605a">举起手机照着念一遍，录完发回给我们，剪辑和发布我们来。有问题直接回这封信。</p>`),
  });
}

/** 有人申请成为企业用户。reply_to 设成他的邮箱,你直接回信就能聊。 */
export function mailAccessRequested(opts: {
  from: string;
  company: string;
  industry?: string | null;
  contact?: string | null;
  note?: string | null;
}): Promise<boolean> {
  if (!ADMIN) return Promise.resolve(false);
  return send({
    to: ADMIN,
    replyTo: opts.from || undefined,
    subject: `申请开通：${opts.company}`,
    html: shell(`
<p style="margin:0 0 6px;font-size:13px;color:#0f7b45;font-weight:700">申请成为企业用户</p>
<h1 style="margin:0 0 6px;font-size:20px;line-height:1.4">${esc(opts.company)}</h1>
<p style="margin:0 0 18px;font-size:13px;color:#55605a">
  ${opts.industry ? `${esc(opts.industry)} · ` : ''}${esc(opts.contact || '')}${opts.contact ? ' · ' : ''}${esc(opts.from || '未知账号')}
</p>
${
  opts.note
    ? `<p style="margin:0 0 18px;padding-left:14px;border-left:3px solid #e8ecea;color:#55605a">
         ${esc(opts.note)}
       </p>`
    : ''
}
<p style="margin:0">
  <a href="https://app.fordexa.com/admin/manage?view=applies"
     style="display:inline-block;background:#0f7b45;color:#fff;text-decoration:none;
            padding:12px 22px;border-radius:10px;font-weight:600">去后台处理</a>
</p>`),
  });
}

/** 申请通过了,通知申请人。 */
export function mailAccessApproved(opts: { to: string; company: string }): Promise<boolean> {
  return send({
    to: opts.to,
    subject: '你的 Fordexa 口播助手已开通',
    html: shell(`
<p style="margin:0 0 6px;font-size:13px;color:#0f7b45;font-weight:700">已开通</p>
<h1 style="margin:0 0 14px;font-size:22px;line-height:1.35">${esc(opts.company)}</h1>
<p style="margin:0 0 8px">打开「Fordexa 口播助手」重新进一次，你会看到：</p>
<ul style="margin:0 0 20px;padding-left:20px;color:#55605a">
  <li>按你行业整理好的口播选题，写好的拿了就能录</li>
  <li>想讲什么可以直接提交给我们，我们调研、写成稿子送回来</li>
  <li>语音跟随滚动 —— 它听着你说，按你的语速滚</li>
</ul>
<p style="margin:0;color:#55605a">同事用同一家公司的邮箱注册，告诉我们一声就一起开通，不用一人一个账号。</p>`),
  });
}

/** 客户提交了灵感,通知 Fordexa。reply_to 设成客户邮箱,直接回信就能问他。 */
export function mailIdeaSubmitted(opts: {
  from: string;
  body: string;
  note?: string | null;
  fromBank: boolean;
}): Promise<boolean> {
  if (!ADMIN) return Promise.resolve(false);
  return send({
    to: ADMIN,
    replyTo: opts.from || undefined,
    subject: `新提交：${opts.body.replace(/\s+/g, ' ').trim().slice(0, 40)}`,
    html: shell(`
<p style="margin:0 0 6px;font-size:13px;color:#0f7b45;font-weight:700">
  ${opts.fromBank ? '选题库' : '客户自己记的'}
</p>
<h1 style="margin:0 0 6px;font-size:20px;line-height:1.4">${esc(opts.body)}</h1>
<p style="margin:0 0 18px;font-size:13px;color:#55605a">来自 ${esc(opts.from || '未知账号')}</p>
${
  opts.note
    ? `<p style="margin:0 0 18px;padding-left:14px;border-left:3px solid #e8ecea;color:#55605a">
         ${esc(opts.note)}
       </p>`
    : ''
}
<p style="margin:0">
  <a href="https://app.fordexa.com/admin/manage?view=queue"
     style="display:inline-block;background:#0f7b45;color:#fff;text-decoration:none;
            padding:12px 22px;border-radius:10px;font-weight:600">去后台写稿</a>
</p>`),
  });
}

/** 工作台里有人反馈问题。reply_to 设成他的邮箱,直接回信就能问细节 */
export function mailBugReport(opts: {
  reporterName: string;
  reporterEmail: string;
  orgName: string | null;
  pageUrl: string | null;
  message: string;
  attachments: Attachment[];
}): Promise<boolean> {
  if (!ADMIN) return Promise.resolve(false);
  const n = opts.attachments.length;
  return send({
    to: ADMIN,
    replyTo: opts.reporterEmail || undefined,
    subject: `【反馈】${opts.reporterName}${opts.orgName ? ` · ${opts.orgName}` : ''}${n ? `（附 ${n} 张截图）` : ''}`,
    attachments: opts.attachments,
    html: shell(`
<p style="margin:0 0 6px;font-size:13px;color:#0f7b45;font-weight:700">工作台反馈</p>
<p style="margin:0 0 14px;font-size:13px;color:#55605a">
  ${esc(opts.reporterName)}${opts.orgName ? ` · ${esc(opts.orgName)}` : ''} · ${esc(opts.reporterEmail || '未知账号')}
  ${opts.pageUrl ? `<br>页面：<code>${esc(opts.pageUrl)}</code>` : ''}
  ${n ? `<br>截图 ${n} 张，见附件` : ''}
</p>
<div style="margin:0 0 20px;padding:14px;border:1px solid #e8ecea;border-radius:10px;white-space:pre-wrap">${esc(opts.message)}</div>
<p style="margin:0">
  <a href="https://app.fordexa.com/admin/manage?view=feedback"
     style="display:inline-block;background:#0f7b45;color:#fff;text-decoration:none;
            padding:12px 22px;border-radius:10px;font-weight:600">去后台处理</a>
</p>`),
  });
}

/** 客户改了自己公司的写稿提示词：告诉 Fordexa 谁改的、改了哪几行（删的划掉，加的标绿） */
export function mailPromptChanged(opts: {
  company: string;
  by: string;
  note: string | null;
  lines: { kind: 'same' | 'add' | 'del'; text: string }[];
}): Promise<boolean> {
  if (!ADMIN) return Promise.resolve(false);
  const changed = opts.lines.filter((l) => l.kind !== 'same');
  const rows = changed
    .slice(0, 60)
    .map((l) =>
      l.kind === 'add'
        ? `<div style="margin:0 0 4px;padding:6px 10px;background:#e7f5ec;border-radius:6px;white-space:pre-wrap">＋ ${esc(l.text)}</div>`
        : `<div style="margin:0 0 4px;padding:6px 10px;background:#fbeaea;border-radius:6px;white-space:pre-wrap;text-decoration:line-through;color:#8a4a4a">－ ${esc(l.text)}</div>`,
    )
    .join('');
  return send({
    to: ADMIN,
    subject: `【提示词改了】${opts.company} · ${opts.by}`,
    html: shell(`
<p style="margin:0 0 6px;font-size:13px;color:#0f7b45;font-weight:700">写稿提示词有新的一版</p>
<h1 style="margin:0 0 6px;font-size:20px;line-height:1.4">${esc(opts.company)}</h1>
<p style="margin:0 0 14px;font-size:13px;color:#55605a">${esc(opts.by)} 改的，已经生效。改了 ${changed.length} 行${changed.length > 60 ? '（下面只列前 60 行）' : ''}。</p>
${opts.note ? `<p style="margin:0 0 14px;padding-left:14px;border-left:3px solid #e8ecea;color:#55605a">${esc(opts.note)}</p>` : ''}
<div style="margin:0 0 20px;font-size:14px;line-height:1.6">${rows || '<span style="color:#55605a">内容没有变，只是重新存了一次。</span>'}</div>
<p style="margin:0">
  <a href="https://app.fordexa.com/admin/me"
     style="display:inline-block;background:#0f7b45;color:#fff;text-decoration:none;
            padding:12px 22px;border-radius:10px;font-weight:600">去看这一版</a>
</p>
<p style="margin:14px 0 0;font-size:13px;color:#55605a">要退回去：在后台切到这家公司，「我的」→ 写稿提示词 → 历史版本里挑一版，保存。</p>`),
  });
}

/** 客户在审稿页对一个话题或一篇文章表了态，或留了意见 */
export function mailReviewItem(opts: { company: string; by: string; kind: string; title: string; what: string; note: string | null }): Promise<boolean> {
  if (!ADMIN) return Promise.resolve(false);
  return send({
    to: ADMIN,
    subject: `【${opts.kind}】${opts.company} ${opts.what} · ${opts.title}`.slice(0, 140),
    html: shell(`
<p style="margin:0 0 6px;font-size:13px;color:#0f7b45;font-weight:700">${esc(opts.company)} · ${esc(opts.kind)}审核</p>
<h1 style="margin:0 0 6px;font-size:20px;line-height:1.4">${esc(opts.title)}</h1>
<p style="margin:0 0 14px;font-size:14px;color:#55605a">${esc(opts.by)} ${esc(opts.what)}。</p>
${opts.note ? `<div style="margin:0 0 20px;padding:14px;border:1px solid #e8ecea;border-radius:10px;white-space:pre-wrap">${esc(opts.note)}</div>` : ''}
<p style="margin:0">
  <a href="https://app.fordexa.com/admin/review"
     style="display:inline-block;background:#0f7b45;color:#fff;text-decoration:none;
            padding:12px 22px;border-radius:10px;font-weight:600">去审稿页看</a>
</p>`),
  });
}
