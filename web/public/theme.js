// Runs before the first paint, so a saved night look never flashes white.
try { if (localStorage.getItem("theme") === "dark") document.documentElement.dataset.theme = "dark"; } catch { /* private window */ }
