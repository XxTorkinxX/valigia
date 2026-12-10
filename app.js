// Registra il service worker (serve per l'installazione e l'uso offline)
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js'));
}
// Mostra il pulsante "Installa" quando Chrome lo permette
let deferredPrompt = null;
const card = document.getElementById('install-card');
const btn = document.getElementById('install-btn');
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredPrompt = e;
  card.hidden = false;
});
btn.addEventListener('click', async () => {
  if (!deferredPrompt) return;
  deferredPrompt.prompt();
  await deferredPrompt.userChoice;
  deferredPrompt = null;
  card.hidden = true;
});
window.addEventListener('appinstalled', () => { card.hidden = true; });
