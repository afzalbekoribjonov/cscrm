import { useEffect, useState } from 'react';

import {
  Alert,
  Badge,
  Button,
  Card,
  Checkbox,
  ConfirmDialog,
  Dialog,
  EmptyState,
  ExternalButton,
  Field,
  FormDialog,
  Input,
  ListSkeleton,
  PageHeader,
  Stack,
  Textarea,
  useToast,
} from '@/components/ui';
import { Icon } from '@/components/Icon';
import { api, ApiError } from '@/lib/api';
import {
  audienceLabel,
  formatDuration,
  formatFileSize,
  isAudienceValid,
  type Audience,
} from '@/lib/audience';
import { formatDay, formatRelative } from '@/lib/dates';
import { useApi } from '@/lib/use-api';

import { AudiencePicker, StylePicker, type MessageStyle } from './AudiencePicker';

interface BotStatus {
  configured: boolean;
  username: string | null;
  botUrl: string | null;
  webhook: {
    ok: boolean;
    pending: number;
    lastError: string | null;
    lastErrorAt: number | null;
  } | null;
}

interface BotAdmin {
  id: number;
  name: string;
  username: string | null;
  linkedAt: number;
}

export interface BotVideo {
  id: string;
  title: string;
  audience: Audience;
  published: boolean;
  publishedAt: number | null;
  createdAt: number;
  duration: number | null;
  size: number | null;
  url: string | null;
  /** Saytdagi dars kaliti: video izohidagi #teg. */
  key: string | null;
}

export interface BotRelease {
  id: string;
  version: string;
  build: number;
  notes: string;
  fileName: string;
  size: number | null;
  createdAt: number;
  publishedAt: number | null;
}

export interface BotData {
  status: BotStatus;
  admins: BotAdmin[];
  videos: BotVideo[];
  releases: BotRelease[];
  latestBuild: number | null;
  canLink: boolean;
}

function copy(text: string, toast: ReturnType<typeof useToast>) {
  navigator.clipboard
    .writeText(text)
    .then(() => toast.success('Havola nusxalandi'))
    .catch(() => toast.error('Nusxalab bo\'lmadi', text));
}

/**
 * Telegram bot: qo'llanma videolari va ilovaning yangi versiyalari.
 *
 * Fayllar botga TELEGRAM orqali yuklanadi (video — izohi bilan, APK —
 * `build_apk.sh` bergan nom bilan), bu sahifada esa ular boshqariladi:
 * kimga ko'rinishi, e'lon qilish, havolalar.
 */
export function BotPage() {
  const toast = useToast();
  const { data, error, loading, refreshing, reload } = useApi(
    '/api/v1/admin/bot',
    (json) => json as BotData,
    { staleMs: 15_000 },
  );

  const [link, setLink] = useState<{ url: string; expiresAt: number } | null>(null);
  const [linking, setLinking] = useState(false);
  const [unlinking, setUnlinking] = useState<BotAdmin | null>(null);
  const [editing, setEditing] = useState<BotVideo | null>(null);
  const [publishing, setPublishing] = useState<BotVideo | null>(null);
  const [hiding, setHiding] = useState<BotVideo | null>(null);
  const [removingVideo, setRemovingVideo] = useState<BotVideo | null>(null);
  const [releasing, setReleasing] = useState<BotRelease | null>(null);
  const [removingRelease, setRemovingRelease] = useState<BotRelease | null>(null);

  const createLink = async () => {
    setLinking(true);
    try {
      const res = await api.post<{ url: string; expiresAt: number }>('/api/v1/admin/bot/link', {});
      setLink({ url: res.url, expiresAt: res.expiresAt });
    } catch (e) {
      toast.error('Havola yaratilmadi', e instanceof ApiError ? e.message : undefined);
    } finally {
      setLinking(false);
    }
  };

  return (
    <>
      <PageHeader
        title="Telegram bot"
        description="Qoʻllanma videolari va ilovaning yangi versiyalari shu botda saqlanadi. Ilovadagi tugmalar botga olib boradi."
        actions={
          <Button variant="outline" size="sm" icon="refresh" loading={refreshing} onClick={reload}>
            Yangilash
          </Button>
        }
      />

      {loading ? (
        <Card>
          <ListSkeleton rows={4} />
        </Card>
      ) : error && !data ? (
        <Alert
          tone="danger"
          action={
            <Button variant="outline" size="sm" icon="refresh" onClick={reload}>
              Qayta urinish
            </Button>
          }
        >
          {error}
        </Alert>
      ) : data && !data.status.configured ? (
        <Card title="Bot ulanmagan">
          <Stack gap={4}>
            <p className="ui-note">
              Bot tokeni serverda yoʻq — shuning uchun ilovada «Videoni koʻrish» va «Yuklab olish»
              tugmalari chiqmaydi. Qolgan hammasi (xabarlar, push) odatdagidek ishlaydi.
            </p>
            <ol className="ui-steps">
              <li>
                Render → servis → <b>Environment</b> → <code>TELEGRAM_BOT_TOKEN</code> qoʻshing (BotFather
                bergan token).
              </li>
              <li>Servis oʻzi qayta ishga tushadi va webhook oʻrnatiladi.</li>
              <li>Shu sahifani yangilang — bot holati chiqadi.</li>
            </ol>
          </Stack>
        </Card>
      ) : data ? (
        <Stack gap={4}>
          <StatusCard
            data={data}
            linking={linking}
            onLink={createLink}
            onUnlink={setUnlinking}
            onCopy={(url) => copy(url, toast)}
          />
          <VideosCard
            videos={data.videos}
            onEdit={setEditing}
            onPublish={setPublishing}
            onHide={setHiding}
            onRemove={setRemovingVideo}
            onCopy={(url) => copy(url, toast)}
          />
          <ReleasesCard
            releases={data.releases}
            latestBuild={data.latestBuild}
            onPublish={setReleasing}
            onRemove={setRemovingRelease}
          />
        </Stack>
      ) : null}

      <Dialog
        open={link !== null}
        onClose={() => setLink(null)}
        icon="send"
        title="Telegram hisobini bogʻlash"
        description="Havolani Telegram oʻrnatilgan telefonda yoki kompyuterda oching va «Start» tugmasini bosing."
        footer={
          <Button variant="plain" onClick={() => setLink(null)}>
            Yopish
          </Button>
        }
      >
        {link && (
          <Stack gap={3}>
            <ExternalButton href={link.url} icon="send" block>
              Telegramda ochish
            </ExternalButton>
            <Button variant="outline" icon="copy" block onClick={() => copy(link.url, toast)}>
              Havolani nusxalash
            </Button>
            <p className="ui-note">
              Havola bir marta ishlaydi va {formatRelative(link.expiresAt)} eskiradi. Bogʻlangan hisob botga
              video va APK yuklay oladi — havolani boshqaga bermang.
            </p>
          </Stack>
        )}
      </Dialog>

      <ConfirmDialog
        open={unlinking !== null}
        onClose={() => setUnlinking(null)}
        tone="danger"
        icon="send"
        title="Boshqaruvchini uzish"
        description={unlinking ? unlinking.name : undefined}
        consequences={['U endi botga video va APK yuklay olmaydi.', 'Avval yuklaganlari saqlanib qoladi.']}
        confirmLabel="Uzish"
        onConfirm={async () => {
          if (!unlinking) return;
          await api.del(`/api/v1/admin/bot/admins/${unlinking.id}`);
          toast.success('Boshqaruvchi uzildi', unlinking.name);
          reload();
        }}
      />

      <VideoEditDialog
        video={editing}
        onClose={() => setEditing(null)}
        onSaved={() => {
          toast.success('Saqlandi');
          reload();
        }}
      />

      <VideoPublishDialog
        video={publishing}
        onClose={() => setPublishing(null)}
        onDone={(announced) => {
          toast.success('Video eʼlon qilindi', announced ? 'Xabar ham yuborildi' : undefined);
          reload();
        }}
      />

      <ConfirmDialog
        open={hiding !== null}
        onClose={() => setHiding(null)}
        icon="play"
        title="Qoʻllanmadan olib tashlash"
        description={hiding ? `«${hiding.title}»` : undefined}
        consequences={[
          'Video ilovadagi «Qoʻllanma» roʻyxatidan yoʻqoladi.',
          'Botda saqlanib qoladi — istalgan payt qayta eʼlon qilish mumkin.',
        ]}
        confirmLabel="Olib tashlash"
        onConfirm={async () => {
          if (!hiding) return;
          await api.patch(`/api/v1/admin/bot/videos/${hiding.id}`, { published: false });
          toast.success('Qoʻllanmadan olib tashlandi');
          reload();
        }}
      />

      <ConfirmDialog
        open={removingVideo !== null}
        onClose={() => setRemovingVideo(null)}
        tone="danger"
        icon="trash"
        title="Videoni oʻchirish"
        description={removingVideo ? `«${removingVideo.title}»` : undefined}
        consequences={[
          'Video ilovadan ham, botdan ham ochilmaydi.',
          'Bu videoga ishora qilgan xabarlardagi tugma yoʻqoladi (xabarning oʻzi qoladi).',
        ]}
        confirmLabel="Oʻchirish"
        onConfirm={async () => {
          if (!removingVideo) return;
          await api.del(`/api/v1/admin/bot/videos/${removingVideo.id}`);
          toast.success('Video oʻchirildi');
          reload();
        }}
      />

      <ConfirmDialog
        open={releasing !== null}
        onClose={() => setReleasing(null)}
        icon="download"
        title="Yangi versiyani eʼlon qilish"
        description={releasing ? `CSCRM ${releasing.version} (${releasing.build})` : undefined}
        consequences={[
          'Eski versiyadagi barcha telefonlarga bildirishnoma boradi — uni qaytarib boʻlmaydi.',
          'Ilovadagi 🔔 Xabarlar boʻlimida «Yangi versiya — Yuklab olish» kartasi chiqadi.',
          'APK shu botdan yuklab olinadi.',
        ]}
        confirmLabel="Eʼlon qilish"
        onConfirm={async () => {
          if (!releasing) return;
          const res = await api.post<{ sent: number }>(`/api/v1/admin/bot/releases/${releasing.id}/publish`, {});
          toast.success('Versiya eʼlon qilindi', `${res.sent} ta telefonga bildirishnoma ketdi`);
          reload();
        }}
      />

      <ConfirmDialog
        open={removingRelease !== null}
        onClose={() => setRemovingRelease(null)}
        tone="danger"
        icon="trash"
        title="Versiyani oʻchirish"
        description={removingRelease ? `CSCRM ${removingRelease.version} (${removingRelease.build})` : undefined}
        consequences={['Eʼlon qilinmagan versiya roʻyxatdan oʻchadi. Kerak boʻlsa APKni botga qayta yuboring.']}
        confirmLabel="Oʻchirish"
        onConfirm={async () => {
          if (!removingRelease) return;
          await api.del(`/api/v1/admin/bot/releases/${removingRelease.id}`);
          toast.success('Versiya oʻchirildi');
          reload();
        }}
      />
    </>
  );
}

function StatusCard({
  data,
  linking,
  onLink,
  onUnlink,
  onCopy,
}: {
  data: BotData;
  linking: boolean;
  onLink: () => void;
  onUnlink: (admin: BotAdmin) => void;
  onCopy: (url: string) => void;
}) {
  const { status, admins } = data;
  const webhook = status.webhook;
  return (
    <Card
      title="Bot holati"
      actions={
        status.botUrl ? (
          <ExternalButton href={status.botUrl} variant="outline" size="sm" icon="send">
            @{status.username}
          </ExternalButton>
        ) : undefined
      }
    >
      <Stack gap={4}>
        <div className="ui-media__head">
          {!status.username ? (
            <Badge tone="danger">Telegram javob bermayapti</Badge>
          ) : !webhook ? (
            <Badge tone="warning">Holatni olib boʻlmadi</Badge>
          ) : webhook.ok && !webhook.lastError ? (
            <Badge tone="success">Ishlayapti</Badge>
          ) : webhook.ok ? (
            <Badge tone="warning">Ishlayapti, oxirgi xato bor</Badge>
          ) : (
            <Badge tone="danger">Webhook oʻrnatilmagan</Badge>
          )}
          {webhook && webhook.pending > 0 && (
            <span className="ui-note">Navbatda: {webhook.pending} ta yangilanish</span>
          )}
        </div>
        {webhook?.lastError && (
          <Alert tone="warning">
            Oxirgi xato{webhook.lastErrorAt ? ` (${formatRelative(webhook.lastErrorAt)})` : ''}:{' '}
            {webhook.lastError}
          </Alert>
        )}
        {webhook && !webhook.ok && (
          <p className="ui-note">
            Webhook server ishga tushganda oʻrnatiladi. Render servisini qayta ishga tushiring
            (Manual Deploy → Restart).
          </p>
        )}

        <div>
          <p className="ui-field__label">Botni boshqaruvchilar (Telegram)</p>
          {admins.length === 0 ? (
            <p className="ui-note">
              Hali hech kim bogʻlanmagan. Video va APK yuklash uchun Telegram hisobingizni bogʻlang.
            </p>
          ) : (
            <ul className="ui-media">
              {admins.map((a) => (
                <li key={a.id}>
                  <div className="ui-media__head">
                    <Icon name="people" size={18} />
                    <p className="ui-media__title">{a.name}</p>
                    {a.username && <span className="ui-note">@{a.username}</span>}
                    <span className="ui-feed__time">{formatDay(a.linkedAt)}</span>
                  </div>
                  {data.canLink && (
                    <div className="ui-media__actions">
                      <Button variant="plain" size="sm" icon="close" onClick={() => onUnlink(a)}>
                        Uzish
                      </Button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>

        {!data.canLink && (
          <p className="ui-note">Telegram hisobini faqat bosh administrator bogʻlay oladi.</p>
        )}
        <div className="ui-media__actions">
          {data.canLink && (
            <Button icon="send" loading={linking} onClick={onLink}>
              Telegram hisobini bogʻlash
            </Button>
          )}
          {status.botUrl && (
            <Button variant="outline" icon="copy" onClick={() => onCopy(status.botUrl!)}>
              Bot havolasini nusxalash
            </Button>
          )}
        </div>
      </Stack>
    </Card>
  );
}

function VideosCard({
  videos,
  onEdit,
  onPublish,
  onHide,
  onRemove,
  onCopy,
}: {
  videos: BotVideo[];
  onEdit: (v: BotVideo) => void;
  onPublish: (v: BotVideo) => void;
  onHide: (v: BotVideo) => void;
  onRemove: (v: BotVideo) => void;
  onCopy: (url: string) => void;
}) {
  const published = videos.filter((v) => v.published).length;
  return (
    <Card
      title="Qoʻllanma videolari"
      description={
        videos.length > 0 ? `${videos.length} ta video, ${published} tasi ilovada koʻrinadi` : undefined
      }
    >
      {videos.length === 0 ? (
        <EmptyState
          icon="play"
          title="Hali video yoʻq"
          description="Videoni Telegramda botga yuboring — izohning birinchi qatori video nomi boʻladi. Video shu yerda paydo boʻladi."
          compact
        />
      ) : (
        <ul className="ui-media">
          {videos.map((v) => {
            const meta = [formatDuration(v.duration), formatFileSize(v.size), `yuklangan ${formatDay(v.createdAt)}`]
              .filter(Boolean)
              .join(' · ');
            return (
              <li key={v.id}>
                <div className="ui-media__head">
                  <Icon name="play" size={18} />
                  <p className="ui-media__title">{v.title}</p>
                  {v.published ? (
                    <Badge tone="success">Ilovada</Badge>
                  ) : (
                    <Badge tone="neutral">Eʼlon qilinmagan</Badge>
                  )}
                  {v.published && <Badge tone="brand">{audienceLabel(v.audience)}</Badge>}
                  {v.key && <Badge tone="neutral">#{v.key}</Badge>}
                </div>
                <p className="ui-media__meta">{meta}</p>
                <div className="ui-media__actions">
                  {v.published ? (
                    <Button variant="outline" size="sm" icon="minus" onClick={() => onHide(v)}>
                      Qoʻllanmadan olish
                    </Button>
                  ) : (
                    <Button size="sm" icon="bell" onClick={() => onPublish(v)}>
                      Eʼlon qilish
                    </Button>
                  )}
                  <Button variant="plain" size="sm" icon="edit" onClick={() => onEdit(v)}>
                    Tahrirlash
                  </Button>
                  {v.url && (
                    <Button variant="plain" size="sm" icon="copy" onClick={() => onCopy(v.url!)}>
                      Havola
                    </Button>
                  )}
                  <Button variant="plain" size="sm" icon="trash" onClick={() => onRemove(v)}>
                    Oʻchirish
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

function ReleasesCard({
  releases,
  latestBuild,
  onPublish,
  onRemove,
}: {
  releases: BotRelease[];
  latestBuild: number | null;
  onPublish: (r: BotRelease) => void;
  onRemove: (r: BotRelease) => void;
}) {
  return (
    <Card title="Ilova versiyalari">
      <Stack gap={4}>
        <ol className="ui-steps">
          <li>
            APK yigʻing: <code>bash tool/build_apk.sh</code> — tayyor fayl{' '}
            <code>build/cscrm-&lt;versiya&gt;-&lt;build&gt;.apk</code> nomi bilan chiqadi.
          </li>
          <li>Faylni Telegramda botga yuboring, izohiga yangiliklarni yozing.</li>
          <li>Shu yerda yoki botdagi tugma bilan «Eʼlon qiling».</li>
        </ol>
        {releases.length === 0 ? (
          <EmptyState icon="download" title="Hali versiya yuklanmagan" compact />
        ) : (
          <ul className="ui-media">
            {releases.map((r) => {
              const isLatest = r.publishedAt !== null && r.build === latestBuild;
              const canPublish = r.publishedAt === null && (latestBuild === null || r.build > latestBuild);
              const meta = [r.fileName, formatFileSize(r.size), `yuklangan ${formatDay(r.createdAt)}`]
                .filter(Boolean)
                .join(' · ');
              return (
                <li key={r.id}>
                  <div className="ui-media__head">
                    <Icon name="download" size={18} />
                    <p className="ui-media__title">
                      CSCRM {r.version} <span className="ui-note">({r.build})</span>
                    </p>
                    {isLatest ? (
                      <Badge tone="success">Joriy versiya</Badge>
                    ) : r.publishedAt !== null ? (
                      <Badge tone="neutral">Eʼlon qilingan</Badge>
                    ) : canPublish ? (
                      <Badge tone="warning">Eʼlon qilinmagan</Badge>
                    ) : (
                      <Badge tone="neutral">Eskirgan</Badge>
                    )}
                    {r.publishedAt !== null && (
                      <span className="ui-feed__time">{formatDay(r.publishedAt)}</span>
                    )}
                  </div>
                  {r.notes && <p className="ui-media__notes">{r.notes}</p>}
                  <p className="ui-media__meta">{meta}</p>
                  {r.publishedAt === null && (
                    <div className="ui-media__actions">
                      {canPublish && (
                        <Button size="sm" icon="bell" onClick={() => onPublish(r)}>
                          Eʼlon qilish
                        </Button>
                      )}
                      <Button variant="plain" size="sm" icon="trash" onClick={() => onRemove(r)}>
                        Oʻchirish
                      </Button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Stack>
    </Card>
  );
}

function VideoEditDialog({
  video,
  onClose,
  onSaved,
}: {
  video: BotVideo | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [title, setTitle] = useState('');
  const [audience, setAudience] = useState<Audience>('all');
  const [errors, setErrors] = useState<{ title?: string; audience?: string }>({});

  useEffect(() => {
    if (!video) return;
    setTitle(video.title);
    setAudience(video.audience);
    setErrors({});
  }, [video]);

  return (
    <FormDialog
      open={video !== null}
      onClose={onClose}
      title="Videoni tahrirlash"
      icon="edit"
      validate={() => {
        const e: typeof errors = {};
        if (!title.trim()) e.title = 'Nomini kiriting.';
        if (!isAudienceValid(audience)) e.audience = 'Kamida bitta guruhni belgilang.';
        setErrors(e);
        return Object.keys(e).length === 0;
      }}
      onSubmit={async () => {
        if (!video) return;
        await api.patch(`/api/v1/admin/bot/videos/${video.id}`, { title: title.trim(), audience });
        onSaved();
      }}
    >
      <Field label="Nomi" required error={errors.title}>
        <Input value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} />
      </Field>
      <AudiencePicker
        label="Kimlar uchun"
        value={audience}
        onChange={setAudience}
        error={errors.audience}
      />
    </FormDialog>
  );
}

function VideoPublishDialog({
  video,
  onClose,
  onDone,
}: {
  video: BotVideo | null;
  onClose: () => void;
  onDone: (announced: boolean) => void;
}) {
  const [audience, setAudience] = useState<Audience>('all');
  const [announce, setAnnounce] = useState(true);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [style, setStyle] = useState<MessageStyle>('normal');
  const [errors, setErrors] = useState<{ audience?: string; title?: string; body?: string }>({});

  useEffect(() => {
    if (!video) return;
    setAudience(video.audience);
    setAnnounce(true);
    setTitle(`Yangi qoʻllanma: ${video.title}`.slice(0, 120));
    setBody('Ilovadan foydalanish boʻyicha yangi video. «Videoni koʻrish» tugmasini bosing — u Telegramda ochiladi.');
    setStyle('normal');
    setErrors({});
  }, [video]);

  return (
    <FormDialog
      open={video !== null}
      onClose={onClose}
      title="Videoni eʼlon qilish"
      description={video ? `«${video.title}» ilovadagi «Qoʻllanma» roʻyxatida koʻrinadi.` : undefined}
      icon="play"
      size="lg"
      submitLabel={announce ? 'Eʼlon qilish va yuborish' : 'Eʼlon qilish'}
      validate={() => {
        const e: typeof errors = {};
        if (!isAudienceValid(audience)) e.audience = 'Kamida bitta guruhni belgilang.';
        if (announce && !title.trim()) e.title = 'Sarlavhani kiriting.';
        if (announce && !body.trim()) e.body = 'Matnni kiriting.';
        setErrors(e);
        return Object.keys(e).length === 0;
      }}
      onSubmit={async () => {
        if (!video) return;
        await api.patch(`/api/v1/admin/bot/videos/${video.id}`, {
          audience,
          published: true,
          ...(announce ? { announce: { title: title.trim(), body: body.trim(), style } } : {}),
        });
        onDone(announce);
      }}
    >
      <AudiencePicker label="Kimlar uchun" value={audience} onChange={setAudience} error={errors.audience} />
      <Checkbox
        checked={announce}
        onChange={setAnnounce}
        label="Xabar ham yuborilsin"
        description="Tanlanganlarning telefoniga bildirishnoma boradi, 🔔 Xabarlarda «Videoni koʻrish» tugmasi bilan chiqadi."
      />
      {announce && (
        <>
          <StylePicker value={style} onChange={setStyle} />
          <Field label="Sarlavha" required error={errors.title}>
            <Input value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} />
          </Field>
          <Field label="Matn" required error={errors.body}>
            <Textarea value={body} maxLength={2000} rows={3} onChange={(e) => setBody(e.target.value)} />
          </Field>
        </>
      )}
    </FormDialog>
  );
}
