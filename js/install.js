// Remembers the browser's "install app" offer (Chrome and Android fire beforeinstallprompt once,
// early). The welcome screen uses it to show a real Install button.
let offer = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); offer = e; });
addEventListener('appinstalled', () => { offer = null; });

export const canPrompt = () => !!offer;
export const isInstalled = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

// 'ios' | 'android' | 'desktop'
export function platform() {
  const ua = navigator.userAgent || '';
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'ios';
  if (/Android/.test(ua)) return 'android';
  return 'desktop';
}

export async function promptInstall() {
  if (!offer) return false;
  offer.prompt();
  const r = await offer.userChoice.catch(() => null);
  offer = null;
  return r?.outcome === 'accepted';
}
