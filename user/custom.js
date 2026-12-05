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
