// Registers the service worker and asks for confirmation before any update is applied.
export function showBanner(message, actions = []) {
  const region = document.getElementById('banner-region');
  const el = document.createElement('div');
  el.className = 'banner';
  const text = document.createElement('span');
  text.textContent = message;
  el.appendChild(text);
  for (const a of actions) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = a.primary ? 'btn' : 'btn-quiet';
    b.textContent = a.label;
    b.addEventListener('click', () => { el.remove(); a.onClick(); });
    el.appendChild(b);
  }
  region.appendChild(el);
  return el;
}

// Asks before an update is applied. A study-data backup is offered first, because all data lives only on this device.
export function offerUpdateBanner(worker) {
  return showBanner('An update is ready. Your study data stays safe. A backup first is a good idea.', [
    { label: 'Update now', primary: true, onClick: () => worker.postMessage({ type: 'SKIP_WAITING' }) },
    { label: 'Back up first', onClick: () => { location.hash = '#/data/backup'; } },
    { label: 'Later', onClick: () => {} },
  ]);
}

export async function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  // Only reload on controller change when an older worker was already in charge (a confirmed update).
  // On the very first visit the worker simply takes over, with no reload.
  const hadController = !!navigator.serviceWorker.controller;
  try {
    const reg = await navigator.serviceWorker.register('sw.js');

    const offerUpdate = offerUpdateBanner;

    if (reg.waiting && navigator.serviceWorker.controller) offerUpdate(reg.waiting);

    reg.addEventListener('updatefound', () => {
      const worker = reg.installing;
      if (!worker) return;
      worker.addEventListener('statechange', () => {
        if (worker.state === 'installed' && navigator.serviceWorker.controller) offerUpdate(worker);
      });
    });

    let reloading = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadController || reloading) return;
      reloading = true;
      location.reload();
    });
  } catch (err) {
    console.warn('Service worker registration failed:', err);
  }
}
