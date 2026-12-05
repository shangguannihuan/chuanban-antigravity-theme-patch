/**
 * user/custom.js — 用户/对方 Agent 专属前端扩展钩子
 * 在 core/runtime.js 执行完毕后于独立 try/catch 沙箱中调用。
 * 可直接使用入参 `ctx`（或别名 `boot`）：
 *   ctx.version          - 当前补丁版本与哈希
 *   ctx.preset           - 当前激活的色彩预设 ('high-contrast' | 'claude-desktop-purewhite' | 'vintage-deep')
 *   ctx.config           - 当前合并后的 user/config.json 对象
 *   ctx.modules          - 模块启用状态 (含 i18n, metrics, composerWaxSeal, deadlockHealer, zoomShortcuts, customCss, customJs)
 *   ctx.themeVars        - 当前注入的自定义 CSS 变量表
 *   ctx.dict             - 原型安全的当前汉化词典对象
 *   ctx.metrics          - 最近一次会话实时指标数据 (TPS / TTFT / Ctx / Out)
 *   ctx.syncPreset()     - 手动触发预设状态同步
 *   ctx.ensureMetricsPill(true) - 手动刷新实时指标胶囊布局
 *   ctx.onCleanup(fn)    - 注册热重载/卸载时的清理钩子（避免定时器或 MutationObserver 泄漏）
 *
 * 若此脚本报错，可通过 `node install.mjs verify --safe-mode` 一键绕过排障。
 */

/* 隐藏「隐藏飘雪 × / Hide snow」按钮（兼容 A 原版配色与全部皮肤，不影响飘雪特效本身） */
(() => {
  const STYLE_ID = 'ag-user-hide-snow-btn-style';
  let styleEl = document.getElementById(STYLE_ID);
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = STYLE_ID;
    (document.head || document.documentElement).appendChild(styleEl);
  }
  styleEl.textContent = `
[data-testid^="holiday-"] button,
button[data-testid*="holiday"][data-testid*="hide"],
button[data-testid*="snow"][data-testid*="hide"],
button[aria-label*="Hide snow" i],
button[aria-label*="隐藏飘雪"],
[data-ag-hide-snow-btn="1"] {
  display: none !important;
}
`;

  const EXACT_RE = /^(?:隐藏飘雪|hide\s*snow)(?:\s*[×x✕])?$/i;
  const hideSnowButtons = (root) => {
    const base = root && root.nodeType === 1 ? root : document.body;
    if (!base) return;
    const walker = document.createTreeWalker(base, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      const val = (node.nodeValue || '').trim();
      if (!val || !EXACT_RE.test(val)) continue;
      let target = node.parentElement;
      if (!target) continue;
      // 向上最多查找 4 层，定位到完整的「隐藏飘雪 ×」胶囊按钮容器，避免只藏文字留下白底圆框
      let el = target;
      for (let i = 0; i < 4 && el && el !== document.body; i++) {
        const txt = (el.textContent || '').trim();
        if (!EXACT_RE.test(txt)) break;
        const rect = el.getBoundingClientRect();
        if (rect.width > 260 || rect.height > 70) break;
        target = el;
        if (el.tagName === 'BUTTON' || el.getAttribute('role') === 'button') break;
        el = el.parentElement;
      }
      if (target && target !== document.body && target.getAttribute('data-ag-hide-snow-btn') !== '1') {
        target.setAttribute('data-ag-hide-snow-btn', '1');
      }
    }
  };
  hideSnowButtons(document.body);
  const t1 = setTimeout(() => hideSnowButtons(document.body), 600);
  const mo = new MutationObserver((muts) => {
    for (const m of muts) {
      if (m.type === 'characterData' && m.target && m.target.parentElement) {
        hideSnowButtons(m.target.parentElement);
      } else {
        for (const n of m.addedNodes) {
          if (n && n.nodeType === 1) hideSnowButtons(n);
        }
      }
    }
  });
  if (document.body) {
    mo.observe(document.body, { childList: true, subtree: true, characterData: true });
  }
  if (ctx && typeof ctx.onCleanup === 'function') {
    ctx.onCleanup(() => {
      clearTimeout(t1);
      mo.disconnect();
      const s = document.getElementById(STYLE_ID);
      if (s) s.remove();
      document.querySelectorAll('[data-ag-hide-snow-btn="1"]').forEach((el) => {
        el.removeAttribute('data-ag-hide-snow-btn');
      });
    });
  }
})();

/* 隐藏配额详情大浮窗，并将手动刷新按钮 ↻ 整合到左侧栏紧凑配额条右侧 */
(() => {
  const STYLE_ID = 'ag-user-quota-inline-refresh-style';
  const REFRESH_BTN_CLASS = 'ag-user-quota-refresh-btn';
  const SVG_NS = 'http://www.w3.org/2000/svg';

  let styleEl = document.getElementById(STYLE_ID);
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = STYLE_ID;
    (document.head || document.documentElement).appendChild(styleEl);
  }
  styleEl.textContent = `
#ag-quota-tooltip,
html body #ag-quota-tooltip,
html body #ag-quota-tooltip[data-open="1"],
html body #ag-quota-tooltip[data-open="1"][data-visible="1"] {
  display: none !important;
  opacity: 0 !important;
  visibility: hidden !important;
  pointer-events: none !important;
}
/* 修复无权限选择器时，输入框底栏右侧 tok/s、麦克风与发送按钮塌到左侧的问题 */
html[data-ag-metrics-active="1"] :is(#antigravity\.agentSidePanelInputBox, [id="antigravity.agentSidePanelInputBox"])[data-ag-pill-visible="1"] div[data-ag-row-mode] > div:last-child > :is(#ag-live-metrics-pill, .ag-live-metrics-pill, [data-ag-metrics-pill]) {
  margin-left: auto !important;
}
#ag-sidebar-quota-wrap:not([data-compact="1"]) #ag-sidebar-quota-btn {
  display: flex !important;
  align-items: center !important;
}
#ag-sidebar-quota-wrap:not([data-compact="1"]) #ag-sidebar-quota-btn .${REFRESH_BTN_CLASS} {
  margin-left: auto;
  flex: 0 0 auto;
  width: 22px;
  height: 22px;
  padding: 0;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: inherit;
  opacity: 0.65;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: opacity 120ms ease, background-color 120ms ease;
}
#ag-sidebar-quota-wrap:not([data-compact="1"]) #ag-sidebar-quota-btn .${REFRESH_BTN_CLASS}:hover {
  opacity: 1;
  background-color: color-mix(in srgb, currentColor 10%, transparent);
}
#ag-sidebar-quota-wrap:not([data-compact="1"]) #ag-sidebar-quota-btn .${REFRESH_BTN_CLASS}:active {
  transform: scale(0.92);
}
#ag-sidebar-quota-wrap:not([data-compact="1"]) #ag-sidebar-quota-btn .${REFRESH_BTN_CLASS}.ag-qb-spinning svg {
  animation: ag-user-qb-spin 0.85s linear infinite;
}
@keyframes ag-user-qb-spin {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}
`;

  function buildRefreshSvg() {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('width', '13');
    svg.setAttribute('height', '13');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute(
      'd',
      'M13.5 8a5.5 5.5 0 1 1-1.35-3.6M13.5 2.5v2.75h-2.75'
    );
    path.setAttribute('stroke', 'currentColor');
    path.setAttribute('stroke-width', '1.5');
    path.setAttribute('stroke-linecap', 'round');
    path.setAttribute('stroke-linejoin', 'round');
    svg.appendChild(path);
    return svg;
  }

  let wrapObserver = null;
  let observedBtn = null;

  function ensureInlineRefreshBtn() {
    const wrap = document.getElementById('ag-sidebar-quota-wrap');
    const btn = document.getElementById('ag-sidebar-quota-btn');
    if (!wrap || !btn) return;

    if (observedBtn !== btn) {
      if (wrapObserver) wrapObserver.disconnect();
      observedBtn = btn;
      wrapObserver = new MutationObserver(() => {
        ensureInlineRefreshBtn();
      });
      wrapObserver.observe(btn, { childList: true, attributes: true, attributeFilter: ['class', 'data-compact'] });
    }

    if (wrap.getAttribute('data-compact') === '1') {
      const existing = btn.querySelector(`.${REFRESH_BTN_CLASS}`);
      if (existing) existing.remove();
      return;
    }

    const ringBtn = btn.querySelector('.ag-qb-compact-ring-btn');
    const isSpinning = Boolean(ringBtn && ringBtn.classList.contains('ag-qb-spinning'));

    let refreshBtn = btn.querySelector(`.${REFRESH_BTN_CLASS}`);
    if (!refreshBtn) {
      refreshBtn = document.createElement('button');
      refreshBtn.type = 'button';
      refreshBtn.className = REFRESH_BTN_CLASS;
      refreshBtn.setAttribute('aria-label', '刷新配额');
      refreshBtn.title = '手动刷新配额';
      refreshBtn.setAttribute('data-ag-plugin-ui', '1');
      refreshBtn.appendChild(buildRefreshSvg());
      refreshBtn.addEventListener('pointerdown', (ev) => {
        ev.stopPropagation();
      });
      refreshBtn.addEventListener('click', (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        const r = btn.querySelector('.ag-qb-compact-ring-btn');
        if (r) {
          r.click();
        } else {
          btn.click();
        }
      });
      btn.appendChild(refreshBtn);
    }
    refreshBtn.classList.toggle('ag-qb-spinning', isSpinning);
  }

  ensureInlineRefreshBtn();
  const pollTimer = setInterval(ensureInlineRefreshBtn, 1500);

  if (ctx && typeof ctx.onCleanup === 'function') {
    ctx.onCleanup(() => {
      clearInterval(pollTimer);
      if (wrapObserver) wrapObserver.disconnect();
      const s = document.getElementById(STYLE_ID);
      if (s) s.remove();
      document.querySelectorAll(`.${REFRESH_BTN_CLASS}`).forEach((el) => el.remove());
    });
  }
})();

/* 取消右下角 tok/s 胶囊点击弹出官方配额窗（图二），改为点击也固定显示/切换船板遥测详情卡（图三） */
(() => {
  const PILL_SEL = '#ag-live-metrics-pill, .ag-live-metrics-pill, [data-ag-metrics-pill]';
  const onPillClickCapture = (ev) => {
    const t = ev && ev.target;
    if (!t || !t.closest) return;
    const pill = t.closest(PILL_SEL);
    if (!pill) return;
    ev.preventDefault();
    ev.stopPropagation();
    ev.stopImmediatePropagation();

    const tt = document.getElementById('ag-live-metrics-tooltip');
    const ttVisible = Boolean(tt && tt.getAttribute('data-visible') === '1');
    if (ttVisible && window.__ag_tooltip_pinned_pill === pill) {
      window.__ag_tooltip_pinned_pill = null;
      tt.setAttribute('data-visible', '0');
      return;
    }
    window.__ag_tooltip_pinned_pill = pill;
    if (!ttVisible) {
      pill.dispatchEvent(new MouseEvent('mouseenter', { bubbles: false, cancelable: true }));
    }
  };
  document.addEventListener('click', onPillClickCapture, true);
  if (ctx && typeof ctx.onCleanup === 'function') {
    ctx.onCleanup(() => {
      document.removeEventListener('click', onPillClickCapture, true);
    });
  }
})();

/* 自定义全界面背景图片：在「外观界面 → 主题模式」胶囊末尾新增图片图标，支持上传/拖拽/调节与 IndexedDB 持久化 */
(() => {
  const STYLE_ID = 'ag-user-wallpaper-style';
  const LAYER_ID = 'ag-user-wallpaper-layer';
  const BTN_ATTR = 'data-ag-user-wp-btn';
  const PANEL_ATTR = 'data-ag-user-wp-panel';
  const HTML_ACTIVE_ATTR = 'data-ag-user-wp';
  const HTML_CARDS_ATTR = 'data-ag-user-wp-cards';
  const PREFS_KEY = 'ag_user_wallpaper_prefs_v1';
  const DB_NAME = 'ag_user_wallpaper_db';
  const DB_STORE = 'images';
  const DB_KEY = 'active';
  const SVG_NS = 'http://www.w3.org/2000/svg';

  const DEFAULT_PREFS = {
    enabled: false,
    frostedCards: true,
    overlayOpacity: 20,
    blurPx: 0,
    surfaceAlpha: 18,
    fileName: ''
  };

  function loadPrefs() {
    try {
      const raw = localStorage.getItem(PREFS_KEY);
      if (!raw) return { ...DEFAULT_PREFS };
      const parsed = JSON.parse(raw);
      return {
        enabled: Boolean(parsed.enabled),
        frostedCards: parsed.frostedCards !== false,
        overlayOpacity: Number.isFinite(Number(parsed.overlayOpacity)) ? Math.min(92, Math.max(0, Number(parsed.overlayOpacity))) : DEFAULT_PREFS.overlayOpacity,
        blurPx: Number.isFinite(Number(parsed.blurPx)) ? Math.min(24, Math.max(0, Number(parsed.blurPx))) : DEFAULT_PREFS.blurPx,
        surfaceAlpha: Number.isFinite(Number(parsed.surfaceAlpha)) ? Math.min(88, Math.max(0, Number(parsed.surfaceAlpha))) : DEFAULT_PREFS.surfaceAlpha,
        fileName: typeof parsed.fileName === 'string' ? parsed.fileName : ''
      };
    } catch {
      return { ...DEFAULT_PREFS };
    }
  }

  let prefs = loadPrefs();
  let currentDataUri = '';
  let hasStoredImage = false;
  let panelExpanded = false;
  let disposed = false;

  function savePrefs() {
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
    } catch {}
  }

  function blobToDataUri(blob) {
    return new Promise((resolve, reject) => {
      try {
        const reader = new FileReader();
        reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
        reader.onerror = () => reject(reader.error || new Error('FileReader error'));
        reader.readAsDataURL(blob);
      } catch (err) {
        reject(err);
      }
    });
  }

  function openDb() {
    return new Promise((resolve, reject) => {
      try {
        const req = indexedDB.open(DB_NAME, 1);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(DB_STORE)) {
            db.createObjectStore(DB_STORE);
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      } catch (err) {
        reject(err);
      }
    });
  }

  async function idbGetImage() {
    try {
      const db = await openDb();
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(DB_STORE, 'readonly');
        const req = tx.objectStore(DB_STORE).get(DB_KEY);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => reject(req.error);
      });
    } catch {
      return null;
    }
  }

  async function idbSetImage(dataUri) {
    const db = await openDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(DB_STORE, 'readwrite');
      const req = tx.objectStore(DB_STORE).put(dataUri, DB_KEY);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  }

  async function idbDeleteImage() {
    try {
      const db = await openDb();
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(DB_STORE, 'readwrite');
        const req = tx.objectStore(DB_STORE).delete(DB_KEY);
        req.onsuccess = () => resolve();
        req.onerror = () => reject(req.error);
      });
    } catch {}
  }

  let styleEl = document.getElementById(STYLE_ID);
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = STYLE_ID;
    (document.head || document.documentElement).appendChild(styleEl);
  }
  styleEl.textContent = `
#${LAYER_ID} {
  position: fixed !important;
  inset: 0 !important;
  z-index: -1 !important;
  pointer-events: none !important;
  overflow: hidden !important;
  user-select: none !important;
  display: none;
}
html[${HTML_ACTIVE_ATTR}="1"] #${LAYER_ID} {
  display: block !important;
}
body[data-has-browser-hole="true"] #${LAYER_ID},
body[data-has-drawer-browser-hole="true"] #${LAYER_ID},
body[data-has-three-layer-browser-hole="true"] #${LAYER_ID} {
  display: none !important;
}
#${LAYER_ID} .ag-user-wp-img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: center;
  filter: blur(var(--ag-user-wp-blur, 0px));
  transform: scale(var(--ag-user-wp-scale, 1));
  transition: filter 120ms ease;
}
#${LAYER_ID} .ag-user-wp-veil {
  position: absolute;
  inset: 0;
  background-color: var(--background, #ffffff);
  opacity: var(--ag-user-wp-veil, 0.22);
  transition: opacity 120ms ease;
}
html[${HTML_ACTIVE_ATTR}="1"],
html[${HTML_ACTIVE_ATTR}="1"] body:not([data-has-browser-hole="true"]):not([data-has-drawer-browser-hole="true"]):not([data-has-three-layer-browser-hole="true"]),
html[${HTML_ACTIVE_ATTR}="1"] body[data-agy-font]:not([data-has-browser-hole="true"]):not([data-has-drawer-browser-hole="true"]):not([data-has-three-layer-browser-hole="true"]) {
  background: transparent !important;
  background-color: transparent !important;
}
html[${HTML_ACTIVE_ATTR}="1"] body:not([data-has-browser-hole="true"]):not([data-has-drawer-browser-hole="true"]):not([data-has-three-layer-browser-hole="true"]) [data-ag-wp-clear="1"] {
  background-color: transparent !important;
  background-image: none !important;
}
html[${HTML_ACTIVE_ATTR}="1"] [data-ag-wp-no-grad="1"],
html[${HTML_ACTIVE_ATTR}="1"] [data-ag-wp-no-grad="1"]::before,
html[${HTML_ACTIVE_ATTR}="1"] [data-ag-wp-no-grad="1"]::after,
html[${HTML_ACTIVE_ATTR}="1"] :is([class*="bg-gradient-to-l"], [class*="bg-linear-to-l"], [class*="bg-gradient-to-r"], [class*="bg-linear-to-r"]):not(button):not([role="progressbar"]):not([data-markdown-root] *),
html[${HTML_ACTIVE_ATTR}="1"] :is([data-side-panel-strip], [data-ag-wp-topbar="1"], header) :is([class*="bg-gradient-to-"], [class*="bg-linear-to-"], [class*="from-background"], [class*="from-sidebar"], [class*="from-card"]) {
  background: transparent !important;
  background-color: transparent !important;
  background-image: none !important;
  box-shadow: none !important;
}
html[${HTML_ACTIVE_ATTR}="1"] body:not([data-has-browser-hole="true"]):not([data-has-drawer-browser-hole="true"]):not([data-has-three-layer-browser-hole="true"]) [data-ag-wp-sidebar="1"],
html[${HTML_ACTIVE_ATTR}="1"] body:not([data-has-browser-hole="true"]):not([data-has-drawer-browser-hole="true"]):not([data-has-three-layer-browser-hole="true"]) :is(.bg-sidebar, [class*="bg-sidebar"], aside, [data-testid="conversation-list-sidebar"]):not(.surface-opaque):not(.browser-hole-ancestor) {
  position: relative;
  z-index: 2;
  background-color: color-mix(in srgb, var(--sidebar, var(--background, #f6f6f7)) var(--ag-user-wp-sidebar, 28%), transparent) !important;
  backdrop-filter: blur(14px) saturate(1.22);
  -webkit-backdrop-filter: blur(14px) saturate(1.22);
  border-right: 1px solid rgba(255, 255, 255, 0.30);
  text-shadow: 0 0 10px rgba(255, 255, 255, 0.65);
}
html[${HTML_ACTIVE_ATTR}="1"][data-ag-theme-mode="dark"] [data-ag-wp-sidebar="1"],
html[${HTML_ACTIVE_ATTR}="1"] body.dark [data-ag-wp-sidebar="1"] {
  border-right-color: rgba(255, 255, 255, 0.10);
  text-shadow: 0 1px 6px rgba(0, 0, 0, 0.65);
}
/* 清除左侧栏内部所有非选中/非悬停元素的底色、阴影、边框与毛玻璃（彻底消除未选中导航项多余白框及 Ctrl+1~9 白块） */
html[${HTML_ACTIVE_ATTR}="1"] body:not([data-has-browser-hole="true"]):not([data-has-drawer-browser-hole="true"]):not([data-has-three-layer-browser-hole="true"]) [data-ag-wp-sidebar="1"] *:not([data-selected="true"]):not([aria-selected="true"]):not([aria-current="page"]):not(:hover):not(#ag-sidebar-quota-btn):not(.ag-user-quota-refresh-btn):not(kbd):not(svg):not(svg *):not(img):not(hr):not([data-ag-wp-keep-bg="1"]),
html[${HTML_ACTIVE_ATTR}="1"] body:not([data-has-browser-hole="true"]):not([data-has-drawer-browser-hole="true"]):not([data-has-three-layer-browser-hole="true"]) [data-ag-wp-sidebar="1"] :is(div, span, nav, section, ul, li, header):not([data-selected="true"]):not([aria-selected="true"]):not([aria-current="page"]):not(#ag-sidebar-quota-btn):not(.ag-user-quota-refresh-btn):not([data-ag-wp-keep-bg="1"]),
html[${HTML_ACTIVE_ATTR}="1"] body:not([data-has-browser-hole="true"]):not([data-has-drawer-browser-hole="true"]):not([data-has-three-layer-browser-hole="true"]) [data-ag-wp-sidebar="1"] *::before,
html[${HTML_ACTIVE_ATTR}="1"] body:not([data-has-browser-hole="true"]):not([data-has-drawer-browser-hole="true"]):not([data-has-three-layer-browser-hole="true"]) [data-ag-wp-sidebar="1"] *::after {
  background: transparent !important;
  background-color: transparent !important;
  background-image: none !important;
  box-shadow: none !important;
  backdrop-filter: none !important;
  -webkit-backdrop-filter: none !important;
  border-color: transparent !important;
}
/* 悬停态改用轻柔通透的玻璃微光高光，杜绝生硬灰块 */
html[${HTML_ACTIVE_ATTR}="1"] body:not([data-has-browser-hole="true"]):not([data-has-drawer-browser-hole="true"]):not([data-has-three-layer-browser-hole="true"]) [data-ag-wp-sidebar="1"] :is(button, a, [role="button"], .agy-sidebar-row, [data-testid="conversation-row-sidebar"], button[data-testid="project-header"]):hover:not(#ag-sidebar-quota-btn):not(.ag-user-quota-refresh-btn) {
  background: color-mix(in srgb, var(--card, var(--background, #ffffff)) 30%, transparent) !important;
  background-color: color-mix(in srgb, var(--card, var(--background, #ffffff)) 30%, transparent) !important;
  background-image: none !important;
  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.30) !important;
  transition: background-color 140ms ease, box-shadow 140ms ease;
}
html[${HTML_ACTIVE_ATTR}="1"][data-ag-theme-mode="dark"] [data-ag-wp-sidebar="1"] :is(button, a, [role="button"], .agy-sidebar-row, [data-testid="conversation-row-sidebar"], button[data-testid="project-header"]):hover:not(#ag-sidebar-quota-btn):not(.ag-user-quota-refresh-btn),
html[${HTML_ACTIVE_ATTR}="1"] body.dark [data-ag-wp-sidebar="1"] :is(button, a, [role="button"], .agy-sidebar-row, [data-testid="conversation-row-sidebar"], button[data-testid="project-header"]):hover:not(#ag-sidebar-quota-btn):not(.ag-user-quota-refresh-btn) {
  background: rgba(255, 255, 255, 0.09) !important;
  background-color: rgba(255, 255, 255, 0.09) !important;
  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.10) !important;
}
html[${HTML_ACTIVE_ATTR}="1"] body:not([data-has-browser-hole="true"]):not([data-has-drawer-browser-hole="true"]):not([data-has-three-layer-browser-hole="true"]) [data-ag-wp-sidebar="1"] :is([data-selected="true"], [aria-selected="true"], [aria-current="page"]) {
  background: color-mix(in srgb, var(--card, var(--background, #ffffff)) 40%, transparent) !important;
  background-color: color-mix(in srgb, var(--card, var(--background, #ffffff)) 40%, transparent) !important;
  background-image: none !important;
  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.38) !important;
}
html[${HTML_ACTIVE_ATTR}="1"] [data-ag-wp-sidebar="1"] [data-ag-wp-nav-row="1"] {
  display: flex !important;
  align-items: center !important;
}
html[${HTML_ACTIVE_ATTR}="1"] [data-ag-wp-sidebar="1"] [data-ag-wp-nav-kebab="1"] {
  align-self: center !important;
  margin-top: 0 !important;
  margin-bottom: 0 !important;
  display: inline-flex !important;
  align-items: center !important;
  justify-content: center !important;
}
html[${HTML_ACTIVE_ATTR}="1"] [data-ag-wp-sidebar="1"] [data-ag-wp-nav-kebab-abs="1"] {
  top: 50% !important;
  bottom: auto !important;
  transform: translateY(-50%) !important;
}
html[${HTML_ACTIVE_ATTR}="1"] [data-ag-wp-sidebar="1"] #ag-sidebar-quota-btn {
  background-color: color-mix(in srgb, var(--card, var(--background, #ffffff)) 24%, transparent) !important;
  border: 1px solid rgba(255, 255, 255, 0.28) !important;
  box-shadow: none !important;
}
html[${HTML_ACTIVE_ATTR}="1"] [data-ag-wp-sidebar="1"] #ag-sidebar-quota-btn:hover {
  background-color: color-mix(in srgb, var(--card, var(--background, #ffffff)) 38%, transparent) !important;
}
html[${HTML_ACTIVE_ATTR}="1"] [data-ag-wp-sidebar="1"] kbd {
  background: color-mix(in srgb, var(--card, var(--background, #ffffff)) 32%, transparent) !important;
  background-color: color-mix(in srgb, var(--card, var(--background, #ffffff)) 32%, transparent) !important;
  border: 1px solid rgba(255, 255, 255, 0.34) !important;
  box-shadow: none !important;
}
/* 最顶部系统菜单栏 + 聊天顶栏：明确层叠顺序（菜单栏 z-index: 100 > 工具栏图标 z-50 > 侧栏 2 > 面包屑栏 1），避免下拉菜单被盖住 */
html[${HTML_ACTIVE_ATTR}="1"] body:not([data-has-browser-hole="true"]):not([data-has-drawer-browser-hole="true"]):not([data-has-three-layer-browser-hole="true"]) :is(.agy-titlebar, [data-ag-wp-menubar="1"]) {
  position: relative;
  z-index: 100 !important;
  background: color-mix(in srgb, var(--background, #ffffff) 32%, transparent) !important;
  background-color: color-mix(in srgb, var(--background, #ffffff) 32%, transparent) !important;
  backdrop-filter: blur(16px) saturate(1.22);
  -webkit-backdrop-filter: blur(16px) saturate(1.22);
  border-bottom: 0 !important;
  box-shadow: none !important;
  text-shadow: 0 0 8px rgba(255, 255, 255, 0.65);
}
html[${HTML_ACTIVE_ATTR}="1"] body:not([data-has-browser-hole="true"]):not([data-has-drawer-browser-hole="true"]):not([data-has-three-layer-browser-hole="true"]) :is(.agy-titlebar, [data-ag-wp-menubar="1"]) > div:not([data-testid="custom-window-controls"]):not([role="menu"]):not([role="listbox"]),
html[${HTML_ACTIVE_ATTR}="1"] body:not([data-has-browser-hole="true"]):not([data-has-drawer-browser-hole="true"]):not([data-has-three-layer-browser-hole="true"]) :is(.agy-titlebar, [data-ag-wp-menubar="1"]) nav:not([role="menu"]),
html[${HTML_ACTIVE_ATTR}="1"] body:not([data-has-browser-hole="true"]):not([data-has-drawer-browser-hole="true"]):not([data-has-three-layer-browser-hole="true"]) :is(.agy-titlebar, [data-ag-wp-menubar="1"]) [data-ag-wp-menubar-child="1"]:not([role="menu"]) {
  background: transparent !important;
  background-color: transparent !important;
  border-bottom: 0 !important;
}
html[${HTML_ACTIVE_ATTR}="1"] body:not([data-has-browser-hole="true"]):not([data-has-drawer-browser-hole="true"]):not([data-has-three-layer-browser-hole="true"]) [data-ag-wp-topbar="1"] {
  position: relative;
  z-index: 1;
  background: linear-gradient(to bottom, color-mix(in srgb, var(--background, #ffffff) 34%, transparent) 0%, color-mix(in srgb, var(--background, #ffffff) 12%, transparent) 78%, transparent 100%) !important;
  backdrop-filter: blur(10px) saturate(1.15);
  -webkit-backdrop-filter: blur(10px) saturate(1.15);
  border-bottom: 0 !important;
  box-shadow: none !important;
  text-shadow: 0 0 10px rgba(255, 255, 255, 0.72);
}
/* 清除顶栏及右上角副栏按钮（全屏/切换侧栏等）后面的实心白底块与左渐隐白边 */
html[${HTML_ACTIVE_ATTR}="1"] body:not([data-has-browser-hole="true"]):not([data-has-drawer-browser-hole="true"]):not([data-has-three-layer-browser-hole="true"]) [data-ag-wp-topbar="1"] :is(div, span, nav),
html[${HTML_ACTIVE_ATTR}="1"] body:not([data-has-browser-hole="true"]):not([data-has-drawer-browser-hole="true"]):not([data-has-three-layer-browser-hole="true"]) [data-ag-wp-topbar="1"] :is(div, span, nav)::before,
html[${HTML_ACTIVE_ATTR}="1"] body:not([data-has-browser-hole="true"]):not([data-has-drawer-browser-hole="true"]):not([data-has-three-layer-browser-hole="true"]) [data-ag-wp-topbar="1"] :is(div, span, nav)::after,
html[${HTML_ACTIVE_ATTR}="1"] body:not([data-has-browser-hole="true"]):not([data-has-drawer-browser-hole="true"]):not([data-has-three-layer-browser-hole="true"]) [data-ag-wp-topbar-child="1"],
html[${HTML_ACTIVE_ATTR}="1"] body:not([data-has-browser-hole="true"]):not([data-has-drawer-browser-hole="true"]):not([data-has-three-layer-browser-hole="true"]) [data-ag-wp-topbar-child="1"]::before,
html[${HTML_ACTIVE_ATTR}="1"] body:not([data-has-browser-hole="true"]):not([data-has-drawer-browser-hole="true"]):not([data-has-three-layer-browser-hole="true"]) [data-ag-wp-topbar-child="1"]::after {
  background: transparent !important;
  background-color: transparent !important;
  background-image: none !important;
  box-shadow: none !important;
}
html[${HTML_ACTIVE_ATTR}="1"] body:not([data-has-browser-hole="true"]):not([data-has-drawer-browser-hole="true"]):not([data-has-three-layer-browser-hole="true"]) :is([data-ag-wp-topbar="1"], [data-ag-wp-topbar-child="1"]) button:not(:hover):not([aria-pressed="true"]):not([data-active="true"]) {
  background: transparent !important;
  background-color: transparent !important;
  box-shadow: none !important;
}
html[${HTML_ACTIVE_ATTR}="1"] body:not([data-has-browser-hole="true"]):not([data-has-drawer-browser-hole="true"]):not([data-has-three-layer-browser-hole="true"]) :is([data-ag-wp-topbar="1"], [data-ag-wp-topbar-child="1"]) button:hover {
  background: color-mix(in srgb, var(--card, var(--background, #ffffff)) 34%, transparent) !important;
  background-color: color-mix(in srgb, var(--card, var(--background, #ffffff)) 34%, transparent) !important;
}
html[${HTML_ACTIVE_ATTR}="1"][data-ag-theme-mode="dark"] :is(.agy-titlebar, [data-ag-wp-menubar="1"], [data-ag-wp-topbar="1"]),
html[${HTML_ACTIVE_ATTR}="1"] body.dark :is(.agy-titlebar, [data-ag-wp-menubar="1"], [data-ag-wp-topbar="1"]) {
  text-shadow: 0 1px 6px rgba(0, 0, 0, 0.7);
}
/* 去除主画布外圈圆角嵌框线，让壁纸无缝铺展到界面边界 */
html[${HTML_ACTIVE_ATTR}="1"] .agy-sheet[data-sheet-inset] [data-main-content-body]::after,
html[${HTML_ACTIVE_ATTR}="1"] .agy-inset-shell [data-side-panel-body]::after {
  box-shadow: none !important;
  border: 0 !important;
}
html[${HTML_ACTIVE_ATTR}="1"] body:not([data-has-browser-hole="true"]):not([data-has-drawer-browser-hole="true"]):not([data-has-three-layer-browser-hole="true"]) :is(.bg-background, [class*="bg-background"], .agy-inset-shell, main, .agy-home):not([role="dialog"]):not([role="menu"]):not([role="listbox"]):not(.surface-opaque):not(.browser-hole-ancestor):not([data-ag-wp-topbar="1"]):not([data-ag-wp-menubar="1"]) {
  background-color: color-mix(in srgb, var(--background, #ffffff) var(--ag-user-wp-surface, 8%), transparent) !important;
  box-shadow: none !important;
  border-color: transparent !important;
}
html[${HTML_ACTIVE_ATTR}="1"] .surface-composer-card {
  background-color: color-mix(in srgb, var(--card, var(--background, #ffffff)) 66%, transparent) !important;
  backdrop-filter: blur(18px) saturate(1.25);
  -webkit-backdrop-filter: blur(18px) saturate(1.25);
  border-color: rgba(255, 255, 255, 0.42) !important;
  box-shadow: 0 6px 24px rgba(0, 0, 0, 0.06), inset 0 1px 0 rgba(255, 255, 255, 0.55) !important;
}
/* 风格 A：轻盈通透的磨砂玻璃层级（正文 62% · 辅助胶囊/变更条 42% 低调融入） */
html[${HTML_ACTIVE_ATTR}="1"][${HTML_CARDS_ATTR}="1"] [data-markdown-root] {
  background-color: color-mix(in srgb, var(--card, var(--background, #ffffff)) 62%, transparent) !important;
  backdrop-filter: blur(16px) saturate(1.25);
  -webkit-backdrop-filter: blur(16px) saturate(1.25);
  border-radius: 16px;
  padding: 14px 18px;
  border: 1px solid rgba(255, 255, 255, 0.36);
  box-shadow: 0 4px 20px rgba(0, 0, 0, 0.05), inset 0 1px 0 rgba(255, 255, 255, 0.50);
}
html[${HTML_ACTIVE_ATTR}="1"][${HTML_CARDS_ATTR}="1"][data-ag-theme-mode="dark"] [data-markdown-root],
html[${HTML_ACTIVE_ATTR}="1"][${HTML_CARDS_ATTR}="1"] body.dark [data-markdown-root],
html[${HTML_ACTIVE_ATTR}="1"][data-ag-theme-mode="dark"] .surface-composer-card,
html[${HTML_ACTIVE_ATTR}="1"] body.dark .surface-composer-card {
  border-color: rgba(255, 255, 255, 0.12) !important;
  box-shadow: 0 6px 24px rgba(0, 0, 0, 0.28), inset 0 1px 0 rgba(255, 255, 255, 0.08) !important;
}
html[${HTML_ACTIVE_ATTR}="1"][${HTML_CARDS_ATTR}="1"] [data-markdown-root] pre {
  background-color: color-mix(in srgb, var(--muted, var(--background, #f4f4f5)) 78%, transparent) !important;
  border-radius: 10px;
}
html[${HTML_ACTIVE_ATTR}="1"][${HTML_CARDS_ATTR}="1"] [data-ag-wp-pill="1"] {
  background-color: color-mix(in srgb, var(--card, var(--background, #ffffff)) 40%, transparent) !important;
  backdrop-filter: blur(12px) saturate(1.2);
  -webkit-backdrop-filter: blur(12px) saturate(1.2);
  border-radius: 999px !important;
  padding: 2px 9px !important;
  width: fit-content;
  border: 1px solid rgba(255, 255, 255, 0.30);
  box-shadow: none !important;
  transition: background-color 140ms ease;
}
html[${HTML_ACTIVE_ATTR}="1"][${HTML_CARDS_ATTR}="1"] [data-ag-wp-pill="1"]:hover {
  background-color: color-mix(in srgb, var(--card, var(--background, #ffffff)) 62%, transparent) !important;
}
html[${HTML_ACTIVE_ATTR}="1"][${HTML_CARDS_ATTR}="1"] [data-ag-wp-card-sm="1"] {
  background-color: color-mix(in srgb, var(--card, var(--background, #ffffff)) 42%, transparent) !important;
  backdrop-filter: blur(12px) saturate(1.2);
  -webkit-backdrop-filter: blur(12px) saturate(1.2);
  border-radius: 10px !important;
  padding: 4px 10px !important;
  border: 1px solid rgba(255, 255, 255, 0.32);
  box-shadow: none !important;
  transition: background-color 140ms ease;
}
html[${HTML_ACTIVE_ATTR}="1"][${HTML_CARDS_ATTR}="1"] [data-ag-wp-card-sm="1"]:hover {
  background-color: color-mix(in srgb, var(--card, var(--background, #ffffff)) 60%, transparent) !important;
}
html[${HTML_ACTIVE_ATTR}="1"][${HTML_CARDS_ATTR}="1"] [data-ag-wp-card-sm="1"] button {
  background-color: transparent !important;
  border-color: transparent !important;
  box-shadow: none !important;
}
html[${HTML_ACTIVE_ATTR}="1"][${HTML_CARDS_ATTR}="1"] [data-ag-wp-card-sm="1"] button:hover {
  background-color: color-mix(in srgb, var(--foreground, #000000) 8%, transparent) !important;
}
html[${HTML_ACTIVE_ATTR}="1"][${HTML_CARDS_ATTR}="1"] .agy-user-bubble {
  background-color: color-mix(in srgb, var(--card, var(--background, #ffffff)) 66%, transparent) !important;
  backdrop-filter: blur(16px) saturate(1.22);
  -webkit-backdrop-filter: blur(16px) saturate(1.22);
  border: 1px solid rgba(255, 255, 255, 0.38);
  box-shadow: 0 3px 14px rgba(0, 0, 0, 0.05), inset 0 1px 0 rgba(255, 255, 255, 0.48);
}
html[${HTML_ACTIVE_ATTR}="1"][${HTML_CARDS_ATTR}="1"] .agy-user-bubble [data-testid="user-message-content"],
html[${HTML_ACTIVE_ATTR}="1"][${HTML_CARDS_ATTR}="1"] .agy-user-bubble [data-testid="user-message-content"] * {
  background: transparent !important;
  background-color: transparent !important;
  border: 0 !important;
  box-shadow: none !important;
  backdrop-filter: none !important;
  -webkit-backdrop-filter: none !important;
}
button[${BTN_ATTR}="1"] {
  order: 99 !important;
  position: relative;
}
button[${BTN_ATTR}="1"][data-wp-active="1"] {
  background-color: var(--background, #ffffff) !important;
  color: var(--primary, var(--foreground)) !important;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.14), 0 0 0 1px color-mix(in srgb, var(--primary, currentColor) 32%, transparent) !important;
}
div[${PANEL_ATTR}="1"] {
  padding: 12px 16px;
  border-top: 1px solid color-mix(in srgb, var(--border, rgba(128,128,128,0.22)) 80%, transparent);
  display: flex;
  flex-direction: column;
  gap: 10px;
  font-size: 12.5px;
  color: var(--foreground);
}
div[${PANEL_ATTR}="1"].ag-wp-dragover {
  outline: 1.5px dashed var(--primary, #3b82f6);
  outline-offset: -4px;
  background-color: color-mix(in srgb, var(--primary, #3b82f6) 6%, transparent);
}
div[${PANEL_ATTR}="1"] .ag-wp-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}
div[${PANEL_ATTR}="1"] .ag-wp-preview-wrap {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  flex: 1 1 auto;
}
div[${PANEL_ATTR}="1"] .ag-wp-thumb {
  width: 44px;
  height: 28px;
  border-radius: 6px;
  border: 1px solid color-mix(in srgb, var(--border, rgba(128,128,128,0.3)) 90%, transparent);
  background-color: color-mix(in srgb, var(--muted, rgba(128,128,128,0.12)) 70%, transparent);
  background-size: cover;
  background-position: center;
  flex-shrink: 0;
}
div[${PANEL_ATTR}="1"] .ag-wp-meta {
  display: flex;
  flex-direction: column;
  min-width: 0;
}
div[${PANEL_ATTR}="1"] .ag-wp-title {
  font-weight: 500;
  line-height: 1.3;
}
div[${PANEL_ATTR}="1"] .ag-wp-sub {
  font-size: 11px;
  opacity: 0.68;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 220px;
}
div[${PANEL_ATTR}="1"] .ag-wp-actions {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
}
div[${PANEL_ATTR}="1"] .ag-wp-btn {
  height: 28px;
  padding: 0 10px;
  border-radius: 7px;
  border: 1px solid color-mix(in srgb, var(--border, rgba(128,128,128,0.3)) 95%, transparent);
  background: var(--card, var(--background, transparent));
  color: var(--foreground);
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  transition: background-color 120ms ease, opacity 120ms ease;
}
div[${PANEL_ATTR}="1"] .ag-wp-btn:hover {
  background: color-mix(in srgb, var(--foreground) 8%, transparent);
}
div[${PANEL_ATTR}="1"] .ag-wp-btn.ag-wp-btn-primary {
  background: var(--primary, #2563eb);
  color: var(--primary-foreground, #ffffff);
  border-color: transparent;
}
div[${PANEL_ATTR}="1"] .ag-wp-btn.ag-wp-btn-primary:hover {
  opacity: 0.9;
}
div[${PANEL_ATTR}="1"] .ag-wp-sliders {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
}
div[${PANEL_ATTR}="1"] .ag-wp-slider-item {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
div[${PANEL_ATTR}="1"] .ag-wp-slider-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 11.5px;
  opacity: 0.82;
}
div[${PANEL_ATTR}="1"] input[type="range"] {
  width: 100%;
  accent-color: var(--primary, #2563eb);
  cursor: pointer;
  margin: 0;
}
`;

  function ensureLayer() {
    let layer = document.getElementById(LAYER_ID);
    if (!layer && document.body) {
      layer = document.createElement('div');
      layer.id = LAYER_ID;
      layer.setAttribute('aria-hidden', 'true');
      layer.setAttribute('data-plugin-theme-wallpaper', 'chat');
      const imgEl = document.createElement('img');
      imgEl.className = 'ag-user-wp-img';
      imgEl.alt = '';
      imgEl.draggable = false;
      const veilDiv = document.createElement('div');
      veilDiv.className = 'ag-user-wp-veil';
      layer.appendChild(imgEl);
      layer.appendChild(veilDiv);
      document.body.insertBefore(layer, document.body.firstChild);
    }
    return layer;
  }

  function syncWallpaperClearAncestors(active) {
    if (!document.body) return;
    if (!active) {
      for (const attr of ['data-ag-wp-clear', 'data-ag-wp-sidebar', 'data-ag-wp-side-inner', 'data-ag-wp-nav-item', 'data-ag-wp-nav-row', 'data-ag-wp-nav-kebab', 'data-ag-wp-nav-kebab-abs', 'data-ag-wp-no-grad', 'data-ag-wp-topbar', 'data-ag-wp-topbar-child', 'data-ag-wp-menubar', 'data-ag-wp-menubar-child', 'data-ag-wp-pill', 'data-ag-wp-card-sm']) {
        document.querySelectorAll(`[${attr}="1"]`).forEach((el) => el.removeAttribute(attr));
      }
      document.querySelectorAll('[data-ag-wp-kebab-dy]').forEach((el) => {
        el.style.removeProperty('transform');
        el.removeAttribute('data-ag-wp-kebab-dy');
      });
      return;
    }
    const skipEl = (el) =>
      !el ||
      el === document.body ||
      el === document.documentElement ||
      el.id === LAYER_ID ||
      el.matches?.('.surface-composer-card, [role="dialog"], [role="menu"], [role="listbox"], #ag-sidebar-quota-btn, #ag-live-metrics-tooltip, #ag-quota-tooltip, .agy-card, [data-testid="custom-window-controls"], [data-testid^="window-control-"]') ||
      Boolean(el.closest?.('[data-testid="custom-window-controls"]'));

    const markChain = (startEl, attrName) => {
      let cur = startEl;
      let depth = 0;
      while (cur && cur !== document.body && cur !== document.documentElement && depth < 16) {
        if (!skipEl(cur)) {
          if (cur.getAttribute(attrName) !== '1') {
            cur.setAttribute(attrName, '1');
          }
        }
        cur = cur.parentElement;
        depth++;
      }
    };

    const mainAnchors = document.querySelectorAll(
      '[id="antigravity.agentSidePanelInputBox"], [data-markdown-root], main, .agy-inset-shell, .agy-home'
    );
    mainAnchors.forEach((a) => {
      const start = a.id === 'antigravity.agentSidePanelInputBox' || a.hasAttribute('data-markdown-root')
        ? a.parentElement
        : a;
      if (start) markChain(start, 'data-ag-wp-clear');
    });

    // 1. 彻底清除输入框上方及聊天区底部的白色渐变横条（覆盖元素自身 + ::before / ::after + Tailwind v4 bg-linear-to-*）
    const composerBox = document.querySelector('[id="antigravity.agentSidePanelInputBox"]');
    const composerRect = composerBox ? composerBox.getBoundingClientRect() : null;
    const allStrips = document.querySelectorAll('div, section, footer, header');
    for (const el of allStrips) {
      if (skipEl(el) || el.closest('[role="dialog"], [role="menu"], [role="listbox"], .surface-composer-card, [data-markdown-root], button, pre, code')) continue;
      const r = el.getBoundingClientRect();
      // 检测最顶部全宽菜单栏（top <= 4, 高度 22~40px, 宽度 > 视口 60%）并清理内部实色子块
      if (r.top <= 4 && r.height >= 22 && r.height <= 40 && r.width >= window.innerWidth * 0.6) {
        if (!el.closest('[data-ag-wp-menubar="1"]') && !el.querySelector('[data-ag-wp-menubar="1"]')) {
          el.setAttribute('data-ag-wp-menubar', '1');
          el.removeAttribute('data-ag-wp-clear');
        } else if (el.getAttribute('data-ag-wp-menubar') !== '1') {
          el.setAttribute('data-ag-wp-menubar-child', '1');
        }
      }
      // 检测顶部面包屑栏及右上角副栏操作按钮白底块与左渐隐白边（top 18~68px, height 14~56px）
      if (r.height >= 14 && r.height <= 56 && r.top >= 18 && r.top <= 68 && r.left > 140) {
        if (r.width > 300) {
          const hasTitleText = (el.textContent || '').trim().length > 0 && el.querySelectorAll('button').length >= 1;
          if (hasTitleText && !el.closest('[data-ag-wp-topbar="1"]') && !el.querySelector('[data-ag-wp-topbar="1"]')) {
            el.setAttribute('data-ag-wp-topbar', '1');
            el.removeAttribute('data-ag-wp-clear');
          }
        }
        const cs = getComputedStyle(el);
        const hasGrad = Boolean(cs.backgroundImage && cs.backgroundImage.includes('gradient'));
        const hasBg = (cs.backgroundColor && cs.backgroundColor !== 'transparent' && cs.backgroundColor !== 'rgba(0, 0, 0, 0)') || hasGrad;
        if (
          hasBg &&
          el.getAttribute('data-ag-wp-topbar') !== '1' &&
          (hasGrad || (r.right >= window.innerWidth - 160 && r.width >= 6 && r.width <= 360))
        ) {
          el.setAttribute('data-ag-wp-topbar-child', '1');
        }
      }
      // 检测输入框上方那条白色渐变淡出横杠（宽高比大、位于输入框上方或紧贴输入框附近）
      if (r.width > 240 && r.height > 4 && r.height < 180) {
        const cs = getComputedStyle(el);
        const bgImg = cs.backgroundImage || '';
        const befBg = getComputedStyle(el, '::before').backgroundImage || '';
        const aftBg = getComputedStyle(el, '::after').backgroundImage || '';
        const hasGrad = bgImg.includes('gradient') || befBg.includes('gradient') || aftBg.includes('gradient');
        const nearComposerTop =
          composerRect &&
          r.left >= composerRect.left - 240 &&
          r.bottom >= composerRect.top - 90 &&
          r.top <= composerRect.top + 40;
        const isFadeClass =
          typeof el.className === 'string' &&
          /(?:bg-gradient-to-|bg-linear-to-|from-background|via-background|mask-)/i.test(el.className);
        if (hasGrad || (nearComposerTop && (isFadeClass || cs.pointerEvents === 'none'))) {
          el.setAttribute('data-ag-wp-no-grad', '1');
        }
      }
    }

    // 2. 给聊天区内游离在磨砂卡片外的辅助行（「已工作 / 已编辑文件」「1 个文件变更 · 审阅」「👍 👎 刚刚」）套上同款轻磨砂胶囊
    const workRe = /^(?:已工作|已思考|思考了|已编辑|已查看|已读取|已运行|已搜索|Worked for|Thought for|Edited|Viewed|Ran|Searched)/i;
    const changeRe = /^\d+\s*(?:个文件变更|files?\s+changed)/i;
    const timeRe = /(?:刚刚|分钟前|小时前|天前|Just now|\d+[smhd]\s*ago)/i;
    const chatContainer = composerBox ? (composerBox.closest('.agy-inset-shell, main') || document.body) : document.body;
    if (chatContainer) {
      chatContainer.querySelectorAll('button').forEach((btn) => {
        if (skipEl(btn) || btn.closest('[data-ag-wp-sidebar="1"], [data-markdown-root], .surface-composer-card, [data-ag-wp-topbar="1"], [role="dialog"], [role="menu"]')) return;
        const txt = (btn.textContent || '').trim();
        if (workRe.test(txt)) {
          btn.setAttribute('data-ag-wp-pill', '1');
        } else if (changeRe.test(txt) || txt === '审阅' || txt === 'Review') {
          if (btn.closest('[data-ag-wp-card-sm="1"]')) return;
          let row = btn.parentElement;
          let picked = null;
          for (let i = 0; i < 4 && row && row !== chatContainer; i++) {
            const rr = row.getBoundingClientRect();
            if (rr.width > 240 && rr.height >= 28 && rr.height <= 56) {
              picked = row;
              if (row.textContent && (row.textContent.includes('审阅') || row.textContent.includes('Review'))) {
                break;
              }
            }
            row = row.parentElement;
          }
          if (picked && !picked.closest('[data-ag-wp-card-sm="1"]') && !picked.querySelector('[data-ag-wp-card-sm="1"]')) {
            picked.setAttribute('data-ag-wp-card-sm', '1');
          }
        }
      });
      const actionBarDivs = [];
      chatContainer.querySelectorAll('div').forEach((div) => {
        if (
          skipEl(div) ||
          div.getAttribute('data-ag-wp-pill') === '1' ||
          div.closest('[data-ag-wp-sidebar="1"], [data-markdown-root], .surface-composer-card, [data-ag-wp-topbar="1"], [data-ag-wp-card-sm="1"], [data-ag-wp-pill="1"], [role="dialog"], [role="menu"]') ||
          div.querySelector('[data-ag-wp-pill="1"]')
        ) return;
        const r = div.getBoundingClientRect();
        if (r.height < 18 || r.height > 44 || r.width < 60 || r.width > 960) return;
        const txt = (div.textContent || '').trim();
        if (txt.length > 40 || !timeRe.test(txt)) return;
        const btns = div.querySelectorAll('button');
        if (btns.length >= 2 && btns.length <= 6) {
          actionBarDivs.push(div);
        }
      });
      // 只给最内层满足条件的反馈操作栏加单层胶囊，彻底杜绝周期巡检套娃
      for (const div of actionBarDivs) {
        const hasChildMatch = actionBarDivs.some((other) => other !== div && div.contains(other));
        if (!hasChildMatch && !div.closest('[data-ag-wp-pill="1"]') && !div.querySelector('[data-ag-wp-pill="1"]')) {
          div.setAttribute('data-ag-wp-pill', '1');
        }
      }
    }

    // 3. 探测所有占满主区域的实色背景容器（如圆角白色对话主面板），跳过弹窗、输入框与代码块
    const minW = Math.max(320, window.innerWidth * 0.42);
    const minH = Math.max(240, window.innerHeight * 0.42);
    const candidates = document.querySelectorAll('div, main, section');
    for (const el of candidates) {
      if (skipEl(el) || el.getAttribute('data-ag-wp-clear') === '1' || el.getAttribute('data-ag-wp-sidebar') === '1' || el.getAttribute('data-ag-wp-topbar') === '1') continue;
      if (el.closest('[role="dialog"], [role="menu"], [role="listbox"], .surface-composer-card, pre, code')) continue;
      const rect = el.getBoundingClientRect();
      if (rect.width < minW || rect.height < minH) continue;
      const bg = getComputedStyle(el).backgroundColor;
      if (!bg || bg === 'transparent' || bg === 'rgba(0, 0, 0, 0)') continue;
      el.setAttribute('data-ag-wp-clear', '1');
    }

    // 4. 左侧栏统一为整块无缝毛玻璃（标记最外层完整侧栏容器）
    const sidebarAnchors = document.querySelectorAll(
      '[data-testid="conversation-list-sidebar"], [data-testid="settings-button"]'
    );
    sidebarAnchors.forEach((a) => {
      let sideRoot = a.closest('aside, .bg-sidebar, [data-testid="conversation-list-sidebar"]') || a.parentElement;
      // 向上找全高侧栏外壳（宽 160~420px、高占视口 > 70%），把顶部工具栏、列表和底部设置归为同一块毛玻璃
      let cur = sideRoot;
      for (let i = 0; i < 6 && cur && cur !== document.body; i++) {
        const sr = cur.getBoundingClientRect();
        if (sr.left <= 8 && sr.width >= 160 && sr.width <= 420 && sr.height >= window.innerHeight * 0.7) {
          sideRoot = cur;
        } else if (sr.width > 420) {
          break;
        }
        cur = cur.parentElement;
      }
      if (sideRoot && !skipEl(sideRoot)) {
        sideRoot.setAttribute('data-ag-wp-sidebar', '1');
        sideRoot.removeAttribute('data-ag-wp-clear');
        markChain(sideRoot.parentElement, 'data-ag-wp-clear');
        // 几何像素级居中对齐「扩展插件 / Token 统计」右侧相邻的 ⋮ 按钮（不依赖父容器嵌套层级）
        const kebabNavRe = /^(?:扩展插件|技能与自定义|Customizations|Token\s*统计|Token\s*Analytics)/i;
        const navTargets = [];
        sideRoot.querySelectorAll('a, button, [role="button"]').forEach((el) => {
          const txt = (el.textContent || '').trim();
          if (!kebabNavRe.test(txt)) return;
          const er = el.getBoundingClientRect();
          if (er.width >= 60 && er.top >= 40 && er.top <= 320 && er.height >= 20 && er.height <= 56) {
            navTargets.push({ el, er });
          }
        });
        if (navTargets.length > 0) {
          sideRoot.querySelectorAll('button, [role="button"]').forEach((b) => {
            const br = b.getBoundingClientRect();
            if (br.width <= 0 || br.width > 40 || br.height <= 0 || br.height > 40) return;
            const prevDy = Number(b.getAttribute('data-ag-wp-kebab-dy') || '0') || 0;
            const rawTop = br.top - prevDy;
            const rawCenterY = rawTop + br.height / 2;
            for (const { el, er } of navTargets) {
              if (b === el || el.contains(b) || b.contains(el)) continue;
              if (br.left >= er.right - 16 && br.left <= er.right + 44 && rawTop >= er.top - 14 && rawTop <= er.bottom + 6) {
                const targetDy = Math.round((er.top + er.height / 2) - rawCenterY);
                if (Math.abs(targetDy) <= 24) {
                  b.setAttribute('data-ag-wp-kebab-dy', String(targetDy));
                  if (targetDy !== 0) {
                    b.style.setProperty('transform', `translateY(${targetDy}px)`, 'important');
                  } else {
                    b.style.removeProperty('transform');
                  }
                }
                break;
              }
            }
          });
        }
      }
    });
  }

  function applyWallpaperVisuals() {
    if (disposed) return;
    const layer = ensureLayer();
    const active = Boolean(prefs.enabled && currentDataUri);
    if (document.documentElement) {
      if (active) {
        document.documentElement.setAttribute(HTML_ACTIVE_ATTR, '1');
        if (prefs.frostedCards) {
          document.documentElement.setAttribute(HTML_CARDS_ATTR, '1');
        } else {
          document.documentElement.removeAttribute(HTML_CARDS_ATTR);
        }
      } else {
        document.documentElement.removeAttribute(HTML_ACTIVE_ATTR);
        document.documentElement.removeAttribute(HTML_CARDS_ATTR);
      }
      document.documentElement.style.setProperty('--ag-user-wp-veil', String((prefs.overlayOpacity / 100).toFixed(2)));
      document.documentElement.style.setProperty('--ag-user-wp-blur', `${prefs.blurPx}px`);
      document.documentElement.style.setProperty('--ag-user-wp-scale', prefs.blurPx > 0 ? '1.05' : '1');
      document.documentElement.style.setProperty('--ag-user-wp-surface', `${Math.max(0, prefs.surfaceAlpha - 8)}%`);
      document.documentElement.style.setProperty('--ag-user-wp-sidebar', `${Math.min(72, Math.max(22, prefs.surfaceAlpha + 10))}%`);
    }
    if (document.body) {
      if (active) {
        document.body.setAttribute('data-ag-has-chat-wallpaper', '1');
      } else if (!document.querySelector('[data-plugin-theme-wallpaper="chat"]:not(#' + LAYER_ID + ')')) {
        document.body.removeAttribute('data-ag-has-chat-wallpaper');
      }
    }
    if (layer) {
      const imgEl = layer.querySelector('img.ag-user-wp-img');
      if (imgEl) {
        if (active) {
          if (imgEl.getAttribute('src') !== currentDataUri) imgEl.src = currentDataUri;
        } else {
          imgEl.removeAttribute('src');
        }
      }
    }
    syncWallpaperClearAncestors(active);
    syncSettingsUiState();
  }

  async function handleFileSelected(file) {
    if (!file) return;
    const mime = String(file.type || '');
    const name = String(file.name || '');
    if (mime && !mime.startsWith('image/') && !/\.(png|jpe?g|webp|gif|avif|bmp)$/i.test(name)) return;
    try {
      const dataUri = await blobToDataUri(file);
      if (!dataUri) return;
      await idbSetImage(dataUri);
      currentDataUri = dataUri;
      hasStoredImage = true;
      prefs.enabled = true;
      prefs.fileName = file.name || '自定义背景图';
      panelExpanded = true;
      savePrefs();
      applyWallpaperVisuals();
    } catch (err) {
      console.error('[User Wallpaper] Failed to save image:', err);
    }
  }

  async function clearWallpaper() {
    await idbDeleteImage();
    currentDataUri = '';
    hasStoredImage = false;
    prefs.enabled = false;
    prefs.fileName = '';
    savePrefs();
    applyWallpaperVisuals();
  }

  let hiddenFileInput = null;
  function triggerFilePicker() {
    if (!hiddenFileInput) {
      hiddenFileInput = document.createElement('input');
      hiddenFileInput.type = 'file';
      hiddenFileInput.accept = 'image/*';
      hiddenFileInput.style.display = 'none';
      hiddenFileInput.addEventListener('change', () => {
        const f = hiddenFileInput.files && hiddenFileInput.files[0];
        if (f) void handleFileSelected(f);
        hiddenFileInput.value = '';
      });
      (document.body || document.documentElement).appendChild(hiddenFileInput);
    }
    hiddenFileInput.click();
  }

  function buildWallpaperIconSvg() {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('xmlns', SVG_NS);
    svg.setAttribute('width', '16');
    svg.setAttribute('height', '16');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('aria-hidden', 'true');

    const rect = document.createElementNS(SVG_NS, 'rect');
    rect.setAttribute('x', '3');
    rect.setAttribute('y', '4');
    rect.setAttribute('width', '18');
    rect.setAttribute('height', '16');
    rect.setAttribute('rx', '2.5');
    rect.setAttribute('stroke', 'currentColor');
    rect.setAttribute('stroke-width', '1.8');

    const sun = document.createElementNS(SVG_NS, 'circle');
    sun.setAttribute('cx', '8.75');
    sun.setAttribute('cy', '9.25');
    sun.setAttribute('r', '1.5');
    sun.setAttribute('fill', 'currentColor');

    const mtn = document.createElementNS(SVG_NS, 'path');
    mtn.setAttribute('d', 'M4.5 17.5l4.8-4.8a1.2 1.2 0 0 1 1.7 0l2.2 2.2 2.3-2.3a1.2 1.2 0 0 1 1.7 0l2.3 2.4');
    mtn.setAttribute('stroke', 'currentColor');
    mtn.setAttribute('stroke-width', '1.75');
    mtn.setAttribute('stroke-linecap', 'round');
    mtn.setAttribute('stroke-linejoin', 'round');

    svg.appendChild(rect);
    svg.appendChild(sun);
    svg.appendChild(mtn);
    return svg;
  }

  function buildSliderRow(label, min, max, value, unit, onInput) {
    const wrap = document.createElement('div');
    wrap.className = 'ag-wp-slider-item';
    const top = document.createElement('div');
    top.className = 'ag-wp-slider-top';
    const lbl = document.createElement('span');
    lbl.textContent = label;
    const valSpan = document.createElement('span');
    valSpan.textContent = `${value}${unit}`;
    top.appendChild(lbl);
    top.appendChild(valSpan);
    const input = document.createElement('input');
    input.type = 'range';
    input.min = String(min);
    input.max = String(max);
    input.value = String(value);
    input.addEventListener('input', () => {
      const n = Number(input.value);
      valSpan.textContent = `${n}${unit}`;
      onInput(n);
    });
    wrap.appendChild(top);
    wrap.appendChild(input);
    return { wrap, input, valSpan };
  }

  function syncSettingsUiState() {
    const btn = document.querySelector(`button[${BTN_ATTR}="1"]`);
    if (btn) {
      const isActive = Boolean(prefs.enabled && currentDataUri);
      btn.setAttribute('data-wp-active', isActive ? '1' : '0');
      btn.setAttribute('aria-pressed', isActive ? 'true' : 'false');
    }
    const panel = document.querySelector(`div[${PANEL_ATTR}="1"]`);
    if (panel) {
      panel.style.display = panelExpanded ? 'flex' : 'none';
      const thumb = panel.querySelector('.ag-wp-thumb');
      if (thumb) {
        thumb.style.backgroundImage = currentDataUri ? `url("${currentDataUri}")` : 'none';
      }
      const sub = panel.querySelector('.ag-wp-sub');
      if (sub) {
        sub.textContent = hasStoredImage
          ? `${prefs.fileName || '已上传图片'}${prefs.enabled ? ' · 已启用' : ' · 已暂停'}`
          : '点击「上传图片」或将图片拖到此处';
      }
      const toggleBtn = panel.querySelector('[data-wp-toggle="1"]');
      if (toggleBtn) {
        toggleBtn.style.display = hasStoredImage ? 'inline-flex' : 'none';
        toggleBtn.textContent = prefs.enabled ? '暂停背景' : '启用背景';
      }
      const cardsBtn = panel.querySelector('[data-wp-cards="1"]');
      if (cardsBtn) {
        cardsBtn.style.display = hasStoredImage ? 'inline-flex' : 'none';
        cardsBtn.textContent = prefs.frostedCards ? '磨砂卡片: 开' : '磨砂卡片: 关';
      }
      const clearBtn = panel.querySelector('[data-wp-clear="1"]');
      if (clearBtn) {
        clearBtn.style.display = hasStoredImage ? 'inline-flex' : 'none';
      }
    }
  }

  function ensureSettingsControls() {
    if (disposed) return;
    const warmBtn = document.querySelector('button[data-ag-warm-night-btn="1"]');
    if (!warmBtn || !warmBtn.parentElement) return;
    const group = warmBtn.parentElement;

    let wpBtn = group.querySelector(`button[${BTN_ATTR}="1"]`);
    if (!wpBtn) {
      wpBtn = document.createElement('button');
      wpBtn.type = 'button';
      wpBtn.setAttribute(BTN_ATTR, '1');
      wpBtn.setAttribute('data-ag-plugin-ui', '1');
      wpBtn.setAttribute('aria-label', '自定义背景图片');
      wpBtn.title = '自定义背景图片（点击上传/调节）';
      wpBtn.className = warmBtn.className;

      const iconWrap = document.createElement('span');
      iconWrap.className = 'shrink-0 flex items-center';
      iconWrap.appendChild(buildWallpaperIconSvg());
      wpBtn.appendChild(iconWrap);

      wpBtn.addEventListener('click', (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        if (!hasStoredImage) {
          panelExpanded = true;
          syncSettingsUiState();
          triggerFilePicker();
          return;
        }
        if (!prefs.enabled) {
          prefs.enabled = true;
          panelExpanded = true;
          savePrefs();
          applyWallpaperVisuals();
          return;
        }
        panelExpanded = !panelExpanded;
        syncSettingsUiState();
      });

      group.appendChild(wpBtn);
    }

    const themeRow = group.closest('.agy-card > div');
    const card = themeRow ? themeRow.parentElement : null;
    if (card && !card.querySelector(`div[${PANEL_ATTR}="1"]`)) {
      const panel = document.createElement('div');
      panel.setAttribute(PANEL_ATTR, '1');
      panel.setAttribute('data-ag-plugin-ui', '1');

      const head = document.createElement('div');
      head.className = 'ag-wp-head';

      const previewWrap = document.createElement('div');
      previewWrap.className = 'ag-wp-preview-wrap';
      const thumb = document.createElement('div');
      thumb.className = 'ag-wp-thumb';
      const meta = document.createElement('div');
      meta.className = 'ag-wp-meta';
      const title = document.createElement('div');
      title.className = 'ag-wp-title';
      title.textContent = '自定义背景图片';
      const sub = document.createElement('div');
      sub.className = 'ag-wp-sub';
      meta.appendChild(title);
      meta.appendChild(sub);
      previewWrap.appendChild(thumb);
      previewWrap.appendChild(meta);

      const actions = document.createElement('div');
      actions.className = 'ag-wp-actions';

      const uploadBtn = document.createElement('button');
      uploadBtn.type = 'button';
      uploadBtn.className = 'ag-wp-btn ag-wp-btn-primary';
      uploadBtn.textContent = '上传图片';
      uploadBtn.addEventListener('click', () => triggerFilePicker());

      const toggleBtn = document.createElement('button');
      toggleBtn.type = 'button';
      toggleBtn.className = 'ag-wp-btn';
      toggleBtn.setAttribute('data-wp-toggle', '1');
      toggleBtn.addEventListener('click', () => {
        prefs.enabled = !prefs.enabled;
        savePrefs();
        applyWallpaperVisuals();
      });

      const cardsBtn = document.createElement('button');
      cardsBtn.type = 'button';
      cardsBtn.className = 'ag-wp-btn';
      cardsBtn.setAttribute('data-wp-cards', '1');
      cardsBtn.addEventListener('click', () => {
        prefs.frostedCards = !prefs.frostedCards;
        savePrefs();
        applyWallpaperVisuals();
      });

      const clearBtn = document.createElement('button');
      clearBtn.type = 'button';
      clearBtn.className = 'ag-wp-btn';
      clearBtn.setAttribute('data-wp-clear', '1');
      clearBtn.textContent = '清除';
      clearBtn.addEventListener('click', () => {
        void clearWallpaper();
      });

      actions.appendChild(uploadBtn);
      actions.appendChild(cardsBtn);
      actions.appendChild(toggleBtn);
      actions.appendChild(clearBtn);
      head.appendChild(previewWrap);
      head.appendChild(actions);

      const sliders = document.createElement('div');
      sliders.className = 'ag-wp-sliders';
      const sOverlay = buildSliderRow('遮罩浓度', 0, 92, prefs.overlayOpacity, '%', (n) => {
        prefs.overlayOpacity = n;
        savePrefs();
        applyWallpaperVisuals();
      });
      const sBlur = buildSliderRow('背景模糊', 0, 24, prefs.blurPx, 'px', (n) => {
        prefs.blurPx = n;
        savePrefs();
        applyWallpaperVisuals();
      });
      const sSurface = buildSliderRow('底色浓度', 0, 88, prefs.surfaceAlpha, '%', (n) => {
        prefs.surfaceAlpha = n;
        savePrefs();
        applyWallpaperVisuals();
      });
      sliders.appendChild(sOverlay.wrap);
      sliders.appendChild(sBlur.wrap);
      sliders.appendChild(sSurface.wrap);

      panel.appendChild(head);
      panel.appendChild(sliders);

      panel.addEventListener('dragover', (ev) => {
        ev.preventDefault();
        panel.classList.add('ag-wp-dragover');
      });
      panel.addEventListener('dragleave', () => {
        panel.classList.remove('ag-wp-dragover');
      });
      panel.addEventListener('drop', (ev) => {
        ev.preventDefault();
        panel.classList.remove('ag-wp-dragover');
        const f = ev.dataTransfer && ev.dataTransfer.files && ev.dataTransfer.files[0];
        if (f) void handleFileSelected(f);
      });

      if (themeRow.nextSibling) {
        card.insertBefore(panel, themeRow.nextSibling);
      } else {
        card.appendChild(panel);
      }
    }

    syncSettingsUiState();
  }

  void (async () => {
    const saved = await idbGetImage();
    if (disposed) return;
    if (typeof saved === 'string' && saved.startsWith('data:image/')) {
      currentDataUri = saved;
      hasStoredImage = true;
    } else if (saved instanceof Blob) {
      try {
        const uri = await blobToDataUri(saved);
        if (!disposed && uri) {
          currentDataUri = uri;
          hasStoredImage = true;
          void idbSetImage(uri);
        }
      } catch {}
    }
    applyWallpaperVisuals();
  })();

  ensureSettingsControls();
  let syncRafId = 0;
  const scheduleWallpaperDomSync = () => {
    if (disposed || syncRafId || !prefs.enabled || !currentDataUri) return;
    syncRafId = requestAnimationFrame(() => {
      syncRafId = 0;
      if (!disposed && prefs.enabled && currentDataUri) {
        syncWallpaperClearAncestors(true);
      }
    });
  };
  const wpDomObserver = new MutationObserver((muts) => {
    for (const m of muts) {
      if (m.addedNodes && m.addedNodes.length > 0) {
        scheduleWallpaperDomSync();
        break;
      }
    }
  });
  if (document.body) {
    wpDomObserver.observe(document.body, { childList: true, subtree: true });
  }
  const onSidebarHoverSync = (ev) => {
    const t = ev && ev.target;
    if (t && t.closest && t.closest('[data-ag-wp-sidebar="1"]')) {
      scheduleWallpaperDomSync();
    }
  };
  document.addEventListener('mouseover', onSidebarHoverSync, true);
  const settingsTimer = setInterval(() => {
    ensureSettingsControls();
    if (prefs.enabled && currentDataUri) {
      syncWallpaperClearAncestors(true);
    }
  }, 800);

  if (ctx && typeof ctx.onCleanup === 'function') {
    ctx.onCleanup(() => {
      disposed = true;
      clearInterval(settingsTimer);
      if (syncRafId) cancelAnimationFrame(syncRafId);
      wpDomObserver.disconnect();
      document.removeEventListener('mouseover', onSidebarHoverSync, true);
      currentDataUri = '';
      syncWallpaperClearAncestors(false);
      if (document.documentElement) {
        document.documentElement.removeAttribute(HTML_ACTIVE_ATTR);
        document.documentElement.removeAttribute(HTML_CARDS_ATTR);
      }
      if (document.body && !document.querySelector('[data-plugin-theme-wallpaper="chat"]:not(#' + LAYER_ID + ')')) {
        document.body.removeAttribute('data-ag-has-chat-wallpaper');
      }
      document.getElementById(LAYER_ID)?.remove();
      document.getElementById(STYLE_ID)?.remove();
      hiddenFileInput?.remove();
      document.querySelectorAll(`button[${BTN_ATTR}="1"], div[${PANEL_ATTR}="1"]`).forEach((el) => el.remove());
    });
  }
})();
