import { Fragment, useMemo } from 'react';

import { highlight, type QueryTerm } from './search';

/** Qidiruvga mos so'zlarni `<mark>` bilan bo'yaydi (matn o'zgarmaydi). */
export function Highlight({ text, terms }: { text: string; terms: QueryTerm[] }) {
  const parts = useMemo(() => highlight(text, terms), [text, terms]);
  return (
    <>
      {parts.map((p, i) =>
        p.hit ? (
          <mark key={i} className="hc-mark">
            {p.text}
          </mark>
        ) : (
          <Fragment key={i}>{p.text}</Fragment>
        ),
      )}
    </>
  );
}
