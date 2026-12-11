/* Shared, dependency-free models. This file also runs in the MV3 worker. */
(() => {
  'use strict';
  const defaults = {
    enabled: false,
    theme: 'system',
    cursor: { enabled: false, style: 'arrow', color: '#0b57d0', borderColor: '#ffffff', size: 32 },
    caret: { enabled: false, style: 'bar', color: '#0b57d0', width: 3 },
    spotlight: { radius: 120, opacity: 0.6 },
    area: { opacity: 0.6, borderColor: '#67e8c5', borderWidth: 2 },
    laser: { color: '#ef4444', radius: 6, trailLength: 18 },
    ripple: { enabled: true, leftColor: '#ef4444', rightColor: '#60a5fa', radius: 35, duration: 650 },
    pen: { color: '#facc15', width: 4, opacity: 0.8, triggerKey: 'Shift' },
    zoom: { scale: 2, minScale: 1, maxScale: 5 },
    keycast: { enabled: false, duration: 2000 },
    gesture: { enabled: true },
    shortcuts: { toggleSpotlight: 'S', toggleAreaSpotlight: 'A', toggleLaser: 'L', togglePen: 'P', toggleZoom: 'M', undoDrawing: 'Z', redoDrawing: 'Y', clearDrawing: 'C' }
  };
  const cursorStyles = [
    { id: 'arrow', label: '標準矢印' },
    { id: 'ring', label: 'リング付き' },
    { id: 'dot', label: 'ドット' },
    { id: 'crosshair', label: 'クロスヘア' },
    { id: 'neon', label: 'ネオン矢印' }
  ];
  const cursorPresets = [
    { label: 'ブルー', color: '#0b57d0', borderColor: '#ffffff' },
    { label: 'レッド', color: '#ef4444', borderColor: '#ffffff' },
    { label: 'エメラルド', color: '#10b981', borderColor: '#ffffff' },
    { label: 'アンバー', color: '#f59e0b', borderColor: '#111827' },
    { label: 'パープル', color: '#8b5cf6', borderColor: '#ffffff' },
    { label: 'ピンク', color: '#ec4899', borderColor: '#ffffff' },
    { label: 'ブラック', color: '#111827', borderColor: '#ffffff' },
    { label: 'ホワイト', color: '#ffffff', borderColor: '#111827' }
  ];
  const caretStyles = [
    { id: 'bar', label: '標準バー' },
    { id: 'thick', label: '太バー' },
    { id: 'glow', label: 'ネオングロー' },
    { id: 'beacon', label: 'ピン付きバー' },
    { id: 'serif', label: 'Iビーム' }
  ];
  const caretPresets = [
    { label: 'ブルー', color: '#0b57d0' },
    { label: 'レッド', color: '#ef4444' },
    { label: 'エメラルド', color: '#10b981' },
    { label: 'アンバー', color: '#f59e0b' },
    { label: 'パープル', color: '#8b5cf6' },
    { label: 'ピンク', color: '#ec4899' },
    { label: 'シアン', color: '#06b6d4' },
    { label: 'ブラック', color: '#111827' }
  ];
  const textEditableSelectors = [
    'input:not([type]):not(:disabled)',
    'input[type="text"]:not(:disabled)',
    'input[type="search"]:not(:disabled)',
    'input[type="email"]:not(:disabled)',
    'input[type="url"]:not(:disabled)',
    'input[type="tel"]:not(:disabled)',
    'input[type="password"]:not(:disabled)',
    'input[type="number"]:not(:disabled)',
    'input[type="date"]:not(:disabled)',
    'input[type="datetime-local"]:not(:disabled)',
    'input[type="month"]:not(:disabled)',
    'input[type="time"]:not(:disabled)',
    'input[type="week"]:not(:disabled)',
    'textarea:not(:disabled)',
    '[contenteditable=""]', '[contenteditable=""] *',
    '[contenteditable="true"]', '[contenteditable="true"] *',
    '[contenteditable="plaintext-only"]', '[contenteditable="plaintext-only"] *'
  ];
  const labels = {
    toggleSpotlight: 'スポットライト', toggleAreaSpotlight: 'エリアスポットライト',
    toggleLaser: 'レーザーポインター', togglePen: '手書きペン', toggleZoom: 'ズーム',
    undoDrawing: '元に戻す', redoDrawing: 'やり直す', clearDrawing: '全消去'
  };
  const limits = {
    'cursor.size': [20, 64],
    'caret.width': [2, 8],
    'spotlight.radius': [30, 400], 'spotlight.opacity': [0.1, 0.95],
    'area.opacity': [0.1, 0.95], 'area.borderWidth': [0, 10],
    'laser.radius': [2, 20], 'laser.trailLength': [4, 60],
    'ripple.radius': [10, 100], 'ripple.duration': [200, 2000],
    'pen.width': [1, 30], 'pen.opacity': [0.1, 1],
    'zoom.scale': [1, 5], 'zoom.minScale': [1, 3], 'zoom.maxScale': [1, 5],
    'keycast.duration': [500, 5000]
  };
  function normalize(value = {}) {
    if (!value || typeof value !== 'object') value = {};
    const config = structuredClone(defaults);
    if (typeof value.enabled === 'boolean') config.enabled = value.enabled;
    if (['system', 'light', 'dark'].includes(value.theme)) config.theme = value.theme;
    for (const [section, model] of Object.entries(defaults)) {
      if (!model || typeof model !== 'object' || !value[section] || typeof value[section] !== 'object') continue;
      for (const [key, fallback] of Object.entries(model)) {
        const input = value[section][key];
        const bound = limits[`${section}.${key}`];
        if (bound && typeof input === 'number' && Number.isFinite(input)) config[section][key] = Math.max(bound[0], Math.min(bound[1], input));
        else if (typeof fallback === 'boolean' && typeof input === 'boolean') config[section][key] = input;
        else if (/color/i.test(key) && typeof input === 'string' && /^#[0-9a-f]{6}$/i.test(input)) config[section][key] = input;
        else if (section === 'cursor' && key === 'style' && cursorStyles.some(item => item.id === input)) config[section][key] = input;
        else if (section === 'caret' && key === 'style' && caretStyles.some(item => item.id === input)) config[section][key] = input;
        else if (key === 'triggerKey' && ['Shift', 'Alt', 'Control', 'Space', 'None'].includes(input)) config[section][key] = input;
        else if (section === 'shortcuts' && typeof input === 'string' && /^[A-Z]$/.test(input)) config[section][key] = input;
      }
    }
    config.cursor.size = Math.round(config.cursor.size);
    config.caret.width = Math.round(config.caret.width);
    config.zoom.maxScale = Math.max(config.zoom.minScale, config.zoom.maxScale);
    config.zoom.scale = Math.max(config.zoom.minScale, Math.min(config.zoom.maxScale, config.zoom.scale));
    // Duplicate page shortcuts revert together, rather than shadowing an action.
    if (new Set(Object.values(config.shortcuts)).size !== Object.keys(config.shortcuts).length) config.shortcuts = { ...defaults.shortcuts };
    return config;
  }
  function recognizeGesture(points) {
    if (points.length < 2) return null;
    const first = points[0], last = points.at(-1);
    let minX = first.x, maxX = first.x, minY = first.y, maxY = first.y;
    let reversals = 0, direction = 0, travel = 0;
    for (let i = 1; i < points.length; i++) {
      const p = points[i], before = points[i - 1], dx = p.x - before.x;
      minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
      minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
      travel += Math.hypot(dx, p.y - before.y);
      if (Math.abs(dx) > 4) { const sign = Math.sign(dx); if (direction && direction !== sign) reversals++; direction = sign; }
    }
    const width = maxX - minX, height = maxY - minY;
    if (width > 80 && height < width * 0.5 && reversals >= 3) return 'clearDrawing';
    if (width >= 48 && height < width * 0.35 && reversals <= 1 && Math.abs(last.x - first.x) > width * 0.8) return last.x < first.x ? 'undoDrawing' : 'redoDrawing';
    if (points.length < 5 || width < 45 || height < 40 || last.x - first.x < width * 0.65 || travel > (width + height) * 2) return null;
    const bottomIndex = points.findIndex(p => p.y === maxY);
    if (bottomIndex < 1 || bottomIndex >= points.length - 1) return null;
    const bottom = points[bottomIndex];
    if (bottom.x <= first.x + width * 0.15 || bottom.x >= last.x - width * 0.15 || maxY - first.y < height * 0.65 || maxY - last.y < height * 0.55) return null;
    let wrongTravel = 0;
    for (let i = 1; i < points.length; i++) {
      const dy = points[i].y - points[i - 1].y;
      if ((i <= bottomIndex && dy < 0) || (i > bottomIndex && dy > 0)) wrongTravel += Math.abs(dy);
    }
    return wrongTravel < height * 0.25 ? 'togglePen' : null;
  }
  function rectBetween(a, b) { return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(a.x - b.x), height: Math.abs(a.y - b.y) }; }
  function zoomRect(x, y, scale, width, height) {
    const w = width / scale, h = height / scale;
    return { x: Math.max(0, Math.min(width - w, x - w / 2)), y: Math.max(0, Math.min(height - h, y - h / 2)), width: w, height: h };
  }
  // カーソル形状と色設定からSVGデータURIとホットスポットを生成する
  function buildCursorSvg(cursorConfig, variant = 'default') {
    const normalized = normalize({ cursor: cursorConfig }).cursor;
    const { style, color, borderColor, size } = normalized;
    let body = '';
    let baseX = 4;
    let baseY = 3;

    if (variant === 'pointer') {
      baseX = 12;
      baseY = 3;
      const handPath = 'M10.5 3.5a2 2 0 0 1 4 0v9h1.2a2 2 0 0 1 2 2v1h1.1a2 2 0 0 1 2 2v1.2h.7a2 2 0 0 1 2 2v4.3a7.5 7.5 0 0 1-7.5 7.5h-2.8a7.2 7.2 0 0 1-5.8-2.9l-3.4-4.7a1.9 1.9 0 0 1 3-2.3l2 2.2V3.5z';
      if (style === 'neon') {
        body += `<path d="${handPath}" fill="none" stroke="${color}" stroke-width="4.5" stroke-linejoin="round" opacity="0.45"/>`;
      }
      if (style === 'ring') {
        body += `<circle cx="12.5" cy="4.5" r="5" fill="none" stroke="${borderColor}" stroke-width="3.2" opacity="0.9"/><circle cx="12.5" cy="4.5" r="5" fill="none" stroke="${color}" stroke-width="1.6"/>`;
      }
      body += `<path d="${handPath}" fill="${color}" stroke="${borderColor}" stroke-width="2" stroke-linejoin="round"/>`;
    } else if (variant === 'text') {
      baseX = 16;
      baseY = 16;
      const textPaths = '<path d="M11 6h10M11 26h10M16 6v20"/>';
      body += `<g fill="none" stroke="${borderColor}" stroke-width="4.5" stroke-linecap="round">${textPaths}</g>`;
      body += `<g fill="none" stroke="${color}" stroke-width="2.2" stroke-linecap="round">${textPaths}</g>`;
    } else if (style === 'ring') {
      baseX = 11;
      baseY = 11;
      body = `<circle cx="11" cy="11" r="8.5" fill="none" stroke="${borderColor}" stroke-width="3.8" opacity="0.9"/><circle cx="11" cy="11" r="8.5" fill="none" stroke="${color}" stroke-width="2"/><path d="M11 11L11 27L15.5 22.8L18.8 29.2L21.5 28L18.2 21.6L24.5 21.6Z" fill="${color}" stroke="${borderColor}" stroke-width="1.8" stroke-linejoin="round"/>`;
    } else if (style === 'dot') {
      baseX = 16;
      baseY = 16;
      body = `<circle cx="16" cy="16" r="7.5" fill="${color}" stroke="${borderColor}" stroke-width="2.6"/><circle cx="16" cy="16" r="1.8" fill="${borderColor}"/>`;
    } else if (style === 'crosshair') {
      baseX = 16;
      baseY = 16;
      const cross = '<path d="M16 4v7M16 21v7M4 16h7M21 16h7"/>';
      body = `<g fill="none" stroke="${borderColor}" stroke-width="4.4" stroke-linecap="round">${cross}<circle cx="16" cy="16" r="6"/></g><g fill="none" stroke="${color}" stroke-width="2.2" stroke-linecap="round">${cross}<circle cx="16" cy="16" r="6"/></g><circle cx="16" cy="16" r="2" fill="${color}"/>`;
    } else {
      baseX = 4;
      baseY = 3;
      const arrowPath = 'M4 3L4 24L9.5 18.8L13.5 27.5L16.8 26L12.8 17.5L20.5 17.5Z';
      if (style === 'neon') {
        body += `<path d="${arrowPath}" fill="none" stroke="${color}" stroke-width="4.8" stroke-linejoin="round" opacity="0.45"/>`;
      }
      body += `<path d="${arrowPath}" fill="${color}" stroke="${borderColor}" stroke-width="2" stroke-linejoin="round"/>`;
    }

    const hotspotX = Math.max(0, Math.min(size - 1, Math.round((baseX / 32) * size)));
    const hotspotY = Math.max(0, Math.min(size - 1, Math.round((baseY / 32) * size)));
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 32 32">${body}</svg>`;
    return {
      svg,
      dataUri: `data:image/svg+xml,${encodeURIComponent(svg)}`,
      hotspotX,
      hotspotY,
      size
    };
  }
  // ページ全体またはプレビュー領域向けのカスタムカーソルCSSを生成する
  function buildCursorCss(cursorConfig, scopeSelector = '') {
    const normalized = normalize({ cursor: cursorConfig }).cursor;
    const scope = typeof scopeSelector === 'string' ? scopeSelector.trim() : '';
    if (!scope && !normalized.enabled) return '';

    const def = buildCursorSvg(normalized, 'default');
    const ptr = buildCursorSvg(normalized, 'pointer');
    const txt = buildCursorSvg(normalized, 'text');
    const rule = (item, fallback) => `url("${item.dataUri}") ${item.hotspotX} ${item.hotspotY}, ${fallback} !important`;

    if (scope) {
      return [
        `${scope}, ${scope} * { cursor: ${rule(def, 'auto')}; }`,
        `${scope} [data-preview-cursor="pointer"], ${scope} [data-preview-cursor="pointer"] * { cursor: ${rule(ptr, 'pointer')}; }`,
        `${scope} [data-preview-cursor="text"], ${scope} [data-preview-cursor="text"] * { cursor: ${rule(txt, 'text')}; }`
      ].join('\n');
    }

    const pointerSelectors = [
      'a[href]', 'a[href] *',
      'button:not(:disabled)', 'button:not(:disabled) *',
      'summary', 'summary *',
      'label[for]', 'label[for] *',
      'select:not(:disabled)',
      '[role="button"]:not([aria-disabled="true"])', '[role="button"]:not([aria-disabled="true"]) *',
      '[role="link"]', '[role="link"] *',
      '[role="tab"]', '[role="tab"] *',
      '[role="menuitem"]', '[role="menuitem"] *',
      'input[type="button"]:not(:disabled)',
      'input[type="submit"]:not(:disabled)',
      'input[type="reset"]:not(:disabled)',
      'input[type="checkbox"]:not(:disabled)',
      'input[type="radio"]:not(:disabled)',
      'input[type="range"]:not(:disabled)',
      'input[type="color"]:not(:disabled)',
      'input[type="file"]:not(:disabled)'
    ].join(', ');

    const textSelectors = textEditableSelectors.join(', ');

    return [
      `html, body, * { cursor: ${rule(def, 'auto')}; }`,
      `${pointerSelectors} { cursor: ${rule(ptr, 'pointer')}; }`,
      `${textSelectors} { cursor: ${rule(txt, 'text')}; }`
    ].join('\n');
  }
  // テキスト入力欄向けキャレット色CSSを生成する
  function buildCaretCss(caretConfig, scopeSelector = '') {
    const normalized = normalize({ caret: caretConfig }).caret;
    const scope = typeof scopeSelector === 'string' ? scopeSelector.trim() : '';
    if (!scope && !normalized.enabled) return '';

    if (scope) {
      return `${scope} input, ${scope} textarea, ${scope} [contenteditable] { caret-color: ${normalized.color} !important; }`;
    }

    const rules = [
      `:where(${textEditableSelectors.join(', ')}) { caret-color: ${normalized.color} !important; }`
    ];
    if (normalized.style !== 'bar') {
      rules.push('html [data-presenter-caret-hidden="true"], html [data-presenter-caret-hidden="true"] * { caret-color: transparent !important; }');
    }
    return rules.join('\n');
  }
  // キャレットオーバーレイの表示スタイルを計算する（文字幅非依存スタイル）
  function getCaretIndicatorStyle(caretConfig, rect = {}) {
    const normalized = normalize({ caret: caretConfig }).caret;
    const { style, color, width: w } = normalized;
    const left = Math.round((Number.isFinite(rect?.left) ? rect.left : 0) * 100) / 100;
    const rawTop = Math.round((Number.isFinite(rect?.top) ? rect.top : 0) * 100) / 100;
    const h = Math.max(12, Math.round(Number.isFinite(rect?.height) ? rect.height : 18));
    const barRadius = `${Math.min(4, Math.ceil(w / 2))}px`;

    if (style === 'thick' || style === 'beacon') {
      return { variant: style, color, strokeWidth: w, left, top: rawTop, width: w, height: h, background: color, border: 'none', borderRadius: barRadius, boxShadow: 'none', opacity: 1 };
    }
    if (style === 'glow') {
      return { variant: 'glow', color, strokeWidth: w, left, top: rawTop, width: w, height: h, background: color, border: 'none', borderRadius: barRadius, boxShadow: `0 0 ${w * 2 + 4}px ${color}, 0 0 ${w + 2}px ${color}`, opacity: 1 };
    }
    if (style === 'serif') {
      return { variant: 'serif', color, strokeWidth: w, left, top: rawTop, width: w, height: h, background: color, border: 'none', borderRadius: '1px', boxShadow: 'none', opacity: 1 };
    }
    return { variant: 'bar', color, strokeWidth: w, left, top: rawTop, width: 2, height: h, background: color, border: 'none', borderRadius: '1px', boxShadow: 'none', opacity: 1 };
  }
  globalThis.PresenterCore = Object.freeze({ defaults, cursorStyles, cursorPresets, caretStyles, caretPresets, labels, limits, normalize, recognizeGesture, rectBetween, zoomRect, buildCursorSvg, buildCursorCss, buildCaretCss, getCaretIndicatorStyle });
})();
