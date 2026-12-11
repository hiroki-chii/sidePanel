'use strict';
let config = PresenterCore.normalize(), saveQueue = Promise.resolve(), statusTimer;
const fields = {
  cursor: [['color', 'カーソルの色', 'color'], ['borderColor', '枠線の色', 'color'], ['size', 'カーソルの大きさ', 20, 64, 2, 'px']],
  caret: [['color', 'キャレットの色', 'color'], ['width', 'キャレットの太さ', 2, 8, 1, 'px']],
  spotlight: [['radius', '光の半径', 30, 400, 5, 'px'], ['opacity', '背景の暗さ', .1, .95, .05, '%']],
  area: [['opacity', '背景の暗さ', .1, .95, .05, '%'], ['borderColor', '枠線の色', 'color'], ['borderWidth', '枠線の太さ', 0, 10, 1, 'px']],
  laser: [['color', 'レーザーの色', 'color'], ['radius', '光の半径', 2, 20, 1, 'px'], ['trailLength', '軌跡の長さ', 4, 60, 1, '']],
  ripple: [['leftColor', '左クリックの色', 'color'], ['rightColor', '右クリックの色', 'color'], ['radius', '波紋の大きさ', 10, 100, 5, 'px'], ['duration', '表示時間', 200, 2000, 50, 'ms']],
  pen: [['color', 'マーカーの色', 'color'], ['width', '線の太さ', 1, 30, 1, 'px'], ['opacity', '不透明度', .1, 1, .05, '%'], ['triggerKey', 'クリックなしで描くキー', 'select', [['Shift', 'Shift'], ['Alt', 'Alt'], ['Control', 'Ctrl'], ['Space', 'Space'], ['None', '使わない']]]],
  zoom: [['scale', '初期倍率', 1, 5, .1, '×'], ['minScale', '最小倍率', 1, 3, .1, '×'], ['maxScale', '最大倍率', 1, 5, .1, '×']],
  keycast: [['duration', '表示時間', 500, 5000, 100, 'ms']]
};
for (const [section, specs] of Object.entries(fields)) {
  const container = document.querySelector(`[data-fields="${section}"]`);
  for (const [key, title, min, max, step, unit] of specs) {
    const id = `${section}.${key}`, wrapper = document.createElement('div');
    if (min === 'color') { wrapper.className = 'inline-field'; wrapper.innerHTML = `<label for="${id}">${title}</label><input id="${id}" data-field="${id}" type="color">`; }
    else if (min === 'select') { wrapper.className = 'inline-field'; wrapper.innerHTML = `<label for="${id}">${title}</label><select id="${id}" data-field="${id}">${max.map(([v, label]) => `<option value="${v}">${label}</option>`).join('')}</select>`; }
    else { wrapper.className = 'field'; wrapper.innerHTML = `<div class="field-top"><label for="${id}">${title}</label><output for="${id}" data-output="${id}" data-unit="${unit}"></output></div><input id="${id}" data-field="${id}" type="range" min="${min}" max="${max}" step="${step}">`; }
    container.append(wrapper);
  }
}
for (const [action, title] of Object.entries(PresenterCore.labels)) {
  const row = document.createElement('label'); row.className = 'shortcut-row'; row.innerHTML = `<span>${title}</span><span class="shortcut-select"><span class="pill">Ctrl + Shift</span><select data-field="shortcuts.${action}" aria-label="${title}のキー">${'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').map(k => `<option value="${k}">${k}</option>`).join('')}</select></span>`; document.querySelector('#shortcuts').append(row);
}
// スタイル選択ボタンとカラープリセットを生成する
const styleGrid = document.querySelector('#cursor-style-grid');
for (const item of PresenterCore.cursorStyles) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'cursor-style-btn';
  button.dataset.cursorStyle = item.id;
  button.setAttribute('aria-pressed', 'false');
  button.innerHTML = `<img class="cursor-style-thumb" alt=""><span class="cursor-style-name">${item.label}</span>`;
  button.addEventListener('click', () => save(c => { c.cursor.style = item.id; }));
  styleGrid.append(button);
}
const colorPresets = document.querySelector('#cursor-color-presets');
for (const preset of PresenterCore.cursorPresets) {
  const swatch = document.createElement('button');
  swatch.type = 'button';
  swatch.className = 'color-swatch';
  swatch.dataset.presetColor = preset.color;
  swatch.dataset.presetBorder = preset.borderColor;
  swatch.title = preset.label;
  swatch.setAttribute('aria-label', `${preset.label}に設定`);
  swatch.setAttribute('aria-pressed', 'false');
  swatch.style.setProperty('--swatch-color', preset.color);
  swatch.style.setProperty('--swatch-border', preset.borderColor);
  swatch.addEventListener('click', () => save(c => { c.cursor.color = preset.color; c.cursor.borderColor = preset.borderColor; }));
  colorPresets.append(swatch);
}
const cursorPreviewStyle = document.createElement('style');
cursorPreviewStyle.id = 'cursor-preview-style';
document.head.append(cursorPreviewStyle);
// キャレットのスタイル選択ボタンとカラープリセットを生成する
const caretStyleGrid = document.querySelector('#caret-style-grid');
for (const item of PresenterCore.caretStyles) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'cursor-style-btn';
  button.dataset.caretStyle = item.id;
  button.setAttribute('aria-pressed', 'false');
  button.innerHTML = `<span class="caret-style-thumb"><span class="caret-style-icon" data-caret-icon="${item.id}"></span></span><span class="cursor-style-name">${item.label}</span>`;
  button.addEventListener('click', () => save(c => { c.caret.style = item.id; }));
  caretStyleGrid.append(button);
}
const caretColorPresets = document.querySelector('#caret-color-presets');
for (const preset of PresenterCore.caretPresets) {
  const swatch = document.createElement('button');
  swatch.type = 'button';
  swatch.className = 'color-swatch';
  swatch.dataset.presetColor = preset.color;
  swatch.title = preset.label;
  swatch.setAttribute('aria-label', `${preset.label}に設定`);
  swatch.setAttribute('aria-pressed', 'false');
  swatch.style.setProperty('--swatch-color', preset.color);
  swatch.style.setProperty('--swatch-border', '#ffffff');
  swatch.addEventListener('click', () => save(c => { c.caret.color = preset.color; }));
  caretColorPresets.append(swatch);
}
const caretPreviewStyle = document.createElement('style');
caretPreviewStyle.id = 'caret-preview-style';
document.head.append(caretPreviewStyle);
function applyCaretPreviewStyle(node, style) {
  node.setAttribute('data-caret-variant', style.variant);
  node.style.setProperty('--caret-color', style.color);
  node.style.setProperty('--caret-width', `${style.strokeWidth}px`);
  node.style.width = `${style.width}px`;
  node.style.height = `${style.height}px`;
  node.style.background = style.background;
  node.style.border = style.border;
  node.style.borderRadius = style.borderRadius;
  node.style.boxShadow = style.boxShadow;
}
function reportError(text) { const message = document.querySelector('#settings-message'); message.textContent = text; message.hidden = !text; }
function render() {
  applyTheme(uiTheme);
  const power = document.querySelector('#power'); power.setAttribute('aria-pressed', String(config.enabled)); power.setAttribute('aria-label', config.enabled ? '全機能をOFF' : '機能を有効にする'); power.title = power.getAttribute('aria-label');
  const status = document.querySelector('#status'); status.textContent = config.enabled ? '使用可能' : 'すべてOFF'; status.classList.toggle('off', !config.enabled);
  for (const node of document.querySelectorAll('[data-field]')) {
    const [section, key] = node.dataset.field.split('.'); node.value = config[section][key];
    const output = document.querySelector(`[data-output="${node.dataset.field}"]`);
    if (output) { const value = config[section][key], unit = output.dataset.unit; output.value = unit === '%' ? `${Math.round(value * 100)}%` : unit === '×' ? `${value.toFixed(1)}×` : `${value}${unit ? ' ' + unit : ''}`; node.setAttribute('aria-valuetext', output.value); }
  }
  for (const button of document.querySelectorAll('[data-setting]')) { const [section, key] = button.dataset.setting.split('.'); button.setAttribute('aria-checked', String(config[section][key])); }
  // カーソルスタイル選択・プリセット・ライブプレビューを更新する
  for (const button of document.querySelectorAll('[data-cursor-style]')) {
    const styleId = button.dataset.cursorStyle;
    button.setAttribute('aria-pressed', String(config.cursor.style === styleId));
    const thumb = button.querySelector('.cursor-style-thumb');
    if (thumb) thumb.src = PresenterCore.buildCursorSvg({ ...config.cursor, style: styleId, size: 28 }, 'default').dataUri;
  }
  for (const swatch of document.querySelectorAll('#cursor-color-presets .color-swatch')) {
    const matched = swatch.dataset.presetColor.toLowerCase() === config.cursor.color.toLowerCase() &&
      swatch.dataset.presetBorder.toLowerCase() === config.cursor.borderColor.toLowerCase();
    swatch.setAttribute('aria-pressed', String(matched));
  }
  const previewSvg = PresenterCore.buildCursorSvg(config.cursor, 'default');
  for (const img of document.querySelectorAll('[data-cursor-preview-icon]')) {
    img.src = previewSvg.dataUri;
    img.width = previewSvg.size;
    img.height = previewSvg.size;
  }
  cursorPreviewStyle.textContent = PresenterCore.buildCursorCss(config.cursor, '#cursor-preview-stage');
  // キャレットスタイル選択・プリセット・ライブプレビューを更新する
  for (const button of document.querySelectorAll('[data-caret-style]')) {
    const styleId = button.dataset.caretStyle;
    button.setAttribute('aria-pressed', String(config.caret.style === styleId));
    const icon = button.querySelector('[data-caret-icon]');
    if (icon) {
      applyCaretPreviewStyle(icon, PresenterCore.getCaretIndicatorStyle({ ...config.caret, style: styleId, width: 3 }, { left: 0, top: 0, height: 18 }));
    }
  }
  for (const swatch of document.querySelectorAll('#caret-color-presets .color-swatch')) {
    const matched = swatch.dataset.presetColor.toLowerCase() === config.caret.color.toLowerCase();
    swatch.setAttribute('aria-pressed', String(matched));
  }
  const caretIndicatorStyle = PresenterCore.getCaretIndicatorStyle(config.caret, { left: 0, top: 0, height: 20 });
  for (const indicator of document.querySelectorAll('[data-caret-preview-indicator]')) {
    applyCaretPreviewStyle(indicator, caretIndicatorStyle);
    indicator.classList.add('is-blinking');
  }
  caretPreviewStyle.textContent = PresenterCore.buildCaretCss(config.caret, '#caret-preview-stage');
  const isBarCaret = config.caret.style === 'bar';
  document.querySelector('[data-field="caret.width"]')?.closest('.field')?.classList.toggle('is-dimmed', isBarCaret);
}
function save(change) {
  document.querySelector('#save-status').textContent = '保存中…';
  saveQueue = saveQueue.then(async () => {
    const saved = await chrome.storage.local.get('config'), next = PresenterCore.normalize(saved.config);
    change(next); config = PresenterCore.normalize(next);
    await chrome.storage.local.set({ config }); reportError(''); render();
    document.querySelector('#save-status').textContent = '保存しました'; clearTimeout(statusTimer); statusTimer = setTimeout(() => { document.querySelector('#save-status').textContent = '設定は自動保存されます'; }, 1800);
  }).catch(() => { reportError('設定を保存できませんでした。時間をおいて再度お試しください。'); document.querySelector('#save-status').textContent = '保存できませんでした'; render(); });
  return saveQueue;
}
document.querySelectorAll('[data-field]').forEach(node => node.addEventListener('input', () => {
  const [section, key] = node.dataset.field.split('.'), value = node.type === 'range' ? Number(node.value) : node.value;
  if (section === 'shortcuts' && Object.entries(config.shortcuts).some(([name, assigned]) => name !== key && assigned === value)) { reportError('そのキーはすでに使われています。別のキーを選択してください。'); render(); return; }
  save(c => { c[section][key] = value; });
}));
document.querySelectorAll('[data-setting]').forEach(node => node.addEventListener('click', () => { const [section, key] = node.dataset.setting.split('.'); save(c => { c[section][key] = !c[section][key]; }); }));
document.querySelector('#theme').addEventListener('change', async event => {
  try { await chrome.storage.local.set({ theme: event.target.value }); reportError(''); }
  catch { reportError('表示テーマを保存できませんでした。時間をおいて再度お試しください。'); applyTheme(uiTheme); }
});
document.querySelector('#power').addEventListener('click', () => save(c => { c.enabled = !c.enabled; }));
document.querySelector('#chrome-shortcuts').addEventListener('click', () => chrome.tabs.create({ url: 'chrome://extensions/shortcuts' }));
document.querySelectorAll('[data-tab]').forEach(button => button.addEventListener('click', () => selectPanel(button.dataset.tab)));
function selectPanel(tab) {
  if (!['effects', 'drawing', 'controls', 'guide'].includes(tab)) tab = 'effects';
  for (const node of document.querySelectorAll('[data-panel]')) node.hidden = node.dataset.panel !== tab;
  for (const button of document.querySelectorAll('[data-tab]')) { const selected = button.dataset.tab === tab; button.classList.toggle('active', selected); if (selected) button.setAttribute('aria-current', 'page'); else button.removeAttribute('aria-current'); }
  history.replaceState(null, '', `#${tab}`);
}
document.querySelector('#reset').addEventListener('click', () => { document.querySelector('#reset-confirm').hidden = false; document.querySelector('#reset-apply').focus(); });
document.querySelector('#reset-cancel').addEventListener('click', () => { document.querySelector('#reset-confirm').hidden = true; document.querySelector('#reset').focus(); });
document.querySelector('#reset-apply').addEventListener('click', async () => {
  await save(c => { c.enabled = false; }); // Clear every tab before restoring defaults.
  await save(c => Object.assign(c, structuredClone(PresenterCore.defaults)));
  document.querySelector('#reset-confirm').hidden = true;
});
chrome.storage.onChanged.addListener(changes => { if (changes.config) { config = PresenterCore.normalize(changes.config.newValue); render(); } });
(async () => { const saved = await chrome.storage.local.get('config'); config = PresenterCore.normalize(saved.config); render(); selectPanel(location.hash.slice(1)); })();
