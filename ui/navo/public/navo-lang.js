// Runs before the app. Vietnamese unless the person chose English in the menu.
(function () {
  var choice = null;
  try { choice = localStorage.getItem("navo-lang"); } catch (error) { /* storage is off */ }
  globalThis.NAVO_VI = choice !== "en";
  document.documentElement.lang = choice === "en" ? "en" : "vi";
})();
