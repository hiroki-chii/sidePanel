/**
 * サイドパネル - タブ&ブックマーク管理
 * ブラウザのタブ操作、ブックマーク管理、および各種ブラウジング補助ツールを提供します。
 */

// サイドパネルの有効期間中、バックグラウンドとの接続を維持して状態を同期
const _sidePanelPort = chrome.runtime.connect({ name: 'sidepanel' });

// ===========================
// 状態管理
// ===========================
/**
 * アプリケーションのグローバルステート
 * コンポーネント間でのデータ共有と、ストレージへの永続化に使用します。
 */
/** システムページ判定用パターン（chrome://, about:, edge:// 等のスクリプト実行不可ページ） */
const SYSTEM_PAGE_PATTERN = /^(chrome|edge|about|chrome-extension):/i;

const state = {
  activeTab: 'tabs', // 'tabs' | 'tools' | 'summary' | 'presenter'
  tabs: [],
  bookmarks: [],
  openFolderIds: new Set(), // ユーザーが展開したブックマークフォルダのID
  lastBookmarkFolderId: '1', // 直近で保存先に選んだフォルダID
  isSplitView: true,        // タブとブックマークを同時に表示するモード
  splitRatio: 50,           // 分割表示時の左右の比率 (0-100)
  theme: 'system',          // 'light' | 'dark' | 'system'
};

// ===========================
// DOM参照
// ===========================
/**
 * 頻繁にアクセスするDOM要素のキャッシュ
 * パフォーマンス向上とコードの簡潔化のために一箇所で定義します。
 */
const dom = {
  navBack: document.getElementById('navBack'),
  navForward: document.getElementById('navForward'),
  addressInput: document.getElementById('addressInput'),
  tabsPanel: document.getElementById('tabsPanel'),
  bookmarksPanel: document.getElementById('bookmarksPanel'),
  toolsPanel: document.getElementById('toolsPanel'),
  tabsList: document.getElementById('tabsList'),
  bookmarksList: document.getElementById('bookmarksList'),
  tabsEmpty: document.getElementById('tabsEmpty'),
  bookmarksEmpty: document.getElementById('bookmarksEmpty'),
  bookmarkPageBtn: document.getElementById('bookmarkPageBtn'),
  navTools: document.getElementById('navTools'),
  navFeatures: document.getElementById('navFeatures'),
  navMain: document.getElementById('navMain'),
  splitResizer: document.getElementById('splitResizer'),
  addressSuggestions: document.getElementById('addressSuggestions'),
  newFolderBtn: document.getElementById('newFolderBtn'),
  toggleAllFoldersBtn: document.getElementById('toggleAllFoldersBtn'),
  addressBarContainer: document.getElementById('addressBarContainer'),
  navFullscreen: document.getElementById('navFullscreen'),
  navPresenter: document.getElementById('navPresenter'),
  presenterPanel: document.getElementById('presenterPanel'),
  navSummary: document.getElementById('navSummary'),
  summaryPanel: document.getElementById('summaryPanel'),
};

// ===========================
// 初期化
// ===========================
document.addEventListener('DOMContentLoaded', async () => {
  // 各種機能のセットアップ
  setupNavigation();
  setupAddressBar();
  setupBookmarkAction();
  setupContextMenu();
  setupTabListeners();
  updateNavButtonsStatus(); // 初回の戻る・進むボタン状態反映
  setupResizer();
  setupGlobalDragAndDrop();
  setupBookmarkListeners();
  setupBookmarkFolderActions();
  loadToolsSettings();
  setupFeatures();
  setupSummaryTool();
  setupCustomModal();
  setupTheme();
  setupFullscreen();

  // 永続化された状態の復元
  await loadAppState();
  loadTabs();
  loadBookmarks();
  
  // 初期表示の調整
  switchTab(state.activeTab);
});

/** ブラウザの全画面表示を切り替え、F11などの外部操作にも追従します。 */
function setupFullscreen() {
  const button = dom.navFullscreen;
  if (!button) return;
  let previousWindowState = 'maximized';
  const render = win => {
    const fullscreen = win.state === 'fullscreen';
    if (['normal', 'maximized'].includes(win.state)) previousWindowState = win.state;
    button.classList.toggle('active', fullscreen);
    button.setAttribute('aria-pressed', String(fullscreen));
    button.title = fullscreen ? '全画面表示を終了' : '全画面表示';
    button.setAttribute('aria-label', button.title);
  };
  const refresh = async () => {
    try { render(await chrome.windows.getCurrent()); }
    catch (error) { console.error('Fullscreen status error:', error); }
  };
  button.addEventListener('click', async () => {
    button.disabled = true;
    try {
      const win = await chrome.windows.getCurrent();
      render(win);
      const targetState = win.state === 'fullscreen' ? previousWindowState : 'fullscreen';
      render(await chrome.windows.update(win.id, { state: targetState }));
    } catch (error) {
      console.error('Fullscreen error:', error);
      showToast('全画面表示を切り替えられませんでした');
    } finally { button.disabled = false; }
  });
  chrome.windows.onBoundsChanged.addListener(refresh);
  refresh();
}

// ===========================
// レイアウト管理 (分割表示)
// ===========================

/**
 * 分割表示の有効/無効を切り替え、UIを再描画します。
 */
function applySplitView() {
  const content = document.querySelector('.content');
  if (!content) return;

  content.classList.toggle('split-mode', state.isSplitView);

  if (state.isSplitView) {
    if (dom.addressBarContainer) dom.addressBarContainer.style.display = 'flex';

    renderTabs();
    renderBookmarks();
    applySplitRatio();
  }
}

/**
 * 分割表示のリサイザー（ドラッグバー）の動作を定義します。
 */
function setupResizer() {
  if (!dom.splitResizer) return;

  let isDragging = false;

  dom.splitResizer.addEventListener('mousedown', (e) => {
    if (!state.isSplitView) return;
    isDragging = true;
    dom.splitResizer.classList.add('dragging');
    document.body.style.cursor = 'col-resize';
    e.preventDefault();
  });

  document.addEventListener('mousemove', (e) => {
    if (!isDragging || !state.isSplitView) return;

    const content = document.querySelector('.content');
    const rect = content.getBoundingClientRect();
    const totalWidth = rect.width;
    if (totalWidth <= 0) return;

    const offsetX = e.clientX - rect.left;
    let ratio = (offsetX / totalWidth) * 100;

    // 極端なリサイズを防ぐための制約（最小幅の確保）
    const minTabWidth = 50;
    const minBookmarkWidth = 60;
    const minTabRatio = (minTabWidth / totalWidth) * 100;
    const minBookmarkRatio = (minBookmarkWidth / totalWidth) * 100;

    ratio = Math.max(minTabRatio, Math.min(100 - minBookmarkRatio, ratio));

    state.splitRatio = ratio;
    applySplitRatio();
  });

  document.addEventListener('mouseup', () => {
    if (isDragging) {
      isDragging = false;
      dom.splitResizer.classList.remove('dragging');
      document.body.style.cursor = '';
      saveAppState();
    }
  });

  window.addEventListener('resize', () => {
    if (state.isSplitView) applySplitRatio();
  });
}

/**
 * 分割比率をCSS変数に反映し、パネルの表示モード（詳細/アイコンのみ等）を更新します。
 */
function applySplitRatio() {
  const content = document.querySelector('.content');
  if (!content || !state.isSplitView) return;

  const ratio = state.splitRatio || 50;
  content.style.setProperty('--tabs-width', `${ratio}%`);
  content.style.setProperty('--bookmarks-width', `${100 - ratio}%`);

  const contentWidth = content.getBoundingClientRect().width;
  if (contentWidth <= 0) return;

  const tabWidth = contentWidth * (ratio / 100);
  const bookmarkWidth = contentWidth * ((100 - ratio) / 100);

  // 幅に応じた表示モードの決定
  let currentMode = 'large';
  if (tabWidth > 165) currentMode = 'large';
  else if (tabWidth > 130) currentMode = 'normal';
  else if (tabWidth > 95) currentMode = 'compact';
  else currentMode = 'minimal';

  // タブパネルのウィンドウセパレーターのラベルを幅に合わせて短縮
  const windowLabels = dom.tabsPanel.querySelectorAll('.window-separator-label');
  windowLabels.forEach(label => {
    const index = label.dataset.index;
    const prefixes = { large: 'WINDOW', normal: 'WINDOW', compact: 'WIN', minimal: 'W' };
    label.textContent = `${prefixes[currentMode]} ${index}`;
  });

  // クラスの付け替え
  if (dom.tabsPanel) {
    const modes = ['mode-large', 'mode-normal', 'mode-compact', 'mode-minimal', 'favicon-only'];
    dom.tabsPanel.classList.remove(...modes);
    dom.tabsPanel.classList.add(`mode-${currentMode}`);
    if (currentMode === 'minimal') dom.tabsPanel.classList.add('favicon-only');
  }

  // ブックマークパネルの表示切替
  if (dom.bookmarksPanel) {
    const isFaviconOnly = bookmarkWidth < 95;
    dom.bookmarksPanel.classList.toggle('favicon-only', isFaviconOnly);
    const bookmarkLabel = dom.bookmarksPanel.querySelector('.window-separator-label');
    if (bookmarkLabel) bookmarkLabel.textContent = isFaviconOnly ? 'FLD' : 'FOLDER';
  }
}

// ===========================
// ブラウザ操作 (ナビゲーション)
// ===========================

function setupNavigation() {
  /** ブラウザのナビゲーション操作をAPIにディスパッチ */
  const navActions = { back: 'goBack', forward: 'goForward', reload: 'reload' };
  const navigate = async (direction) => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab) return;
    await chrome.tabs[navActions[direction]](tab.id);
    setTimeout(updateNavButtonsStatus, 150);
  };

  dom.navBack?.addEventListener('click', () => navigate('back'));
  dom.navForward?.addEventListener('click', () => navigate('forward'));
  document.getElementById('navReload')?.addEventListener('click', () => navigate('reload'));

  dom.navPresenter.addEventListener('click', () => switchTab('presenter'));
  dom.navTools?.addEventListener('click', () => switchTab('tools'));
  dom.navMain?.addEventListener('click', () => switchTab('tabs'));
  dom.navSummary?.addEventListener('click', () => switchTab('summary'));
}

/**
 * Navigation APIを使用して「戻る」「進む」が可能かどうかを判定し、ボタンの活性状態を更新します。
 */
async function updateNavButtonsStatus() {
  if (!dom.navBack || !dom.navForward) return;

  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    // システムページ等、スクリプト実行不可なページでは一律無効化
    if (!tab?.url || SYSTEM_PAGE_PATTERN.test(tab.url)) {
      dom.navBack.disabled = dom.navForward.disabled = true;
      return;
    }

    const [{ result }] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: () => ({
        canGoBack: window.navigation?.canGoBack ?? false,
        canGoForward: window.navigation?.canGoForward ?? false,
        hasNavigation: !!window.navigation
      })
    });

    if (result) {
      dom.navBack.disabled = !result.canGoBack;
      dom.navForward.disabled = !result.canGoForward;
    }
  } catch (error) {
    dom.navBack.disabled = dom.navForward.disabled = true;
  }
}

// ===========================
// 外観 (テーマ管理)
// ===========================

function setupTheme() {
  const btn = document.getElementById('navTheme');
  if (!btn) return;

  btn.addEventListener('click', () => {
    const themes = ['light', 'dark', 'system'];
    const currentIndex = themes.indexOf(state.theme);
    state.theme = themes[(currentIndex + 1) % themes.length];
    applyTheme();
    saveAppState();
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.theme) {
      state.theme = changes.theme.newValue;
      applyTheme();
    }
  });

  applyTheme();
}

/**
 * 選択中のテーマに応じたCSSクラスとアイコンを適用します。
 */
function applyTheme() {
  const html = document.documentElement;
  const icon = document.getElementById('navThemeIcon');
  const btn = document.getElementById('navTheme');
  if (!html || !icon || !btn) return;

  html.classList.remove('light-theme', 'dark-theme');

  const themeConfigs = {
    light: {
      class: 'light-theme',
      title: 'テーマ: ライト (クリックでダークに切り替え)',
      svg: '<circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/>'
    },
    dark: {
      class: 'dark-theme',
      title: 'テーマ: ダーク (クリックでシステムに切り替え)',
      svg: '<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>'
    },
    system: {
      class: '',
      title: 'テーマ: システム (クリックでライトに切り替え)',
      svg: '<rect x="2" y="3" width="20" height="14" rx="2" ry="2" /><line x1="8" y1="21" x2="16" y2="21" /><line x1="12" y1="17" x2="12" y2="21" />'
    }
  };

  const config = themeConfigs[state.theme];
  if (config.class) html.classList.add(config.class);
  btn.title = config.title;
  icon.innerHTML = config.svg;
}

// ===========================
// タブナビゲーション (パネル切替)
// ===========================

function switchTab(tab) {
  if (!['tabs', 'tools', 'summary', 'presenter'].includes(tab)) tab = 'tabs';
  state.activeTab = tab;
  state.isSplitView = !['tools', 'summary', 'presenter'].includes(tab);

  applySplitView();

  // ナビゲーションボタンのアクティブ表示更新
  dom.navMain?.classList.toggle('active', state.isSplitView);
  dom.navTools?.classList.toggle('active', tab === 'tools');
  dom.navPresenter.classList.toggle('active', tab === 'presenter');
  dom.navSummary?.classList.toggle('active', tab === 'summary');

  // パネルの表示制御
  dom.tabsPanel.classList.toggle('active', state.isSplitView);
  dom.bookmarksPanel.classList.toggle('active', state.isSplitView);
  dom.toolsPanel?.classList.toggle('active', tab === 'tools');
  dom.summaryPanel?.classList.toggle('active', tab === 'summary');
  dom.presenterPanel.classList.toggle('active', tab === 'presenter');
  if (tab === 'presenter' && !dom.presenterPanel.firstElementChild) {
    const frame = document.createElement('iframe');
    frame.title = 'プレゼンカーソルの操作';
    frame.src = 'presenter/popup.html';
    dom.presenterPanel.append(frame);
  }

  if (dom.addressBarContainer) {
    dom.addressBarContainer.style.display = state.isSplitView ? 'flex' : 'none';
  }

  saveAppState();
}

// ===========================
// アドレスバー & サジェスト
// ===========================

function setupAddressBar() {
  if (!dom.addressInput) return;

  updateAddressBar();
  setupAddressSuggestions();

  dom.addressInput.addEventListener('keydown', async (e) => {
    if (e.key !== 'Enter') return;
    
    // サジェストが選択されている場合はそちらのEnter処理を優先
    const selected = dom.addressSuggestions.querySelector('.suggestion-item.selected');
    if (selected && !dom.addressSuggestions.classList.contains('hidden')) return;

    const query = dom.addressInput.value.trim();
    if (!query) return;

    // URL判定または検索
    let targetUrl = query;
    if (!/^(https?|chrome|edge|about|file|view-source):/i.test(query)) {
      if (query.includes('.') && !query.includes(' ')) targetUrl = 'https://' + query;
      else targetUrl = 'https://www.google.com/search?q=' + encodeURIComponent(query);
    }

    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (tab) await chrome.tabs.update(tab.id, { url: targetUrl });
      else await chrome.tabs.create({ url: targetUrl });
      
      dom.addressInput.blur();
      dom.addressSuggestions.classList.add('hidden');
    } catch (error) {
      const isChromePage = targetUrl.startsWith('chrome://');
      showToast(isChromePage ? 'セキュリティ制限により移動できません' : 'ページを開けませんでした');
    }
  });

  dom.addressInput.addEventListener('focus', () => dom.addressInput.select());
  dom.addressInput.addEventListener('blur', () => setTimeout(() => dom.addressSuggestions.classList.add('hidden'), 200));
}

function canSendSearchQuery(query) {
  // A single word may be an intranet host. Only send unambiguous search phrases.
  return /^[\p{L}\p{M}\p{N}]+(?: +[\p{L}\p{M}\p{N}]+)+$/u.test(query);
}

function setupAddressSuggestions() {
  if (!dom.addressInput || !dom.addressSuggestions) return;

  let selectedIndex = -1;
  let currentSuggestions = [];
  let debounceTimeout = null;
  let pending = null;
  const externalToggle = document.getElementById('externalSearchSuggestions');

  function cancelSuggestions() {
    clearTimeout(debounceTimeout);
    pending?.abort();
    currentSuggestions = [];
    selectedIndex = -1;
    dom.addressSuggestions.classList.add('hidden');
  }
  externalToggle.addEventListener('change', cancelSuggestions);
  chrome.storage.onChanged.addListener((changes, namespace) => {
    if (namespace === 'local' && changes.externalSearchSuggestions) {
      externalToggle.checked = changes.externalSearchSuggestions.newValue === true;
      cancelSuggestions();
    }
  });

  const updateSelection = () => {
    const items = dom.addressSuggestions.querySelectorAll('.suggestion-item');
    items.forEach((item, index) => {
      item.classList.toggle('selected', index === selectedIndex);
      if (index === selectedIndex) item.scrollIntoView({ block: 'nearest' });
    });
  };

  dom.addressInput.addEventListener('input', () => {
    cancelSuggestions();
    const query = dom.addressInput.value.trim();
    if (!query) return;
    const queryLower = query.toLowerCase();

    pending = new AbortController();
    const { signal } = pending;
    debounceTimeout = setTimeout(async () => {
      // 1. Google検索サジェストをフェッチ
      let searchSuggestions = [];
      if (externalToggle.checked && canSendSearchQuery(query)) {
        try {
          const response = await fetch(`https://suggestqueries.google.com/complete/search?client=chrome&q=${encodeURIComponent(query)}`, { signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
          if (response.ok) {
            const data = await response.json();
            if (Array.isArray(data?.[1])) {
              searchSuggestions = data[1].filter(keyword => typeof keyword === 'string').slice(0, 5).map(keyword => ({
                type: 'search',
                title: keyword,
                url: `https://www.google.com/search?q=${encodeURIComponent(keyword)}`
              }));
            }
          }
        } catch {
          // Local matches remain available when the suggestion service is offline.
        }
      }
      if (signal.aborted) return;

      // 2. タブ、履歴、ブックマークから候補を取得
      const [tabs, history, bookmarks] = await Promise.all([
        chrome.tabs.query({}),
        chrome.history?.search({ text: query, maxResults: 5 }) ?? Promise.resolve([]),
        chrome.bookmarks.search(query)
      ]);

      const seenUrls = new Set();
      // 現在のタブは除外
      const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (signal.aborted) return;
      if (activeTab) seenUrls.add(activeTab.url);

      const match = (text) => text?.toLowerCase().includes(queryLower);

      const results = [
        ...searchSuggestions,
        ...tabs.filter(t => match(t.title) || match(t.url)).map(t => ({ type: 'tab', title: t.title, url: t.url, tabId: t.id, windowId: t.windowId })),
        ...bookmarks.filter(b => b.url && (match(b.title) || match(b.url))).map(b => ({ type: 'bookmark', title: b.title, url: b.url })),
        ...history.filter(h => h.url && (match(h.title) || match(h.url))).map(h => ({ type: 'history', title: h.title || h.url, url: h.url }))
      ];

      currentSuggestions = results
        .filter(item => item.type === 'search' || (!seenUrls.has(item.url) && seenUrls.add(item.url)))
        .slice(0, 10);

      renderSuggestions(currentSuggestions);
      selectedIndex = -1;
    }, 150);
  });

  dom.addressInput.addEventListener('keydown', (e) => {
    if (dom.addressSuggestions.classList.contains('hidden')) return;

    const len = currentSuggestions.length;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      selectedIndex = (selectedIndex + 1) % len;
      updateSelection();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      selectedIndex = (selectedIndex - 1 + len) % len;
      updateSelection();
    } else if (e.key === 'Enter' && selectedIndex >= 0) {
      e.preventDefault();
      handleSuggestionSelect(currentSuggestions[selectedIndex]);
    } else if (e.key === 'Escape') {
      dom.addressSuggestions.classList.add('hidden');
    }
  });

  const renderSuggestions = (suggestions) => {
    if (suggestions.length === 0) {
      dom.addressSuggestions.classList.add('hidden');
      return;
    }

    const typeIcons = {
      search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>',
      tab: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2"/><line x1="12" y1="3" x2="12" y2="21"/></svg>',
      bookmark: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/></svg>',
      history: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>'
    };

    const typeLabels = { search: 'Google 検索', tab: 'タブ', bookmark: 'ブックマーク', history: '履歴' };

    dom.addressSuggestions.innerHTML = suggestions.map((s, i) => `
      <div class="suggestion-item ${s.type}" data-index="${i}">
        <div class="suggestion-icon">${typeIcons[s.type]}</div>
        <div class="suggestion-info">
          <div class="suggestion-title">${escapeHTML(s.title || '無題')}</div>
          <div class="suggestion-url">${escapeHTML(s.url)}</div>
        </div>
        <div class="suggestion-type">${typeLabels[s.type]}</div>
      </div>
    `).join('');

    dom.addressSuggestions.classList.remove('hidden');
    dom.addressSuggestions.querySelectorAll('.suggestion-item').forEach(item => {
      item.addEventListener('click', () => handleSuggestionSelect(suggestions[item.dataset.index]));
    });
  };

  const handleSuggestionSelect = async (s) => {
    dom.addressSuggestions.classList.add('hidden');
    dom.addressInput.blur();

    if (s.type === 'tab') {
      await chrome.tabs.update(s.tabId, { active: true });
      await chrome.windows.update(s.windowId, { focused: true });
    } else {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (tab) await chrome.tabs.update(tab.id, { url: s.url });
      else await chrome.tabs.create({ url: s.url });
    }
    updateAddressBar();
  };
}

// ===========================
// ブックマーク操作
// ===========================

/**
 * IDからブックマークノードを検索して返します。
 */
function findBookmarkNodeById(id, nodes = state.bookmarks) {
  for (const node of nodes || []) {
    if (node.id === id) return node;
    if (node.children) {
      const found = findBookmarkNodeById(id, node.children);
      if (found) return found;
    }
  }
  return null;
}

/**
 * フォルダ選択UI向けに、階層付きのフォルダ一覧を返します。
 */
function getBookmarkFolders(nodes = state.bookmarks, depth = 0) {
  const folders = [];
  for (const node of nodes || []) {
    if (!node.children) continue;
    if (node.id !== '0') {
      const indent = depth > 1 ? `${'　'.repeat(depth - 1)}└ ` : '';
      folders.push({ id: node.id, label: `${indent}${node.title || 'フォルダ'}` });
    }
    folders.push(...getBookmarkFolders(node.children, depth + 1));
  }
  return folders;
}

/**
 * フォルダ一覧から有効な保存先フォルダIDを決定します。
 */
function resolveDefaultFolderId(folders, preferredId) {
  if (preferredId && folders.some(f => f.id === preferredId)) return preferredId;
  return folders[0]?.id || '1';
}

function setupBookmarkAction() {
  dom.bookmarkPageBtn?.addEventListener('click', async () => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.url || SYSTEM_PAGE_PATTERN.test(tab.url)) return;

    try {
      const bookmarks = await chrome.bookmarks.search({ url: tab.url });
      if (bookmarks.length > 0) {
        await editBookmarkItem(bookmarks[0].id, { allowDelete: true });
        return;
      }

      const folders = getBookmarkFolders();
      const defaultParentId = resolveDefaultFolderId(folders, state.lastBookmarkFolderId);
      const result = await showFormModal({
        title: 'ブックマークに追加',
        okText: '追加',
        fields: [
          { name: 'title', label: 'タイトル', type: 'text', value: tab.title || tab.url, required: true, placeholder: 'ページのタイトル' },
          { name: 'parentId', label: '保存先フォルダ', type: 'select', value: defaultParentId, options: folders }
        ]
      });
      if (!result || result.action !== 'ok') return;

      const parentId = result.values.parentId || '1';
      await chrome.bookmarks.create({ parentId, title: result.values.title, url: tab.url });
      state.lastBookmarkFolderId = parentId;
      saveAppState();
      showToast('ブックマークに追加しました');
      updateBookmarkButton(tab.url);
      loadBookmarks();
    } catch (error) {
      console.error('Bookmark action error:', error);
      showToast('ブックマークの操作に失敗しました');
    }
  });
}

function setupBookmarkFolderActions() {
  dom.newFolderBtn?.addEventListener('click', () => createBookmarkFolder());
  dom.toggleAllFoldersBtn?.addEventListener('click', () => toggleAllBookmarkFolders());
}

/**
 * ブックマークフォルダをすべて展開、またはすべて折りたたみます。
 */
function toggleAllBookmarkFolders() {
  const folders = getBookmarkFolders();
  if (folders.length === 0) return;

  if (state.openFolderIds.size > 0) {
    state.openFolderIds.clear();
  } else {
    folders.forEach(f => state.openFolderIds.add(f.id));
  }
  renderBookmarks();
  saveAppState();
  updateToggleAllFoldersButton();
}

function updateToggleAllFoldersButton() {
  if (!dom.toggleAllFoldersBtn) return;
  const hasOpen = state.openFolderIds.size > 0;
  dom.toggleAllFoldersBtn.title = hasOpen ? 'フォルダをすべて折りたたむ' : 'フォルダをすべて展開';
}

async function createBookmarkFolder(parentId = '1') {
  const result = await showFormModal({
    title: '新規フォルダ',
    okText: '作成',
    fields: [
      { name: 'title', label: 'フォルダ名', type: 'text', value: '新規フォルダ', required: true, placeholder: 'フォルダ名を入力' }
    ]
  });
  if (!result || result.action !== 'ok') return;

  try {
    await chrome.bookmarks.create({ parentId, title: result.values.title });
    state.openFolderIds.add(parentId);
    saveAppState();
    showToast('フォルダを作成しました');
  } catch (error) {
    showToast('フォルダの作成に失敗しました');
  }
}

/**
 * ブックマーク項目（タイトル・URL・保存先フォルダ）を編集します。
 */
async function editBookmarkItem(id, { allowDelete = false } = {}) {
  const [node] = await chrome.bookmarks.get(id).catch(() => []);
  if (!node || !node.url) return;

  const folders = getBookmarkFolders();
  const result = await showFormModal({
    title: 'ブックマークを編集',
    okText: '保存',
    extraText: allowDelete ? '削除' : '',
    fields: [
      { name: 'title', label: 'タイトル', type: 'text', value: node.title || '', required: true, placeholder: 'タイトルを入力' },
      { name: 'url', label: 'URL', type: 'url', value: node.url || '', required: true, placeholder: 'https://...' },
      { name: 'parentId', label: 'フォルダ', type: 'select', value: resolveDefaultFolderId(folders, node.parentId), options: folders }
    ]
  });
  if (!result) return;

  if (result.action === 'extra') {
    await handleBookmarkDelete(id, node.url);
    return;
  }
  if (result.action !== 'ok') return;

  try {
    const { title, url, parentId } = result.values;
    if (title !== node.title || url !== node.url) {
      await chrome.bookmarks.update(id, { title, url });
    }
    if (parentId && parentId !== node.parentId) {
      await chrome.bookmarks.move(id, { parentId });
      state.lastBookmarkFolderId = parentId;
      saveAppState();
    }
    showToast('ブックマークを更新しました');
    refreshBookmarkUI();
  } catch (error) {
    console.error('Bookmark edit error:', error);
    showToast('ブックマークの更新に失敗しました');
  }
}

/**
 * ブックマークフォルダの名前を変更します。
 */
async function renameBookmarkFolder(id) {
  const [node] = await chrome.bookmarks.get(id).catch(() => []);
  if (!node || node.url || node.parentId === '0') return;

  const result = await showFormModal({
    title: 'フォルダ名を変更',
    okText: '保存',
    fields: [
      { name: 'title', label: 'フォルダ名', type: 'text', value: node.title || '', required: true, placeholder: 'フォルダ名を入力' }
    ]
  });
  if (!result || result.action !== 'ok') return;

  try {
    await chrome.bookmarks.update(id, { title: result.values.title });
    showToast('フォルダ名を変更しました');
  } catch (error) {
    console.error('Folder rename error:', error);
    showToast('フォルダ名の変更に失敗しました');
  }
}

/**
 * フォルダ直下のブックマークをすべて新しいタブで開きます。
 */
async function openAllBookmarksInFolder(id) {
  const [subtree] = await chrome.bookmarks.getSubTree(id).catch(() => []);
  const items = (subtree?.children || []).filter(c => c.url);
  if (items.length === 0) {
    showToast('このフォルダに開けるブックマークがありません');
    return;
  }

  if (items.length >= 10) {
    const ok = await showConfirm({
      title: 'すべて開く',
      message: `${items.length} 件のブックマークを新しいタブで開きますか？`,
      okText: 'すべて開く'
    });
    if (!ok) return;
  }

  for (const item of items) {
    await chrome.tabs.create({ url: item.url, active: false });
  }
  showToast(`${items.length} 件のタブを開きました`);
}

async function updateBookmarkButton(url) {
  if (!dom.bookmarkPageBtn) return;

  const isRestricted = !url || SYSTEM_PAGE_PATTERN.test(url);
  dom.bookmarkPageBtn.disabled = isRestricted;
  
  if (isRestricted) {
    dom.bookmarkPageBtn.classList.remove('is-bookmarked');
    dom.bookmarkPageBtn.title = 'ブックマーク不可';
    return;
  }

  const bookmarks = await chrome.bookmarks.search({ url });
  const isBookmarked = bookmarks.length > 0;
  dom.bookmarkPageBtn.classList.toggle('is-bookmarked', isBookmarked);
  dom.bookmarkPageBtn.title = isBookmarked ? 'ブックマークを編集・削除' : 'ブックマークに追加';
}

function updateAddressBar() {
  if (!dom.addressInput || document.activeElement === dom.addressInput) return;

  chrome.tabs.query({ active: true, currentWindow: true }, ([tab]) => {
    if (tab?.url) {
      dom.addressInput.value = tab.url;
      updateBookmarkButton(tab.url);
    }
  });
}

// ===========================
// タブ管理 (描画 & イベント)
// ===========================

async function loadTabs() {
  state.tabs = await chrome.tabs.query({});
  renderTabs();
}

function setupTabListeners() {
  const events = ['onCreated', 'onRemoved', 'onMoved', 'onDetached', 'onAttached'];
  events.forEach(event => chrome.tabs[event].addListener(() => loadTabs()));

  chrome.tabs.onUpdated.addListener(async (tabId, changeInfo, tab) => {
    await loadTabs();
    if (tab.active) {
      updateAddressBar();
      updateNavButtonsStatus();
    }
  });

  chrome.tabs.onActivated.addListener(async () => {
    await loadTabs();
    updateAddressBar();
    updateNavButtonsStatus();
  });

}

function renderTabs() {
  if (state.tabs.length === 0) {
    dom.tabsList.innerHTML = '';
    dom.tabsEmpty.classList.remove('hidden');
    return;
  }
  dom.tabsEmpty.classList.add('hidden');

  // ウィンドウ別にグループ化して描画
  const grouped = state.tabs.reduce((acc, tab) => {
    (acc[tab.windowId] = acc[tab.windowId] || []).push(tab);
    return acc;
  }, {});

  dom.tabsList.innerHTML = Object.entries(grouped).map(([windowId, tabs], index) => `
    <div class="window-separator">
      <span class="window-separator-label" data-index="${index + 1}">WINDOW ${index + 1}</span>
      <button class="window-new-tab-btn" data-window-id="${windowId}" title="新規タブ">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 5v14M5 12h14" /></svg>
      </button>
    </div>
    ${tabs.map(tab => createTabItemHTML(tab)).join('')}
  `).join('');

  bindFaviconErrorHandlers(dom.tabsList);
  bindTabEvents();
  bindTabDragAndDrop();
}

function bindTabEvents() {
  dom.tabsList.querySelectorAll('.tab-item').forEach(el => {
    const tabId = parseInt(el.dataset.tabId);

    el.addEventListener('click', (e) => {
      if (!e.target.closest('button')) activateTab(tabId);
    });

    el.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      showTabContextMenu(e, tabId);
    });

    el.querySelector('.close-btn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      closeTab(tabId);
    });

    el.querySelector('.pin-btn')?.addEventListener('click', async (e) => {
      e.stopPropagation();
      const tab = state.tabs.find(t => t.id === tabId);
      if (tab) await chrome.tabs.update(tabId, { pinned: !tab.pinned });
    });

    el.querySelector('.mute-btn')?.addEventListener('click', async (e) => {
      e.stopPropagation();
      const tab = state.tabs.find(t => t.id === tabId);
      if (tab) await chrome.tabs.update(tabId, { muted: !tab.mutedInfo?.muted });
    });
  });

  dom.tabsList.querySelectorAll('.window-new-tab-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      chrome.tabs.create({ windowId: parseInt(btn.dataset.windowId) });
    });
  });
}

function createTabItemHTML(tab) {
  const faviconHTML = tab.favIconUrl
    ? `<img class="favicon" src="${escapeHTML(tab.favIconUrl)}" alt="">`
    : getFaviconPlaceholderHTML();

  const isMuted = tab.mutedInfo?.muted;
  const classes = [
    'tab-item',
    tab.active ? 'current' : '',
    (tab.audible || isMuted) ? 'show-mute' : '',
    (isMuted && tab.audible) ? 'muted-playing' : ''
  ].filter(Boolean).join(' ');

  const muteIcon = isMuted
    ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 5L6 9H2v6h4l5 4V5zM23 9l-6 6M17 9l6 6"/></svg>'
    : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 5L6 9H2v6h4l5 4V5zM15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>';

  return `
    <div class="${classes}" data-tab-id="${tab.id}" data-window-id="${tab.windowId}" data-index="${tab.index}" draggable="true" title="${escapeHTML(tab.title || '新しいタブ')}">
      ${faviconHTML}
      <div class="tab-item-info">
        <div class="tab-item-title">${escapeHTML(tab.title || '新しいタブ')}</div>
        <div class="tab-item-url">${escapeHTML(getDisplayUrl(tab.url))}</div>
      </div>
      <div class="mute-control" title="${isMuted ? 'ミュート中' : '音声再生中'}">
        <button class="mute-btn${isMuted ? ' is-muted' : ''}">${muteIcon}</button>
      </div>
      <button class="pin-btn${tab.pinned ? ' is-pinned' : ''}" title="ピン留め">
        <svg viewBox="0 0 24 24" fill="currentColor"><path d="M16 12V4h1V2H7v2h1v8l-2 2v2h5.2v6h1.6v-6H18v-2l-2-2z"/></svg>
      </button>
      <button class="close-btn" title="閉じる">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 6 6 18M6 6l12 12"/></svg>
      </button>
    </div>
  `;
}

// ===========================
// ブックマーク管理 (描画 & イベント)
// ===========================

async function loadBookmarks() {
  const tree = await chrome.bookmarks.getTree();
  state.bookmarks = tree;
  renderBookmarks();
}

function setupBookmarkListeners() {
  const events = ['onCreated', 'onRemoved', 'onMoved', 'onChanged'];
  events.forEach(event => chrome.bookmarks[event].addListener(refreshBookmarkUI));
}

async function refreshBookmarkUI() {
  await loadBookmarks();
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab?.url) updateBookmarkButton(tab.url);
}

function renderBookmarks() {
  if (state.bookmarks.length === 0) {
    dom.bookmarksList.innerHTML = '';
    dom.bookmarksEmpty.classList.remove('hidden');
    return;
  }
  dom.bookmarksEmpty.classList.add('hidden');

  const root = state.bookmarks[0];
  dom.bookmarksList.innerHTML = root?.children?.map(child => renderBookmarkNode(child)).join('') || '';

  bindFaviconErrorHandlers(dom.bookmarksList);
  bindBookmarkEvents();
  updateToggleAllFoldersButton();
}

function renderBookmarkNode(node) {
  if (node.children) {
    const childCount = countBookmarks(node);
    const isOpen = state.openFolderIds.has(node.id);
    
    return `
      <div class="bookmark-folder${isOpen ? ' open' : ''}" data-bookmark-id="${node.id}" draggable="true" title="${escapeHTML(node.title || 'フォルダ')}">
        <div class="bookmark-folder-header">
          <svg class="folder-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 18l6-6-6-6"/></svg>
          <svg class="folder-icon" viewBox="0 0 24 24" fill="currentColor"><path d="M10 4H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V8c0-1.1-.9-2-2-2h-8l-2-2z"/></svg>
          <span class="bookmark-folder-name">${escapeHTML(node.title || 'フォルダ')}</span>
          <span class="bookmark-folder-count">${childCount}</span>
          ${node.parentId === '0' ? '' : `
            <button class="bookmark-delete-btn" title="削除">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 6 6 18M6 6l12 12"/></svg>
            </button>
          `}
        </div>
        <div class="bookmark-folder-children">${node.children.map(c => renderBookmarkNode(c)).join('')}</div>
      </div>
    `;
  }
  
  return node.url ? createBookmarkItemHTML(node) : '';
}

function createBookmarkItemHTML(node) {
  const faviconUrl = getFaviconUrl(node.url);
  const faviconHTML = faviconUrl
    ? `<img class="favicon" src="${escapeHTML(faviconUrl)}" alt="">`
    : getFaviconPlaceholderHTML();

  return `
    <div class="bookmark-item" data-bookmark-id="${node.id}" data-url="${escapeHTML(node.url)}" draggable="true" title="${escapeHTML(node.title || node.url)}">
      ${faviconHTML}
      <span class="bookmark-item-title">${escapeHTML(node.title || node.url)}</span>
      <button class="bookmark-delete-btn" title="削除">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 6 6 18M6 6l12 12"/></svg>
      </button>
    </div>
  `;
}

function bindBookmarkEvents() {
  dom.bookmarksList.querySelectorAll('.bookmark-folder-header').forEach(header => {
    const folder = header.closest('.bookmark-folder');
    const id = folder.dataset.bookmarkId;

    header.addEventListener('click', () => {
      const isOpen = folder.classList.toggle('open');
      if (isOpen) state.openFolderIds.add(id);
      else state.openFolderIds.delete(id);
      updateToggleAllFoldersButton();
      saveAppState();
    });

    header.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      showBookmarkContextMenu(e, id, null);
    });

    header.querySelector('.bookmark-delete-btn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      handleBookmarkDelete(id, null);
    });
  });

  dom.bookmarksList.querySelectorAll('.bookmark-item').forEach(item => {
    const { bookmarkId: id, url } = item.dataset;

    item.addEventListener('click', () => {
      if (!url) return;
      chrome.tabs.query({ active: true, currentWindow: true }, ([tab]) => {
        if (tab) chrome.tabs.update(tab.id, { url });
        else chrome.tabs.create({ url });
      });
    });

    item.addEventListener('mousedown', (e) => {
      if (e.button === 1 && url) {
        e.preventDefault();
        chrome.tabs.create({ url, active: false });
      }
    });

    item.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      showBookmarkContextMenu(e, id, url);
    });

    item.querySelector('.bookmark-delete-btn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      handleBookmarkDelete(id, url);
    });
  });

  bindBookmarkDragAndDrop();
}

// ===========================
// ドラッグ＆ドロップ管理
// ===========================

let draggedTabId = null;
let draggedBookmarkId = null;

function bindTabDragAndDrop() {
  const tabItems = dom.tabsList.querySelectorAll('.tab-item');

  tabItems.forEach(item => {
    item.addEventListener('dragstart', (e) => {
      draggedTabId = parseInt(item.dataset.tabId);
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', item.dataset.tabId);
      setTimeout(() => item.classList.add('dragging'), 0);
    });

    item.addEventListener('dragend', () => {
      item.classList.remove('dragging');
      tabItems.forEach(t => t.classList.remove('drag-over-top', 'drag-over-bottom'));
      draggedTabId = null;
    });

    item.addEventListener('dragover', (e) => {
      if (!draggedTabId && !draggedBookmarkId) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = draggedTabId ? 'move' : 'copy';

      const rect = item.getBoundingClientRect();
      const isTop = e.clientY < (rect.top + rect.height / 2);
      item.classList.toggle('drag-over-top', isTop);
      item.classList.toggle('drag-over-bottom', !isTop);
    });

    item.addEventListener('dragleave', () => item.classList.remove('drag-over-top', 'drag-over-bottom'));

    item.addEventListener('drop', async (e) => {
      e.preventDefault();
      e.stopPropagation();
      item.classList.remove('drag-over-top', 'drag-over-bottom');

      if (!draggedTabId && !draggedBookmarkId) return;
      
      const windowId = parseInt(item.dataset.windowId);
      let index = parseInt(item.dataset.index);
      if (e.clientY >= (item.getBoundingClientRect().top + item.getBoundingClientRect().height / 2)) index++;

      try {
        if (draggedTabId) {
          if (draggedTabId === parseInt(item.dataset.tabId)) return;
          await chrome.tabs.move(draggedTabId, { windowId, index });
        } else if (draggedBookmarkId) {
          const [b] = await chrome.bookmarks.get(draggedBookmarkId);
          if (b?.url) await chrome.tabs.create({ windowId, index, url: b.url, active: false });
        }
      } catch (err) { console.error('Tab Drop Error:', err); }
    });
  });
}

function bindBookmarkDragAndDrop() {
  const items = dom.bookmarksList.querySelectorAll('.bookmark-item, .bookmark-folder');

  items.forEach(item => {
    item.addEventListener('dragstart', (e) => {
      e.stopPropagation();
      draggedBookmarkId = item.dataset.bookmarkId;
      e.dataTransfer.effectAllowed = 'copyMove';
      e.dataTransfer.setData('text/plain', draggedBookmarkId);
      setTimeout(() => item.classList.add('dragging'), 0);
    });

    item.addEventListener('dragend', () => {
      item.classList.remove('dragging', 'drag-over-top', 'drag-over-bottom', 'drag-over-into');
      draggedBookmarkId = null;
    });

    item.addEventListener('dragover', (e) => {
      if (!draggedBookmarkId) return;
      e.preventDefault();
      e.stopPropagation();

      item.classList.remove('drag-over-top', 'drag-over-bottom', 'drag-over-into');
      const rect = item.getBoundingClientRect();
      
      if (item.classList.contains('bookmark-folder')) {
        const q = rect.height / 4;
        if (e.clientY < rect.top + q) item.classList.add('drag-over-top');
        else if (e.clientY > rect.bottom - q) item.classList.add('drag-over-bottom');
        else item.classList.add('drag-over-into');
      } else {
        const isTop = e.clientY < (rect.top + rect.height / 2);
        item.classList.add(isTop ? 'drag-over-top' : 'drag-over-bottom');
      }
      e.dataTransfer.dropEffect = 'move';
    });

    item.addEventListener('dragleave', () => item.classList.remove('drag-over-top', 'drag-over-bottom', 'drag-over-into'));

    item.addEventListener('drop', async (e) => {
      e.preventDefault();
      e.stopPropagation();

      const id = e.dataTransfer.getData('text/plain') || draggedBookmarkId;
      const targetId = item.dataset.bookmarkId;
      if (!id || !targetId || id === targetId) return;

      try {
        const [targetNode] = await chrome.bookmarks.get(targetId);
        if (!targetNode) return;

        if (item.classList.contains('drag-over-into') && item.classList.contains('bookmark-folder')) {
          await chrome.bookmarks.move(id, { parentId: targetId });
        } else {
          let index = targetNode.index;
          if (item.classList.contains('drag-over-bottom')) index++;
          await chrome.bookmarks.move(id, { parentId: targetNode.parentId, index });
        }
      } catch (err) {
        console.error('Bookmark Drop Error:', err);
        refreshBookmarkUI();
      }
    });
  });
}

function setupGlobalDragAndDrop() {
  const handleDragOver = (e) => {
    const isOverTabItem = e.target.closest('.tab-item');
    const isOverTabsPanel = e.target.closest('#tabsPanel');

    if ((draggedBookmarkId && isOverTabsPanel && !isOverTabItem) || draggedTabId) {
      e.preventDefault();
      e.dataTransfer.dropEffect = draggedTabId ? 'move' : 'copy';
    }
  };

  document.addEventListener('dragover', handleDragOver);
  document.addEventListener('dragenter', handleDragOver);

  document.addEventListener('drop', async (e) => {
    const isOverTabsPanel = e.target.closest('#tabsPanel');
    const isOverTabItem = e.target.closest('.tab-item');
    
    if (draggedTabId && !isOverTabsPanel) {
      // ウィンドウ外へのドロップで切り離し
      chrome.windows.create({ tabId: draggedTabId }).catch(console.error);
    } else if (draggedBookmarkId && isOverTabsPanel && !isOverTabItem) {
      // タブパネル背景へのドロップで新規タブ
      const [b] = await chrome.bookmarks.get(draggedBookmarkId);
      if (b?.url) chrome.tabs.create({ url: b.url, active: false });
    }
  });
}

// ===========================
// コンテキストメニュー管理
// ===========================

let contextMenu = null;

function setupContextMenu() {
  document.addEventListener('click', () => {
    contextMenu?.remove();
    contextMenu = null;
  });
}

function renderContextMenu(e, items) {
  contextMenu?.remove();
  const menu = document.createElement('div');
  menu.className = 'context-menu';

  items.forEach(item => {
    if (item.divider) {
      const d = document.createElement('div');
      d.className = 'context-menu-divider';
      menu.appendChild(d);
    } else {
      const btn = document.createElement('button');
      btn.className = `context-menu-item ${item.className || ''}`;
      btn.innerHTML = `${item.icon}<span>${item.label}</span>`;
      btn.onclick = (ev) => { ev.stopPropagation(); item.action(); menu.remove(); };
      menu.appendChild(btn);
    }
  });

  menu.style.left = `${e.clientX}px`;
  menu.style.top = `${e.clientY}px`;
  document.body.appendChild(menu);
  contextMenu = menu;

  requestAnimationFrame(() => {
    const rect = menu.getBoundingClientRect();
    if (rect.right > window.innerWidth) menu.style.left = `${window.innerWidth - rect.width - 8}px`;
    if (rect.bottom > window.innerHeight) menu.style.top = `${window.innerHeight - rect.height - 8}px`;
  });
}

function showTabContextMenu(e, tabId) {
  const tab = state.tabs.find(t => t.id === tabId);
  if (!tab) return;

  renderContextMenu(e, [
    { label: tab.pinned ? '解除' : 'ピン留め', icon: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M16 12V4h1V2H7v2h1v8l-2 2v2h5.2v6h1.6v-6H18v-2l-2-2z"/></svg>', action: () => chrome.tabs.update(tabId, { pinned: !tab.pinned }) },
    { label: tab.mutedInfo?.muted ? '解除' : 'ミュート', icon: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M3 9v6h4l5 5V4L7 9H3z"/></svg>', action: () => chrome.tabs.update(tabId, { muted: !tab.mutedInfo?.muted }) },
    { label: 'URLコピー', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>', action: () => { navigator.clipboard.writeText(tab.url); showToast('URLコピー完了'); } },
    { divider: true },
    { label: '閉じる', className: 'danger', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 6 6 18M6 6l12 12"/></svg>', action: () => closeTab(tabId) }
  ]);
}

function showBookmarkContextMenu(e, id, url) {
  const items = [];
  if (url) {
    items.push(
      { label: '新しいタブ', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>', action: () => chrome.tabs.create({ url }) },
      { label: 'URLコピー', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>', action: () => { navigator.clipboard.writeText(url); showToast('URLコピー完了'); } },
      { label: '編集', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>', action: () => editBookmarkItem(id) },
      { divider: true },
      { label: '削除', className: 'danger', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>', action: () => handleBookmarkDelete(id, url) }
    );
  } else {
    const folderNode = findBookmarkNodeById(id);
    items.push(
      { label: '新規フォルダ', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 5v14M5 12h14" /></svg>', action: () => createBookmarkFolder(id) },
      { label: 'すべて新しいタブで開く', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>', action: () => openAllBookmarksInFolder(id) }
    );
    if (folderNode && folderNode.parentId !== '0') {
      items.push(
        { label: '名前を変更', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>', action: () => renameBookmarkFolder(id) },
        { divider: true },
        { label: '削除', className: 'danger', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>', action: () => handleBookmarkDelete(id, null) }
      );
    }
  }

  renderContextMenu(e, items);
}

// ===========================
// ストレージ & 永続化
// ===========================

async function saveAppState() {
  try {
    await chrome.storage.local.set({
      openFolderIds: [...state.openFolderIds],
      lastBookmarkFolderId: state.lastBookmarkFolderId,
      activeTab: state.activeTab,
      isSplitView: state.isSplitView,
      splitRatio: state.splitRatio,
      theme: state.theme
    });
  } catch (e) { console.error('State save error:', e); }
}

async function loadAppState() {
  try {
    const res = await chrome.storage.local.get(['openFolderIds', 'lastBookmarkFolderId', 'activeTab', 'isSplitView', 'splitRatio', 'theme']);
    if (res.openFolderIds) state.openFolderIds = new Set(res.openFolderIds);
    if (res.lastBookmarkFolderId) state.lastBookmarkFolderId = res.lastBookmarkFolderId;
    if (res.activeTab) state.activeTab = res.activeTab;
    if (res.isSplitView !== undefined) state.isSplitView = res.isSplitView;
    if (res.splitRatio !== undefined) state.splitRatio = res.splitRatio;
    if (res.theme) { state.theme = res.theme; applyTheme(); }
    
    if (state.isSplitView) applySplitView();
  } catch (e) { console.error('State load error:', e); }
}

// ===========================
// ユーティリティ
// ===========================

function countBookmarks(node) {
  if (node.url) return 1;
  return node.children?.reduce((acc, child) => acc + countBookmarks(child), 0) || 0;
}

function getFaviconUrl(url) {
  try {
    const u = new URL(url);
    if (u.protocol === 'chrome:' || u.protocol === 'chrome-extension:') return null;
    return `chrome-extension://${chrome.runtime.id}/_favicon/?pageUrl=${encodeURIComponent(url)}&size=16`;
  } catch { return null; }
}

function showToast(message) {
  document.querySelector('.toast')?.remove();
  const t = document.createElement('div');
  t.className = 'toast';
  t.textContent = message;
  document.body.appendChild(t);
  requestAnimationFrame(() => t.classList.add('show'));
  setTimeout(() => { t.classList.remove('show'); setTimeout(() => t.remove(), 300); }, 2000);
}

// ===========================
// カスタムモーダル (alert / confirm / form 共通)
// ===========================

let modalSession = null;

function setupCustomModal() {
  const modal = document.getElementById('customModal');
  if (!modal) return;

  const closeAsCancel = () => closeModal({ action: 'cancel' });
  document.getElementById('modalCloseBtn')?.addEventListener('click', closeAsCancel);
  document.getElementById('modalCancelBtn')?.addEventListener('click', closeAsCancel);
  document.getElementById('modalExtraBtn')?.addEventListener('click', () => closeModal({ action: 'extra' }));
  document.getElementById('modalOkBtn')?.addEventListener('click', submitModal);
  document.getElementById('modalForm')?.addEventListener('submit', (e) => {
    e.preventDefault();
    submitModal();
  });
  modal.addEventListener('mousedown', (e) => {
    if (e.target === modal) closeAsCancel();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && modalSession) {
      e.preventDefault();
      closeAsCancel();
    }
  });
}

function closeModal(result) {
  const modal = document.getElementById('customModal');
  if (!modal) return;
  modal.classList.add('hidden');
  document.getElementById('modalForm')?.replaceChildren();
  const errorEl = document.getElementById('modalError');
  if (errorEl) {
    errorEl.textContent = '';
    errorEl.classList.add('hidden');
  }
  if (modalSession) {
    const resolve = modalSession.resolve;
    modalSession = null;
    resolve(result);
  }
}

function submitModal() {
  if (!modalSession) return;
  const { fields } = modalSession;
  const form = document.getElementById('modalForm');
  const errorEl = document.getElementById('modalError');

  if (!fields || fields.length === 0) {
    closeModal({ action: 'ok', values: {} });
    return;
  }

  const values = {};
  for (const field of fields) {
    const input = form?.querySelector(`[name="${field.name}"]`);
    const raw = input ? input.value : '';
    const trimmed = field.type === 'select' ? raw : raw.trim();

    if (field.required && !trimmed) {
      if (errorEl) {
        errorEl.textContent = `${field.label}を入力してください。`;
        errorEl.classList.remove('hidden');
      }
      input?.focus();
      return;
    }

    if (field.type === 'url' && trimmed) {
      let valid = false;
      if (URL.canParse(trimmed)) {
        const parsed = new URL(trimmed);
        valid = ['http:', 'https:', 'file:'].includes(parsed.protocol);
      }
      if (!valid) {
        if (errorEl) {
          errorEl.textContent = '有効なURL（https:// など）を入力してください。';
          errorEl.classList.remove('hidden');
        }
        input?.focus();
        return;
      }
    }

    values[field.name] = trimmed;
  }

  closeModal({ action: 'ok', values });
}

function openModal({
  title = '通知',
  message = '',
  okText = 'OK',
  cancelText = '',
  extraText = '',
  fields = []
}) {
  const modal = document.getElementById('customModal');
  const titleEl = document.getElementById('modalTitle');
  const messageEl = document.getElementById('modalMessage');
  const formEl = document.getElementById('modalForm');
  const errorEl = document.getElementById('modalError');
  const okBtn = document.getElementById('modalOkBtn');
  const cancelBtn = document.getElementById('modalCancelBtn');
  const extraBtn = document.getElementById('modalExtraBtn');

  if (!modal || !titleEl || !messageEl || !formEl || !okBtn) {
    return Promise.resolve({ action: 'cancel' });
  }

  // 先行するモーダルがあればキャンセル扱いで閉じる
  if (modalSession) closeModal({ action: 'cancel' });

  titleEl.textContent = title;
  messageEl.textContent = message;
  messageEl.classList.toggle('hidden', !message);

  if (errorEl) {
    errorEl.textContent = '';
    errorEl.classList.add('hidden');
  }

  formEl.replaceChildren();
  if (fields.length > 0) {
    formEl.classList.remove('hidden');
    fields.forEach((field) => {
      const wrapper = document.createElement('div');
      wrapper.className = 'modal-field';

      const label = document.createElement('label');
      label.className = 'modal-label';
      label.textContent = field.label;
      const inputId = `modal-field-${field.name}`;
      label.htmlFor = inputId;

      let control;
      if (field.type === 'select') {
        control = document.createElement('select');
        control.className = 'modal-select';
        (field.options || []).forEach((opt) => {
          const option = document.createElement('option');
          option.value = opt.id;
          option.textContent = opt.label;
          control.appendChild(option);
        });
        if (field.value !== undefined) control.value = field.value;
      } else {
        control = document.createElement('input');
        control.className = 'modal-input';
        control.type = field.type || 'text';
        control.value = field.value || '';
        if (field.placeholder) control.placeholder = field.placeholder;
      }
      control.id = inputId;
      control.name = field.name;

      wrapper.append(label, control);
      formEl.appendChild(wrapper);
    });
  } else {
    formEl.classList.add('hidden');
  }

  okBtn.textContent = okText;
  if (cancelBtn) {
    cancelBtn.textContent = cancelText || 'キャンセル';
    cancelBtn.classList.toggle('hidden', !cancelText);
  }
  if (extraBtn) {
    extraBtn.textContent = extraText;
    extraBtn.classList.toggle('hidden', !extraText);
  }

  modal.classList.remove('hidden');

  return new Promise((resolve) => {
    modalSession = { resolve, fields };
    const firstInput = formEl.querySelector('input, select');
    if (firstInput) {
      requestAnimationFrame(() => {
        firstInput.focus();
        if (firstInput.select) firstInput.select();
      });
    } else {
      requestAnimationFrame(() => okBtn.focus());
    }
  });
}

function showAlert(message, title = '通知') {
  return openModal({ title, message, okText: 'OK' });
}

async function showConfirm({ title = '確認', message = '', okText = '実行', cancelText = 'キャンセル' }) {
  const res = await openModal({ title, message, okText, cancelText });
  return res?.action === 'ok';
}

function showFormModal({ title, message = '', okText = '保存', cancelText = 'キャンセル', extraText = '', fields = [] }) {
  return openModal({ title, message, okText, cancelText, extraText, fields });
}

function escapeHTML(str) {
  if (!str) return '';
  const map = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  return str.replace(/[&<>"']/g, m => map[m]);
}

function getDisplayUrl(url) {
  if (!url) return '';
  try {
    const u = new URL(url);
    if (u.protocol === 'chrome:') return url;
    if (u.protocol === 'chrome-extension:') return 'Extension';
    return u.hostname + (u.pathname !== '/' ? u.pathname : '');
  } catch { return url; }
}

function bindFaviconErrorHandlers(container) {
  container.querySelectorAll('img.favicon').forEach(img => {
    img.onerror = () => {
      const p = document.createElement('div');
      p.className = 'favicon-placeholder';
      p.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z"/></svg>';
      img.replaceWith(p);
    };
  });
}

function getFaviconPlaceholderHTML() {
  return '<div class="favicon-placeholder"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z"/></svg></div>';
}

async function activateTab(tabId) {
  const tab = state.tabs.find(t => t.id === tabId);
  if (tab) {
    await chrome.tabs.update(tabId, { active: true });
    await chrome.windows.update(tab.windowId, { focused: true });
  }
}

async function closeTab(tabId) { await chrome.tabs.remove(tabId).catch(console.error); }

async function handleBookmarkDelete(id, url) {
  const ok = await showConfirm({
    title: '削除の確認',
    message: url ? 'このブックマークを削除しますか？' : 'このフォルダと中のブックマークをすべて削除しますか？',
    okText: '削除'
  });
  if (!ok) return;
  try {
    if (url) await chrome.bookmarks.remove(id);
    else await chrome.bookmarks.removeTree(id);
    showToast('削除完了');
  } catch (e) { showToast('失敗しました'); }
}

// ===========================
// ツール設定
// ===========================

function loadToolsSettings() {
  const configs = [
    { id: 'toggleXSidebar', key: 'hideXSidebar', default: false },
    { id: 'toggleYtShortsAutoScroll', key: 'autoScrollYtShorts', default: false },
    { id: 'toggleAiEnterGuard', key: 'aiEnterGuard', default: true },
    { id: 'toggleMiniPlayer', key: 'miniPlayerEnabled', default: true },
    { id: 'toggleMiniPlayerOnlyPlaying', key: 'miniPlayerOnlyWhenPlaying', default: true },
    { id: 'externalSearchSuggestions', key: 'externalSearchSuggestions', default: false },
    { id: 'toggleYtSidebarBreakpoint', key: 'ytSidebarBreakpointEnabled', default: false }
  ];

  const syncMiniPlayerSubState = (enabled) => {
    const subToggle = document.getElementById('toggleMiniPlayerOnlyPlaying');
    const subItem = document.getElementById('miniPlayerOnlyPlayingItem');
    if (subToggle) subToggle.disabled = !enabled;
    if (subItem) subItem.classList.toggle('is-disabled', !enabled);
  };

  chrome.storage.local.get(configs.reduce((acc, c) => ({ ...acc, [c.key]: c.default }), {}), (res) => {
    configs.forEach(c => {
      const el = document.getElementById(c.id);
      if (!el) return;
      if (el.type === 'checkbox') el.checked = res[c.key];
      else el.value = res[c.key];
      el.onchange = (e) => {
        if (!el.checkValidity()) {
          el.reportValidity();
          return;
        }
        const value = el.type === 'number' ? el.valueAsNumber : el.value;
        chrome.storage.local.set({ [c.key]: el.type === 'checkbox' ? e.target.checked : value });
      };
    });

    syncMiniPlayerSubState(res.miniPlayerEnabled !== false);
    document.getElementById('toggleMiniPlayer')?.addEventListener('change', (e) => {
      syncMiniPlayerSubState(e.target.checked);
    });
  });

  // プレゼンカーソル操作・詳細設定へのショートカットボタン
  document.getElementById('openPresenterFromTools')?.addEventListener('click', () => switchTab('presenter'));
  document.getElementById('openPresenterOptionsBtn')?.addEventListener('click', () => chrome.runtime.openOptionsPage());

  // ストレージ変更を監視し、設定UIにリアルタイム反映する
  chrome.storage.onChanged.addListener((changes, namespace) => {
    if (namespace !== 'local') return;

    if (changes.miniPlayerEnabled !== undefined) {
      const enabled = changes.miniPlayerEnabled.newValue !== false;
      const toggle = document.getElementById('toggleMiniPlayer');
      if (toggle) toggle.checked = enabled;
      syncMiniPlayerSubState(enabled);
    }

    if (changes.miniPlayerOnlyWhenPlaying !== undefined) {
      const subToggle = document.getElementById('toggleMiniPlayerOnlyPlaying');
      if (subToggle) subToggle.checked = changes.miniPlayerOnlyWhenPlaying.newValue !== false;
    }
  });
}

function setupFeatures() {
  dom.navFeatures?.addEventListener('click', () => {
    const list = [
      "・タブ管理：ウィンドウ別一覧、切り替え、ピン留め、ミュート、D&Dによる並べ替え・ウィンドウ切り離し",
      "・ブックマーク：フォルダ保存先指定、タイトル/URL編集、すべて開く、一括展開/折りたたみ、D&D並べ替え",
      "・分割表示：タブとブックマークの同時表示、リサイザーによる比率調整",
      "・アドレスバー：URL入力、タブ/ブックマーク/履歴（および任意のGoogle候補）サジェスト",
      "・ページテキスト取得：本文優先・選択範囲対応のMarkdown構造変換、文字数/概算トークン表示",
      "・YouTube強化：ドラッグ移動・音量/速度調整・再生時限定起動対応のミニプレイヤー、横全画面、Shorts自動送り",
      "・X / AIチャット補助：X右サイドバー非表示（パネル表示中）、AIチャットEnter誤送信防止",
      "・プレゼンカーソル：スポットライト、レーザー、手書き、ズーム、クリック波紋、入力キー表示",
      "・外観・表示：ライト / ダーク / システムテーマ連動、全画面表示トグル"
    ];
    showAlert(list.join("\n\n"), "機能一覧");
  });
}

// ===========================
// ページテキスト取得 (Markdown/HTML)
// ===========================

/**
 * テキストの文字数からLLM向けの概算トークン数を算出します。
 */
function estimateTokenCount(text) {
  if (!text) return 0;
  let asciiChars = 0;
  let nonAsciiChars = 0;
  for (const ch of text) {
    if (ch.charCodeAt(0) <= 0x7f) asciiChars++;
    else nonAsciiChars++;
  }
  return Math.max(1, Math.round(asciiChars / 4 + nonAsciiChars * 0.7));
}

/**
 * 相対URLやリンク文字列を安全な http(s) 絶対URLへ解決します。
 */
function resolveSafeHttpUrl(rawUrl, baseUrl = '') {
  if (!rawUrl) return '';
  try {
    const resolved = baseUrl ? new URL(rawUrl, baseUrl) : new URL(rawUrl);
    if (resolved.protocol === 'http:' || resolved.protocol === 'https:') {
      return resolved.href;
    }
  } catch {
    return '';
  }
  return '';
}

/**
 * パース済みDOMノードツリーを構造化Markdownテキストへ変換します。
 */
function serializeNodeToMarkdown(root, baseUrl = '') {
  const SKIP_TAGS = new Set(['script', 'style', 'noscript', 'svg', 'iframe', 'template', 'button', 'input', 'select', 'textarea', 'object', 'embed']);

  const collapseInline = (str) => str.replace(/[ \t\r\n]+/g, ' ');

  const serializeChildren = (node, ctx) => {
    let out = '';
    for (const child of node.childNodes || []) {
      out += serialize(child, ctx);
    }
    return out;
  };

  const serializeTable = (tableNode) => {
    const rows = [];
    const collectRows = (n) => {
      for (const child of n.childNodes || []) {
        if (child.nodeType !== 1) continue;
        const tag = child.localName;
        if (tag === 'tr') rows.push(child);
        else if (['thead', 'tbody', 'tfoot'].includes(tag)) collectRows(child);
      }
    };
    collectRows(tableNode);
    if (rows.length === 0) return '';

    const matrix = rows.map(tr => {
      const cells = [];
      for (const cell of tr.childNodes || []) {
        if (cell.nodeType === 1 && (cell.localName === 'th' || cell.localName === 'td')) {
          const text = serializeChildren(cell, { inPre: false, listDepth: 0 }).replace(/\s+/g, ' ').trim().replace(/\|/g, '\\|');
          cells.push(text);
        }
      }
      return cells;
    }).filter(r => r.length > 0);

    if (matrix.length === 0) return '';
    const colCount = Math.max(...matrix.map(r => r.length));
    const padRow = (r) => Array.from({ length: colCount }, (_, i) => r[i] || '');
    const header = padRow(matrix[0]);
    const lines = [
      `| ${header.join(' | ')} |`,
      `| ${header.map(() => '---').join(' | ')} |`,
      ...matrix.slice(1).map(r => `| ${padRow(r).join(' | ')} |`)
    ];
    return `\n\n${lines.join('\n')}\n\n`;
  };

  const serializeList = (listNode, ordered, depth) => {
    let index = 1;
    let out = '';
    const indent = '  '.repeat(depth);
    for (const child of listNode.childNodes || []) {
      if (child.nodeType !== 1 || child.localName !== 'li') continue;
      const prefix = ordered ? `${index++}. ` : '- ';
      let textPart = '';
      let nestedPart = '';
      for (const liChild of child.childNodes || []) {
        if (liChild.nodeType === 1 && (liChild.localName === 'ul' || liChild.localName === 'ol')) {
          nestedPart += serialize(liChild, { inPre: false, listDepth: depth + 1 });
        } else {
          textPart += serialize(liChild, { inPre: false, listDepth: depth + 1 });
        }
      }
      const cleanText = textPart.replace(/\n{2,}/g, '\n').trim().replace(/\n/g, `\n${indent}  `);
      const cleanNested = nestedPart.replace(/^\n+|\n+$/g, '');
      if (cleanText || cleanNested) {
        out += `${indent}${prefix}${cleanText}`;
        if (cleanNested) out += `\n${cleanNested}`;
        out += '\n';
      }
    }
    if (!out) return '';
    return depth === 0 ? `\n\n${out}\n` : `\n${out}`;
  };

  function serialize(node, ctx = { inPre: false, listDepth: 0 }) {
    if (!node) return '';
    if (node.nodeType === 3) {
      return ctx.inPre ? (node.data || '') : collapseInline(node.data || '');
    }
    if (node.nodeType !== 1) return '';

    const tag = node.localName;
    if (SKIP_TAGS.has(tag)) return '';

    if (ctx.inPre) {
      if (tag === 'br') return '\n';
      return serializeChildren(node, ctx);
    }

    if (/^h[1-6]$/.test(tag)) {
      const level = Number(tag[1]);
      const content = serializeChildren(node, ctx).trim();
      return content ? `\n\n${'#'.repeat(level)} ${content}\n\n` : '';
    }

    switch (tag) {
      case 'br':
        return '  \n';
      case 'hr':
        return '\n\n---\n\n';
      case 'p': {
        const content = serializeChildren(node, ctx).trim();
        return content ? `\n\n${content}\n\n` : '';
      }
      case 'strong':
      case 'b': {
        const content = serializeChildren(node, ctx).trim();
        return content ? `**${content}**` : '';
      }
      case 'em':
      case 'i': {
        const content = serializeChildren(node, ctx).trim();
        return content ? `*${content}*` : '';
      }
      case 'del':
      case 's': {
        const content = serializeChildren(node, ctx).trim();
        return content ? `~~${content}~~` : '';
      }
      case 'code': {
        const content = (node.textContent || '').trim();
        if (!content) return '';
        const fence = content.includes('`') ? '``' : '`';
        return `${fence}${content}${fence}`;
      }
      case 'pre': {
        const codeChild = Array.from(node.childNodes || []).find(c => c.nodeType === 1 && c.localName === 'code');
        const target = codeChild || node;
        const className = target.getAttribute?.('class') || '';
        const langMatch = className.match(/(?:language-|lang-)([a-z0-9_+-]+)/i);
        const lang = langMatch ? langMatch[1] : '';
        const rawCode = serializeChildren(target, { inPre: true, listDepth: 0 }).replace(/^\n+|\n+$/g, '');
        return rawCode ? `\n\n\`\`\`${lang}\n${rawCode}\n\`\`\`\n\n` : '';
      }
      case 'blockquote': {
        const inner = serializeChildren(node, ctx).trim();
        if (!inner) return '';
        const quoted = inner.split('\n').map(line => (line.trim() ? `> ${line}` : '>')).join('\n');
        return `\n\n${quoted}\n\n`;
      }
      case 'ul':
        return serializeList(node, false, ctx.listDepth);
      case 'ol':
        return serializeList(node, true, ctx.listDepth);
      case 'table':
        return serializeTable(node);
      case 'a': {
        const label = serializeChildren(node, ctx).trim();
        const href = resolveSafeHttpUrl(node.getAttribute?.('href'), baseUrl);
        if (!label) return href ? `<${href}>` : '';
        return href ? `[${label}](${href})` : label;
      }
      case 'img': {
        const alt = (node.getAttribute?.('alt') || '').trim();
        const src = resolveSafeHttpUrl(node.getAttribute?.('src'), baseUrl);
        if (src) return `![${alt}](${src})`;
        return alt;
      }
      case 'div':
      case 'section':
      case 'article':
      case 'main':
      case 'header':
      case 'footer':
      case 'aside':
      case 'figure':
      case 'figcaption': {
        const inner = serializeChildren(node, ctx).trim();
        return inner ? `\n\n${inner}\n\n` : '';
      }
      default:
        return serializeChildren(node, ctx);
    }
  }

  return serialize(root)
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * HTML文字列をDOMParserで安全にパースし、Markdownへ変換します。
 */
function convertHtmlToMarkdown(html, baseUrl = '') {
  if (!html) return '';
  const doc = new DOMParser().parseFromString(html, 'text/html');
  return serializeNodeToMarkdown(doc.body, baseUrl);
}

function updateSummaryStats() {
  const area = document.getElementById('summaryResultArea');
  const statsEl = document.getElementById('summaryStats');
  if (!area || !statsEl) return;

  const text = area.value;
  if (!text) {
    statsEl.textContent = '';
    return;
  }
  const chars = text.length.toLocaleString();
  const tokens = estimateTokenCount(text).toLocaleString();
  statsEl.textContent = `${chars}文字 · 約${tokens}トークン`;
}

function showSummaryNotice(tabUrl, scope) {
  const noticeEl = document.getElementById('summaryNotice');
  if (!noticeEl) return;

  const url = (tabUrl || '').toLowerCase();
  const isYoutube = url.includes('youtube.com');
  const isDynamic = ['x.com', 'twitter.com', 'chatgpt.com', 'claude.ai', 'gemini.google.com'].some(d => url.includes(d));

  let message = '';
  if (scope === 'selection') {
    message = 'ページ上で選択中の範囲のみを抽出しました。';
  } else if (isYoutube) {
    message = 'YouTubeページで表示中のテキスト情報（タイトル・概要欄等）を取得しました。';
  } else if (isDynamic) {
    message = '動的サイトのため、スクロールして読み込み済みの範囲が取得対象になります。';
  }

  noticeEl.textContent = message;
  noticeEl.classList.toggle('hidden', !message);
}

function setupSummaryTool() {
  const resultArea = document.getElementById('summaryResultArea');
  const statusDisplay = document.getElementById('summaryStatus');
  const preferMainCheckbox = document.getElementById('summaryPreferMain');
  if (!resultArea) return;

  // コピー・クリア
  document.getElementById('copySummaryBtn')?.addEventListener('click', () => {
    if (resultArea.value) { navigator.clipboard.writeText(resultArea.value); showToast('コピー完了'); }
  });

  document.getElementById('clearSummaryBtn')?.addEventListener('click', () => {
    resultArea.value = '';
    resultArea.dataset.format = 'md';
    const preview = document.getElementById('summaryPreviewArea');
    if (preview) preview.innerHTML = '';
    if (statusDisplay) statusDisplay.style.display = 'none';
    const noticeEl = document.getElementById('summaryNotice');
    if (noticeEl) {
      noticeEl.textContent = '';
      noticeEl.classList.add('hidden');
    }
    updateSummaryStats();

    // プレビュータブを再表示して編集タブへ切り替え
    const previewTab = document.querySelector('.output-tab[data-group="summary"][data-mode="preview"]');
    if (previewTab) previewTab.style.display = 'inline-block';
    const editTab = document.querySelector('.output-tab[data-group="summary"][data-mode="edit"]');
    editTab?.click();
  });

  // 取得ボタン (MD/HTML共通化)
  const exportContent = async (format) => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.url) return;

    if (SYSTEM_PAGE_PATTERN.test(tab.url)) {
      resultArea.value = '【制限】システムページでは実行できません。';
      statusDisplay.textContent = 'エラー';
      statusDisplay.style.display = 'block';
      statusDisplay.style.color = 'var(--danger)';
      updateSummaryStats();
      return;
    }

    statusDisplay.textContent = '取得中...';
    statusDisplay.style.display = 'block';
    statusDisplay.style.color = 'var(--text-muted)';

    try {
      const preferMain = preferMainCheckbox ? preferMainCheckbox.checked : true;
      const data = await getActivePageData(preferMain);
      if (!data) throw new Error('取得失敗');

      let output = '';
      if (format === 'md') {
        const mdBody = convertHtmlToMarkdown(data.html, data.url) || data.text?.trim() || '';
        if (!mdBody || mdBody.length < 10) throw new Error('内容不足');
        output = `# ${data.title}\nURL: ${data.url}\n\n---\n\n${mdBody}`;
      } else {
        const htmlBody = data.scope === 'selection' ? data.html : (data.fullHtml || data.html);
        if (!htmlBody) throw new Error('HTML取得失敗');
        output = `<!-- Title: ${data.title} -->\n<!-- URL: ${data.url} -->\n\n${htmlBody}`;
      }

      resultArea.value = output;
      resultArea.dataset.format = format;
      showSummaryNotice(data.url, data.scope);
      updateSummaryStats();

      // HTML形式の時はプレビュー（表示）タブを非表示にし、編集タブへ切り替える
      const previewTab = document.querySelector('.output-tab[data-group="summary"][data-mode="preview"]');
      const editTab = document.querySelector('.output-tab[data-group="summary"][data-mode="edit"]');
      if (previewTab) {
        if (format === 'html') {
          document.getElementById('summaryPreviewArea').replaceChildren();
          previewTab.style.display = 'none';
          editTab?.click();
        } else {
          previewTab.style.display = 'inline-block';
          updateMarkdownPreview();
        }
      }

      await navigator.clipboard.writeText(output);
      showToast(`${format.toUpperCase()}形式で取得・コピー完了`);
      statusDisplay.textContent = '完了';
      statusDisplay.style.color = 'var(--text-primary)';
      setTimeout(() => { if (statusDisplay.textContent === '完了') statusDisplay.style.display = 'none'; }, 3000);
    } catch (e) {
      statusDisplay.textContent = 'エラー';
      statusDisplay.style.color = 'var(--danger)';
      resultArea.value = getFriendlyErrorMessage(e);
      updateSummaryStats();
    }
  };

  document.getElementById('copyMdBtn')?.addEventListener('click', () => exportContent('md'));
  document.getElementById('copyHtmlBtn')?.addEventListener('click', () => exportContent('html'));
}

async function getActivePageData(preferMain = true) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id || SYSTEM_PAGE_PATTERN.test(tab.url)) {
    if (tab) throw new Error('SYSTEM_PAGE_RESTRICTED');
    return null;
  }

  const [{ result }] = await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    args: [preferMain],
    func: (shouldPreferMain) => {
      const selection = window.getSelection();
      if (selection && !selection.isCollapsed && selection.toString().trim().length > 0) {
        const box = document.createElement('div');
        for (let i = 0; i < selection.rangeCount; i++) {
          box.appendChild(selection.getRangeAt(i).cloneContents());
        }
        return {
          title: document.title,
          url: window.location.href,
          scope: 'selection',
          text: selection.toString(),
          html: box.innerHTML,
          fullHtml: box.innerHTML
        };
      }

      let target = document.body;
      let scope = 'full';

      if (shouldPreferMain) {
        const candidates = Array.from(document.querySelectorAll('article, main, [role="main"]'));
        let best = null;
        let bestLength = 0;
        for (const el of candidates) {
          const rect = el.getBoundingClientRect();
          if (rect.width === 0 && rect.height === 0) continue;
          const len = (el.innerText || '').trim().length;
          if (len > bestLength) {
            bestLength = len;
            best = el;
          }
        }
        if (best && bestLength >= 100) {
          target = best;
          scope = 'main';
        }
      }

      const clone = target.cloneNode(true);
      const noiseSelectors = [
        'script', 'style', 'noscript', 'svg', 'template',
        '[hidden]', '[aria-hidden="true"]'
      ];
      if (shouldPreferMain) {
        noiseSelectors.push('nav', 'header', 'footer', 'aside', '[role="navigation"]', '[role="banner"]', '[role="contentinfo"]', '[role="complementary"]');
      }
      clone.querySelectorAll(noiseSelectors.join(',')).forEach(el => el.remove());

      return {
        title: document.title,
        url: window.location.href,
        scope,
        text: clone.innerText || target.innerText || '',
        html: clone.innerHTML,
        fullHtml: document.body.innerHTML
      };
    }
  });
  return result;
}

function getFriendlyErrorMessage(err) {
  const msg = err.message?.toLowerCase() || '';
  if (msg.includes('restricted')) return '【制限】システムページでは実行できません。';
  if (msg.includes('不足') || msg.includes('失敗')) return '【エラー】コンテンツを取得できませんでした。';
  return `【エラー】${err.message}`;
}

const previewElements = new Set('p br hr h1 h2 h3 h4 h5 h6 blockquote ul ol li strong em del pre code table thead tbody tr th td a'.split(' '));

function appendPreviewContent(parent, nodes) {
  for (const node of nodes) {
    if (node.nodeType === Node.TEXT_NODE) {
      parent.append(node.data);
      continue;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) continue;
    const tag = node.localName;
    if (['script', 'style', 'iframe', 'object', 'embed', 'svg', 'math', 'template', 'noscript'].includes(tag)) continue;
    if (tag === 'img') {
      parent.append(node.getAttribute('alt') || '');
      continue;
    }
    if (!previewElements.has(tag)) {
      appendPreviewContent(parent, node.childNodes);
      continue;
    }
    const element = document.createElement(tag);
    if (tag === 'a') {
      const href = node.getAttribute('href');
      if (href && URL.canParse(href)) {
        const url = new URL(href);
        if (url.protocol === 'https:' || url.protocol === 'http:') {
          element.href = url.href;
          element.target = '_blank';
          element.rel = 'noopener noreferrer';
        }
      }
    }
    appendPreviewContent(element, node.childNodes);
    parent.append(element);
  }
}

function updateMarkdownPreview() {
  const area = document.getElementById('summaryResultArea');
  const preview = document.getElementById('summaryPreviewArea');
  if (!area || !preview || area.dataset.format === 'html') return;
  if (typeof marked === 'undefined') {
    preview.textContent = area.value;
    return;
  }
  // Template contents stay inert. Only newly constructed, allowlisted nodes enter the panel.
  const template = document.createElement('template');
  template.innerHTML = marked.parse(area.value);
  const fragment = document.createDocumentFragment();
  appendPreviewContent(fragment, template.content.childNodes);
  preview.replaceChildren(fragment);
}

function setupOutputTabs() {
  document.querySelectorAll('.output-tab').forEach(tab => {
    tab.addEventListener('click', () => {
      const { mode, group } = tab.dataset;
      document.querySelectorAll(`.output-tab[data-group="${group}"]`).forEach(t => t.classList.toggle('active', t === tab));

      const result = document.getElementById(`${group}ResultArea`);
      const preview = document.getElementById(`${group}PreviewArea`);
      if (!result || !preview) return;

      if (mode === 'edit') {
        result.classList.remove('hidden');
        preview.classList.add('hidden');
      } else {
        updateMarkdownPreview();
        // リサイズされたテキストエリアの高さをプレビュー領域に動的同期
        if (result.id === 'summaryResultArea') {
          preview.style.height = `${result.offsetHeight}px`;
        }
        result.classList.add('hidden');
        preview.classList.remove('hidden');
      }
    });
  });
}

// marked初期設定
if (typeof marked !== 'undefined') {
  marked.setOptions({ gfm: true, breaks: true, headerIds: false, mangle: false });
}

// 共通イベント
document.getElementById('summaryResultArea')?.addEventListener('input', () => {
  updateMarkdownPreview();
  updateSummaryStats();
});
setupOutputTabs();
