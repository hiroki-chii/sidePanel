importScripts('presenter/core.js', 'presenter/background.js');

// サイドパネルをツールバーのアイコンクリックで開く
chrome.sidePanel
  .setPanelBehavior({ openPanelOnActionClick: true })
  .catch((error) => {});

// サイドパネルの開閉状態を検知してストレージに保存
// サイドパネルが開くとruntime.connectで接続が来る
chrome.runtime.onConnect.addListener((port) => {
  if (port.name === 'sidepanel') {
    // サイドパネルが開いた
    chrome.storage.local.set({ sidePanelOpen: true });

    port.onDisconnect.addListener(() => {
      // サイドパネルが閉じた
      chrome.storage.local.set({ sidePanelOpen: false });
    });
  }
});

const AI_CHAT_URL_PATTERNS = [
  '*://chatgpt.com/*',
  '*://chat.openai.com/*',
  '*://claude.ai/*',
  '*://gemini.google.com/*',
  '*://copilot.microsoft.com/*',
  '*://m365.cloud.microsoft/*',
  '*://chat.deepseek.com/*',
  '*://grok.com/*',
  '*://perplexity.ai/*',
  '*://www.perplexity.ai/*',
  '*://chat.mistral.ai/*',
  '*://notebooklm.google.com/*',
  '*://github.com/*',
  '*://poe.com/*',
  '*://v0.app/*',
  '*://cursor.com/*'
];

chrome.runtime.onInstalled.addListener(async () => {
  await chrome.storage.local.remove(['numberingEnabled', 'isNumberingMode', 'wheelSelectEnabled', 'caretModePosition', 'caretModeDelay']);

  // 拡張機能のインストール・更新直後でも既存のAIチャットタブで即動作するよう再注入する
  if (chrome.tabs?.query && chrome.scripting?.executeScript) {
    try {
      const tabs = await chrome.tabs.query({ url: AI_CHAT_URL_PATTERNS });
      await Promise.all(
        tabs
          .filter(tab => Number.isInteger(tab?.id))
          .map(tab => chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['content-ai.js'] }).catch(() => {}))
      );
    } catch {
      // タブ権限や制限ページによる失敗は無視する
    }
  }
});
