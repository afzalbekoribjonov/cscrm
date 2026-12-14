import { useEffect, useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

import { Button, IconButton, Spinner } from '@/components/ui';
import { useModalBehavior } from '@/components/ui/modal';

/**
 * Hujjatni ko'rish oynasi — butun ekran, tepada amallar.
 *
 * "PDF" — brauzerning chop etish oynasi: u yerda "PDF sifatida saqlash"
 * tanlanadi (kompyuter, Android va iPhone'da bir xil ishlaydi). Chop
 * etishda sahifaning qolgan hamma qismi yashiriladi (`body.cab-doc-open`),
 * faqat hujjat chiqadi. Oyna ochiq turganda yorliq nomi — fayl nomi:
 * brauzer PDF faylni shu nom bilan saqlaydi.
 */
export function DocViewer({
  title,
  subtitle,
  fileBase,
  ready,
  onClose,
  onExcel,
  excelBusy,
  children,
}: {
  title: string;
  subtitle: string;
  /** PDF fayl nomi (kengaytmasiz). */
  fileBase: string;
  /** Hujjat tayyor (aks holda "tayyorlanmoqda"). */
  ready: boolean;
  onClose: () => void;
  onExcel: () => void;
  excelBusy: boolean;
  children: ReactNode;
}) {
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement | null>(null);
  useModalBehavior({ open: true, onClose, dismissible: true, panelRef });

  useEffect(() => {
    document.body.classList.add('cab-doc-open');
    return () => document.body.classList.remove('cab-doc-open');
  }, []);

  useEffect(() => {
    const previous = document.title;
    document.title = fileBase;
    return () => {
      document.title = previous;
    };
  }, [fileBase]);

  return createPortal(
    <div
      ref={panelRef}
      className="cab-doc-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      tabIndex={-1}
    >
      <header className="cab-doc-bar">
        <IconButton icon="close" label="Yopish" noTooltip onClick={onClose} />
        <div className="cab-doc-bar__titles">
          <h2 id={titleId} className="cab-doc-bar__title">
            {title}
          </h2>
          <p className="cab-doc-bar__sub">{subtitle}</p>
        </div>
        <div className="cab-doc-bar__actions">
          <Button variant="outline" icon="download" disabled={!ready} loading={excelBusy} onClick={onExcel}>
            Excel
          </Button>
          <Button icon="doc" disabled={!ready} onClick={() => window.print()} title="Chop etish oynasida «PDF sifatida saqlash»ni tanlang">
            <span className="cab-doc-bar__long">PDF saqlash / chop etish</span>
            <span className="cab-doc-bar__short">PDF</span>
          </Button>
        </div>
      </header>
      <div className="cab-doc-stage">
        {ready ? (
          <>
            <p className="cab-doc-hint">
              PDF uchun: «PDF saqlash» → chop etish oynasida «PDF sifatida saqlash» (Save as PDF). Oyna chiqmasa (masalan, Telegram ichida
              ochilgan bo'lsa) — sahifani Chrome yoki Safari'da oching.
            </p>
            {children}
          </>
        ) : (
          <div className="cab-doc-wait" role="status">
            <Spinner />
            <p>Hisobot tayyorlanmoqda…</p>
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
