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

export async function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  // Only reload on controller change when an older worker was already in charge (a confirmed update).
  // On the very first visit the worker simply takes over, with no reload.
  const hadController = !!navigator.serviceWorker.controller;
  try {
    const reg = await navigator.serviceWorker.register('sw.js');

    const offerUpdate = (worker) => {
      showBanner('An update is ready. Your study data stays safe.', [
        { label: 'Update now', primary: true, onClick: () => worker.postMessage({ type: 'SKIP_WAITING' }) },
        { label: 'Later', onClick: () => {} },
      ]);
    };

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
