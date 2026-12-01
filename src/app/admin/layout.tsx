import type { Metadata } from 'next';
import StudioShell from './StudioShell';

export const metadata: Metadata = {
  title: 'Fordexa',
  // 登录后的私人页面,不该被收录
  robots: { index: false, follow: false, nocache: true },
};

/**
 * /admin：登录后的一切都在这下面（2026-12-01 把原来的 /studio 口播工作台、/confirm 审稿页、/admin 后台并到一处）。
 * 审稿、日历、主页预览、口播库、灵感库、我的；管理员多一项「管理」（/admin/manage，原来的后台）。
 * 浅色,照 App 的设计规范(prompter/docs/redesign)。不套网站的页头页脚。旧地址在 next.config.ts 里跳转过来。
 */
export default function StudioLayout({ children }: { children: React.ReactNode }) {
  return <StudioShell>{children}</StudioShell>;
}
