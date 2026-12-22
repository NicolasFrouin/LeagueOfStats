// Runs before the page is drawn, so the chosen theme never flashes. A file of its own: the server forbids inline scripts.
try {
  const theme = localStorage.getItem("los-theme");
  if (theme === "light" || theme === "dark") document.documentElement.dataset.theme = theme;
} catch {}
