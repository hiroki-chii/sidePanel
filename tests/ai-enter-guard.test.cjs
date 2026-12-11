const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../content-ai.js'), 'utf8');

function createHarness({ hostname, href, initialEnabled = true, elements = {} }) {
  const windowListeners = new Map();
  const storageListeners = [];
  const execCommands = [];
  let storageEnabled = initialEnabled;

  class MockKeyboardEvent {
    constructor(type, init = {}) {
      this.type = type;
      this.key = init.key || '';
      this.code = init.code || '';
      this.keyCode = init.keyCode ?? 0;
      this.which = init.which ?? 0;
      this.shiftKey = Boolean(init.shiftKey);
      this.ctrlKey = Boolean(init.ctrlKey);
      this.metaKey = Boolean(init.metaKey);
      this.altKey = Boolean(init.altKey);
      this.isComposing = Boolean(init.isComposing);
      this.bubbles = Boolean(init.bubbles);
      this.cancelable = Boolean(init.cancelable);
      this.composed = Boolean(init.composed);
      this.isTrusted = init.isTrusted ?? true;
      this.defaultPrevented = false;
      this.immediatePropagationStopped = false;
      this.target = init.target || null;
      this._path = init.path || null;
    }
    preventDefault() {
      this.defaultPrevented = true;
    }
    stopImmediatePropagation() {
      this.immediatePropagationStopped = true;
    }
    stopPropagation() {}
    composedPath() {
      return this._path || (this.target ? [this.target] : []);
    }
  }

  function makeElement({
    tagName = 'DIV',
    id = '',
    classes = [],
    attrs = {},
    parent = null,
    closestMap = {},
    queryMap = {},
    disabled = false,
    onDispatch = null,
    onClick = null
  } = {}) {
    const dispatched = [];
    const el = {
      nodeType: 1,
      tagName: tagName.toUpperCase(),
      id,
      disabled,
      parentElement: parent,
      classList: { contains: name => classes.includes(name) },
      getAttribute: name => (Object.hasOwn(attrs, name) ? attrs[name] : null),
      closest(selector) {
        if (Object.hasOwn(closestMap, selector)) return closestMap[selector];
        for (const key of Object.keys(closestMap)) {
          if (selector.split(',').map(s => s.trim()).some(part => key.includes(part) || part.includes(key))) {
            return closestMap[key];
          }
        }
        return null;
      },
      querySelector(selector) {
        return Object.hasOwn(queryMap, selector) ? queryMap[selector] : null;
      },
      dispatchEvent(ev) {
        dispatched.push(ev);
        if (onDispatch) return onDispatch(ev);
        return !ev.defaultPrevented;
      },
      click() {
        if (onClick) onClick();
      },
      dispatched
    };
    return el;
  }

  const documentObj = {
    execCommand(cmd) {
      execCommands.push(cmd);
      return true;
    },
    querySelector(selector) {
      return elements[selector] || null;
    }
  };

  const windowObj = {
    location: { hostname, href: href || `https://${hostname}/` },
    addEventListener(type, fn, opts) {
      const key = `${type}:${Boolean(opts && opts.capture)}`;
      if (!windowListeners.has(key)) windowListeners.set(key, []);
      windowListeners.get(key).push(fn);
    },
    removeEventListener(type, fn, opts) {
      const key = `${type}:${Boolean(opts && opts.capture)}`;
      const list = windowListeners.get(key) || [];
      windowListeners.set(key, list.filter(item => item !== fn));
    }
  };

  const chromeObj = {
    storage: {
      local: {
        get(defaults, cb) {
          cb({ aiEnterGuard: storageEnabled });
        }
      },
      onChanged: {
        addListener(fn) {
          storageListeners.push(fn);
        }
      }
    }
  };

  const context = {
    globalThis: {},
    window: windowObj,
    document: documentObj,
    chrome: chromeObj,
    KeyboardEvent: MockKeyboardEvent,
    URL
  };
  context.globalThis = context;

  vm.runInNewContext(source, context);

  function fireKeyDown(eventInit) {
    const event = new MockKeyboardEvent('keydown', eventInit);
    const listeners = windowListeners.get('keydown:true') || [];
    for (const fn of [...listeners]) {
      fn(event);
      if (event.immediatePropagationStopped) break;
    }
    return event;
  }

  function setEnabled(next) {
    storageEnabled = next;
    for (const fn of storageListeners) {
      fn({ aiEnterGuard: { newValue: next } }, 'local');
    }
  }

  return {
    makeElement,
    fireKeyDown,
    setEnabled,
    execCommands,
    getCaptureListenersCount: () => (windowListeners.get('keydown:true') || []).length
  };
}

test('ChatGPT: plain Enter inside child <p> blocks host submit and dispatches Shift+Enter to #prompt-textarea', () => {
  let clickCount = 0;
  const h = createHarness({
    hostname: 'chatgpt.com',
    elements: {}
  });
  const submitBtn = h.makeElement({ tagName: 'BUTTON', onClick: () => { clickCount++; } });
  const form = h.makeElement({ tagName: 'FORM', queryMap: { '#composer-submit-button': submitBtn } });
  const editor = h.makeElement({
    tagName: 'DIV',
    id: 'prompt-textarea',
    attrs: { contenteditable: 'true' },
    closestMap: {
      '#prompt-textarea, [contenteditable="true"], textarea': null,
      'form, [role="form"], query-box, main, .input-area': form
    },
    onDispatch: ev => {
      // ProseMirror が Shift+Enter を処理した想定
      if (ev.shiftKey) ev.preventDefault();
      return !ev.defaultPrevented;
    }
  });
  editor.closest = (sel) => {
    if (sel.includes('#prompt-textarea')) return editor;
    if (sel.includes('form')) return form;
    return null;
  };
  const paragraph = h.makeElement({ tagName: 'P', parent: editor });
  paragraph.closest = (sel) => editor.closest(sel);

  // サイト側の送信リスナーが後続で待機していても到達しないことを確認
  let hostReached = false;
  const ev = h.fireKeyDown({ key: 'Enter', code: 'Enter', target: paragraph, path: [paragraph, editor, form] });
  if (!ev.immediatePropagationStopped) hostReached = true;

  assert.equal(hostReached, false);
  assert.equal(ev.defaultPrevented, true);
  assert.equal(ev.immediatePropagationStopped, true);
  assert.equal(editor.dispatched.length, 1);
  assert.equal(editor.dispatched[0].shiftKey, true);
  assert.equal(h.execCommands.length, 0);

  // Ctrl+Enter で送信ボタンがクリックされる
  const ctrlEv = h.fireKeyDown({ key: 'Enter', code: 'Enter', ctrlKey: true, target: paragraph, path: [paragraph, editor, form] });
  assert.equal(ctrlEv.defaultPrevented, true);
  assert.equal(ctrlEv.immediatePropagationStopped, true);
  assert.equal(clickCount, 1);
});

test('Gemini: falls back to execCommand(insertLineBreak) when synthetic Shift+Enter is not cancelled', () => {
  const h = createHarness({ hostname: 'gemini.google.com' });
  const qlEditor = h.makeElement({
    tagName: 'DIV',
    classes: ['ql-editor'],
    attrs: { contenteditable: 'true', role: 'textbox' }
  });
  qlEditor.closest = (sel) => (sel.includes('.ql-editor') ? qlEditor : null);
  const childP = h.makeElement({ tagName: 'P', parent: qlEditor });
  childP.closest = (sel) => qlEditor.closest(sel);

  const ev = h.fireKeyDown({ key: 'Enter', code: 'Enter', target: childP, path: [childP, qlEditor] });
  assert.equal(ev.defaultPrevented, true);
  assert.equal(ev.immediatePropagationStopped, true);
  assert.equal(qlEditor.dispatched.length, 1);
  assert.equal(qlEditor.dispatched[0].shiftKey, true);
  assert.deepEqual(h.execCommands, ['insertLineBreak']);
});

test('Textarea (DeepSeek): plain Enter stops host handler without preventDefault, Ctrl+Enter clicks submit', () => {
  let submitted = 0;
  const h = createHarness({ hostname: 'chat.deepseek.com' });
  const sendBtn = h.makeElement({ tagName: 'DIV', attrs: { role: 'button', 'aria-disabled': 'false' }, onClick: () => { submitted++; } });
  const form = h.makeElement({ tagName: 'DIV', queryMap: { 'div[role="button"][aria-disabled]': sendBtn } });
  const textarea = h.makeElement({ tagName: 'TEXTAREA' });
  textarea.closest = (sel) => {
    if (sel.includes('textarea')) return textarea;
    if (sel.includes('form')) return form;
    return null;
  };

  const plainEv = h.fireKeyDown({ key: 'Enter', code: 'Enter', target: textarea });
  assert.equal(plainEv.immediatePropagationStopped, true);
  assert.equal(plainEv.defaultPrevented, false);

  const ctrlEv = h.fireKeyDown({ key: 'Enter', code: 'Enter', ctrlKey: true, target: textarea });
  assert.equal(ctrlEv.immediatePropagationStopped, true);
  assert.equal(ctrlEv.defaultPrevented, true);
  assert.equal(submitted, 1);
});

test('Shift+Enter and IME composition events are left untouched', () => {
  const h = createHarness({ hostname: 'perplexity.ai' });
  const textarea = h.makeElement({ tagName: 'TEXTAREA' });
  textarea.closest = (sel) => (sel.includes('textarea') ? textarea : null);

  const shiftEv = h.fireKeyDown({ key: 'Enter', code: 'Enter', shiftKey: true, target: textarea });
  assert.equal(shiftEv.immediatePropagationStopped, false);
  assert.equal(shiftEv.defaultPrevented, false);

  const imeEv1 = h.fireKeyDown({ key: 'Enter', code: 'Enter', isComposing: true, target: textarea });
  assert.equal(imeEv1.immediatePropagationStopped, false);

  const imeEv2 = h.fireKeyDown({ key: 'Process', code: 'Enter', keyCode: 229, target: textarea });
  assert.equal(imeEv2.immediatePropagationStopped, false);
});

test('Ctrl+Enter falls back to synthetic plain Enter when no submit button exists, and skips when disabled', () => {
  const h = createHarness({ hostname: 'grok.com' });
  const textarea = h.makeElement({ tagName: 'TEXTAREA' });
  textarea.closest = (sel) => (sel.includes('textarea') ? textarea : null);

  const ctrlEv = h.fireKeyDown({ key: 'Enter', code: 'Enter', ctrlKey: true, target: textarea });
  assert.equal(ctrlEv.defaultPrevented, true);
  assert.equal(textarea.dispatched.length, 1);
  assert.equal(textarea.dispatched[0].shiftKey, false);
  assert.equal(textarea.dispatched[0].ctrlKey, false);

  // disabled な送信ボタンがある場合は何も送信しない
  const h2 = createHarness({ hostname: 'grok.com' });
  const disabledBtn = h2.makeElement({ tagName: 'BUTTON', disabled: true });
  const form = h2.makeElement({ tagName: 'FORM', queryMap: { 'button[type="submit"]': disabledBtn } });
  const ta2 = h2.makeElement({ tagName: 'TEXTAREA' });
  ta2.closest = (sel) => {
    if (sel.includes('textarea')) return ta2;
    if (sel.includes('form')) return form;
    return null;
  };
  h2.fireKeyDown({ key: 'Enter', code: 'Enter', ctrlKey: true, target: ta2 });
  assert.equal(ta2.dispatched.length, 0);
});

test('Toggling aiEnterGuard via storage disables and re-enables the window listener', () => {
  const h = createHarness({ hostname: 'claude.ai', initialEnabled: true });
  assert.equal(h.getCaptureListenersCount(), 1);

  h.setEnabled(false);
  assert.equal(h.getCaptureListenersCount(), 0);

  h.setEnabled(true);
  assert.equal(h.getCaptureListenersCount(), 1);
});
