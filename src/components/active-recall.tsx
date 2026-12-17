'use client';

import { createContext, useContext, useState, useSyncExternalStore, type ReactNode } from 'react';

const Recall = createContext<boolean | null>(false);
const modeKey = 'sensei:active-recall';
function subscribe(refresh: () => void) {
  window.addEventListener('storage', refresh);
  return () => window.removeEventListener('storage', refresh);
}
function pending() { return null; }
function usePreference(key: string) {
  const [fallback, setFallback] = useState<string>();
  const value = useSyncExternalStore(subscribe, () => {
    try { return localStorage.getItem(key) ?? ''; }
    catch { return ''; }
  }, pending);
  function save(next: string) {
    try {
      if (next) localStorage.setItem(key, next);
      else localStorage.removeItem(key);
      window.dispatchEvent(new Event('storage'));
      setFallback(undefined);
    } catch { setFallback(next); }
  }
  return { value: fallback ?? value, save, temporary: fallback !== undefined };
}

export function RecallMode({ children }: { children: ReactNode }) {
  const mode = usePreference(modeKey);
  const active = mode.value === 'on';
  return <>
    <div className="recall-bar">
      <button type="button" className="secondary" aria-pressed={active} disabled={mode.value === null}
        onClick={() => mode.save(active ? '' : 'on')}>Active recall</button>
      <span>{active ? 'Answers hidden until you reveal them.' : 'Hide answers to test yourself.'}</span>
      {mode.temporary && <span>Browser storage unavailable. This change is temporary.</span>}
    </div>
    <Recall.Provider key={String(mode.value)} value={mode.value === null ? null : active}>{children}</Recall.Provider>
  </>;
}

export function RecallAnswer({ children, kind }: { children: ReactNode; kind: string }) {
  const active = useContext(Recall);
  const [shown, setShown] = useState(false);
  if (active === null) return null;
  if (!active) return children;
  return <>
    <div className="recall-bar">
      <span>Recall the {kind === 'grammar' ? 'meaning, formation and an example' : 'reading, meaning and an example'}.</span>
      <button aria-expanded={shown} onClick={() => setShown(!shown)}>{shown ? 'Hide answer' : 'Reveal answer'}</button>
    </div>
    {shown && children}
  </>;
}

export function RecallRow({ children, title }: { children: ReactNode; title: string }) {
  const active = useContext(Recall);
  const [shown, setShown] = useState(false);
  if (active === false) return children;
  return <div className="recall-row" data-concealed={!shown}>
    {children}
    <button className="secondary" aria-expanded={shown} aria-label={`${shown ? 'Hide' : 'Reveal'} answer for ${title}`}
      onClick={() => setShown(!shown)}>{shown ? 'Hide' : 'Reveal'}</button>
  </div>;
}

export function StudyExamples({ itemId, entries }: {
  itemId: string; entries: { id: string; eligible: boolean; block: ReactNode }[];
}) {
  const favourite = usePreference('sensei:signature:' + itemId);
  const pinned = entries.find(entry => entry.eligible && entry.id === favourite.value);
  const ordered = pinned ? [pinned, ...entries.filter(entry => entry !== pinned)] : entries;
  return <>
    {entries.some(entry => entry.eligible) && <p className="muted">Star one example to keep it first in this browser.</p>}
    {favourite.temporary && <p role="status">Browser storage unavailable. This change is temporary.</p>}
    {ordered.map(entry => <div key={entry.id} className={entry === pinned ? 'signature-example' : undefined}>
      {entry.block}
      {entry.eligible && <button className="secondary" aria-pressed={entry === pinned}
        onClick={() => favourite.save(entry === pinned ? '' : entry.id)}>
        {entry === pinned ? '★ Signature sentence · Remove' : '☆ Set as signature sentence'}
      </button>}
    </div>)}
  </>;
}
