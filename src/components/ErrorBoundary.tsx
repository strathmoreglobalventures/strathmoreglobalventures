import React from 'react';

interface State {
  hasError: boolean;
  error: Error | null;
  softRetryKey: number;
}

const RELOAD_KEY = 'sgv_chunk_reload_at';
const HARD_RELOAD_KEY = 'sgv_hard_reload_at';
const LAST_ERROR_URL_KEY = 'sgv_last_error_url';
const LAST_ERROR_AT_KEY = 'sgv_last_error_at';
const RELOAD_THROTTLE_MS = 1500;
const HARD_RELOAD_THROTTLE_MS = 60_000; // Only one auto hard-reload per URL per minute
const FRESH_LOAD_MS = 20_000; // If last error was >20s ago, treat this as a fresh session
const MAX_SOFT_RETRIES = 3;   // Silent in-memory remounts before escalating

const isChunkLoadError = (error: Error | null): boolean => {
  if (!error) return false;
  const msg = `${error.name || ''} ${error.message || ''}`.toLowerCase();
  return (
    msg.includes('chunkloaderror') ||
    msg.includes('loading chunk') ||
    msg.includes('loading css chunk') ||
    msg.includes('failed to fetch dynamically imported module') ||
    msg.includes('importing a module script failed') ||
    msg.includes("'text/html' is not a valid javascript") ||
    msg.includes('failed to fetch') ||
    msg.includes('networkerror') ||
    msg.includes('network request failed') ||
    msg.includes('load failed')
  );
};

class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { hasError: false, error: null, softRetryKey: 0 };
  private softRetryCount = 0;
  private lastSoftRetryAt = 0;

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { hasError: true, error };
  }

  componentDidMount() {
    // On a genuinely fresh page load (or navigation to a different URL),
    // wipe stale loop-protection so a single old error can't strand the user.
    try {
      const lastUrl = sessionStorage.getItem(LAST_ERROR_URL_KEY);
      const lastAt = Number(sessionStorage.getItem(LAST_ERROR_AT_KEY) || '0');
      const stale = !lastAt || Date.now() - lastAt > FRESH_LOAD_MS;
      const differentUrl = lastUrl && lastUrl !== window.location.href;
      if (stale || differentUrl) {
        sessionStorage.removeItem(LAST_ERROR_URL_KEY);
        sessionStorage.removeItem(LAST_ERROR_AT_KEY);
      }
    } catch {}
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('[ErrorBoundary]', error, info.componentStack);
    try {
      sessionStorage.setItem(LAST_ERROR_URL_KEY, window.location.href);
      sessionStorage.setItem(LAST_ERROR_AT_KEY, String(Date.now()));
    } catch {}

    // Stale chunk / network hiccup: reload once, throttled.
    if (isChunkLoadError(error)) {
      try {
        const last = Number(sessionStorage.getItem(RELOAD_KEY) || '0');
        if (Date.now() - last > RELOAD_THROTTLE_MS) {
          sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
          window.location.reload();
          return;
        }
      } catch {
        window.location.reload();
        return;
      }
    }

    // Non-chunk runtime error: soft-remount silently up to MAX_SOFT_RETRIES.
    const now = Date.now();
    const rapid = now - this.lastSoftRetryAt < 1500;
    if (this.softRetryCount < MAX_SOFT_RETRIES && !rapid) {
      this.softRetryCount += 1;
      this.lastSoftRetryAt = now;
      setTimeout(() => {
        this.setState((s) => ({ hasError: false, error: null, softRetryKey: s.softRetryKey + 1 }));
      }, 250);
      return;
    }

    // Soft retries exhausted (or looping). Escalate to ONE silent hard reload
    // per URL per minute — clears stale JS/state and typically resolves
    // dashboard-refresh races (auth hydration, cached chunks, etc.) without
    // ever showing the user a broken screen. Only if THAT also fails do we
    // fall through to the visible fallback.
    try {
      const key = `${HARD_RELOAD_KEY}:${window.location.pathname}`;
      const last = Number(sessionStorage.getItem(key) || '0');
      if (Date.now() - last > HARD_RELOAD_THROTTLE_MS) {
        sessionStorage.setItem(key, String(Date.now()));
        window.location.reload();
      }
    } catch {
      // sessionStorage unavailable — best-effort reload once via history flag
      window.location.reload();
    }
  }

  handleReload = () => {
    try {
      sessionStorage.removeItem(RELOAD_KEY);
      sessionStorage.removeItem(LAST_ERROR_URL_KEY);
      sessionStorage.removeItem(LAST_ERROR_AT_KEY);
    } catch {}
    window.location.reload();
  };

  handleGoHome = () => {
    try {
      sessionStorage.removeItem(RELOAD_KEY);
      sessionStorage.removeItem(LAST_ERROR_URL_KEY);
      sessionStorage.removeItem(LAST_ERROR_AT_KEY);
    } catch {}
    window.location.href = '/';
  };

  render() {
    if (this.state.hasError) {
      const chunk = isChunkLoadError(this.state.error);
      return (
        <div
          role="status"
          aria-live="polite"
          style={{
            position: 'fixed', inset: 0, display: 'flex', flexDirection: 'column',
            alignItems: 'center', justifyContent: 'center', gap: '1rem',
            background: 'hsl(var(--background, 0 0% 100%))',
            color: 'hsl(var(--foreground, 0 0% 10%))',
            fontFamily: 'system-ui, sans-serif', fontSize: '0.95rem', zIndex: 9999,
            padding: '1.5rem', textAlign: 'center',
          }}
        >
          {chunk ? (
            <span style={{ opacity: 0.75 }}>Refreshing…</span>
          ) : (
            <>
              <span style={{ opacity: 0.85, maxWidth: 360 }}>
                Something went wrong loading this page.
              </span>
              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', justifyContent: 'center' }}>
                <button
                  onClick={this.handleReload}
                  style={{
                    padding: '0.55rem 1.1rem', borderRadius: 8,
                    background: 'hsl(var(--primary, 220 90% 56%))',
                    color: 'hsl(var(--primary-foreground, 0 0% 100%))',
                    border: 'none', cursor: 'pointer', fontWeight: 600,
                  }}
                >
                  Reload page
                </button>
                <button
                  onClick={this.handleGoHome}
                  style={{
                    padding: '0.55rem 1.1rem', borderRadius: 8,
                    background: 'transparent',
                    color: 'hsl(var(--foreground, 0 0% 10%))',
                    border: '1px solid hsl(var(--border, 220 13% 91%))',
                    cursor: 'pointer', fontWeight: 600,
                  }}
                >
                  Go to home
                </button>
              </div>
            </>
          )}
        </div>
      );
    }
    // Remount subtree on soft retry so failing components get a clean slate.
    return <React.Fragment key={this.state.softRetryKey}>{this.props.children}</React.Fragment>;
  }
}

export default ErrorBoundary;
