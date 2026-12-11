const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../content-youtube.js'), 'utf8');
const STYLE_ID = 'yt-ext-related-two-col-style';

function createYoutubeHarness({ initialEnabled = false, hasTwoColumnsAttr = true, innerWidth = 1440 } = {}) {
  const docListeners = new Map();
  const storageListeners = [];
  const dispatchedEvents = [];
  const headChildren = [];
  const timers = [];
  let nextTimerId = 1;
  let storedEnabled = initialEnabled;

  class MockEvent {
    constructor(type) {
      this.type = type;
    }
  }

  class MockMutationObserver {
    constructor(cb) {
      this.cb = cb;
      this.observed = [];
      this.disconnected = false;
    }
    observe(target, options) {
      this.disconnected = false;
      this.observed.push({ target, options });
    }
    disconnect() {
      this.disconnected = true;
    }
  }

  const flexyAttrs = new Set(hasTwoColumnsAttr ? ['is-two-columns_'] : []);
  const flexyEl = {
    tagName: 'YTD-WATCH-FLEXY',
    hasAttribute(name) {
      return flexyAttrs.has(name);
    },
    setAttribute(name) {
      flexyAttrs.add(name);
    },
    removeAttribute(name) {
      flexyAttrs.delete(name);
    }
  };

  function makeElement(tagName) {
    const el = {
      tagName: tagName.toUpperCase(),
      id: '',
      textContent: '',
      parentNode: null,
      remove() {
        if (this.parentNode) {
          const idx = this.parentNode.children.indexOf(this);
          if (idx !== -1) this.parentNode.children.splice(idx, 1);
          this.parentNode = null;
        }
      }
    };
    return el;
  }

  const headEl = {
    tagName: 'HEAD',
    children: headChildren,
    appendChild(node) {
      if (node.parentNode) node.remove();
      node.parentNode = headEl;
      headChildren.push(node);
      return node;
    }
  };

  const documentObj = {
    head: headEl,
    documentElement: headEl,
    createElement(tagName) {
      return makeElement(tagName);
    },
    getElementById(id) {
      return headChildren.find((child) => child.id === id) || null;
    },
    querySelector(selector) {
      if (selector === 'ytd-watch-flexy') return flexyEl;
      return null;
    },
    addEventListener(type, fn) {
      if (!docListeners.has(type)) docListeners.set(type, []);
      docListeners.get(type).push(fn);
    },
    removeEventListener(type, fn) {
      const list = docListeners.get(type) || [];
      docListeners.set(type, list.filter((item) => item !== fn));
    }
  };

  const windowObj = {
    innerWidth,
    location: { pathname: '/watch' },
    dispatchEvent(ev) {
      dispatchedEvents.push(ev);
      return true;
    }
  };

  const chromeObj = {
    storage: {
      local: {
        get(keys, cb) {
          const list = Array.isArray(keys) ? keys : [keys];
          const res = {};
          if (list.includes('ytSidebarBreakpointEnabled')) {
            res.ytSidebarBreakpointEnabled = storedEnabled;
          }
          if (list.includes('autoScrollYtShorts')) {
            res.autoScrollYtShorts = false;
          }
          if (list.includes('miniPlayerEnabled')) {
            res.miniPlayerEnabled = false;
          }
          cb(res);
        }
      },
      onChanged: {
        addListener(fn) {
          storageListeners.push(fn);
        }
      }
    }
  };

  function mockSetTimeout(fn, delay) {
    const id = nextTimerId++;
    timers.push({ id, fn, delay, cleared: false });
    return id;
  }

  function mockClearTimeout(id) {
    const item = timers.find((t) => t.id === id);
    if (item) item.cleared = true;
  }

  const context = {
    window: windowObj,
    document: documentObj,
    chrome: chromeObj,
    Event: MockEvent,
    MutationObserver: MockMutationObserver,
    setTimeout: mockSetTimeout,
    clearTimeout: mockClearTimeout,
    setInterval: () => 0,
    clearInterval: () => {},
    requestAnimationFrame: (fn) => fn()
  };

  vm.runInNewContext(source, context);

  function flushTimers() {
    while (timers.some((t) => !t.cleared)) {
      const next = timers.find((t) => !t.cleared);
      next.cleared = true;
      next.fn();
    }
  }

  function setEnabled(next) {
    const oldValue = storedEnabled;
    storedEnabled = next;
    for (const fn of storageListeners) {
      fn({ ytSidebarBreakpointEnabled: { oldValue, newValue: next } }, 'local');
    }
  }

  function dispatchNavigateFinish() {
    for (const fn of docListeners.get('yt-navigate-finish') || []) {
      fn({ type: 'yt-navigate-finish' });
    }
  }

  function getStylesById(id) {
    return headChildren.filter((child) => child.id === id);
  }

  return {
    flexyEl,
    dispatchedEvents,
    flushTimers,
    setEnabled,
    dispatchNavigateFinish,
    getStylesById
  };
}

test('ytSidebarBreakpointEnabled が false の初期状態では2列CSSを注入しない', () => {
  const h = createYoutubeHarness({ initialEnabled: false, hasTwoColumnsAttr: true });
  h.flushTimers();

  assert.equal(h.getStylesById(STYLE_ID).length, 0);
  assert.equal(h.flexyEl.hasAttribute('is-two-columns_'), true);
});

test('ytSidebarBreakpointEnabled が true のとき2列CSSを1件注入し is-two-columns_ を除去する', () => {
  const h = createYoutubeHarness({ initialEnabled: true, hasTwoColumnsAttr: true });
  h.flushTimers();

  const styles = h.getStylesById(STYLE_ID);
  assert.equal(styles.length, 1);

  const css = styles[0].textContent;
  assert.match(css, /@media\s*\(min-width:\s*640px\)/);
  assert.match(css, /:not\(\[is-two-columns_\]\)\s+#related/);
  assert.match(css, /grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\)\s*!important/);
  assert.match(css, /grid-column:\s*1\s*\/\s*-1\s*!important/);
  assert.match(css, /yt-lockup-view-model/);
  assert.match(css, /ytLockupViewModel/);

  // 波括弧の数が一致していること
  const opens = (css.match(/\{/g) || []).length;
  const closes = (css.match(/\}/g) || []).length;
  assert.equal(opens, closes);
  assert.ok(opens > 0);

  assert.equal(h.flexyEl.hasAttribute('is-two-columns_'), false);
  assert.ok(h.dispatchedEvents.some((ev) => ev.type === 'resize'));
});

test('storage変更で ON/OFF を切り替えると2列CSSが追加・削除され重複しない', () => {
  const h = createYoutubeHarness({ initialEnabled: true, hasTwoColumnsAttr: true });
  h.flushTimers();
  assert.equal(h.getStylesById(STYLE_ID).length, 1);

  // OFF にするとスタイルを削除し、is-two-columns_ を復元
  h.setEnabled(false);
  h.flushTimers();
  assert.equal(h.getStylesById(STYLE_ID).length, 0);
  assert.equal(h.flexyEl.hasAttribute('is-two-columns_'), true);

  // 再度 ON にするとスタイルを1件だけ再注入し、is-two-columns_ を除去
  h.setEnabled(true);
  h.flushTimers();
  assert.equal(h.getStylesById(STYLE_ID).length, 1);
  assert.equal(h.flexyEl.hasAttribute('is-two-columns_'), false);
});

test('yt-navigate-finish のSPA遷移でも2列CSSが重複生成されない', () => {
  const h = createYoutubeHarness({ initialEnabled: true, hasTwoColumnsAttr: false });
  h.flushTimers();
  assert.equal(h.getStylesById(STYLE_ID).length, 1);

  h.dispatchNavigateFinish();
  h.dispatchNavigateFinish();
  h.flushTimers();

  assert.equal(h.getStylesById(STYLE_ID).length, 1);
});
