import { useEffect, useState } from 'react';

import {
  Alert,
  Button,
  Card,
  Cluster,
  Field,
  Input,
  PageHeader,
  SkeletonText,
  Stack,
  useToast,
} from '@/components/ui';
import { api } from '@/lib/api';
import { formatDateTime } from '@/lib/admin-types';
import { useApi } from '@/lib/use-api';

interface SiteSettings {
  downloadUrl: string;
  version: string;
  sizeMb: number;
  note: string;
  updatedAt: number;
}

/**
 * Sayt sozlamalari — hozircha ilovaning ZAXIRA yuklab olish havolasi.
 *
 * Saytdagi «Yuklab olish» tugmasi ilovani Telegram bot orqali beradi
 * (botdagi so'nggi e'lon qilingan APK; versiya va hajm ham o'shandan).
 * Bu havola ixtiyoriy — Telegram'dan foydalanmaydiganlar uchun: kiritilsa,
 * yuklab olish sahifasida "to'g'ridan-to'g'ri yuklab olish" havolasi chiqadi.
 */
export function SettingsPage() {
  const toast = useToast();
  const { data: saved, error, loading, reload } = useApi(
    '/api/v1/admin/site-settings',
    (json) => (json as { settings: SiteSettings }).settings,
    { staleMs: Number.POSITIVE_INFINITY },
  );

  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [urlError, setUrlError] = useState<string>();

  /** Serverdagi qiymatlarni maydonlarga ko'chiradi. */
  useEffect(() => {
    if (!saved) return;
    setUrl(saved.downloadUrl);
  }, [saved]);

  if (error && !saved) {
    return (
      <>
        <PageHeader title="Sozlamalar" />
        <Alert
          tone="danger"
          title="Sozlamalarni yuklab bo'lmadi"
          action={
            <Button variant="outline" size="sm" icon="refresh" onClick={reload}>
              Qayta urinish
            </Button>
          }
        >
          {error}
        </Alert>
      </>
    );
  }

  const changed = saved !== null && url.trim() !== saved.downloadUrl;

  const save = async () => {
    const u = url.trim();
    // Server qoidasi bilan bir xil: faqat http(s) manzil.
    if (u && !/^https?:\/\/\S+$/i.test(u)) {
      setUrlError('Havola https:// bilan boshlansin.');
      return;
    }
    setUrlError(undefined);
    setBusy(true);
    setSaveError(null);
    try {
      // Versiya va hajm endi botdagi APK'dan olinadi — bu maydonlar
      // saytda ishlatilmaydi, shuning uchun tozalanadi.
      await api.put('/api/v1/admin/site-settings', {
        downloadUrl: u,
        version: '',
        sizeMb: 0,
        note: '',
      });
      toast.success('Saqlandi', 'Saytda darhol ko\'rinadi.');
      reload();
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : 'Saqlab bo\'lmadi.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeader title="Sozlamalar" description="Websaytning panel orqali boshqariladigan qismlari." />

      <div style={{ maxWidth: 680 }}>
        <Card
          title="Zaxira yuklab olish havolasi"
          description="Saytdagi «Yuklab olish» tugmasi ilovani Telegram bot orqali beradi — versiya va hajm botdagi so'nggi eʼlon qilingan APK'dan olinadi. Bu havola ixtiyoriy: Telegram'dan foydalanmaydiganlar uchun."
          footer={
            saved && saved.updatedAt > 0 ? (
              <span className="ui-note">Oxirgi o'zgarish: {formatDateTime(saved.updatedAt)}</span>
            ) : undefined
          }
        >
          {loading || !saved ? (
            <SkeletonText lines={5} />
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (changed && !busy) void save();
              }}
            >
              <Stack gap={4}>
                <Field
                  label="Havola"
                  optional
                  error={urlError}
                  hint="Kiritilsa, yuklab olish sahifasida «Faylni to'g'ridan-to'g'ri yuklab oling» havolasi chiqadi (masalan, Google Drive). Yangi APK chiqqanda uni ham almashtiring yoki bo'sh qoldiring."
                >
                  <Input
                    type="url"
                    inputMode="url"
                    placeholder="https://…"
                    value={url}
                    onChange={(e) => {
                      setUrl(e.target.value);
                      setUrlError(undefined);
                    }}
                  />
                </Field>
                {saveError && (
                  <Alert tone="danger" live>
                    {saveError}
                  </Alert>
                )}
                <Cluster gap={2}>
                  <Button type="submit" loading={busy} disabled={!changed}>
                    Saqlash
                  </Button>
                  {changed && (
                    <Button
                      variant="plain"
                      onClick={() => {
                        setUrl(saved.downloadUrl);
                        setUrlError(undefined);
                      }}
                    >
                      Bekor qilish
                    </Button>
                  )}
                </Cluster>
              </Stack>
            </form>
          )}
        </Card>
      </div>
    </>
  );
}
