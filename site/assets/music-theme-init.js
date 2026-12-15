(function () {
  try {
    var saved = localStorage.getItem("holodocchi.music.theme");
    if (saved === "dark" || saved === "light") {
      document.documentElement.dataset.theme = saved;
    }
  } catch (_) {}
})();
