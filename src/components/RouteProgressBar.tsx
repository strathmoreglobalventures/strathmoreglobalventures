import { useEffect, useRef, useState, useCallback } from 'react';
import { useLocation } from 'react-router-dom';

const RouteProgressBar = () => {
  const location = useLocation();
  const [progress, setProgress] = useState(0);
  const [visible, setVisible] = useState(false);
  const isFirstNav = useRef(true);

  const startLoading = useCallback(() => {
    setVisible(true);
    setProgress(0);

    requestAnimationFrame(() => setProgress(0.3));
    const t1 = setTimeout(() => setProgress(0.6), 80);
    const t2 = setTimeout(() => setProgress(0.85), 160);
    const t3 = setTimeout(() => {
      setProgress(1);
      setTimeout(() => setVisible(false), 120);
    }, 250);

    return () => { clearTimeout(t1); clearTimeout(t2); clearTimeout(t3); };
  }, []);

  useEffect(() => {
    // Skip the first mount — there is no "navigation" to indicate on the
    // initial page load and rendering the bar adds work to the LCP frame.
    if (isFirstNav.current) {
      isFirstNav.current = false;
      return;
    }
    return startLoading();
  }, [location.pathname, startLoading]);

  if (!visible) return null;

  return (
    <div
      className="fixed top-0 left-0 right-0 z-[9999] h-[3px] pointer-events-none"
      style={{ opacity: progress >= 1 ? 0 : 1, transition: 'opacity 120ms ease-out' }}
    >
      <div
        className="h-full rounded-r-full will-change-transform"
        style={{
          transform: `scaleX(${progress})`,
          transformOrigin: 'left',
          transition: 'transform 150ms cubic-bezier(0.4, 0, 0.2, 1)',
          background: 'linear-gradient(90deg, hsl(142 70% 45%), hsl(142 70% 35%), hsl(210 80% 45%))',
          boxShadow: '0 0 12px hsl(142 70% 45% / 0.6), 0 0 4px hsl(142 70% 45% / 0.4)',
        }}
      />
    </div>
  );
};

export default RouteProgressBar;
