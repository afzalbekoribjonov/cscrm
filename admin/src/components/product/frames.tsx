import type { ReactNode } from 'react';

import { Icon } from '@/components/Icon';

/**
 * Telefon va brauzer ramkalari — saytdagi mahsulot ko'rinishlari uchun.
 *
 * Ramka ichidagi ekran — rasm emas, HTML nusxa (`screens.tsx`,
 * `CabinetMock.tsx`). Ekran o'quvchi dasturlar uchun u BITTA rasm
 * (`role="img"` va tavsif): ichidagi namunaviy raqam va ismlarni birma-bir
 * o'qib berishning foydasi yo'q, mazmunni yonidagi matn aytadi.
 */

export function PhoneFrame({
  label,
  children,
  className,
}: {
  label: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={className ? `pf ${className}` : 'pf'} role="img" aria-label={label}>
      <div className="pf__screen">
        <div className="pf__status" aria-hidden="true">
          <span>9:41</span>
          <span className="pf__camera" />
          <span className="pf__sys">
            <svg viewBox="0 0 16 16" fill="currentColor">
              <path d="M1.5 11.5h2v3h-2zM5.5 9h2v5.5h-2zM9.5 6.5h2v8h-2zM13.5 3.5h2v11h-2z" />
            </svg>
            <svg viewBox="0 0 16 16" fill="currentColor">
              <path d="M8 13.8 5.7 11.4a3.3 3.3 0 0 1 4.6 0L8 13.8ZM3.9 9.6 2.5 8.2a7.8 7.8 0 0 1 11 0l-1.4 1.4a5.8 5.8 0 0 0-8.2 0Z" />
            </svg>
            <svg viewBox="0 0 26 16" fill="currentColor">
              <rect x="1" y="3.5" width="20" height="9" rx="2.5" fill="none" stroke="currentColor" strokeWidth="1.4" />
              <rect x="3" y="5.5" width="14" height="5" rx="1.2" />
              <rect x="22.4" y="6.2" width="1.8" height="3.6" rx="0.9" />
            </svg>
          </span>
        </div>
        {children}
      </div>
    </div>
  );
}

export function BrowserFrame({
  url,
  label,
  className,
  children,
}: {
  url: string;
  label: string;
  /** Qo'shimcha klass, masalan `bf--doc` — telefonda balandroq ramka. */
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={className ? `bf ${className}` : 'bf'} role="img" aria-label={label}>
      <div className="bf__bar" aria-hidden="true">
        <span className="bf__dots">
          <i />
          <i />
          <i />
        </span>
        <span className="bf__url">
          <Icon name="lock" size={12} />
          {url}
        </span>
        <span />
      </div>
      <div className="bf__viewport">{children}</div>
    </div>
  );
}
