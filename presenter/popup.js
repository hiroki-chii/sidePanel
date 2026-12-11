'use strict';
let config = PresenterCore.normalize(), current = null, unavailable = false, busy = false;
let windowId, tabId, statusPort, revision = 0;
const modeFor = { toggleSpotlight: 'spotlight', toggleAreaSpotlight: 'area', toggleLaser: 'laser', togglePen: 'pen', toggleZoom: 'zoom' };
const message = document.querySelector('#message'), status = document.querySelector('#status'), power = document.querySelector('#power');
const cursorStyleSelect = document.querySelector('#popup-cursor-style');
const cursorPresetsContainer = document.querySelector('#popup-cursor-presets');
const cursorColorInput = document.querySelector('#popup-cursor-color');
function notify(text, error = false) { message.textContent = text; message.hidden = !text; message.classList.toggle('error', error); }
function toFriendlyError(error, fallback) {
  const msg = error?.message || '';
  return /[\u3040-\u30ff\u4e00-\u9faf]/.test(msg) ? msg : fallback;
}
for (const item of PresenterCore.cursorStyles) {
  const option = document.createElement('option');
  option.value = item.id;
  option.textContent = item.label;
  cursorStyleSelect.append(option);
}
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
  swatch.addEventListener('click', async () => {
    try { await updateConfig(c => { c.cursor.color = preset.color; c.cursor.borderColor = preset.borderColor; }); }
    catch (e) { notify(toFriendlyError(e, 'カーソル色を変更できませんでした。'), true); }
  });
  cursorPresetsContainer.append(swatch);
}
function render() {
  power.setAttribute('aria-pressed', String(config.enabled)); power.setAttribute('aria-label', config.enabled ? '全機能をOFF' : '機能を有効にする'); power.title = power.getAttribute('aria-label');
  status.textContent = unavailable ? '利用できません' : config.enabled ? '使用可能' : 'すべてOFF'; status.classList.toggle('off', unavailable || !config.enabled);
  for (const button of document.querySelectorAll('[data-action]')) {
    const action = button.dataset.action;
    button.disabled = unavailable || !current || !config.enabled || busy;
    if (modeFor[action]) {
      button.setAttribute('aria-pressed', String(!!current?.[modeFor[action]]));
      button.querySelector('.key').textContent = `Ctrl + Shift + ${config.shortcuts[action]}`;
    }
  }
  for (const button of document.querySelectorAll('[data-setting]')) {
    const [section, key] = button.dataset.setting.split('.');
    button.setAttribute('aria-checked', String(config[section][key]));
    button.disabled = button.dataset.independent === 'true' ? busy : (!config.enabled || busy);
  }
  cursorStyleSelect.value = config.cursor.style;
  cursorStyleSelect.disabled = busy;
  cursorColorInput.value = config.cursor.color;
  cursorColorInput.disabled = busy;
  for (const swatch of cursorPresetsContainer.querySelectorAll('.color-swatch')) {
    const matched = swatch.dataset.presetColor.toLowerCase() === config.cursor.color.toLowerCase() &&
      swatch.dataset.presetBorder.toLowerCase() === config.cursor.borderColor.toLowerCase();
    swatch.setAttribute('aria-pressed', String(matched));
    swatch.disabled = busy;
  }
}
async function updateConfig(change) {
  // Read immediately before writing, so another settings window's edits survive.
  const saved = await chrome.storage.local.get('config'); config = PresenterCore.normalize(saved.config); change(config); config = PresenterCore.normalize(config); await chrome.storage.local.set({ config }); render();
}
document.querySelector('#open-settings').addEventListener('click', () => chrome.runtime.openOptionsPage());
power.addEventListener('click', async () => { try { await updateConfig(c => { c.enabled = !c.enabled; }); if (!config.enabled) current = null; await refresh(); } catch (e) { notify(toFriendlyError(e, '設定を切り替えられませんでした。'), true); } });
document.querySelectorAll('[data-setting]').forEach(button => button.addEventListener('click', async () => {
  const [section, key] = button.dataset.setting.split('.'); try { await updateConfig(c => { c[section][key] = !c[section][key]; }); } catch (e) { notify(toFriendlyError(e, '設定を更新できませんでした。'), true); }
}));
cursorStyleSelect.addEventListener('change', async () => {
  try { await updateConfig(c => { c.cursor.style = cursorStyleSelect.value; }); }
  catch (e) { notify(toFriendlyError(e, 'カーソルスタイルを変更できませんでした。'), true); }
});
cursorColorInput.addEventListener('input', async () => {
  try { await updateConfig(c => { c.cursor.color = cursorColorInput.value; }); }
  catch (e) { notify(toFriendlyError(e, 'カーソル色を変更できませんでした。'), true); }
});
document.querySelectorAll('[data-action]').forEach(button => button.addEventListener('click', async () => {
  const request = revision;
  busy = true; render();
  try {
    const result = await chrome.runtime.sendMessage({ type: 'PC_ACTION', windowId, tabId, action: button.dataset.action });
    if (revision !== request) return;
    if (!result?.ok) throw new Error(result?.error || 'ページに接続できません。ページを再読み込みしてください。');
    current = result.state; notify('');
    if (current?.selecting) notify('ページに戻り、明るくする範囲をドラッグしてください。');
    else if (current?.zoom) notify('ページに戻るとズーム表示になります。ホイールで倍率調整、Escで終了。');
  } catch (e) { if (revision === request) notify(e.message, true); }
  finally { busy = false; render(); }
}));
async function refresh() {
  const request = ++revision;
  statusPort?.disconnect();
  statusPort = null;
  tabId = null;
  current = null;
  render();
  try {
    const result = await chrome.runtime.sendMessage({ type: 'PC_STATUS', windowId });
    if (request !== revision) return;
    if (!result?.ok) throw new Error(result?.error || 'ページに接続できません。');
    tabId = result.tabId;
    current = result.state;
    unavailable = false;
    notify(config.enabled ? '' : '右上の電源ボタンをオンにすると、ツールを使えます。');
    statusPort = chrome.tabs.connect(tabId, { frameId: 0, name: 'presenter-status' });
    statusPort.onMessage.addListener(state => {
      if (revision !== request) return;
      current = state;
      render();
    });
    statusPort.onDisconnect.addListener(() => {
      const error = chrome.runtime.lastError;
      if (revision !== request) return;
      current = null;
      if (error) notify('ページに接続できません。再読み込みしてください。', true);
      render();
    });
  } catch (e) {
    if (request !== revision) return;
    unavailable = true;
    notify(e.message, true);
  }
  render();
}
chrome.storage.onChanged.addListener(changes => { if (changes.config) { config = PresenterCore.normalize(changes.config.newValue); render(); } });
(async () => {
  windowId = (await chrome.windows.getCurrent()).id;
  chrome.tabs.onActivated.addListener(info => { if (info.windowId === windowId) refresh(); });
  chrome.tabs.onUpdated.addListener((id, change, tab) => {
    if (tab.windowId === windowId && tab.active && change.status === 'complete') refresh();
  });
  const saved = await chrome.storage.local.get('config');
  config = PresenterCore.normalize(saved.config);
  await refresh();
})();
