(() => {
  'use strict';
  const statusEl = document.getElementById('agentsRuntimeStatus');
  const copyBtn = document.getElementById('agentsCopyUrl');
  const themeBtn = document.getElementById('agentsThemeToggle');

  function applyTheme(dark) {
    document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
    document.body.classList.toggle('dark-mode', dark);
    if (themeBtn) {
      themeBtn.setAttribute('aria-pressed', String(dark));
      themeBtn.textContent = dark ? '切換淺色模式' : '切換深色模式';
    }
  }

  function initTheme() {
    let saved = null;
    try {
      saved = window.localStorage.getItem('holodocchi_theme');
    } catch {}
    const prefersDark = window.matchMedia?.('(prefers-color-scheme: dark)').matches === true;
    const isDark = saved === 'dark' ? true : saved === 'light' ? false : prefersDark;
    applyTheme(isDark);
    if (themeBtn) {
      themeBtn.addEventListener('click', () => {
        const next = document.documentElement.getAttribute('data-theme') !== 'dark';
        applyTheme(next);
        try {
          window.localStorage.setItem('holodocchi_theme', next ? 'dark' : 'light');
        } catch {}
      });
    }
  }

  function initCopy() {
    if (!copyBtn) return;
    copyBtn.addEventListener('click', async () => {
      const url = window.location.href;
      try {
        await navigator.clipboard.writeText(url);
        copyBtn.textContent = '已複製連結';
        window.setTimeout(() => {
          copyBtn.textContent = '複製本頁連結';
        }, 1800);
      } catch {
        copyBtn.textContent = '請從網址列複製';
      }
    });
  }

  function readToolSummary(tool) {
    const source = tool.source ?? tool.window ?? null;
    const annotations = tool.annotations ?? null;
    return {
      name: typeof tool.name === 'string' ? tool.name : '',
      hasSource: source !== null,
      readOnly: annotations?.readOnlyHint === true,
      untrusted: annotations?.untrustedContentHint === true
    };
  }

  async function detectWebMcp() {
    if (!statusEl) return;
    const mc = document.modelContext;
    if (!mc) {
      statusEl.textContent = '目前瀏覽器未偵測到 WebMCP（document.modelContext）。你仍可照常使用網站介面或下方降級替代方案。';
      return;
    }
    const supportsWait = typeof mc.waitForToolsUntil === 'function';
    let detail = supportsWait
      ? '已偵測到 WebMCP 介面（支援 waitForToolsUntil）。本頁為純說明頁，工具會於首頁、/viewer/ 與 /m/ 自動註冊。'
      : '已偵測到 WebMCP 介面。本頁為純說明頁，工具會於首頁、/viewer/ 與 /m/ 自動註冊。';
    if (typeof mc.getTools === 'function') {
      try {
        const raw = await mc.getTools();
        const list = Array.isArray(raw) ? raw.map(readToolSummary).filter(item => item.name) : [];
        if (list.length > 0) {
          detail += ' 目前分頁偵測到 ' + list.length + ' 個工具。';
        }
      } catch {}
    }
    statusEl.textContent = detail;
  }

  initTheme();
  initCopy();
  void detectWebMcp();
})();
