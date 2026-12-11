const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const panelSource = fs.readFileSync(path.join(__dirname, '../sidepanel.js'), 'utf8');

function extractFn(name) {
  const match = panelSource.match(new RegExp(`function ${name}\\([\\s\\S]*?\\n\\}`));
  if (!match) throw new Error(`Function not found: ${name}`);
  return match[0];
}

const context = { URL };
vm.runInNewContext(
  [
    extractFn('estimateTokenCount'),
    extractFn('resolveSafeHttpUrl'),
    extractFn('serializeNodeToMarkdown')
  ].join('\n'),
  context
);

function el(tag, attrs = {}, childNodes = []) {
  return {
    nodeType: 1,
    localName: tag,
    childNodes,
    getAttribute: (name) => (Object.hasOwn(attrs, name) ? attrs[name] : null),
    get textContent() {
      return childNodes.map(c => (c.nodeType === 3 ? c.data : c.textContent)).join('');
    }
  };
}

function txt(data) {
  return { nodeType: 3, data };
}

test('serializeNodeToMarkdown converts headings, emphasis, links, code blocks, lists, quotes, and tables', () => {
  const root = el('body', {}, [
    el('script', {}, [txt('alert(1)')]),
    el('h1', {}, [txt('Main Title')]),
    el('p', {}, [
      txt('Hello '),
      el('strong', {}, [txt('bold')]),
      txt(' and '),
      el('em', {}, [txt('italic')]),
      txt(' with '),
      el('code', {}, [txt('inline()')]),
      txt('.')
    ]),
    el('p', {}, [
      el('a', { href: '/docs/guide' }, [txt('Guide')]),
      txt(' '),
      el('a', { href: 'javascript:alert(1)' }, [txt('Unsafe')])
    ]),
    el('pre', {}, [
      el('code', { class: 'language-js' }, [txt('const x = 1;\nconsole.log(x);')])
    ]),
    el('ul', {}, [
      el('li', {}, [txt('First'), el('ul', {}, [el('li', {}, [txt('Nested')])])]),
      el('li', {}, [txt('Second')])
    ]),
    el('blockquote', {}, [el('p', {}, [txt('Quoted line')])]),
    el('table', {}, [
      el('thead', {}, [el('tr', {}, [el('th', {}, [txt('Col A')]), el('th', {}, [txt('Col B')])])]),
      el('tbody', {}, [el('tr', {}, [el('td', {}, [txt('1')]), el('td', {}, [txt('2')])])])
    ])
  ]);

  const md = context.serializeNodeToMarkdown(root, 'https://example.com/blog/post');
  assert.equal(md.includes('alert(1)'), false);
  assert.ok(md.includes('# Main Title'));
  assert.ok(md.includes('Hello **bold** and *italic* with `inline()`.'));
  assert.ok(md.includes('[Guide](https://example.com/docs/guide) Unsafe'));
  assert.ok(md.includes('```js\nconst x = 1;\nconsole.log(x);\n```'));
  assert.ok(md.includes('- First\n  - Nested\n- Second'));
  assert.ok(md.includes('> Quoted line'));
  assert.ok(md.includes('| Col A | Col B |\n| --- | --- |\n| 1 | 2 |'));
});

test('estimateTokenCount handles empty, ASCII, and Japanese text', () => {
  assert.equal(context.estimateTokenCount(''), 0);
  assert.equal(context.estimateTokenCount('abcd'), 1);
  assert.equal(context.estimateTokenCount('あいうえお'), 4);
});
