import { Fragment, type ReactNode } from 'react';

/**
 * Подмножество Markdown ответов ассистента (как во Flutter-пакете): абзацы, **жирный**, списки `-`/`1.`, ссылки
 * `[текст](https://…)`, голые `https://…` и `tel:`. HTML не исполняется: всё — текстовые узлы React.
 * Сервер экранирует `& < >` в тексте ассистента и специалиста — возвращаем символы (`&amp;` последним).
 */

export function decodeServerEntities(text: string): string {
  if (!text.includes('&')) return text;
  return text.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
}

export function allowedUrl(url: string): boolean {
  return /^https:\/\/[^\s]+$/i.test(url) || /^tel:\+?[0-9]{5,16}$/.test(url);
}

const INLINE = /\*\*(.+?)\*\*|\[([^\]]+)\]\(([^)\s]+)\)|(https:\/\/[^\s<>()]+|tel:\+?[0-9]{5,16})/g;
const TRAILING = '.,;:!?)';
const PHONE = /(?<![\d+])(\+7|8)[\s(-]*\d{3}[\s)-]*\d{3}[\s-]*\d{2}[\s-]*\d{2}(?!\d)/g;

function link(url: string, text: string, key: number): ReactNode {
  return allowedUrl(url) ? (
    <a key={key} href={url} target={url.startsWith('tel:') ? undefined : '_blank'} rel="noopener noreferrer">
      {text}
    </a>
  ) : (
    <Fragment key={key}>{text}</Fragment>
  );
}

/** Телефоны `+7 …`/`8 …` в обычном тексте — ссылки `tel:`. */
function phones(text: string, keyBase: number): ReactNode[] {
  const out: ReactNode[] = [];
  let pos = 0;
  let k = 0;
  for (const m of text.matchAll(PHONE)) {
    const start = m.index ?? 0;
    if (start > pos) out.push(text.slice(pos, start));
    let digits = m[0].replace(/\D/g, '');
    if (digits.startsWith('8')) digits = `7${digits.slice(1)}`;
    out.push(link(`tel:+${digits}`, m[0], keyBase * 1000 + k++));
    pos = start + m[0].length;
  }
  if (pos < text.length) out.push(text.slice(pos));
  return out;
}

export function inline(text: string): ReactNode[] {
  const out: ReactNode[] = [];
  let pos = 0;
  let k = 0;
  for (const m of text.matchAll(INLINE)) {
    const start = m.index ?? 0;
    if (start > pos) out.push(...phones(text.slice(pos, start), k++));
    if (m[1] !== undefined) out.push(<strong key={`b${k++}`}>{m[1]}</strong>);
    else if (m[2] !== undefined) out.push(link(m[3], m[2], k++));
    else {
      let url = m[4];
      let tail = '';
      while (url && TRAILING.includes(url[url.length - 1])) {
        tail = url[url.length - 1] + tail;
        url = url.slice(0, -1);
      }
      out.push(link(url, url, k++));
      if (tail) out.push(tail);
    }
    pos = start + m[0].length;
  }
  if (pos < text.length) out.push(...phones(text.slice(pos), k++));
  return out;
}

type Block = { kind: 'p'; text: string } | { kind: 'ul' | 'ol'; items: { mark: string; text: string }[] };

export function blocks(text: string): Block[] {
  const out: Block[] = [];
  let para: string[] = [];
  const flush = () => {
    if (para.length) out.push({ kind: 'p', text: para.join('\n') });
    para = [];
  };
  const pushItem = (kind: 'ul' | 'ol', mark: string, value: string) => {
    flush();
    const last = out[out.length - 1];
    if (last && last.kind === kind) last.items.push({ mark, text: value });
    else out.push({ kind, items: [{ mark, text: value }] });
  };
  for (const line of text.replace(/\r\n/g, '\n').split('\n')) {
    const bullet = /^\s*[-*•]\s+(.*)$/.exec(line);
    const number = /^\s*(\d{1,3})[.)]\s+(.*)$/.exec(line);
    if (!line.trim()) flush();
    else if (bullet) pushItem('ul', '•', bullet[1]);
    else if (number) pushItem('ol', `${number[1]}.`, number[2]);
    else para.push(line);
  }
  flush();
  return out;
}

export function Markdown({ text }: { text: string }) {
  return (
    <>
      {blocks(decodeServerEntities(text)).map((b, i) =>
        b.kind === 'p' ? (
          <p key={i}>{inline(b.text)}</p>
        ) : (
          <ul key={i} className={b.kind === 'ol' ? 'ol' : undefined}>
            {b.items.map((it, j) => (
              <li key={j}>
                <span className="mark" aria-hidden="true">
                  {it.mark}
                </span>
                <span>{inline(it.text)}</span>
              </li>
            ))}
          </ul>
        ),
      )}
    </>
  );
}
