import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent, type KeyboardEvent } from 'react';
import type { WidgetConfig } from './config';
import type { ChatEngine } from './engine';
import type { Row } from './feed';
import { Markdown } from './markdown';
import { T, opensAtText } from './texts';
import type { Action, Handoff } from './types';

export function App({ engine, config, onClose }: { engine: ChatEngine; config: WidgetConfig; onClose: () => void }) {
  const s = useSyncExternalStore(engine.subscribe, engine.get);
  const [draft, setDraft] = useState('');
  const feedRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const atBottom = useRef(true);

  const last = s.rows[s.rows.length - 1];
  useEffect(() => {
    const feed = feedRef.current;
    if (feed && atBottom.current) feed.scrollTop = feed.scrollHeight;
  }, [last?.id, last?.local, s.typing, s.handoff?.status, s.status]);

  // поле растёт под текст до 5 строк
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 120)}px`;
  }, [draft]);

  const submit = (e?: FormEvent) => {
    e?.preventDefault();
    if (!draft.trim() || s.status !== 'ready') return;
    engine.send(draft);
    setDraft('');
    atBottom.current = true;
  };
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) submit(e);
  };

  const start = s.rows.length === 0 ? s.start : [];

  return (
    <div className="chat" role="dialog" aria-label={config.title} onKeyDown={(e) => e.key === 'Escape' && onClose()}>
      <header className="head">
        <Avatar config={config} />
        <div className="who">
          <div className="title">{config.title}</div>
          {config.subtitle && (
            <div className="subtitle">
              <span className="dot" aria-hidden="true" />
              {config.subtitle}
            </div>
          )}
        </div>
        <button type="button" className="close" aria-label={T.close} onClick={onClose}>
          <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
            <path d="M2 2l10 10M12 2L2 12" />
          </svg>
        </button>
      </header>

      <div
        ref={feedRef}
        className="feed"
        role="log"
        aria-live="polite"
        onScroll={(e) => {
          const el = e.currentTarget;
          atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
        }}
      >
        {s.hasOlder && (
          <button type="button" className="older" onClick={() => void engine.loadOlder()}>
            {T.older}
          </button>
        )}
        {config.greeting && !s.hasOlder && (
          <div className="row in">
            <div className="bubble">
              <p>{config.greeting}</p>
            </div>
          </div>
        )}
        {s.rows.map((row) => (
          <RowView key={row.id} row={row} active={row.id === s.activeId && !s.typing} engine={engine} />
        ))}
        {s.typing && (
          <div className="row in">
            <div className="bubble typing" aria-label={T.typing}>
              <span />
              <span />
              <span />
            </div>
          </div>
        )}
        {start.length > 0 && !s.typing && (
          <div className="chips">
            {start.map((q) => (
              <button key={q.id} type="button" className="chip" onClick={() => engine.send('', { kind: 'quick_reply', id: q.id, payload: q.payload })}>
                {q.label}
              </button>
            ))}
          </div>
        )}
        {s.status === 'loading' && <p className="state">{T.loading}</p>}
        {s.status === 'unavailable' && <p className="state">{T.unavailable}</p>}
        {s.status === 'error' && (
          <p className="state">
            {T.error}{' '}
            <button type="button" className="link" onClick={engine.retry}>
              {T.retry}
            </button>
          </p>
        )}
      </div>

      <HandoffNote handoff={s.handoff} />
      {s.notice && <div className="notice">{s.notice === 'busy' ? T.busy : T.offline}</div>}

      <form className="input" onSubmit={submit}>
        <div className="field">
          <textarea
            ref={inputRef}
            rows={1}
            value={draft}
            maxLength={s.textMax}
            placeholder={config.placeholder}
            aria-label={config.placeholder}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={onKey}
            disabled={s.status !== 'ready'}
          />
          <button type="submit" className="send" aria-label={T.send} disabled={!draft.trim() || s.status !== 'ready'}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M5 12h14M13 6l6 6-6 6" />
            </svg>
          </button>
        </div>
      </form>
    </div>
  );
}

function Avatar({ config }: { config: WidgetConfig }) {
  const [broken, setBroken] = useState(false);
  if (config.logo && !broken) return <img className="avatar" src={config.logo} alt="" width={44} height={44} onError={() => setBroken(true)} />;
  return (
    <span className="avatar letter" aria-hidden="true">
      {config.title.trim().charAt(0).toUpperCase() || '?'}
    </span>
  );
}

function HandoffNote({ handoff }: { handoff: Handoff | null }) {
  if (!handoff) return null;
  if (handoff.status === 'waiting')
    return <div className="handoff">{handoff.after_hours ? `${T.handoffAfterHours} ${opensAtText(handoff.opens_at)}.` : T.handoffWaiting}</div>;
  if (handoff.status === 'in_progress') return <div className="handoff">{T.handoffProgress}</div>;
  return null;
}

function RowView({ row, active, engine }: { row: Row; active: boolean; engine: ChatEngine }) {
  const m = row.message;
  const role = m?.sender_role;
  const mine = role === 'client';
  const cards = row.cards ?? [];
  const replies = active ? (row.quick_replies ?? []) : [];
  const actions = (row.actions ?? []).filter((a) => a.type === 'url' || a.type === 'phone');
  const images = (row.attachments ?? []).filter((a) => a.type === 'image' && (a.preview_url || a.url));
  return (
    <>
      {row.status_banner && <div className={`banner ${row.status_banner.type}`}>{row.status_banner.text}</div>}
      {m && role === 'system' && <p className="system">{m.text}</p>}
      {m && role !== 'system' && (
        <div className={`row ${mine ? 'out' : 'in'}`}>
          <div className={`bubble${row.local === 'sending' ? ' pending' : ''}`}>
            {role === 'specialist' && <div className="author">{m.sender_label || T.specialist}</div>}
            {images.length > 0 && (
              <div className="photos">
                {images.map((a) => (
                  <a key={a.id} href={a.url ?? a.preview_url} target="_blank" rel="noopener noreferrer">
                    <img src={a.preview_url ?? a.url} alt={T.photo} loading="lazy" />
                  </a>
                ))}
              </div>
            )}
            {m.text && (mine ? <p className="plain">{m.text}</p> : <Markdown text={m.text} />)}
          </div>
        </div>
      )}
      {row.local === 'failed' && row.client_message_id && (
        <div className="failed">
          {T.failed}{' '}
          <button type="button" className="link" onClick={() => engine.resend(row.client_message_id as string)}>
            {T.resend}
          </button>
        </div>
      )}
      {cards.length > 0 && (
        <div className="cards">
          {cards.map((c) => (
            <button
              key={c.id}
              type="button"
              className="card"
              disabled={!active || !c.payload}
              onClick={() => c.payload && engine.send('', { kind: 'card', id: c.id, payload: c.payload })}
            >
              <span className="card-title">{c.title}</span>
              {c.subtitle && <span className="card-sub">{c.subtitle}</span>}
              {c.badge && <span className="badge">{c.badge}</span>}
            </button>
          ))}
        </div>
      )}
      {actions.length > 0 && (
        <div className="chips">
          {actions.map((a) => (
            <ActionLink key={a.id} action={a} />
          ))}
        </div>
      )}
      {replies.length > 0 && (
        <div className="chips">
          {replies.map((q) => (
            <button key={q.id} type="button" className="chip" onClick={() => engine.send('', { kind: 'quick_reply', id: q.id, payload: q.payload })}>
              {q.label}
            </button>
          ))}
        </div>
      )}
    </>
  );
}

function ActionLink({ action }: { action: Action }) {
  const href = action.type === 'phone' ? (/^\+?[0-9]{5,16}$/.test(action.target) ? `tel:${action.target}` : null) : /^https:\/\//i.test(action.target) ? action.target : null;
  if (!href) return null;
  return (
    <a className="chip" href={href} target={action.type === 'url' ? '_blank' : undefined} rel="noopener noreferrer">
      {action.label}
    </a>
  );
}
