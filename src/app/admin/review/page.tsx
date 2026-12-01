import type { Metadata } from 'next';
import ConfirmPage from './ConfirmPage';

export const metadata: Metadata = {
  title: '口播稿审稿 · Fordexa',
  // 登录后的私人页面，不该被收录
  robots: { index: false, follow: false, nocache: true },
};

/**
 * 审稿页：客户录制前看口播稿。只做一件事 —— 对着中英对照通读，改某一句、留意见、试听、确认。
 * 住在 /admin 的外壳里（左边的菜单、切公司都由外壳管）。代写客户的菜单里没有口播库，审稿就是他们看稿的地方。
 */
export default function Page() {
  return <ConfirmPage />;
}
