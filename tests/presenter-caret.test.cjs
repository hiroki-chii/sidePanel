const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const coreSource = fs.readFileSync(path.join(__dirname, '../presenter/core.js'), 'utf8');
const contentSource = fs.readFileSync(path.join(__dirname, '../presenter/content.js'), 'utf8');

function loadCore() {
  const context = vm.createContext({ structuredClone });
  vm.runInContext(coreSource, context);
  return context.PresenterCore;
}

// presenter/content.js をトップフレームまたはサブフレームとして実行するテストハーネス
function createContentHarness({ isTop = true, initialConfig = null, preExistingHost = false } = {}) {
  const storageListeners = [];
  const docListeners = new Map();
  const winListeners = new Map();
  let storedConfig = initialConfig;
  const elementsById = new Map();

  class MockCustomEvent {
    constructor(type, init = {}) {
      this.type = type;
      this.detail = init.detail;
    }
  }

  class MockElement {
    constructor(tagName) {
      this.tagName = tagName.toUpperCase();
      this.id = '';
      this.type = 'text';
      this.value = '';
      this.selectionStart = 0;
      this.selectionEnd = 0;
      this.scrollLeft = 0;
      this.scrollTop = 0;
      this.textContent = '';
      this.hidden = false;
      this.disabled = false;
      this.isContentEditable = false;
      this.parentNode = null;
      this.children = [];
      this.attributes = new Map();
      this.offsetLeft = 8;
      this.offsetTop = 6;
      this.offsetWidth = 0;
      this.classList = {
        classes: new Set(),
        toggle: (name, force) => {
          if (force === undefined) {
            if (this.classList.classes.has(name)) this.classList.classes.delete(name);
            else this.classList.classes.add(name);
          } else if (force) this.classList.classes.add(name);
          else this.classList.classes.delete(name);
        },
        add: name => this.classList.classes.add(name),
        remove: name => this.classList.classes.delete(name),
        contains: name => this.classList.classes.has(name)
      };
      const styleProps = new Map();
      this.style = {
        cssText: '',
        setProperty(name, value, priority = '') {
          styleProps.set(name, { value: String(value), priority: String(priority || '') });
        },
        removeProperty(name) {
          styleProps.delete(name);
        },
        getPropertyValue(name) {
          return styleProps.get(name)?.value || '';
        },
        getPropertyPriority(name) {
          return styleProps.get(name)?.priority || '';
        }
      };
    }
    get isConnected() {
      return this.parentNode !== null;
    }
    hasAttribute(name) {
      return this.attributes.has(name);
    }
    setAttribute(name, value) {
      this.attributes.set(name, String(value));
    }
    removeAttribute(name) {
      this.attributes.delete(name);
    }
    getAttribute(name) {
      return this.attributes.has(name) ? this.attributes.get(name) : null;
    }
    append(...items) {
      for (const item of items) {
        if (item.parentNode) item.parentNode.removeChild(item);
        item.parentNode = this;
        this.children.push(item);
        if (item.id) elementsById.set(item.id, item);
      }
    }
    removeChild(child) {
      const idx = this.children.indexOf(child);
      if (idx !== -1) this.children.splice(idx, 1);
      child.parentNode = null;
      if (child.id && elementsById.get(child.id) === child) elementsById.delete(child.id);
    }
    remove() {
      if (this.parentNode) this.parentNode.removeChild(this);
    }
    closest() { return null; }
    addEventListener() {}
    getBoundingClientRect() {
      return { left: 20, top: 30, right: 220, bottom: 62, width: 200, height: 32 };
    }
    attachShadow() {
      const hudEl = new MockElement('div');
      const labelEl = new MockElement('span');
      const hintEl = new MockElement('span');
      const keycastEl = new MockElement('div');
      const toastEl = new MockElement('div');
      const surfaceEl = new MockElement('div');
      const canvasEl = new MockElement('canvas');
      const actionBtn = new MockElement('button');
      const caretBoxEl = new MockElement('div');
      caretBoxEl.hidden = true;
      this._caretBox = caretBoxEl;
      const shadowObj = {
        innerHTML: '',
        addEventListener() {},
        querySelector(selector) {
          if (selector === 'canvas') return canvasEl;
          if (selector === '.surface') return surfaceEl;
          if (selector === '.hud') return hudEl;
          if (selector === '.mode-label') return labelEl;
          if (selector === '.hint') return hintEl;
          if (selector === '.keycast') return keycastEl;
          if (selector === '.toast') return toastEl;
          if (selector === '.caret-box') return caretBoxEl;
          if (selector.startsWith('[data-action=')) return actionBtn;
          return new MockElement('div');
        }
      };
      this._caretShadow = shadowObj;
      return shadowObj;
    }
    getContext() {
      return {
        setTransform() {},
        clearRect() {},
        save() {},
        restore() {},
        beginPath() {},
        moveTo() {},
        lineTo() {},
        arc() {},
        rect() {},
        fill() {},
        stroke() {},
        strokeRect() {},
        drawImage() {}
      };
    }
  }

  const head = new MockElement('head');
  const body = new MockElement('body');
  const documentElement = new MockElement('html');
  documentElement.append(head);
  documentElement.append(body);

  const document = {
    head,
    body,
    documentElement,
    activeElement: body,
    hidden: false,
    fullscreenElement: null,
    createElement(tag) { return new MockElement(tag); },
    getElementById(id) {
      const node = elementsById.get(id);
      return node && node.isConnected ? node : null;
    },
    querySelectorAll(selector) {
      if (selector === '#presenter-custom-caret-host') {
        return documentElement.children.filter(el => el.id === 'presenter-custom-caret-host');
      }
      return [];
    },
    addEventListener(type, fn) {
      if (!docListeners.has(type)) docListeners.set(type, new Set());
      docListeners.get(type).add(fn);
    },
    removeEventListener(type, fn) {
      docListeners.get(type)?.delete(fn);
    }
  };

  if (preExistingHost) {
    const stale = new MockElement('div');
    stale.id = 'presenter-custom-caret-host';
    documentElement.append(stale);
  }

  const windowObj = {
    innerWidth: 1280,
    innerHeight: 720,
    devicePixelRatio: 1,
    addEventListener(type, fn) {
      if (!winListeners.has(type)) winListeners.set(type, new Set());
      winListeners.get(type).add(fn);
    },
    removeEventListener(type, fn) {
      winListeners.get(type)?.delete(fn);
    },
    dispatchEvent(event) {
      for (const fn of Array.from(winListeners.get(event.type) || [])) fn(event);
      return true;
    },
    getComputedStyle() {
      return {
        fontFamily: 'sans-serif',
        fontSize: '14px',
        fontWeight: '400',
        fontStyle: 'normal',
        fontVariant: 'normal',
        letterSpacing: 'normal',
        lineHeight: '20px',
        textTransform: 'none',
        textIndent: '0px',
        wordSpacing: '0px',
        tabSize: '8',
        textAlign: 'start',
        direction: 'ltr',
        boxSizing: 'border-box',
        paddingTop: '4px',
        paddingRight: '8px',
        paddingBottom: '4px',
        paddingLeft: '8px',
        borderTopWidth: '1px',
        borderRightWidth: '1px',
        borderBottomWidth: '1px',
        borderLeftWidth: '1px',
        borderTopStyle: 'solid',
        borderRightStyle: 'solid',
        borderBottomStyle: 'solid',
        borderLeftStyle: 'solid',
        width: '200px',
        height: '32px'
      };
    }
  };
  windowObj.top = isTop ? windowObj : { length: 1 };

  const chrome = {
    storage: {
      local: {
        get: async () => ({ config: storedConfig }),
        set: async value => {
          if (value.config !== undefined) storedConfig = value.config;
        }
      },
      onChanged: {
        addListener(fn) { storageListeners.push(fn); }
      }
    },
    runtime: {
      id: 'test-extension-id',
      onMessage: { addListener() {} },
      onConnect: { addListener() {} },
      sendMessage: async () => ({ ok: true })
    }
  };

  const context = vm.createContext({
    window: windowObj,
    document,
    chrome,
    structuredClone,
    CustomEvent: MockCustomEvent,
    innerWidth: 1280,
    innerHeight: 720,
    devicePixelRatio: 1,
    performance: { now: () => 0 },
    requestAnimationFrame: () => 1,
    cancelAnimationFrame: () => {},
    setTimeout,
    clearTimeout,
    Element: MockElement
  });
  context.globalThis = context;

  vm.runInContext(coreSource, context);
  vm.runInContext(contentSource, context);

  return {
    MockElement,
    head,
    documentElement,
    document,
    async flush() {
      await new Promise(resolve => setTimeout(resolve, 0));
    },
    async emitConfigChange(nextConfig) {
      storedConfig = nextConfig;
      for (const fn of storageListeners) {
        fn({ config: { newValue: nextConfig } }, 'local');
      }
      await new Promise(resolve => setTimeout(resolve, 0));
    },
    emitDocEvent(type) {
      for (const fn of Array.from(docListeners.get(type) || [])) fn({ type });
    },
    emitTeardown(id = 'newer-instance') {
      windowObj.dispatchEvent(new MockCustomEvent('presenter-cursor-teardown', { detail: { id } }));
    },
    invalidateContext() {
      chrome.runtime.id = undefined;
    },
    getCaretStyles() {
      return head.children.filter(el => el.id === 'presenter-custom-caret-style');
    },
    getCaretHosts() {
      return documentElement.children.filter(el => el.id === 'presenter-custom-caret-host');
    }
  };
}

test('PresenterCore.normalize は caret 設定のデフォルト値と不正値サニタイズを行う', () => {
  const core = loadCore();
  const initial = core.normalize();
  assert.deepEqual(initial.caret, {
    enabled: false,
    style: 'bar',
    color: '#0b57d0',
    width: 3
  });

  const sanitized = core.normalize({
    caret: {
      enabled: 'yes',
      style: 'unknown',
      color: 'blue',
      width: 24.6,
      blink: false
    }
  });
  assert.deepEqual(sanitized.caret, {
    enabled: false,
    style: 'bar',
    color: '#0b57d0',
    width: 8
  });
  assert.equal('blink' in sanitized.caret, false);

  const clampedLow = core.normalize({
    caret: { enabled: true, style: 'glow', color: '#ef4444', width: 0.4 }
  });
  assert.deepEqual(clampedLow.caret, {
    enabled: true,
    style: 'glow',
    color: '#ef4444',
    width: 2
  });

  // 廃止されたスタイルは bar へ安全にフォールバックする
  assert.equal(core.normalize({ caret: { style: 'block' } }).caret.style, 'bar');
  assert.equal(core.normalize({ caret: { style: 'underscore' } }).caret.style, 'bar');
  assert.equal(core.normalize({ caret: { style: 'double' } }).caret.style, 'bar');
});

test('PresenterCore.buildCaretCss はスタイルとスコープに応じて適切なCSSを生成する', () => {
  const core = loadCore();
  assert.equal(core.buildCaretCss({ enabled: false }), '');

  const barCss = core.buildCaretCss({ enabled: true, style: 'bar', color: '#ef4444' });
  assert.ok(barCss.includes(':where('));
  assert.ok(barCss.includes('caret-color: #ef4444 !important'));
  assert.ok(!barCss.includes('data-presenter-caret-hidden'));
  assert.equal((barCss.match(/\{/g) || []).length, (barCss.match(/\}/g) || []).length);

  const beaconCss = core.buildCaretCss({ enabled: true, style: 'beacon', color: '#10b981' });
  assert.ok(beaconCss.includes(':where('));
  assert.ok(beaconCss.includes('caret-color: #10b981 !important'));
  assert.ok(beaconCss.includes('html [data-presenter-caret-hidden="true"], html [data-presenter-caret-hidden="true"] * { caret-color: transparent !important; }'));
  assert.equal((beaconCss.match(/\{/g) || []).length, (beaconCss.match(/\}/g) || []).length);

  const previewCss = core.buildCaretCss({ enabled: false, style: 'glow', color: '#8b5cf6' }, '#caret-preview-stage');
  assert.ok(previewCss.includes('#caret-preview-stage input'));
  assert.ok(previewCss.includes('caret-color: #8b5cf6 !important'));
  assert.ok(!previewCss.includes('data-presenter-caret-hidden'));
});

test('PresenterCore.getCaretIndicatorStyle は全5スタイルで文字幅非依存のスタイル値を返す', () => {
  const core = loadCore();
  const rect = { left: 100, top: 50, height: 22 };
  assert.deepEqual(Array.from(core.caretStyles, s => s.id), ['bar', 'thick', 'glow', 'beacon', 'serif']);
  for (const { id } of core.caretStyles) {
    const style = core.getCaretIndicatorStyle({ enabled: true, style: id, color: '#06b6d4', width: 4 }, rect);
    assert.equal(style.variant, id);
    assert.equal(style.color, '#06b6d4');
    assert.equal(style.strokeWidth, 4);
    assert.equal(style.left, 100);
    assert.equal(style.top, 50);
    assert.equal(style.height, 22);
    assert.equal('blink' in style, false);
    if (id === 'glow') {
      assert.ok(style.boxShadow.includes('#06b6d4'));
      assert.equal(style.width, 4);
    } else if (id === 'bar') {
      assert.equal(style.width, 2);
      assert.equal(style.background, '#06b6d4');
    } else {
      assert.equal(style.width, 4);
      assert.equal(style.background, '#06b6d4');
    }
  }
});

test('content.js はトップ・サブフレーム双方でキャレットCSS注入・オーバーレイ常時点滅・IMEフォールバック・解除を行う', async () => {
  for (const isTop of [true, false]) {
    const harness = createContentHarness({
      isTop,
      initialConfig: {
        enabled: false,
        caret: { enabled: true, style: 'bar', color: '#ef4444', width: 3 }
      }
    });
    await harness.flush();

    // 標準バー時はCSSのみ注入され、オーバーレイホストは生成されない
    assert.equal(harness.getCaretStyles().length, 1);
    assert.ok(harness.getCaretStyles()[0].textContent.includes('#ef4444'));
    assert.equal(harness.getCaretHosts().length, 0);

    // フォーカスした入力欄で beacon スタイルへ変更するとオーバーレイが表示され、元キャレットはインライン透過される
    const input = new harness.MockElement('input');
    input.value = 'abc';
    input.selectionStart = 2;
    input.selectionEnd = 2;
    input.style.setProperty('caret-color', '#222222', '');
    harness.document.activeElement = input;

    await harness.emitConfigChange({
      enabled: false,
      caret: { enabled: true, style: 'beacon', color: '#10b981', width: 4 }
    });
    assert.equal(harness.getCaretStyles().length, 1);
    assert.ok(harness.getCaretStyles()[0].textContent.includes('#10b981'));
    assert.equal(harness.getCaretHosts().length, 1);
    const caretHost = harness.getCaretHosts()[0];
    assert.equal(caretHost._caretBox.getAttribute('data-caret-variant'), 'beacon');
    assert.equal(caretHost._caretBox.classList.contains('blink'), true);
    assert.ok(!caretHost._caretShadow.innerHTML.includes('prefers-reduced-motion'));
    assert.ok(!caretHost._caretShadow.innerHTML.includes('double'));
    assert.equal(input.getAttribute('data-presenter-caret-hidden'), 'true');
    assert.equal(input.style.getPropertyValue('caret-color'), 'transparent');
    assert.equal(input.style.getPropertyPriority('caret-color'), 'important');

    // IME 変換開始時は非表示属性を外し、元のインライン caret-color を復元してネイティブキャレットへ戻す
    harness.emitDocEvent('compositionstart');
    assert.equal(input.getAttribute('data-presenter-caret-hidden'), null);
    assert.equal(input.style.getPropertyValue('caret-color'), '#222222');
    assert.equal(input.style.getPropertyPriority('caret-color'), '');

    // IME 変換確定で再度カスタム透過へ切り替わった後、無効化時にすべて復元・削除される
    harness.emitDocEvent('compositionend');
    await harness.emitConfigChange({
      enabled: false,
      caret: { enabled: false, style: 'beacon', color: '#10b981', width: 4 }
    });
    assert.equal(harness.getCaretStyles().length, 0);
    assert.equal(harness.getCaretHosts().length, 0);
    assert.equal(input.getAttribute('data-presenter-caret-hidden'), null);
    assert.equal(input.style.getPropertyValue('caret-color'), '#222222');
  }
});

test('content.js はDOMに残存した旧キャレットホストを掃除し重複させない', async () => {
  const harness = createContentHarness({
    isTop: true,
    preExistingHost: true,
    initialConfig: {
      enabled: false,
      caret: { enabled: true, style: 'bar', color: '#0b57d0', width: 3 }
    }
  });
  await harness.flush();
  assert.equal(harness.getCaretHosts().length, 0);

  const input = new harness.MockElement('input');
  input.value = 'test';
  input.selectionStart = 1;
  input.selectionEnd = 1;
  harness.document.activeElement = input;

  await harness.emitConfigChange({
    enabled: false,
    caret: { enabled: true, style: 'serif', color: '#ef4444', width: 3 }
  });
  assert.equal(harness.getCaretHosts().length, 1);
  assert.equal(harness.getCaretHosts()[0]._caretBox.getAttribute('data-caret-variant'), 'serif');
});

test('content.js は拡張コンテキスト失効時にイベント発火で即座にオーバーレイと透過を撤収する', async () => {
  const harness = createContentHarness({
    isTop: true,
    initialConfig: {
      enabled: false,
      caret: { enabled: true, style: 'beacon', color: '#10b981', width: 4 }
    }
  });
  const input = new harness.MockElement('input');
  input.value = 'abc';
  input.selectionStart = 1;
  input.selectionEnd = 1;
  input.style.setProperty('caret-color', '#333333', '');
  harness.document.activeElement = input;

  await harness.flush();
  assert.equal(harness.getCaretHosts().length, 1);
  assert.equal(input.getAttribute('data-presenter-caret-hidden'), 'true');

  harness.invalidateContext();
  harness.emitDocEvent('input');

  assert.equal(harness.getCaretHosts().length, 0);
  assert.equal(input.getAttribute('data-presenter-caret-hidden'), null);
  assert.equal(input.style.getPropertyValue('caret-color'), '#333333');
});

test('content.js は別世代の撤収シグナルを受け取るとオーバーレイを撤収する', async () => {
  const harness = createContentHarness({
    isTop: true,
    initialConfig: {
      enabled: false,
      caret: { enabled: true, style: 'beacon', color: '#10b981', width: 4 }
    }
  });
  const input = new harness.MockElement('input');
  input.value = 'abc';
  input.selectionStart = 1;
  input.selectionEnd = 1;
  harness.document.activeElement = input;

  await harness.flush();
  assert.equal(harness.getCaretHosts().length, 1);
  assert.equal(input.getAttribute('data-presenter-caret-hidden'), 'true');

  harness.emitTeardown('next-generation-id');
  assert.equal(harness.getCaretHosts().length, 0);
  assert.equal(input.getAttribute('data-presenter-caret-hidden'), null);
});
