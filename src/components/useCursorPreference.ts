import { useState, useSyncExternalStore } from 'react';
import type { User } from 'firebase/auth';

const desktop = window.matchMedia('(min-width: 1024px) and (hover: hover) and (pointer: fine)');
function subscribe(update: () => void) {
  desktop.addEventListener('change', update);
  return () => desktop.removeEventListener('change', update);
}

export function useCursorPreference(user: User | null) {
  const isDesktop = useSyncExternalStore(subscribe, () => desktop.matches);
  const [choice, setChoice] = useState<{
    owner: User;
    enabled: boolean;
    status: 'loaded' | 'saving' | 'saved' | 'error';
  } | null>(null);
  const current = choice?.owner === user ? choice : null;
  const enabled = current?.enabled ?? false;

  function load(value: boolean) {
    if (!user) return;
    setChoice(prev => prev?.owner === user && prev.status !== 'loaded'
      ? prev : { owner: user, enabled: value, status: 'loaded' });
  }

  async function save(next: boolean) {
    if (!user || current?.status === 'saving') return;
    const pending = { owner: user, enabled: next, status: 'saving' as const };
    setChoice(pending);
    try {
      // Use the same account that initiated the change, even if auth changes mid-request.
      const token = await user.getIdToken();
      const response = await fetch('/api/preferences', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ smoothCursor: next }),
        keepalive: true,
      });
      if (!response.ok) throw new Error('Save failed');
      setChoice(prev => prev === pending ? { ...pending, status: 'saved' } : prev);
    } catch {
      setChoice(prev => prev === pending ? { owner: user, enabled, status: 'error' } : prev);
    }
  }

  return { isDesktop, enabled, load, save, status: current?.status };
}
