(function () {
  "use strict";

  var PROMPT_TEXT =
    "請先讀 https://holodocchi.com/llms-full.txt，然後當 HoloDocchi 的客服，用繁體中文回答我操作上的問題。";

  function isDedicatedViewerPath(pathname) {
    var path = String(pathname || "/");
    if (path.length > 1 && path.charAt(path.length - 1) === "/") path = path.slice(0, -1);
    return (
      path === "/viewer" ||
      path === "/watchalong-viewer" ||
      path === "/viewer/index.html" ||
      path === "/watchalong-viewer/index.html"
    );
  }

  function copyText(text) {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      return navigator.clipboard.writeText(text).then(
        function () {
          return true;
        },
        function () {
          return fallbackCopy(text);
        }
      );
    }
    return Promise.resolve(fallbackCopy(text));
  }

  function fallbackCopy(text) {
    try {
      var ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      var ok = document.execCommand("copy");
      document.body.removeChild(ta);
      return Boolean(ok);
    } catch (_e) {
      return false;
    }
  }

  function ensureDialog() {
    var existing = document.getElementById("holodocchiAiHelpDialog");
    if (existing) return existing;

    var dialog = document.createElement("dialog");
    dialog.id = "holodocchiAiHelpDialog";
    dialog.className = "ai-help-dialog";
    dialog.setAttribute("aria-labelledby", "holodocchiAiHelpTitle");

    var shell = document.createElement("div");
    shell.className = "ai-help-dialog-shell";

    var head = document.createElement("div");
    head.className = "ai-help-dialog-head";

    var title = document.createElement("h2");
    title.id = "holodocchiAiHelpTitle";
    title.textContent = "使用說明／問 AI";

    var closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "ai-help-close";
    closeBtn.setAttribute("aria-label", "關閉使用說明視窗");
    closeBtn.textContent = "×";

    head.appendChild(title);
    head.appendChild(closeBtn);

    var desc = document.createElement("p");
    desc.className = "ai-help-desc";
    desc.textContent =
      "把下面這段提示詞貼給任意支援上網的 AI（ChatGPT、Claude、Gemini、Perplexity 等），就能直接用問答方式查詢 HoloDocchi 的各項操作：";

    var promptBox = document.createElement("p");
    promptBox.className = "ai-help-prompt-box";
    promptBox.textContent = PROMPT_TEXT;

    var actions = document.createElement("div");
    actions.className = "ai-help-actions";

    var copyBtn = document.createElement("button");
    copyBtn.type = "button";
    copyBtn.className = "ai-help-copy-btn";
    copyBtn.textContent = "一鍵複製提示詞";

    var docLink = document.createElement("a");
    docLink.className = "ai-help-doc-link";
    docLink.href = "/llms-full.txt";
    docLink.target = "_blank";
    docLink.rel = "noopener noreferrer";
    docLink.textContent = "直接閱讀完整說明檔（llms-full.txt）";

    actions.appendChild(copyBtn);
    actions.appendChild(docLink);

    var status = document.createElement("p");
    status.className = "ai-help-status";
    status.setAttribute("role", "status");
    status.setAttribute("aria-live", "polite");

    shell.appendChild(head);
    shell.appendChild(desc);
    shell.appendChild(promptBox);
    shell.appendChild(actions);
    shell.appendChild(status);
    dialog.appendChild(shell);
    document.body.appendChild(dialog);

    function closeDialog() {
      if (typeof dialog.close === "function" && dialog.open) {
        dialog.close();
      } else {
        dialog.removeAttribute("open");
      }
    }

    closeBtn.addEventListener("click", closeDialog);
    dialog.addEventListener("click", function (ev) {
      if (ev.target === dialog) closeDialog();
    });

    copyBtn.addEventListener("click", function () {
      copyText(PROMPT_TEXT).then(function (ok) {
        status.textContent = ok
          ? "已複製提示詞！直接貼到 ChatGPT / Claude / Gemini 即可提問。"
          : "無法自動複製，請手動選取上方文字複製。";
      });
    });

    return dialog;
  }

  function openHelpDialog() {
    var dialog = ensureDialog();
    var status = dialog.querySelector(".ai-help-status");
    if (status) status.textContent = "";
    if (typeof dialog.showModal === "function") {
      if (!dialog.open) dialog.showModal();
    } else {
      dialog.setAttribute("open", "");
    }
  }

  function mountUi() {
    if (isDedicatedViewerPath(window.location.pathname)) return;

    if (!document.getElementById("holodocchiAiHelpFooter")) {
      var footer = document.createElement("footer");
      footer.id = "holodocchiAiHelpFooter";
      footer.className = "ai-help-footer";
      footer.setAttribute("aria-label", "HoloDocchi 使用說明與 AI 客服入口");

      var btn = document.createElement("button");
      btn.type = "button";
      btn.id = "holodocchiAiHelpTrigger";
      btn.className = "ai-help-trigger";
      btn.textContent = "使用說明／問 AI";
      btn.addEventListener("click", openHelpDialog);

      footer.appendChild(btn);
      var main = document.querySelector("main");
      if (main && main.parentNode) {
        main.parentNode.insertBefore(footer, main.nextSibling);
      } else {
        document.body.appendChild(footer);
      }
    }

    var mobileNav = document.getElementById("mobileNav");
    if (mobileNav && !document.getElementById("holodocchiAiHelpMobileTrigger")) {
      var mBtn = document.createElement("button");
      mBtn.type = "button";
      mBtn.id = "holodocchiAiHelpMobileTrigger";
      mBtn.className = "ai-help-mobile-trigger";
      mBtn.textContent = "使用說明／問 AI";
      mBtn.addEventListener("click", function () {
        mobileNav.hidden = true;
        openHelpDialog();
      });
      mobileNav.appendChild(mBtn);
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", mountUi);
  } else {
    mountUi();
  }
})();
