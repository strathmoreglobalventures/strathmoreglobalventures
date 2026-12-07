import { useEffect, useState } from "react";
import { X, Download } from "lucide-react";

type BIPEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

const DISMISS_KEY = "sgv_install_dismissed_at";
const SNOOZE_MS = 24 * 60 * 60 * 1000; // 24h

const isStandalone = () =>
  window.matchMedia?.("(display-mode: standalone)").matches ||
  // @ts-ignore iOS
  window.navigator.standalone === true;

const isIOS = () => /iPhone|iPad|iPod/i.test(navigator.userAgent) && !/CriOS|FxiOS/.test(navigator.userAgent);

const isPreview = () => {
  const h = window.location.hostname;
  return (
    h.includes("id-preview--") ||
    h.includes("lovableproject.com") ||
    h.includes("lovable.app") === false && h === "localhost"
  );
};

export default function InstallPrompt() {
  const [deferred, setDeferred] = useState<BIPEvent | null>(null);
  const [visible, setVisible] = useState(false);
  const [iosHint, setIosHint] = useState(false);

  useEffect(() => {
    if (isStandalone()) return;


    const onBIP = (e: Event) => {
      e.preventDefault();
      setDeferred(e as BIPEvent);
      setVisible(true);
    };
    window.addEventListener("beforeinstallprompt", onBIP);

    // iOS Safari: no beforeinstallprompt — show A2HS hint
    if (isIOS()) {
      const t = setTimeout(() => {
        setIosHint(true);
        setVisible(true);
      }, 2500);
      return () => {
        clearTimeout(t);
        window.removeEventListener("beforeinstallprompt", onBIP);
      };
    }

    return () => window.removeEventListener("beforeinstallprompt", onBIP);
  }, []);

  if (!visible) return null;

  const dismiss = () => {
    setVisible(false);
  };


  const install = async () => {
    if (!deferred) return;
    await deferred.prompt();
    await deferred.userChoice;
    setDeferred(null);
    setVisible(false);
  };

  return (
    <div
      role="dialog"
      aria-label="Install app"
      style={{
        position: "fixed",
        left: 12,
        right: 12,
        bottom: 12,
        zIndex: 9998,
        background: "hsl(var(--card, 0 0% 100%))",
        color: "hsl(var(--card-foreground, 0 0% 10%))",
        border: "1px solid hsl(var(--border, 0 0% 90%))",
        borderRadius: 14,
        boxShadow: "0 10px 30px rgba(0,0,0,.18)",
        padding: "12px 14px",
        display: "flex",
        alignItems: "center",
        gap: 12,
        maxWidth: 520,
        margin: "0 auto",
      }}
    >
      <img src="/favicon-192.png" alt="" width={40} height={40} style={{ borderRadius: 10 }} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontWeight: 700, fontSize: 14 }}>Install SGV Bills</div>
        <div style={{ fontSize: 12, opacity: 0.85 }}>
          {iosHint
            ? "Tap Share, then Add to Home Screen."
            : "Faster access, works like an app."}
        </div>
      </div>
      {!iosHint && (
        <button
          onClick={install}
          style={{
            background: "hsl(142 69% 30%)",
            color: "#fff",
            border: "none",
            borderRadius: 10,
            padding: "8px 12px",
            fontWeight: 600,
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
            cursor: "pointer",
          }}
        >
          <Download size={16} /> Install
        </button>
      )}
      <button
        aria-label="Dismiss"
        onClick={dismiss}
        style={{
          background: "transparent",
          border: "none",
          padding: 6,
          cursor: "pointer",
          color: "inherit",
          opacity: 0.7,
        }}
      >
        <X size={18} />
      </button>
    </div>
  );
}
