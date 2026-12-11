(() => {
  // === YouTube サイドバー配置制御 ===
  const RELATED_TWO_COL_STYLE_ID = 'yt-ext-related-two-col-style';
  let ytSidebarBreakpointEnabled = false;
  let layoutObserver = null;

  // 横全画面表示時のおすすめ動画2列グリッド用CSSを同期
  function syncYtRelatedTwoColumnStyle(enabled) {
    const existing = document.getElementById(RELATED_TWO_COL_STYLE_ID);
    if (!enabled) {
      if (existing) existing.remove();
      return;
    }

    if (existing) return;

    const style = document.createElement('style');
    style.id = RELATED_TWO_COL_STYLE_ID;
    style.textContent = `
      @media (min-width: 640px) {
        /* おすすめ動画コンテナを横2列グリッド化 */
        :is(ytd-watch-flexy, ytd-watch-grid):not([is-two-columns_]) #related ytd-watch-next-secondary-results-renderer ytd-item-section-renderer > #contents,
        :is(ytd-watch-flexy, ytd-watch-grid):not([is-two-columns_]) #related ytd-watch-next-secondary-results-renderer > #items:not(:has(> ytd-item-section-renderer)):has(> yt-lockup-view-model, > ytd-compact-video-renderer, > ytd-compact-playlist-renderer, > ytd-compact-radio-renderer),
        :is(ytd-watch-flexy, ytd-watch-grid):not([is-two-columns_]) #related ytd-watch-next-secondary-results-renderer > #contents:not(:has(> ytd-item-section-renderer)):has(> yt-lockup-view-model, > ytd-compact-video-renderer, > ytd-compact-playlist-renderer, > ytd-compact-radio-renderer) {
          display: grid !important;
          grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
          gap: 12px 16px !important;
          align-items: start !important;
        }

        /* グリッド直下の各カード（2番目以降の margin-top による列ズレ防止・幅統一） */
        :is(ytd-watch-flexy, ytd-watch-grid):not([is-two-columns_]) #related ytd-watch-next-secondary-results-renderer ytd-item-section-renderer > #contents > *,
        :is(ytd-watch-flexy, ytd-watch-grid):not([is-two-columns_]) #related ytd-watch-next-secondary-results-renderer > #items:not(:has(> ytd-item-section-renderer)) > *,
        :is(ytd-watch-flexy, ytd-watch-grid):not([is-two-columns_]) #related ytd-watch-next-secondary-results-renderer > #contents:not(:has(> ytd-item-section-renderer)) > * {
          margin-top: 0 !important;
          margin-bottom: 0 !important;
          min-width: 0 !important;
          width: 100% !important;
          max-width: none !important;
          box-sizing: border-box !important;
        }

        /* 続き読み込み・Shorts棚・フィルタチップ等の全幅要素は2列ぶち抜き表示 */
        :is(ytd-watch-flexy, ytd-watch-grid):not([is-two-columns_]) #related ytd-watch-next-secondary-results-renderer :is(
          ytd-continuation-item-renderer,
          ytd-reel-shelf-renderer,
          grid-shelf-view-model,
          ytd-shelf-renderer,
          ytd-rich-section-renderer,
          yt-related-chip-cloud-renderer,
          ytd-statement-banner-renderer,
          ytd-message-renderer,
          ytd-item-section-renderer
        ) {
          grid-column: 1 / -1 !important;
        }

        /* 新UI（yt-lockup-view-model 横型カード）のサムネイル巨大化を抑え2列幅へ最適化 */
        :is(ytd-watch-flexy, ytd-watch-grid):not([is-two-columns_]) #related yt-lockup-view-model :is(
          .yt-lockup-view-model--horizontal,
          .yt-lockup-view-model-wiz--horizontal,
          .ytLockupViewModelHorizontal,
          div:not(.yt-lockup-view-model--vertical):not(.yt-lockup-view-model-wiz--vertical):not(.ytLockupViewModelVertical)
        ) > :is(
          .yt-lockup-view-model__content-image,
          .yt-lockup-view-model-wiz__content-image,
          .ytLockupViewModelContentImage
        ) {
          width: clamp(120px, 42%, 240px) !important;
          min-width: 120px !important;
          max-width: 45% !important;
          flex: 0 0 clamp(120px, 42%, 240px) !important;
        }

        :is(ytd-watch-flexy, ytd-watch-grid):not([is-two-columns_]) #related yt-lockup-view-model :is(
          .yt-lockup-view-model__content-image,
          .yt-lockup-view-model-wiz__content-image,
          .ytLockupViewModelContentImage
        ) yt-thumbnail-view-model {
          width: 100% !important;
        }

        :is(ytd-watch-flexy, ytd-watch-grid):not([is-two-columns_]) #related yt-lockup-view-model :is(
          .yt-lockup-view-model--horizontal,
          .yt-lockup-view-model-wiz--horizontal,
          .ytLockupViewModelHorizontal,
          div:not(.yt-lockup-view-model--vertical):not(.yt-lockup-view-model-wiz--vertical):not(.ytLockupViewModelVertical)
        ) > :is(
          .yt-lockup-view-model__metadata,
          .yt-lockup-view-model-wiz__metadata,
          .ytLockupViewModelMetadata
        ) {
          min-width: 0 !important;
          flex: 1 1 0% !important;
        }

        /* 旧UI（ytd-compact-*）のサムネイル＆メタデータのはみ出し防止 */
        :is(ytd-watch-flexy, ytd-watch-grid):not([is-two-columns_]) #related :is(
          ytd-compact-video-renderer,
          ytd-compact-playlist-renderer,
          ytd-compact-radio-renderer
        ) :is(ytd-thumbnail, ytd-playlist-thumbnail) {
          width: clamp(120px, 42%, 240px) !important;
          min-width: 120px !important;
          max-width: 45% !important;
          flex-shrink: 0 !important;
        }

        :is(ytd-watch-flexy, ytd-watch-grid):not([is-two-columns_]) #related :is(
          ytd-compact-video-renderer,
          ytd-compact-playlist-renderer,
          ytd-compact-radio-renderer
        ) :is(.details, .metadata) {
          min-width: 0 !important;
          flex: 1 1 0% !important;
        }
      }
    `;
    const target = document.head || document.documentElement;
    if (target) {
      target.appendChild(style);
    }
  }

  function initYtSidebarBreakpoint() {
    chrome.storage.local.get(['ytSidebarBreakpointEnabled'], (result) => {
      ytSidebarBreakpointEnabled = result.ytSidebarBreakpointEnabled === true;
      syncYtRelatedTwoColumnStyle(ytSidebarBreakpointEnabled);
      applyYtSidebarBreakpoint();
    });

    chrome.storage.onChanged.addListener((changes, namespace) => {
      if (namespace === 'local' && changes.ytSidebarBreakpointEnabled !== undefined) {
        ytSidebarBreakpointEnabled = changes.ytSidebarBreakpointEnabled.newValue === true;
        syncYtRelatedTwoColumnStyle(ytSidebarBreakpointEnabled);
        if (ytSidebarBreakpointEnabled) {
          setupYtLayoutObserver();
        }
        applyYtSidebarBreakpoint();
      }
    });



    // YouTubeのSPA遷移（ページ移動）時にも再セットアップ
    document.addEventListener('yt-navigate-finish', () => {
      setupYtLayoutObserver();
      applyYtSidebarBreakpoint();
    });

    // 初期セットアップ
    setupYtLayoutObserver();
  }

  // YouTubeのレイアウト要素を監視し、YouTubeのJSによる属性上書きを防ぐ
  function setupYtLayoutObserver() {
    if (layoutObserver) {
      layoutObserver.disconnect();
    }

    const flexy = document.querySelector('ytd-watch-flexy') || document.querySelector('ytd-watch-grid');
    if (!flexy) {
      // 要素がまだ無い場合はポーリングで待機
      setTimeout(setupYtLayoutObserver, 1000);
      return;
    }

    layoutObserver = new MutationObserver((mutations) => {
      if (!ytSidebarBreakpointEnabled) return;

      for (const m of mutations) {
        if (m.attributeName === 'is-two-columns_') {
          // YouTube側が属性を書き換えたら、こちらの設定値で上書き強制する
          // 無限リサイズループを防ぐため、Observerからの呼び出しであることを伝える
          applyYtSidebarBreakpoint(true);
        }
      }
    });

    layoutObserver.observe(flexy, { attributes: true, attributeFilter: ['is-two-columns_'] });
  }

  let isApplying = false; // 無限ループ・クラッシュ防止用のロックフラグ

  // ブレークポイントに基づいて属性を切り替える
  function applyYtSidebarBreakpoint(isFromObserver = false) {
    syncYtRelatedTwoColumnStyle(ytSidebarBreakpointEnabled);
    if (isApplying) return; // ロック中は無視

    const flexy = document.querySelector('ytd-watch-flexy') || document.querySelector('ytd-watch-grid');
    if (!flexy) return;

    // 以前注入したカスタムスタイルタグがあればクリーンアップ
    const oldStyle = document.getElementById('yt-ext-sidebar-bp-style');
    if (oldStyle) {
      oldStyle.remove();
    }

    const width = window.innerWidth;

    // トグルがOFFの場合は、YouTube本来のデフォルト（約1000px）に従う
    // トグルがONの場合は、常に1カラム（false）にする
    const shouldBeTwoColumns = ytSidebarBreakpointEnabled ? false : (width >= 1000);

    const hasAttr = flexy.hasAttribute('is-two-columns_');

    if (shouldBeTwoColumns !== hasAttr) {
      isApplying = true; // ロック開始

      // YouTubeの内部処理（Polymerの描画サイクル等）が落ち着くまで少し待つ
      // 待つことで「動画が真っ暗になる」非同期タイミングバグを回避する
      setTimeout(() => {
        // 監視を一時停止
        if (layoutObserver) layoutObserver.disconnect();

        if (shouldBeTwoColumns) {
          flexy.setAttribute('is-two-columns_', '');
        } else {
          flexy.removeAttribute('is-two-columns_');
        }

        // 監視を再開
        if (layoutObserver) {
          layoutObserver.observe(flexy, { attributes: true, attributeFilter: ['is-two-columns_'] });
        }

        // 属性変更後、YouTube純正のサイズ計算を走らせるためにリサイズイベントを発火
        // （YouTubeの計算が終わった後なので安全に再計算される）
        window.dispatchEvent(new Event('resize'));

        // リサイズ発火後、YouTubeが再度属性を戻そうとする可能性があるので、
        // しばらくの間は再帰的な処理（無限ループ）をロックする
        setTimeout(() => {
          isApplying = false; // ロック解除
        }, 500);

      }, 100); // 100msのディレイ
    } else if (!ytSidebarBreakpointEnabled) {
      // トグルOFFで属性が既に一致している場合、念のため監視だけ外す
      if (layoutObserver) {
        layoutObserver.disconnect();
      }
    }
  }

  if (document.head) {
    initYtSidebarBreakpoint();
  } else {
    document.addEventListener('DOMContentLoaded', initYtSidebarBreakpoint);
  }


  // === YouTube Shorts 自動スクロール ===
  let autoScrollEnabled = false;
  let videoCheckInterval = null;
  const monitoredVideos = new WeakSet();
  let isNavigating = false;

  function initAutoScroll() {
    chrome.storage.local.get(['autoScrollYtShorts'], (result) => {
      autoScrollEnabled = result.autoScrollYtShorts === true;
      if (autoScrollEnabled) {
        startAutoScrollMonitor();
      }
    });

    chrome.storage.onChanged.addListener((changes, namespace) => {
      if (namespace === 'local' && changes.autoScrollYtShorts !== undefined) {
        autoScrollEnabled = changes.autoScrollYtShorts.newValue;
        if (autoScrollEnabled) {
          startAutoScrollMonitor();
        } else {
          stopAutoScrollMonitor();
        }
      }
    });
  }

  function startAutoScrollMonitor() {
    if (videoCheckInterval) return;
    // 新しく追加されたvideo要素を定期的にフックアップする
    videoCheckInterval = setInterval(bindVideoEvents, 1000);
    bindVideoEvents();
  }

  function stopAutoScrollMonitor() {
    if (videoCheckInterval) {
      clearInterval(videoCheckInterval);
      videoCheckInterval = null;
    }
  }

  function bindVideoEvents() {
    if (!autoScrollEnabled) return;
    if (!window.location.pathname.startsWith('/shorts/')) return;

    const videos = document.querySelectorAll('video');
    videos.forEach(video => {
      if (!monitoredVideos.has(video)) {
        monitoredVideos.add(video);
        video.addEventListener('timeupdate', handleTimeUpdate);
      }
    });
  }

  function handleTimeUpdate(e) {
    if (!autoScrollEnabled) return;
    if (isNavigating) return;
    if (!window.location.pathname.startsWith('/shorts/')) return;

    const video = e.target;
    // 画面内に見えているか、または再生中かを確認（非アクティブな裏の動画の判定を無視）
    const rect = video.getBoundingClientRect();
    if (rect.bottom < 0 || rect.top > window.innerHeight) return;

    // 動画終了まで残り 0.2 秒を切ったら次へ進む
    if (video.duration > 0 && video.currentTime >= video.duration - 0.2) {
      goToNextShort();
    }
  }

  function goToNextShort() {
    if (isNavigating) return;
    isNavigating = true;

    const nextBtn = document.querySelector('#navigation-button-down yt-button-shape button') ||
      document.querySelector('ytd-shorts-container #navigation-button-down button');

    if (nextBtn) {
      nextBtn.click();
    }

    // 次の動画ロードから再生開始までの猶予としてクールダウンを設ける
    setTimeout(() => {
      isNavigating = false;
    }, 1500);
  }

  initAutoScroll();

  // === YouTube スクロール連動ミニプレイヤー ===
  let miniPlayerEnabled = false;
  let miniPlayerOnlyWhenPlaying = true;
  let miniPlayerActive = false;
  let miniPlayerDismissed = false; // ✕ボタンで一時的に非表示にしたフラグ
  let miniPlayerSize = 'medium'; // small | medium | large | xlarge
  let miniPlayerPosition = null; // { left, top } | null
  let isPlayerOutOfView = false;
  let intersectionObserver = null;
  let playerPollTimer = null;
  let sentinelElement = null; // Observer監視用のセンチネル要素
  let floatingContainer = null; // フローティング表示用コンテナ
  let originalVideoParent = null; // video要素の元の親
  let originalVideoNextSibling = null; // video要素の元の次兄弟
  let videoElement = null; // 移動対象のvideo要素
  let observedVideoForPlay = null;
  let videoPlayWhileHiddenHandler = null;
  let playPausePlayHandler = null;
  let playPausePauseHandler = null;
  let progressUpdateHandler = null;
  let volumeChangeHandler = null;
  let rateChangeHandler = null;
  let windowResizeHandler = null;
  let seekDragCleanup = null;
  let moveDragCleanup = null;

  const SPEED_STEPS = [1, 1.25, 1.5, 1.75, 2, 0.75];

  // サイズ定義マップ（width, height）
  const MINI_PLAYER_SIZES = {
    small: { w: 400, h: 225 },
    medium: { w: 520, h: 293 },
    large: { w: 640, h: 360 },
    xlarge: { w: 800, h: 450 }
  };

  // ミニプレイヤー用CSSを注入
  const MINI_PLAYER_STYLE_ID = 'yt-ext-mini-player-style';
  function injectMiniPlayerStyles() {
    if (document.getElementById(MINI_PLAYER_STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = MINI_PLAYER_STYLE_ID;
    style.textContent = `
      /* フローティングコンテナ（body直下に配置するので親のoverflow影響なし） */
      #yt-ext-floating-player {
        position: fixed;
        bottom: 24px;
        right: 24px;
        width: var(--yt-ext-fp-w, 400px);
        height: var(--yt-ext-fp-h, 225px);
        z-index: 2147483647;
        border-radius: 12px;
        overflow: hidden;
        box-shadow: 0 8px 32px rgba(0, 0, 0, 0.6);
        background: #000;
        transition: transform 0.3s cubic-bezier(0.4, 0, 0.2, 1),
                    opacity 0.3s cubic-bezier(0.4, 0, 0.2, 1),
                    width 0.3s ease, height 0.3s ease;
        transform: translateY(0);
        opacity: 1;
        cursor: grab;
        user-select: none;
      }
      #yt-ext-floating-player.yt-ext-dragging {
        transition: none !important;
        cursor: grabbing !important;
      }
      #yt-ext-floating-player video {
        position: absolute !important;
        width: 100% !important;
        height: 100% !important;
        object-fit: contain !important;
        left: 0 !important;
        top: 0 !important;
        transform: none !important;
        margin: 0 !important;
        padding: 0 !important;
      }
      #yt-ext-floating-player.yt-ext-enter {
        transform: translateY(20px);
        opacity: 0;
      }
      /* センチネル要素（プレイヤー位置に常駐、Observer監視用） */
      #yt-ext-sentinel {
        position: absolute;
        top: 0;
        left: 0;
        width: 100%;
        height: 100%;
        pointer-events: none;
        z-index: -1;
      }
      /* ミニプレイヤー時にプレイヤー元位置の高さを維持するプレースホルダー */
      .yt-ext-mini-player-placeholder {
        background: var(--yt-spec-base-background, #0f0f0f);
        border-radius: 12px;
        display: flex;
        align-items: center;
        justify-content: center;
        color: var(--yt-spec-text-secondary, #aaa);
        font-size: 14px;
        font-family: 'Roboto', Arial, sans-serif;
      }
      /* コントロールボタン共通スタイル */
      .yt-ext-fp-btn {
        position: absolute;
        width: 32px;
        height: 32px;
        border-radius: 50%;
        background: rgba(0, 0, 0, 0.7);
        color: #fff;
        border: none;
        cursor: pointer;
        display: flex;
        align-items: center;
        justify-content: center;
        line-height: 1;
        z-index: 2147483647;
        opacity: 0;
        transition: opacity 0.2s, background 0.2s;
      }
      #yt-ext-floating-player:hover .yt-ext-fp-btn {
        opacity: 1;
      }
      .yt-ext-fp-btn:hover {
        background: rgba(255, 255, 255, 0.3);
      }
      .yt-ext-fp-close {
        top: 8px;
        right: 8px;
        font-size: 18px;
      }
      .yt-ext-fp-resize {
        top: 8px;
        right: 48px;
        font-size: 14px;
      }
      .yt-ext-fp-back {
        top: 8px;
        left: 8px;
        font-size: 16px;
      }
      .yt-ext-fp-play-pause {
        top: 50%;
        left: 50%;
        transform: translate(-50%, -50%);
        width: 48px;
        height: 48px;
        font-size: 24px;
        background: rgba(0, 0, 0, 0.5);
      }
      .yt-ext-fp-play-pause svg {
        width: 30px;
        height: 30px;
      }
      /* カスタムツールチップ */
      .yt-ext-fp-btn::after {
        content: attr(data-tooltip);
        position: absolute;
        top: 38px;
        left: 50%;
        transform: translateX(-50%) scale(0.9);
        background: rgba(0, 0, 0, 0.85);
        color: #fff;
        padding: 4px 8px;
        border-radius: 4px;
        font-size: 11px;
        font-family: sans-serif;
        white-space: nowrap;
        opacity: 0;
        pointer-events: none;
        transition: opacity 0.15s ease, transform 0.15s ease;
        box-shadow: 0 2px 8px rgba(0, 0, 0, 0.4);
        z-index: 2147483647;
      }
      .yt-ext-fp-btn:hover::after {
        opacity: 1;
        transform: translateX(-50%) scale(1);
      }
      /* 再生プログレスバー */
      .yt-ext-fp-progress-container {
        position: absolute;
        bottom: 8px;
        left: 12px;
        width: calc(100% - 24px);
        height: 6px;
        background: rgba(255, 255, 255, 0.2);
        border-radius: 3px;
        cursor: pointer;
        transition: height 0.15s ease, bottom 0.15s ease;
        z-index: 2147483647;
      }
      #yt-ext-floating-player:hover .yt-ext-fp-progress-container {
        height: 10px;
        bottom: 6px;
      }
      .yt-ext-fp-progress-bar {
        height: 100%;
        width: 0%;
        background: #ff0000;
        border-radius: 3px;
        position: relative;
      }
      /* ホバー時のつまみ */
      .yt-ext-fp-progress-bar::after {
        content: '';
        position: absolute;
        right: -6px;
        top: 50%;
        transform: translateY(-50%) scale(0);
        width: 12px;
        height: 12px;
        background: #ff0000;
        border-radius: 50%;
        transition: transform 0.15s ease;
      }
      #yt-ext-floating-player:hover .yt-ext-fp-progress-bar::after {
        transform: translateY(-50%) scale(1);
      }
      /* 下部コントロール行（再生時間＋音量・速度） */
      .yt-ext-fp-bottom-row {
        position: absolute;
        bottom: 22px;
        left: 12px;
        right: 12px;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        z-index: 2147483647;
        opacity: 0;
        transition: opacity 0.2s ease;
        pointer-events: none;
      }
      #yt-ext-floating-player:hover .yt-ext-fp-bottom-row,
      #yt-ext-floating-player:focus-within .yt-ext-fp-bottom-row {
        opacity: 1;
      }
      .yt-ext-fp-time {
        color: #fff;
        font-family: 'Roboto', Arial, sans-serif;
        font-size: 13px;
        font-weight: 500;
        text-shadow: 0 1px 4px rgba(0, 0, 0, 0.85);
        pointer-events: none;
        white-space: nowrap;
      }
      .yt-ext-fp-right-controls {
        display: flex;
        align-items: center;
        gap: 6px;
        padding: 3px 8px;
        border-radius: 999px;
        background: rgba(0, 0, 0, 0.72);
        pointer-events: auto;
      }
      .yt-ext-fp-inline-btn {
        background: transparent;
        border: none;
        color: #fff;
        cursor: pointer;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        padding: 2px 4px;
        border-radius: 4px;
        font-family: 'Roboto', Arial, sans-serif;
        font-size: 12px;
        font-weight: 600;
        line-height: 1;
        transition: background 0.15s ease;
      }
      .yt-ext-fp-inline-btn:hover {
        background: rgba(255, 255, 255, 0.22);
      }
      .yt-ext-fp-inline-btn svg {
        width: 16px;
        height: 16px;
      }
      .yt-ext-fp-volume {
        width: 60px;
        height: 4px;
        accent-color: #ff0000;
        cursor: pointer;
        margin: 0;
      }
      .yt-ext-fp-speed {
        min-width: 34px;
        text-align: center;
      }
    `;
    document.head.appendChild(style);
  }

  function initMiniPlayer() {
    // 設定の読み込み
    chrome.storage.local.get(
      ['miniPlayerEnabled', 'miniPlayerOnlyWhenPlaying', 'miniPlayerSize', 'miniPlayerPosition'],
      (result) => {
        miniPlayerEnabled = result.miniPlayerEnabled !== false; // デフォルト有効
        miniPlayerOnlyWhenPlaying = result.miniPlayerOnlyWhenPlaying !== false; // デフォルトは再生中のみ起動
        miniPlayerSize = result.miniPlayerSize || 'medium';
        miniPlayerPosition = isValidPosition(result.miniPlayerPosition) ? result.miniPlayerPosition : null;
        if (miniPlayerEnabled) {
          setupMiniPlayerOnNavigation();
        }
      }
    );

    // 設定変更のリスン
    chrome.storage.onChanged.addListener((changes, namespace) => {
      if (namespace !== 'local') return;

      if (changes.miniPlayerEnabled !== undefined) {
        miniPlayerEnabled = changes.miniPlayerEnabled.newValue !== false;
        if (miniPlayerEnabled) {
          setupMiniPlayerOnNavigation();
        } else {
          deactivateMiniPlayer();
          teardownMiniPlayer();
        }
      }

      if (changes.miniPlayerOnlyWhenPlaying !== undefined) {
        miniPlayerOnlyWhenPlaying = changes.miniPlayerOnlyWhenPlaying.newValue !== false;
        if (!miniPlayerOnlyWhenPlaying && miniPlayerEnabled && isWatchPage() && isPlayerOutOfView && !miniPlayerDismissed) {
          activateMiniPlayer();
        }
      }

      // サイズ変更をリアルタイム反映
      if (changes.miniPlayerSize !== undefined) {
        miniPlayerSize = changes.miniPlayerSize.newValue || 'medium';
        applyMiniPlayerSize();
        applyMiniPlayerPosition();
      }

      // 位置変更をリアルタイム反映
      if (changes.miniPlayerPosition !== undefined) {
        miniPlayerPosition = isValidPosition(changes.miniPlayerPosition.newValue)
          ? changes.miniPlayerPosition.newValue
          : null;
        applyMiniPlayerPosition();
      }
    });

    // YouTubeのSPAナビゲーション検知
    document.addEventListener('yt-navigate-finish', () => {
      // ページ遷移時にミニプレイヤーを必ずリセット
      deactivateMiniPlayer();
      teardownMiniPlayer();
      miniPlayerDismissed = false; // ページ遷移でフラグリセット
      isPlayerOutOfView = false;

      if (miniPlayerEnabled) {
        setupMiniPlayerOnNavigation();
      }
    });
  }

  function isValidPosition(pos) {
    return pos && typeof pos.left === 'number' && Number.isFinite(pos.left) &&
      typeof pos.top === 'number' && Number.isFinite(pos.top);
  }

  // 現在のURLが /watch ページかどうかを判定
  function isWatchPage() {
    return window.location.pathname === '/watch';
  }

  // /watchページの場合のみ、プレイヤー要素のポーリングを開始
  function setupMiniPlayerOnNavigation() {
    if (!isWatchPage()) return;
    injectMiniPlayerStyles();
    waitForPlayerElement();
  }

  // プレイヤー要素が DOM に現れるまでポーリングして待機
  function waitForPlayerElement() {
    if (playerPollTimer) return;

    let attempts = 0;
    const MAX_ATTEMPTS = 50; // 最大5秒（100ms × 50）

    playerPollTimer = setInterval(() => {
      attempts++;
      const player = document.querySelector('#movie_player');
      if (player) {
        clearInterval(playerPollTimer);
        playerPollTimer = null;
        setupObserver(player);
        return;
      }
      if (attempts >= MAX_ATTEMPTS) {
        clearInterval(playerPollTimer);
        playerPollTimer = null;
      }
    }, 100);
  }

  // センチネル要素を設置してIntersectionObserverをセットアップ
  function setupObserver(playerElement) {
    if (intersectionObserver) {
      intersectionObserver.disconnect();
      intersectionObserver = null;
    }

    // 既存のセンチネルがあれば再利用
    sentinelElement = playerElement.querySelector('#yt-ext-sentinel');
    if (!sentinelElement) {
      sentinelElement = document.createElement('div');
      sentinelElement.id = 'yt-ext-sentinel';
      // playerElementに相対配置がなければ付与
      const pos = getComputedStyle(playerElement).position;
      if (pos === 'static') {
        playerElement.style.position = 'relative';
      }
      playerElement.appendChild(sentinelElement);
    }

    // センチネルを監視（プレイヤー自体ではなくセンチネルを監視するのでfixed化の影響なし）
    intersectionObserver = new IntersectionObserver(
      (entries) => {
        if (!miniPlayerEnabled || !isWatchPage()) return;

        for (const entry of entries) {
          if (entry.isIntersecting) {
            // プレイヤー位置が画面内に戻った → ミニプレイヤー解除＆フラグリセット
            isPlayerOutOfView = false;
            deactivateMiniPlayer();
            miniPlayerDismissed = false;
          } else {
            // プレイヤー位置が画面外 → 条件を満たせばミニプレイヤー化
            isPlayerOutOfView = true;
            if (miniPlayerDismissed) break;
            const video = document.querySelector('#movie_player video');
            if (!video) break;
            bindVideoPlayWatcher(video);
            if (!miniPlayerOnlyWhenPlaying || !video.paused) {
              activateMiniPlayer();
            }
          }
        }
      },
      { threshold: 0.3 }
    );

    intersectionObserver.observe(sentinelElement);
    const initialVideo = document.querySelector('#movie_player video');
    if (initialVideo) bindVideoPlayWatcher(initialVideo);
  }

  // 画面外で一時停止から再生が始まったときにミニプレイヤーを自動起動する監視
  function bindVideoPlayWatcher(video) {
    if (!video || observedVideoForPlay === video) return;
    unbindVideoPlayWatcher();
    observedVideoForPlay = video;
    videoPlayWhileHiddenHandler = () => {
      if (!miniPlayerEnabled || !isWatchPage() || !isPlayerOutOfView || miniPlayerDismissed || miniPlayerActive) {
        return;
      }
      activateMiniPlayer();
    };
    video.addEventListener('play', videoPlayWhileHiddenHandler);
  }

  function unbindVideoPlayWatcher() {
    if (observedVideoForPlay && videoPlayWhileHiddenHandler) {
      observedVideoForPlay.removeEventListener('play', videoPlayWhileHiddenHandler);
    }
    observedVideoForPlay = null;
    videoPlayWhileHiddenHandler = null;
  }

  // 秒数を「分:秒」または「時間:分:秒」の形式にフォーマットする
  function formatTime(seconds) {
    if (isNaN(seconds) || !isFinite(seconds) || seconds < 0) return '0:00';
    const hrs = Math.floor(seconds / 3600);
    const mins = Math.floor((seconds % 3600) / 60);
    const secs = Math.floor(seconds % 60);
    
    if (hrs > 0) {
      return `${hrs}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
    } else {
      return `${mins}:${secs.toString().padStart(2, '0')}`;
    }
  }

  // ミニプレイヤーを起動（video要素を独立フローティングコンテナに移動）
  function activateMiniPlayer() {
    if (miniPlayerActive) return;

    const video = document.querySelector('#movie_player video');
    if (!video) return;

    miniPlayerActive = true;
    videoElement = video;
    originalVideoParent = video.parentNode;
    originalVideoNextSibling = video.nextSibling;

    // フローティングコンテナを作成してbody直下に配置
    floatingContainer = document.createElement('div');
    floatingContainer.id = 'yt-ext-floating-player';
    floatingContainer.classList.add('yt-ext-enter');

    // 閉じるボタン
    const closeBtn = document.createElement('button');
    closeBtn.className = 'yt-ext-fp-btn yt-ext-fp-close';
    closeBtn.innerHTML = '✕';
    closeBtn.setAttribute('data-tooltip', '閉じる');
    closeBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      miniPlayerDismissed = true; // プレイヤー位置に戻るまで再表示しない
      deactivateMiniPlayer();
    });

    // サイズ変更ボタン
    const resizeBtn = document.createElement('button');
    resizeBtn.className = 'yt-ext-fp-btn yt-ext-fp-resize';
    resizeBtn.innerHTML = '📐';
    resizeBtn.setAttribute('data-tooltip', 'サイズ変更');
    resizeBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const sizes = ['small', 'medium', 'large', 'xlarge'];
      const currentIndex = sizes.indexOf(miniPlayerSize);
      const nextIndex = (currentIndex + 1) % sizes.length;
      const nextSize = sizes[nextIndex];
      chrome.storage.local.set({ miniPlayerSize: nextSize });
    });

    // 元位置に戻るボタン
    const backBtn = document.createElement('button');
    backBtn.className = 'yt-ext-fp-btn yt-ext-fp-back';
    backBtn.innerHTML = '↑';
    backBtn.setAttribute('data-tooltip', '上に戻る');
    backBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      deactivateMiniPlayer();
      // プレイヤー位置にスクロール
      const player = document.querySelector('#movie_player');
      if (player) {
        player.scrollIntoView({ behavior: 'smooth', block: 'center' });
      } else {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    });

    // 再生/停止ボタン
    const playPauseBtn = document.createElement('button');
    playPauseBtn.className = 'yt-ext-fp-btn yt-ext-fp-play-pause';
    playPauseBtn.setAttribute('data-tooltip', '再生/一時停止');

    const updatePlayPauseIcon = () => {
      if (video.paused) {
        playPauseBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>';
      } else {
        playPauseBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z"/></svg>';
      }
    };

    updatePlayPauseIcon();

    playPauseBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (video.paused) {
        video.play();
      } else {
        video.pause();
      }
    });

    // 下部行（再生時間表示＋音量・再生速度コントロール）
    const bottomRow = document.createElement('div');
    bottomRow.className = 'yt-ext-fp-bottom-row';

    const timeDisplay = document.createElement('div');
    timeDisplay.className = 'yt-ext-fp-time';
    timeDisplay.textContent = '0:00 / 0:00';

    const rightControls = document.createElement('div');
    rightControls.className = 'yt-ext-fp-right-controls';

    // ミュート切替ボタン
    const muteBtn = document.createElement('button');
    muteBtn.className = 'yt-ext-fp-inline-btn yt-ext-fp-mute';
    muteBtn.title = 'ミュート切替';

    // 音量スライダー
    const volumeSlider = document.createElement('input');
    volumeSlider.type = 'range';
    volumeSlider.className = 'yt-ext-fp-volume';
    volumeSlider.min = '0';
    volumeSlider.max = '1';
    volumeSlider.step = '0.05';
    volumeSlider.title = '音量';

    const syncVolumeUI = () => {
      const effectiveMuted = video.muted || video.volume === 0;
      muteBtn.innerHTML = effectiveMuted
        ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 5L6 9H2v6h4l5 4V5z"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>'
        : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 5L6 9H2v6h4l5 4V5z"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>';
      muteBtn.title = effectiveMuted ? 'ミュート解除' : 'ミュート';
      volumeSlider.value = video.muted ? '0' : String(video.volume);
    };
    syncVolumeUI();

    muteBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      video.muted = !video.muted;
      if (!video.muted && video.volume === 0) {
        video.volume = 0.5;
      }
      syncVolumeUI();
    });

    volumeSlider.addEventListener('input', (e) => {
      e.stopPropagation();
      const val = parseFloat(volumeSlider.value);
      video.volume = val;
      video.muted = val === 0;
      syncVolumeUI();
    });

    // 再生速度ボタン
    const speedBtn = document.createElement('button');
    speedBtn.className = 'yt-ext-fp-inline-btn yt-ext-fp-speed';
    speedBtn.title = '再生速度を変更';

    const syncSpeedUI = () => {
      speedBtn.textContent = `${video.playbackRate}x`;
    };
    syncSpeedUI();

    speedBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const idx = SPEED_STEPS.indexOf(video.playbackRate);
      const nextRate = SPEED_STEPS[(idx + 1) % SPEED_STEPS.length];
      video.playbackRate = nextRate;
      syncSpeedUI();
    });

    rightControls.appendChild(muteBtn);
    rightControls.appendChild(volumeSlider);
    rightControls.appendChild(speedBtn);
    bottomRow.appendChild(timeDisplay);
    bottomRow.appendChild(rightControls);

    // 再生バー (Progress Bar)
    const progressContainer = document.createElement('div');
    progressContainer.className = 'yt-ext-fp-progress-container';
    progressContainer.setAttribute('data-tooltip', 'シーク');

    const progressBar = document.createElement('div');
    progressBar.className = 'yt-ext-fp-progress-bar';
    progressContainer.appendChild(progressBar);

    // timeupdate イベントで進捗と再生時間を更新
    progressUpdateHandler = () => {
      const current = formatTime(video.currentTime);
      if (video.duration && isFinite(video.duration)) {
        const pct = (video.currentTime / video.duration) * 100;
        progressBar.style.width = `${pct}%`;
        timeDisplay.textContent = `${current} / ${formatTime(video.duration)}`;
      } else {
        progressBar.style.width = '0%';
        timeDisplay.textContent = `${current} / LIVE`;
      }
    };
    video.addEventListener('timeupdate', progressUpdateHandler);
    // 初期表示用に一度更新を実行
    progressUpdateHandler();

    // クリック・ドラッグでシークするロジック
    const setProgress = (e) => {
      const rect = progressContainer.getBoundingClientRect();
      const clickX = e.clientX - rect.left;
      const width = rect.width;
      const pct = Math.max(0, Math.min(1, clickX / width));
      if (video.duration) {
        video.currentTime = pct * video.duration;
      }
    };

    let isDraggingSeek = false;
    const onSeekMove = (e) => {
      if (isDraggingSeek) setProgress(e);
    };
    const onSeekUp = () => {
      isDraggingSeek = false;
      window.removeEventListener('mousemove', onSeekMove);
      window.removeEventListener('mouseup', onSeekUp);
    };
    seekDragCleanup = onSeekUp;

    progressContainer.addEventListener('mousedown', (e) => {
      e.stopPropagation();
      isDraggingSeek = true;
      setProgress(e);
      window.addEventListener('mousemove', onSeekMove);
      window.addEventListener('mouseup', onSeekUp);
    });

    // ミニプレイヤー本体のドラッグ移動ロジック
    let isMovingPlayer = false;
    let dragStartX = 0;
    let dragStartY = 0;
    let originLeft = 0;
    let originTop = 0;
    let hasMoved = false;

    const onMoveDrag = (e) => {
      if (!isMovingPlayer || !floatingContainer) return;
      const dx = e.clientX - dragStartX;
      const dy = e.clientY - dragStartY;
      if (!hasMoved && Math.hypot(dx, dy) < 4) return;
      hasMoved = true;
      floatingContainer.classList.add('yt-ext-dragging');
      const clamped = clampMiniPlayerPosition(originLeft + dx, originTop + dy);
      floatingContainer.style.left = `${clamped.left}px`;
      floatingContainer.style.top = `${clamped.top}px`;
      floatingContainer.style.right = 'auto';
      floatingContainer.style.bottom = 'auto';
    };

    const onEndMoveDrag = () => {
      if (!isMovingPlayer) return;
      isMovingPlayer = false;
      window.removeEventListener('mousemove', onMoveDrag);
      window.removeEventListener('mouseup', onEndMoveDrag);
      if (floatingContainer) {
        floatingContainer.classList.remove('yt-ext-dragging');
        if (hasMoved) {
          const rect = floatingContainer.getBoundingClientRect();
          miniPlayerPosition = clampMiniPlayerPosition(rect.left, rect.top);
          chrome.storage.local.set({ miniPlayerPosition });
        }
      }
    };
    moveDragCleanup = () => {
      isMovingPlayer = false;
      window.removeEventListener('mousemove', onMoveDrag);
      window.removeEventListener('mouseup', onEndMoveDrag);
    };

    floatingContainer.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      if (e.target.closest('.yt-ext-fp-btn, .yt-ext-fp-progress-container, .yt-ext-fp-right-controls')) {
        return;
      }
      e.preventDefault();
      const rect = floatingContainer.getBoundingClientRect();
      isMovingPlayer = true;
      hasMoved = false;
      dragStartX = e.clientX;
      dragStartY = e.clientY;
      originLeft = rect.left;
      originTop = rect.top;
      window.addEventListener('mousemove', onMoveDrag);
      window.addEventListener('mouseup', onEndMoveDrag);
    });

    // ビデオの状態変化を監視
    playPausePlayHandler = updatePlayPauseIcon;
    playPausePauseHandler = updatePlayPauseIcon;
    volumeChangeHandler = syncVolumeUI;
    rateChangeHandler = syncSpeedUI;
    video.addEventListener('play', playPausePlayHandler);
    video.addEventListener('pause', playPausePauseHandler);
    video.addEventListener('volumechange', volumeChangeHandler);
    video.addEventListener('ratechange', rateChangeHandler);

    windowResizeHandler = () => applyMiniPlayerPosition();
    window.addEventListener('resize', windowResizeHandler);

    // video要素をフローティングコンテナに移動
    floatingContainer.appendChild(video);
    floatingContainer.appendChild(closeBtn);
    floatingContainer.appendChild(resizeBtn);
    floatingContainer.appendChild(backBtn);
    floatingContainer.appendChild(playPauseBtn);
    floatingContainer.appendChild(progressContainer);
    floatingContainer.appendChild(bottomRow);
    document.body.appendChild(floatingContainer);

    // サイズと位置を適用
    applyMiniPlayerSize();
    applyMiniPlayerPosition();

    // アニメーション開始
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        if (floatingContainer) {
          floatingContainer.classList.remove('yt-ext-enter');
        }
      });
    });
  }

  // ミニプレイヤーを解除してvideo要素を元の位置に戻す
  function deactivateMiniPlayer() {
    if (!miniPlayerActive) return;
    miniPlayerActive = false;

    if (seekDragCleanup) { seekDragCleanup(); seekDragCleanup = null; }
    if (moveDragCleanup) { moveDragCleanup(); moveDragCleanup = null; }
    if (windowResizeHandler) {
      window.removeEventListener('resize', windowResizeHandler);
      windowResizeHandler = null;
    }

    // video要素を元の親に戻す
    if (videoElement && originalVideoParent) {
      if (playPausePlayHandler) videoElement.removeEventListener('play', playPausePlayHandler);
      if (playPausePauseHandler) videoElement.removeEventListener('pause', playPausePauseHandler);
      if (progressUpdateHandler) videoElement.removeEventListener('timeupdate', progressUpdateHandler);
      if (volumeChangeHandler) videoElement.removeEventListener('volumechange', volumeChangeHandler);
      if (rateChangeHandler) videoElement.removeEventListener('ratechange', rateChangeHandler);

      if (originalVideoNextSibling && originalVideoNextSibling.parentNode === originalVideoParent) {
        originalVideoParent.insertBefore(videoElement, originalVideoNextSibling);
      } else {
        originalVideoParent.appendChild(videoElement);
      }
    }

    // フローティングコンテナを削除
    if (floatingContainer) {
      floatingContainer.remove();
      floatingContainer = null;
    }

    // 参照をリセット
    videoElement = null;
    originalVideoParent = null;
    originalVideoNextSibling = null;
    playPausePlayHandler = null;
    playPausePauseHandler = null;
    progressUpdateHandler = null;
    volumeChangeHandler = null;
    rateChangeHandler = null;
  }

  // フローティングコンテナにサイズを適用（リアルタイム変更対応）
  function applyMiniPlayerSize() {
    if (!floatingContainer) return;

    const size = MINI_PLAYER_SIZES[miniPlayerSize] || MINI_PLAYER_SIZES.medium;
    if (!size) return;
    floatingContainer.style.setProperty('--yt-ext-fp-w', `${size.w}px`);
    floatingContainer.style.setProperty('--yt-ext-fp-h', `${size.h}px`);
  }

  // ミニプレイヤー位置をビューポート内に収める
  function clampMiniPlayerPosition(left, top) {
    const size = MINI_PLAYER_SIZES[miniPlayerSize] || MINI_PLAYER_SIZES.medium;
    const margin = 8;
    const maxLeft = Math.max(margin, window.innerWidth - size.w - margin);
    const maxTop = Math.max(margin, window.innerHeight - size.h - margin);
    return {
      left: Math.round(Math.max(margin, Math.min(maxLeft, left))),
      top: Math.round(Math.max(margin, Math.min(maxTop, top)))
    };
  }

  // 保存位置またはデフォルト位置を適用
  function applyMiniPlayerPosition() {
    if (!floatingContainer) return;
    if (isValidPosition(miniPlayerPosition)) {
      const clamped = clampMiniPlayerPosition(miniPlayerPosition.left, miniPlayerPosition.top);
      floatingContainer.style.left = `${clamped.left}px`;
      floatingContainer.style.top = `${clamped.top}px`;
      floatingContainer.style.right = 'auto';
      floatingContainer.style.bottom = 'auto';
    } else {
      floatingContainer.style.left = '';
      floatingContainer.style.top = '';
      floatingContainer.style.right = '24px';
      floatingContainer.style.bottom = '24px';
    }
  }

  // 監視を完全に停止
  function teardownMiniPlayer() {
    unbindVideoPlayWatcher();
    if (intersectionObserver) {
      intersectionObserver.disconnect();
      intersectionObserver = null;
    }
    if (playerPollTimer) {
      clearInterval(playerPollTimer);
      playerPollTimer = null;
    }
    // センチネルは残しても問題ないが、次のセットアップで再利用される
    if (sentinelElement) {
      sentinelElement.remove();
      sentinelElement = null;
    }
  }

  initMiniPlayer();
})();

