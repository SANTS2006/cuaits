// Applies the saved theme before first paint.
(function () {
  try {
    var theme = localStorage.getItem("cuaits_theme");
    if (theme !== "light" && theme !== "dark") {
      theme = window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
    }
    document.documentElement.setAttribute("data-theme", theme);
    document.documentElement.style.colorScheme = theme;
  } catch (e) { /* storage unavailable */ }
})();
