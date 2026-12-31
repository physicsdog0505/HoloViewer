(async function bootNousagiTunerGate() {
  const loadingEl = document.getElementById("tunerAuthLoading");
  const gateEl = document.getElementById("tunerLoginGate");
  const workbenchEl = document.getElementById("tunerWorkbench");
  const companionEl = document.getElementById("companionStage");
  const userPill = document.getElementById("stUser");

  function showGate() {
    if (loadingEl) loadingEl.classList.add("is-hidden");
    if (workbenchEl) workbenchEl.classList.add("is-hidden");
    if (companionEl) companionEl.classList.add("is-hidden");
    if (gateEl) gateEl.classList.remove("is-hidden");
  }

  try {
    const res = await fetch("/api/user/me", { credentials: "same-origin" });
    if (!res.ok) {
      showGate();
      return;
    }
    const data = await res.json();
    if (!data || !data.authenticated) {
      showGate();
      return;
    }
    if (userPill && data.user && data.user.name) {
      userPill.textContent = `測試員：${data.user.name}`;
    }
    if (loadingEl) loadingEl.classList.add("is-hidden");
    if (gateEl) gateEl.classList.add("is-hidden");
    if (workbenchEl) workbenchEl.classList.remove("is-hidden");
    if (companionEl) companionEl.classList.remove("is-hidden");
    await import("/assets/companion-3d-engine.js?v=6");
  } catch {
    showGate();
  }
})();
