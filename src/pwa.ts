/// <reference types="vite/client" />

function ensureLink(rel: string, href: string, extra: Record<string, string> = {}): void {
  if (document.head.querySelector(`link[rel="${rel}"]`)) return;

  const link = document.createElement('link');
  link.rel = rel;
  link.href = href;
  Object.entries(extra).forEach(([name, value]) => link.setAttribute(name, value));
  document.head.append(link);
}

export function registerPwa(): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  const base = import.meta.env.BASE_URL;
  ensureLink('manifest', `${base}manifest.webmanifest`);
  ensureLink('icon', `${base}icon.svg`, { type: 'image/svg+xml' });
  ensureLink('apple-touch-icon', `${base}icon-180.png`, { sizes: '180x180' });

  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;

  const register = (): void => {
    void navigator.serviceWorker.register(`${base}sw.js`, {
      scope: base,
      updateViaCache: 'none',
    }).then((registration) => {
      void registration.update().catch(() => undefined);
    }).catch((error: unknown) => {
      console.warn('Odd One service worker registration failed.', error);
    });
  };

  if (document.readyState === 'complete') register();
  else window.addEventListener('load', register, { once: true });
}
