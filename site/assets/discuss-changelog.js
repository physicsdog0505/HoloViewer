(function () {
  "use strict";

  var tabFeed = document.getElementById("discussTabFeed");
  var tabUpdates = document.getElementById("discussTabUpdates");
  var boardEl = document.querySelector(".discuss-board");
  var composerEl = document.querySelector(".discuss-composer");
  var refreshBtn = document.getElementById("discussRefresh");
  var panelEl = document.getElementById("discussChangelogPanel");
  var listEl = document.getElementById("discussChangelogList");
  var statusEl = document.getElementById("discussChangelogStatus");

  if (!tabFeed || !tabUpdates || !panelEl || !listEl) return;

  var loaded = false;
  var loading = false;

  function renderEntries(entries) {
    while (listEl.firstChild) listEl.removeChild(listEl.firstChild);
    if (!Array.isArray(entries) || !entries.length) {
      if (statusEl) {
        statusEl.textContent = "目前尚無更新紀錄。";
        statusEl.hidden = false;
      }
      listEl.hidden = true;
      return;
    }
    if (statusEl) {
      statusEl.textContent = "";
      statusEl.hidden = true;
    }
    var frag = document.createDocumentFragment();
    for (var i = 0; i < entries.length; i += 1) {
      var entry = entries[i] || {};
      var card = document.createElement("article");
      card.className = "changelog-card";

      var meta = document.createElement("div");
      meta.className = "changelog-meta";

      var dateEl = document.createElement("time");
      dateEl.className = "changelog-date";
      dateEl.textContent = String(entry.date || "");
      meta.appendChild(dateEl);

      if (entry.tag) {
        var tagEl = document.createElement("span");
        tagEl.className = "changelog-tag";
        tagEl.textContent = String(entry.tag);
        meta.appendChild(tagEl);
      }
      card.appendChild(meta);

      var titleEl = document.createElement("h2");
      titleEl.className = "changelog-title";
      titleEl.textContent = String(entry.title || "");
      card.appendChild(titleEl);

      if (Array.isArray(entry.items) && entry.items.length) {
        var ul = document.createElement("ul");
        ul.className = "changelog-items";
        for (var j = 0; j < entry.items.length; j += 1) {
          var li = document.createElement("li");
          li.textContent = String(entry.items[j] || "");
          ul.appendChild(li);
        }
        card.appendChild(ul);
      }

      frag.appendChild(card);
    }
    listEl.appendChild(frag);
    listEl.hidden = false;
  }

  function loadChangelog() {
    if (loaded || loading) return;
    loading = true;
    if (statusEl) {
      statusEl.textContent = "正在載入更新紀錄…";
      statusEl.hidden = false;
    }
    window
      .fetch("/assets/changelog.json", { cache: "no-cache" })
      .then(function (resp) {
        if (!resp.ok) throw new Error("HTTP " + resp.status);
        return resp.json();
      })
      .then(function (data) {
        loaded = true;
        renderEntries(data && data.entries);
      })
      .catch(function () {
        if (statusEl) {
          statusEl.textContent = "暫時無法載入更新紀錄，請稍後再試。";
          statusEl.hidden = false;
        }
      })
      .finally(function () {
        loading = false;
      });
  }

  function setTab(mode) {
    var showUpdates = mode === "updates";
    tabFeed.classList.toggle("is-active", !showUpdates);
    tabFeed.setAttribute("aria-selected", showUpdates ? "false" : "true");
    tabUpdates.classList.toggle("is-active", showUpdates);
    tabUpdates.setAttribute("aria-selected", showUpdates ? "true" : "false");

    if (boardEl) boardEl.hidden = showUpdates;
    if (composerEl) composerEl.hidden = showUpdates;
    if (refreshBtn) refreshBtn.hidden = showUpdates;
    panelEl.hidden = !showUpdates;

    if (showUpdates) loadChangelog();
  }

  tabFeed.addEventListener("click", function () {
    setTab("feed");
  });
  tabUpdates.addEventListener("click", function () {
    setTab("updates");
  });

  var params = new URLSearchParams(window.location.search);
  if (params.get("tab") === "updates" || window.location.hash === "#updates") {
    setTab("updates");
  }
})();
