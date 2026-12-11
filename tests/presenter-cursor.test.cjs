const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const coreSource = fs.readFileSync(path.join(__dirname, '../presenter/core.js'), 'utf8');
const contentSource = fs.readFileSync(path.join(__dirname, '../presenter/content.js'), 'utf8');
const uiCssSource = fs.readFileSync(path.join(__dirname, '../presenter/ui.css'), 'utf8');

function loadCore() {
  const context = vm.createContext({ structuredClone });
  vm.runInContext(coreSource, context);
  return context.PresenterCore;
}

// presenter/content.js をトップフレームまたはサブフレームとして実行するテストハーネス
function createContentHarness({ isTop = true, initialConfig = null } = {}) {
  const storageListeners = [];
  let storedConfig = initialConfig;
  const elementsById = new Map();

  function makeNode(tagName) {
    const node = {
      tagName: tagName.toUpperCase(),
      id: '',
      textContent: '',
      hidden: false,
      disabled: false,
      parentNode: null,
      children: [],
      style: {
        cssText: '',
        setProperty() {},
        removeProperty() {}
      },
      get isConnected() {
        return this.parentNode !== null;
      },
      append(...items) {
        for (const item of items) {
          if (item.parentNode) item.parentNode.removeChild(item);
          item.parentNode = this;
          this.children.push(item);
          if (item.id) elementsById.set(item.id, item);
        }
      },
      removeChild(child) {
        const idx = this.children.indexOf(child);
        if (idx !== -1) this.children.splice(idx, 1);
        child.parentNode = null;
        if (child.id && elementsById.get(child.id) === child) elementsById.delete(child.id);
      },
      remove() {
        if (this.parentNode) this.parentNode.removeChild(this);
      },
      classList: {
        toggle() {},
        add() {},
        remove() {}
      },
      closest() { return null; },
      addEventListener() {},
      attachShadow() {
        const hudEl = makeNode('div');
        const labelEl = makeNode('span');
        const hintEl = makeNode('span');
        const keycastEl = makeNode('div');
        const toastEl = makeNode('div');
        const surfaceEl = makeNode('div');
        const canvasEl = makeNode('canvas');
        const actionBtn = makeNode('button');
        return {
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
            if (selector.startsWith('[data-action=')) return actionBtn;
            return makeNode('div');
          }
        };
      },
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
    };
    return node;
  }

  const head = makeNode('head');
  const documentElement = makeNode('html');
  documentElement.append(head);

  const document = {
    head,
    documentElement,
    hidden: false,
    fullscreenElement: null,
    createElement(tag) { return makeNode(tag); },
    getElementById(id) {
      const node = elementsById.get(id);
      return node && node.isConnected ? node : null;
    },
    querySelectorAll() { return []; },
    addEventListener() {}
  };

  const windowObj = {
    innerWidth: 1280,
    innerHeight: 720,
    devicePixelRatio: 1,
    addEventListener() {}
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
    innerWidth: 1280,
    innerHeight: 720,
    devicePixelRatio: 1,
    performance: { now: () => 0 },
    requestAnimationFrame: () => 1,
    cancelAnimationFrame: () => {},
    setTimeout,
    clearTimeout,
    Element: function Element() {}
  });
  context.globalThis = context;

  vm.runInContext(coreSource, context);
  vm.runInContext(contentSource, context);

  return {
    head,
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
    getStyleElements() {
      return head.children.filter(el => el.id === 'presenter-custom-cursor-style');
    }
  };
}

test('PresenterCore.normalize は cursor 設定のデフォルト値と不正値サニタイズを行う', () => {
  const core = loadCore();
  const initial = core.normalize();
  assert.deepEqual(initial.cursor, {
    enabled: false,
    style: 'arrow',
    color: '#0b57d0',
    borderColor: '#ffffff',
    size: 32
  });

  const sanitized = core.normalize({
    cursor: {
      enabled: 'yes',
      style: 'invalid-style',
      color: 'red',
      borderColor: '#12345z',
      size: 120.7
    }
  });
  assert.equal(sanitized.cursor.enabled, false);
  assert.equal(sanitized.cursor.style, 'arrow');
  assert.equal(sanitized.cursor.color, '#0b57d0');
  assert.equal(sanitized.cursor.borderColor, '#ffffff');
  assert.equal(sanitized.cursor.size, 64);

  const clampedLow = core.normalize({
    cursor: { enabled: true, style: 'neon', color: '#ef4444', borderColor: '#111827', size: 8.4 }
  });
  assert.deepEqual(clampedLow.cursor, {
    enabled: true,
    style: 'neon',
    color: '#ef4444',
    borderColor: '#111827',
    size: 20
  });
});

test('PresenterCore.buildCursorSvg は全スタイル・全バリアントで有効なSVGとホットスポットを返す', () => {
  const core = loadCore();
  for (const { id } of core.cursorStyles) {
    for (const variant of ['default', 'pointer', 'text']) {
      for (const size of [20, 32, 64]) {
        const result = core.buildCursorSvg(
          { enabled: true, style: id, color: '#ef4444', borderColor: '#111827', size },
          variant
        );
        assert.ok(result.svg.startsWith('<svg '), `${id}/${variant} がSVGで始まる`);
        assert.ok(result.svg.includes('#ef4444'));
        assert.ok(result.svg.includes('#111827'));
        assert.ok(result.dataUri.startsWith('data:image/svg+xml,'));
        assert.equal(result.size, size);
        assert.ok(result.hotspotX >= 0 && result.hotspotX < size);
        assert.ok(result.hotspotY >= 0 && result.hotspotY < size);
      }
    }
  }
});

test('PresenterCore.buildCursorCss は有効時のみCSSを生成し、スコープ指定時はプレビュー用に限定する', () => {
  const core = loadCore();
  assert.equal(core.buildCursorCss({ enabled: false }), '');

  const pageCss = core.buildCursorCss({
    enabled: true,
    style: 'ring',
    color: '#10b981',
    borderColor: '#ffffff',
    size: 40
  });
  assert.ok(pageCss.includes('html, body, *'));
  assert.ok(pageCss.includes('a[href]'));
  assert.ok(pageCss.includes('textarea:not(:disabled)'));
  assert.ok(pageCss.includes(encodeURIComponent('#10b981')));
  assert.equal((pageCss.match(/\{/g) || []).length, (pageCss.match(/\}/g) || []).length);

  const previewCss = core.buildCursorCss({ enabled: false, style: 'dot', color: '#8b5cf6' }, '#cursor-preview-stage');
  assert.ok(previewCss.includes('#cursor-preview-stage, #cursor-preview-stage *'));
  assert.ok(previewCss.includes('[data-preview-cursor="pointer"]'));
  assert.ok(previewCss.includes('[data-preview-cursor="text"]'));
  assert.ok(!previewCss.includes('html, body, *'));
});

test('content.js はトップフレーム・サブフレーム双方で電源OFF時でもカーソル注入・更新・解除を行える', async () => {
  for (const isTop of [true, false]) {
    const harness = createContentHarness({
      isTop,
      initialConfig: {
        enabled: false,
        cursor: { enabled: true, style: 'arrow', color: '#ef4444', borderColor: '#ffffff', size: 36 }
      }
    });
    await harness.flush();

    let styles = harness.getStyleElements();
    assert.equal(styles.length, 1);
    assert.ok(styles[0].textContent.includes(encodeURIComponent('#ef4444')));

    await harness.emitConfigChange({
      enabled: false,
      cursor: { enabled: true, style: 'crosshair', color: '#10b981', borderColor: '#111827', size: 48 }
    });
    styles = harness.getStyleElements();
    assert.equal(styles.length, 1);
    assert.ok(styles[0].textContent.includes(encodeURIComponent('#10b981')));
    assert.ok(styles[0].textContent.includes('width%3D%2248%22'));

    await harness.emitConfigChange({
      enabled: false,
      cursor: { enabled: false, style: 'crosshair', color: '#10b981', borderColor: '#111827', size: 48 }
    });
    assert.equal(harness.getStyleElements().length, 0);
  }
});

test('presenter/ui.css の波括弧が正しく対応している', () => {
  const openCount = (uiCssSource.match(/\{/g) || []).length;
  const closeCount = (uiCssSource.match(/\}/g) || []).length;
  assert.equal(openCount, closeCount);
  assert.ok(openCount > 0);
});
