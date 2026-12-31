(function hideNousagiTuner() {
  const loadingEl = document.getElementById("tunerAuthLoading");
  const gateEl = document.getElementById("tunerLoginGate");
  const workbenchEl = document.getElementById("tunerWorkbench");
  const companionEl = document.getElementById("companionStage");
  const userPill = document.getElementById("stUser");

  if (loadingEl) loadingEl.classList.add("is-hidden");
  if (workbenchEl) workbenchEl.classList.add("is-hidden");
  if (companionEl) companionEl.classList.add("is-hidden");
  if (userPill) userPill.textContent = "目前暫時關閉";
  if (gateEl) {
    gateEl.classList.remove("is-hidden");
    const h1 = gateEl.querySelector("h1");
    const lead = gateEl.querySelector(".lead");
    if (h1) h1.textContent = "測試頁目前暫時關閉";
    if (lead) lead.textContent = "野兔動作調參測試室目前已暫時隱藏，請直接前往兔子專區體驗！";
  }
})();
