// --- AIチャット誤送信防止 (Enterで改行、Ctrl+Enterで送信) ---
(() => {
  if (globalThis.__aiEnterGuardLoaded) return;
  globalThis.__aiEnterGuardLoaded = true;

  /**
   * Enterキー（テンキーを含む）かどうかを判定します。
   */
  function isEnterKey(event) {
    return event.key === "Enter" || event.code === "Enter" || event.code === "NumpadEnter";
  }

  /**
   * 合成KeyboardEventを発火し、キャンセルされなかったかどうか（true = 未キャンセル）を返します。
   */
  function dispatchEnter(target, options = {}) {
    return target.dispatchEvent(new KeyboardEvent("keydown", {
      key: "Enter",
      code: "Enter",
      keyCode: 13,
      which: 13,
      bubbles: true,
      cancelable: true,
      composed: true,
      ...options,
    }));
  }

  /**
   * イベント発生元のElementを取得します（Shadow DOMやテキストノードにも対応）。
   */
  function getEventElement(event) {
    const path = typeof event.composedPath === "function" ? event.composedPath() : null;
    if (Array.isArray(path)) {
      for (const node of path) {
        if (node && node.nodeType === 1) return node;
      }
    }
    const target = event.target;
    if (!target) return null;
    if (target.nodeType === 1) return target;
    return target.parentElement || null;
  }

  /**
   * 要素自身または祖先から、指定セレクタに一致する編集可能要素を解決します。
   */
  function resolveEditable(el, selectors) {
    if (!el || typeof el.closest !== "function") return null;
    return el.closest(selectors);
  }

  function isCursorAgentsPath(url) {
    try {
      const { pathname } = new URL(url);
      return /^\/(?:[a-z]{2}(?:-[A-Za-z]{2})?\/)?agents(?:\/|$)/.test(pathname);
    } catch (e) {
      return false;
    }
  }

  const GENERIC_EDITABLE_SELECTORS =
    'textarea, [contenteditable="true"], [contenteditable="plaintext-only"], [role="textbox"][contenteditable]';

  const CHATGPT_BEHAVIOR = {
    resolveTarget(el) {
      return resolveEditable(el, '#prompt-textarea, [contenteditable="true"], textarea');
    },
    submitSelectors: [
      "#composer-submit-button",
      'button[data-testid="send-button"]',
      'button[data-testid="fruitjuice-send-button"]',
      'button[aria-label*="送信"]',
      'button[aria-label*="Send"]',
      'button[type="submit"]',
    ],
  };

  const PERPLEXITY_BEHAVIOR = {
    resolveTarget(el) {
      return resolveEditable(el, GENERIC_EDITABLE_SELECTORS);
    },
    submitSelectors: [
      'button[aria-label*="Submit"]',
      'button[aria-label*="送信"]',
      'button[aria-label*="Send"]',
      'button[type="submit"]',
    ],
  };

  const SITE_BEHAVIORS = {
    "chatgpt.com": CHATGPT_BEHAVIOR,
    "chat.openai.com": CHATGPT_BEHAVIOR,

    "claude.ai": {
      resolveTarget(el) {
        return resolveEditable(el, '.ProseMirror[contenteditable="true"], [contenteditable="true"], textarea');
      },
      submitSelectors: [
        'button[aria-label*="送信"]',
        'button[aria-label*="Send"]',
        'button[type="submit"]',
      ],
    },

    "gemini.google.com": {
      resolveTarget(el) {
        return resolveEditable(
          el,
          '.ql-editor[contenteditable="true"], [contenteditable="true"][role="textbox"], [contenteditable="true"], textarea'
        );
      },
      submitSelectors: [
        "button.send-button",
        'button[aria-label*="プロンプトを送信"]',
        'button[aria-label*="送信"]',
        'button[aria-label*="Send"]',
      ],
    },

    "copilot.microsoft.com": {
      resolveTarget(el) {
        return resolveEditable(el, GENERIC_EDITABLE_SELECTORS);
      },
      submitSelectors: [
        'button[data-testid="submit-button"]',
        'button[aria-label*="送信"]',
        'button[aria-label*="Submit"]',
        'button[aria-label*="Send"]',
        'button[type="submit"]',
      ],
    },

    "m365.cloud.microsoft": {
      resolveTarget(el, url) {
        if (!url.startsWith("https://m365.cloud.microsoft/chat")) return null;
        return resolveEditable(el, '#m365-chat-editor-target-element, [contenteditable="true"], textarea');
      },
      submitSelectors: [
        'button[aria-label*="送信"]',
        'button[aria-label*="Send"]',
        'button[type="submit"]',
      ],
    },

    "chat.deepseek.com": {
      resolveTarget(el) {
        return resolveEditable(el, GENERIC_EDITABLE_SELECTORS);
      },
      submitSelectors: [
        'div[role="button"][aria-disabled]',
        'button[aria-label*="送信"]',
        'button[aria-label*="Send"]',
        'button[type="submit"]',
      ],
    },

    "grok.com": {
      resolveTarget(el) {
        return resolveEditable(el, GENERIC_EDITABLE_SELECTORS);
      },
      submitSelectors: [
        'button[type="submit"]',
        'button[aria-label*="送信"]',
        'button[aria-label*="Send"]',
        'button[aria-label*="Submit"]',
      ],
    },

    "perplexity.ai": PERPLEXITY_BEHAVIOR,
    "www.perplexity.ai": PERPLEXITY_BEHAVIOR,

    "chat.mistral.ai": {
      resolveTarget(el) {
        return resolveEditable(el, '.ProseMirror[contenteditable="true"], [contenteditable="true"], textarea');
      },
      submitSelectors: [
        'button[type="submit"]',
        'button[aria-label*="送信"]',
        'button[aria-label*="Send"]',
      ],
    },

    "notebooklm.google.com": {
      resolveTarget(el) {
        return resolveEditable(el, "textarea.query-box-input, query-box textarea");
      },
      submitSelectors: [
        'query-box form button[type="submit"]',
        "button.submit-button",
        'button[aria-label*="送信"]',
        'button[aria-label*="Submit"]',
      ],
    },

    "github.com": {
      resolveTarget(el, url) {
        if (!url.startsWith("https://github.com/copilot") && !url.startsWith("https://github.com/spark")) {
          return null;
        }
        return resolveEditable(el, GENERIC_EDITABLE_SELECTORS);
      },
      submitSelectors: [
        'button[type="submit"]',
        'button[aria-label*="Send"]',
        'button[aria-label*="送信"]',
      ],
    },

    "poe.com": {
      resolveTarget(el) {
        return resolveEditable(el, GENERIC_EDITABLE_SELECTORS);
      },
      submitSelectors: [
        'button[class*="SendButton"]',
        'button[aria-label*="Send"]',
        'button[aria-label*="送信"]',
        'button[type="submit"]',
      ],
    },

    "v0.app": {
      resolveTarget(el) {
        return resolveEditable(el, '.ProseMirror[contenteditable="true"], [contenteditable="true"], textarea');
      },
      submitSelectors: [
        'button[data-testid="prompt-form-send-button"]',
        'button[type="submit"]',
        'button[aria-label*="Send"]',
        'button[aria-label*="送信"]',
      ],
    },

    "cursor.com": {
      resolveTarget(el, url) {
        if (!isCursorAgentsPath(url)) return null;
        return resolveEditable(
          el,
          '[contenteditable="true"][data-lexical-editor="true"][role="textbox"], [contenteditable="true"][role="textbox"], textarea'
        );
      },
      submitSelectors: [
        'button[type="submit"]',
        'button[aria-label*="Send"]',
        'button[aria-label*="送信"]',
      ],
    },
  };

  /**
   * 送信ボタンを近傍コンテナ優先・ドキュメント全体の順で探索し、状態を返します。
   */
  function findSubmitButton(editable, selectors) {
    const scope = editable.closest?.('form, [role="form"], query-box, main, .input-area') || null;
    const roots = scope ? [scope, document] : [document];

    for (const root of roots) {
      for (const selector of selectors) {
        const button = root.querySelector?.(selector);
        if (!button) continue;
        const isDisabled = Boolean(button.disabled) || button.getAttribute?.("aria-disabled") === "true";
        return { status: isDisabled ? "disabled" : "enabled", button };
      }
    }
    return { status: "not_found", button: null };
  }

  /**
   * 素のEnter押下時：サイト側の送信リスナーを遮断し、改行を行います。
   */
  function handlePlainEnter(event, editable) {
    event.stopImmediatePropagation();

    if (editable.tagName === "TEXTAREA") {
      // textareaではブラウザ標準の改行・スクロール・履歴動作を維持するためpreventDefaultしない
      return;
    }

    event.preventDefault();
    const notCancelled = dispatchEnter(editable, { shiftKey: true });
    if (notCancelled && typeof document.execCommand === "function") {
      document.execCommand("insertLineBreak");
    }
  }

  /**
   * Ctrl+Enter / Cmd+Enter押下時：送信ボタンを押下（未検出時のみ合成Enter）します。
   */
  function handleCtrlEnterSubmit(event, editable, behavior) {
    event.preventDefault();
    event.stopImmediatePropagation();

    const { status, button } = findSubmitButton(editable, behavior.submitSelectors || []);
    if (status === "enabled" && button) {
      button.click();
      return;
    }
    if (status === "disabled") {
      return;
    }
    dispatchEnter(editable, {});
  }

  function handleKeyDown(event) {
    if (event.isComposing || event.keyCode === 229 || !event.isTrusted) return;
    if (!isEnterKey(event)) return;
    if (event.shiftKey || event.altKey) return;

    const hostname = window.location.hostname;
    const behavior = SITE_BEHAVIORS[hostname];
    if (!behavior) return;

    const el = getEventElement(event);
    const editable = behavior.resolveTarget(el, window.location.href);
    if (!editable) return;

    const isCtrlOrMetaEnter = event.ctrlKey || event.metaKey;
    if (isCtrlOrMetaEnter) {
      handleCtrlEnterSubmit(event, editable, behavior);
    } else {
      handlePlainEnter(event, editable);
    }
  }

  // chrome.storage の設定に応じてリスナーを登録/解除
  let isEnabled = false;

  function enable() {
    if (!isEnabled) {
      window.addEventListener("keydown", handleKeyDown, { capture: true });
      isEnabled = true;
    }
  }

  function disable() {
    if (isEnabled) {
      window.removeEventListener("keydown", handleKeyDown, { capture: true });
      isEnabled = false;
    }
  }

  // 初期値の読み込み（デフォルトON）
  chrome.storage.local.get({ aiEnterGuard: true }, (result) => {
    if (result.aiEnterGuard) {
      enable();
    }
  });

  // 設定変更を監視
  chrome.storage.onChanged.addListener((changes, namespace) => {
    if (namespace === "local" && changes.aiEnterGuard) {
      if (changes.aiEnterGuard.newValue) {
        enable();
      } else {
        disable();
      }
    }
  });
})();
