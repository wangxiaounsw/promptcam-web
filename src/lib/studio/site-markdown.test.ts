import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseInline, toBlocks } from './site-markdown.ts';

test('和网站一样分块：小标题、段落、列表、表格、分隔线', () => {
  const md = '## Head\n\nOne line\nsame para.\n\n- a\n- b\n\n| A | B |\n|---|---|\n| 1 | 2 |\n\n---\n\n### Small';
  assert.deepEqual(toBlocks(md).map((b) => b.type), ['h2', 'p', 'ul', 'table', 'hr', 'h3']);
});

test('角标、粗体和只认 https 的链接', () => {
  assert.deepEqual(parseInline('x[^2]'), [{ t: 'text', v: 'x' }, { t: 'footnote', n: 2 }]);
  assert.equal(parseInline('**b**')[0].t, 'strong');
  assert.deepEqual(parseInline('[a](http://x.com)'), [{ t: 'text', v: '[a](http://x.com)' }]);
});
