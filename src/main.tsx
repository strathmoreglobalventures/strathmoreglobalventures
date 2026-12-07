import { createRoot } from "react-dom/client";
import ErrorBoundary from "./components/ErrorBoundary";
import App from "./App.tsx";
import "./index.css";

createRoot(document.getElementById("root")!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>
);

// Service Worker registration — deferred to avoid blocking main thread
if ('serviceWorker' in navigator) {
  const isInIframe = (() => {
    try { return window.self !== window.top; } catch { return true; }
  })();
  const isPreview =
    window.location.hostname.includes('id-preview--') ||
    window.location.hostname.includes('lovableproject.com') ||
    window.location.hostname === 'localhost';

  if (isInIframe || isPreview) {
    navigator.serviceWorker.getRegistrations().then((regs) =>
      regs.forEach((r) => r.unregister())
    );
  } else {
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      console.log('[SW] Controller updated');
    });

    navigator.serviceWorker.addEventListener('message', (event) => {
      if (event.data?.type === 'SW_UPDATED') {
        console.log(`[SW] Updated to v${event.data.version}`);
      }
    });

    // Defer SW registration until after first paint completes
    const registerSW = () => {
      navigator.serviceWorker.register('/sw.js').then((reg) => {
        // Poll frequently so new deploys land within ~1 minute
        setInterval(() => reg.update().catch(() => {}), 60 * 1000);
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') reg.update().catch(() => {});
        });
        window.addEventListener('focus', () => reg.update().catch(() => {}));
        window.addEventListener('online', () => reg.update().catch(() => {}));

        reg.addEventListener('updatefound', () => {
          const newWorker = reg.installing;
          if (newWorker) {
            newWorker.addEventListener('statechange', () => {
              if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
                newWorker.postMessage('SKIP_WAITING');
              }
            });
          }
        });
      }).catch(() => {});
    };

    if (typeof requestIdleCallback !== 'undefined') {
      requestIdleCallback(registerSW);
    } else {
      setTimeout(registerSW, 2000);
    }
  }
}
