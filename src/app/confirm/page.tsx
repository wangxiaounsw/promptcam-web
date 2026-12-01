import type { Metadata } from 'next';
import ConfirmPage from './ConfirmPage';

export const metadata: Metadata = {
  title: '口播稿审稿 · Fordexa',
  // 登录后的私人页面，不该被收录
  robots: { index: false, follow: false, nocache: true },
};

/**
 * 审稿页：客户录制前看口播稿。只做一件事 —— 对着中英对照通读，改某一句、留意见、试听、确认。
 * 不套口播工作台的五个标签（日历、口播库、灵感库…），也不套网站的页头页脚。
 */
export default function Page() {
  return <ConfirmPage />;
}
