import { useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

import { IconButton } from '@/components/ui';
import { useModalBehavior } from '@/components/ui/modal';

/**
 * Tafsilot paneli — kompyuterda o'ng tomondan, telefonda pastdan.
 *
 * Bosh sahifadagi har bir blok faqat eng muhim 5–6 qatorni ko'rsatadi;
 * to'liq ro'yxat shu panelda, SAHIFALAB (cheksiz ro'yxat yo'q). Xatti-
 * harakati Dialog bilan bir xil: fokus ichida, orqa fon `inert`, Esc va
 * fon bosilganda yopiladi, fokus ochgan tugmaga qaytadi.
 */
export function Sheet({
  open,
  onClose,
  title,
  subtitle,
  actions,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const titleId = useId();
  const panelRef = useRef<HTMLElement | null>(null);
  useModalBehavior({ open, onClose, dismissible: true, panelRef });

  if (!open) return null;
  return createPortal(
    <div
      className="cab-sheet-overlay"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside
        ref={(el) => {
          panelRef.current = el;
        }}
        className="cab-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
      >
        <header className="cab-sheet__head">
          <div className="cab-sheet__titles">
            <h2 id={titleId} className="cab-sheet__title">
              {title}
            </h2>
            {subtitle && <p className="cab-sheet__subtitle">{subtitle}</p>}
          </div>
          {actions}
          <IconButton icon="close" label="Yopish" noTooltip onClick={onClose} />
        </header>
        <div className="cab-sheet__body">{children}</div>
      </aside>
    </div>,
    document.body,
  );
}
