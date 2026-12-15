import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';

/**
 * Yordamchi oynasini istalgan joydan ochish uchun: "Yordamchidan
 * so'rash" tugmasi, natija topilmagan qidiruv va hokazo.
 *
 * `ask` — oyna ochilishi bilan shu savol yuboriladi (masalan, qidiruvda
 * topilmagan so'rov yordamchiga o'tkaziladi).
 */
interface AssistantApi {
  isOpen: boolean;
  open: (ask?: string) => void;
  close: () => void;
  /** Ochilganda yuborilishi kerak bo'lgan savol (bir marta olinadi). */
  takePending: () => string | null;
}

const Ctx = createContext<AssistantApi | null>(null);

export function AssistantProvider({ children }: { children: ReactNode }) {
  const [isOpen, setOpen] = useState(false);
  const [pending, setPending] = useState<string | null>(null);

  const open = useCallback((ask?: string) => {
    if (ask?.trim()) setPending(ask.trim());
    setOpen(true);
  }, []);
  const close = useCallback(() => setOpen(false), []);
  const takePending = useCallback(() => {
    const p = pending;
    if (p !== null) setPending(null);
    return p;
  }, [pending]);

  const api = useMemo(() => ({ isOpen, open, close, takePending }), [isOpen, open, close, takePending]);
  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}

export function useAssistant(): AssistantApi {
  const api = useContext(Ctx);
  if (!api) throw new Error('useAssistant faqat AssistantProvider ichida ishlaydi.');
  return api;
}
