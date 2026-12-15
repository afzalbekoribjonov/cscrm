import { Fragment } from 'react';

import { Icon, type IconName } from '@/components/Icon';

import { Inline } from './inline';
import type { Block } from './types';

const NOTE: Record<'tip' | 'info' | 'warning', { label: string; icon: IconName }> = {
  tip: { label: 'Maslahat', icon: 'sparkle' },
  info: { label: "Ma'lumot", icon: 'info' },
  warning: { label: 'Diqqat', icon: 'alert' },
};

/**
 * Maqola matni. `anchors` — sarlavha bloklari uchun `id` (mundarija va
 * "shu bo'limga havola" uchun), blok tartib raqami bo'yicha.
 */
export function ArticleBody({ blocks, anchors }: { blocks: Block[]; anchors: Map<number, string> }) {
  return (
    <div className="hc-body">
      {blocks.map((b, i) => (
        <Fragment key={i}>{renderBlock(b, anchors.get(i))}</Fragment>
      ))}
    </div>
  );
}

function renderBlock(b: Block, anchor?: string) {
  switch (b.type) {
    case 'p':
      return (
        <p>
          <Inline text={b.text} />
        </p>
      );
    case 'h':
      return (
        <h2 id={anchor}>
          <Inline text={b.text} />
          {anchor && (
            <a className="hc-anchor" href={`#${anchor}`} aria-label={`«${b.text}» bo'limiga havola`}>
              #
            </a>
          )}
        </h2>
      );
    case 'steps':
      return (
        <ol className="hc-steps">
          {b.items.map((item, i) => (
            <li key={i}>
              <Inline text={item} />
            </li>
          ))}
        </ol>
      );
    case 'list':
      return (
        <ul className="hc-list">
          {b.items.map((item, i) => (
            <li key={i}>
              <Inline text={item} />
            </li>
          ))}
        </ul>
      );
    case 'path':
      // Tartibli ro'yxat: ekran o'quvchi "1-qadam, 2-qadam" deb o'qiydi,
      // strelkalar esa faqat ko'z uchun (CSS).
      return (
        <div className="hc-path">
          <span className="hc-path__label" aria-hidden="true">
            Yo&apos;l
          </span>
          <ol aria-label="Ilovadagi yo'l">
            {b.items.map((item, i) => (
              <li key={i}>{item}</li>
            ))}
          </ol>
        </div>
      );
    case 'note': {
      const n = NOTE[b.tone];
      return (
        <aside className={`hc-note hc-note--${b.tone}`} role="note">
          <span className="hc-note__icon" aria-hidden="true">
            <Icon name={n.icon} size={20} />
          </span>
          <p>
            <span className="hc-note__label">{n.label}</span>
            <Inline text={b.text} />
          </p>
        </aside>
      );
    }
    case 'table':
      return (
        <div className="hc-table-wrap">
          <table className="hc-table">
            <thead>
              <tr>
                <th scope="col">{b.head[0]}</th>
                <th scope="col">{b.head[1]}</th>
              </tr>
            </thead>
            <tbody>
              {b.rows.map(([k, v], i) => (
                <tr key={i}>
                  <th scope="row">
                    <Inline text={k} />
                  </th>
                  <td>
                    <Inline text={v} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
  }
}
