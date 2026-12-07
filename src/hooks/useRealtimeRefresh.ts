import { useEffect, useRef } from 'react';
import { supabase } from '@/integrations/supabase/client';

/**
 * Subscribe to realtime changes on one or more tables and call onRefresh when any change occurs.
 *
 * Also forces an instant refresh when:
 *  - the tab becomes visible again (phone unlocked / returned from bank app)
 *  - the window regains focus
 *  - the network reconnects
 *  - the realtime socket re-subscribes after a drop (catches missed events)
 *
 * Refresh calls are coalesced within a 120ms window so bursts of webhook-driven
 * row changes trigger a single re-fetch.
 */
export function useRealtimeRefresh(
  tables: string[],
  onRefresh: () => void,
  channelName?: string
) {
  const cb = useRef(onRefresh);
  cb.current = onRefresh;

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    let disposed = false;

    const refresh = () => {
      if (disposed) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => cb.current(), 120);
    };

    const name = channelName ?? `rt-${tables.join('-')}-${Date.now()}`;
    let channel = supabase.channel(name);
    tables.forEach(table => {
      channel = channel.on(
        'postgres_changes',
        { event: '*', schema: 'public', table },
        () => refresh()
      );
    });

    try {
      channel.subscribe((status) => {
        // On (re)connect, pull once so anything missed while offline lands now.
        if (status === 'SUBSCRIBED') refresh();
      });
    } catch {
      /* never let a subscription hiccup break the page */
    }

    const onVisible = () => {
      if (document.visibilityState === 'visible') refresh();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', refresh);
    window.addEventListener('online', refresh);

    return () => {
      disposed = true;
      if (timer) clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', refresh);
      window.removeEventListener('online', refresh);
      supabase.removeChannel(channel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}
