import { useState } from 'react';

import {
  Alert,
  Badge,
  Button,
  Card,
  ChipGroup,
  ConfirmDialog,
  EmptyState,
  Field,
  Input,
  ListSkeleton,
  PageHeader,
  Select,
  Stack,
  Textarea,
  useToast,
  type Tone,
} from '@/components/ui';
import { Icon } from '@/components/Icon';
import { api } from '@/lib/api';
import { audienceLabel, isAudienceValid, isHttpsUrl, type Audience } from '@/lib/audience';
import { formatDay, formatRelative } from '@/lib/dates';
import { useApi } from '@/lib/use-api';

import { AudiencePicker, StylePicker, type MessageStyle } from './AudiencePicker';
import type { BotData } from './BotPage';

type BroadcastKind = 'yangilik' | 'eslatma' | 'taklif';
type BroadcastStyle = MessageStyle;

type BroadcastAction =
  | { type: 'video'; videoId: string }
  | { type: 'release' }
  | { type: 'link'; url: string; label?: string };

interface Broadcast {
  id: string;
  title: string;
  body: string;
  kind: BroadcastKind;
  createdAt: number;
  expiresAt: number | null;
  audience: Audience;
  style?: BroadcastStyle;
  action?: BroadcastAction;
}

type ActionType = 'none' | BroadcastAction['type'];

const DAY = 86_400_000;
const TITLE_MAX = 120;
const BODY_MAX = 2000;

const KINDS: { id: BroadcastKind; label: string; tone: Tone }[] = [
  { id: 'yangilik', label: 'Yangilik', tone: 'brand' },
  { id: 'eslatma', label: 'Eslatma', tone: 'info' },
  { id: 'taklif', label: 'Taklif', tone: 'neutral' },
];

const DURATIONS: { days: number; label: string }[] = [
  { days: 0, label: 'Muddatsiz' },
  { days: 3, label: '3 kun' },
  { days: 7, label: '1 hafta' },
  { days: 14, label: '2 hafta' },
  { days: 30, label: '1 oy' },
];

/** Ilovadagi tugma matni — server ham shunday yozadi. */
const ACTION_LABELS: Record<BroadcastAction['type'], string> = {
  video: 'Videoni koʻrish',
  release: 'Yuklab olish',
  link: 'Batafsil',
};

function kindOf(k: BroadcastKind) {
  return KINDS.find((x) => x.id === k) ?? KINDS[0]!;
}

function actionText(action: BroadcastAction | undefined, bot: BotData | null): string | null {
  if (!action) return null;
  switch (action.type) {
    case 'video': {
      const video = bot?.videos.find((v) => v.id === action.videoId);
      return `Video: ${video ? video.title : 'oʻchirilgan'}`;
    }
    case 'release':
      return 'Tugma: yangi versiyani yuklab olish';
    case 'link':
      return `Havola: ${action.url}`;
  }
}

/**
 * Bizneslarga xabar yuborish.
 *
 * Kimga: hammaga, boshqaruvchilarga yoki ish bo'limlari bo'yicha — kim
 * qaysi guruhda ekanini server xodim vakolatidan aniqlaydi. "Reklama"
 * ko'rinishi ilovada rangli banner bo'lib chiqadi va ilova ochilganda
 * bir marta oynada ko'rsatiladi. Yuborishdan oldin oldindan ko'rish va
 * tasdiq bor; yuborilgan xabarni o'chirish mumkin, tahrirlash — yo'q
 * (bildirishnoma allaqachon ketgan).
 */
export function BroadcastsPage() {
  const toast = useToast();
  const { data: list, error, loading, refreshing, reload } = useApi(
    '/api/v1/admin/broadcasts',
    (json) => (json as { broadcasts: Broadcast[] }).broadcasts,
  );
  const { data: bot } = useApi('/api/v1/admin/bot', (json) => json as BotData);

  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [kind, setKind] = useState<BroadcastKind>('yangilik');
  const [days, setDays] = useState(0);
  const [audience, setAudience] = useState<Audience>('all');
  const [style, setStyle] = useState<BroadcastStyle>('normal');
  const [actionType, setActionType] = useState<ActionType>('none');
  const [videoId, setVideoId] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [linkLabel, setLinkLabel] = useState('');
  const [errors, setErrors] = useState<{
    title?: string;
    body?: string;
    audience?: string;
    video?: string;
    link?: string;
  }>({});
  const [confirmSend, setConfirmSend] = useState(false);
  const [removing, setRemoving] = useState<Broadcast | null>(null);

  const now = Date.now();
  const k = kindOf(kind);
  const botReady = Boolean(bot?.status.configured && bot.status.username);
  const videos = bot?.videos ?? [];
  const hasRelease = bot?.latestBuild != null;

  const action: BroadcastAction | undefined =
    actionType === 'video'
      ? { type: 'video', videoId }
      : actionType === 'release'
        ? { type: 'release' }
        : actionType === 'link'
          ? { type: 'link', url: linkUrl.trim(), ...(linkLabel.trim() ? { label: linkLabel.trim() } : {}) }
          : undefined;

  const buttonLabel =
    actionType === 'none'
      ? null
      : actionType === 'link'
        ? linkLabel.trim() || ACTION_LABELS.link
        : ACTION_LABELS[actionType];

  const trySend = () => {
    const e: typeof errors = {};
    if (!title.trim()) e.title = 'Sarlavhani kiriting.';
    if (!body.trim()) e.body = 'Xabar matnini kiriting.';
    if (!isAudienceValid(audience)) e.audience = 'Kamida bitta guruhni belgilang.';
    if (actionType === 'video' && !videoId) e.video = 'Videoni tanlang.';
    if (actionType === 'link' && !isHttpsUrl(linkUrl)) e.link = 'Havola https:// bilan boshlanishi kerak.';
    setErrors(e);
    if (Object.keys(e).length === 0) setConfirmSend(true);
  };

  const reset = () => {
    setTitle('');
    setBody('');
    setDays(0);
    setAudience('all');
    setStyle('normal');
    setActionType('none');
    setVideoId('');
    setLinkUrl('');
    setLinkLabel('');
  };

  return (
    <>
      <PageHeader
        title="Xabarlar"
        description="Ilovadagi 🔔 Xabarlar boʻlimiga — yangiliklar, eslatmalar, takliflar. Hammaga yoki tanlangan guruhlarga."
        actions={
          <Button variant="outline" size="sm" icon="refresh" loading={refreshing} onClick={reload}>
            Yangilash
          </Button>
        }
      />

      <div className="ui-split">
        <Card title="Yangi xabar">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              trySend();
            }}
          >
            <Stack gap={4}>
              <ChipGroup
                label="Xabar turi"
                value={kind}
                onChange={setKind}
                options={KINDS.map((x) => ({ id: x.id, label: x.label }))}
              />
              <AudiencePicker
                value={audience}
                onChange={(a) => {
                  setAudience(a);
                  setErrors((x) => ({ ...x, audience: undefined }));
                }}
                error={errors.audience}
              />
              <StylePicker value={style} onChange={setStyle} />
              <Field label="Sarlavha" required error={errors.title} hint={`${title.length} / ${TITLE_MAX}`}>
                <Input
                  value={title}
                  maxLength={TITLE_MAX}
                  onChange={(e) => {
                    setTitle(e.target.value);
                    setErrors((x) => ({ ...x, title: undefined }));
                  }}
                  placeholder="Masalan: Yangi imkoniyat qoʻshildi"
                />
              </Field>
              <Field label="Matn" required error={errors.body} hint={`${body.length} / ${BODY_MAX}`}>
                <Textarea
                  value={body}
                  maxLength={BODY_MAX}
                  rows={5}
                  onChange={(e) => {
                    setBody(e.target.value);
                    setErrors((x) => ({ ...x, body: undefined }));
                  }}
                />
              </Field>
              <Field
                label="Tugma"
                hint={
                  !botReady && bot
                    ? 'Telegram bot ulanmagan — video va yuklab olish tugmalari hozir mavjud emas.'
                    : undefined
                }
              >
                <Select
                  value={actionType}
                  onChange={(e) => {
                    setActionType(e.target.value as ActionType);
                    setErrors((x) => ({ ...x, video: undefined, link: undefined }));
                  }}
                >
                  <option value="none">Tugmasiz</option>
                  <option value="video" disabled={!botReady || videos.length === 0}>
                    Qoʻllanma videosi — «Videoni koʻrish»
                  </option>
                  <option value="release" disabled={!botReady || !hasRelease}>
                    Yangi versiya — «Yuklab olish»
                  </option>
                  <option value="link">Havola — «Batafsil»</option>
                </Select>
              </Field>
              {actionType === 'video' && (
                <Field label="Video" required error={errors.video}>
                  <Select
                    value={videoId}
                    onChange={(e) => {
                      setVideoId(e.target.value);
                      setErrors((x) => ({ ...x, video: undefined }));
                    }}
                  >
                    <option value="">Tanlang…</option>
                    {videos.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.title}
                        {v.published ? '' : ' (qoʻllanmada emas)'}
                      </option>
                    ))}
                  </Select>
                </Field>
              )}
              {actionType === 'link' && (
                <>
                  <Field label="Havola" required error={errors.link}>
                    <Input
                      value={linkUrl}
                      inputMode="url"
                      placeholder="https://"
                      onChange={(e) => {
                        setLinkUrl(e.target.value);
                        setErrors((x) => ({ ...x, link: undefined }));
                      }}
                    />
                  </Field>
                  <Field label="Tugma matni" hint="Boʻsh qolsa — «Batafsil»">
                    <Input value={linkLabel} maxLength={30} onChange={(e) => setLinkLabel(e.target.value)} />
                  </Field>
                </>
              )}
              <Field label="Koʻrinish muddati" hint="Muddat oʻtgach xabar ilovada koʻrinmaydi, lekin shu roʻyxatda qoladi.">
                <Select value={String(days)} onChange={(e) => setDays(Number(e.target.value))}>
                  {DURATIONS.map((d) => (
                    <option key={d.days} value={d.days}>
                      {d.label}
                    </option>
                  ))}
                </Select>
              </Field>

              {(title.trim() || body.trim()) &&
                (style === 'promo' ? (
                  <div aria-label="Ilovada shunday koʻrinadi">
                    <p className="ui-preview__label">Ilovada shunday koʻrinadi</p>
                    <div className="ui-promo">
                      <p className="ui-promo__eyebrow">{k.label}</p>
                      <p className="ui-promo__title">{title.trim() || 'Sarlavha'}</p>
                      <p className="ui-promo__body">{body.trim() || 'Xabar matni'}</p>
                      {buttonLabel && (
                        <span className="ui-promo__cta">
                          {actionType === 'video' && <Icon name="play" size={16} />}
                          {actionType === 'release' && <Icon name="download" size={16} />}
                          {buttonLabel}
                        </span>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="ui-preview" aria-label="Ilovada shunday koʻrinadi">
                    <p className="ui-preview__label">Ilovada shunday koʻrinadi</p>
                    <Badge tone={k.tone}>{k.label}</Badge>
                    <p className="ui-preview__title">{title.trim() || 'Sarlavha'}</p>
                    <p className="ui-preview__body">{body.trim() || 'Xabar matni'}</p>
                    {buttonLabel && <span className="ui-preview__cta">{buttonLabel}</span>}
                  </div>
                ))}

              <Button type="submit" icon="bell" block>
                {audience === 'all' ? 'Hammaga yuborish' : 'Tanlanganlarga yuborish'}
              </Button>
            </Stack>
          </form>
        </Card>

        <Card title="Yuborilganlar" description={list ? `${list.length} ta xabar` : undefined}>
          {loading ? (
            <ListSkeleton rows={3} />
          ) : error && !list ? (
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
          ) : !list || list.length === 0 ? (
            <EmptyState icon="bell" title="Hali xabar yuborilmagan" compact />
          ) : (
            <ul className="ui-feed">
              {list.map((b) => {
                const bk = kindOf(b.kind);
                const expired = b.expiresAt !== null && b.expiresAt < now;
                const extra = actionText(b.action, bot);
                return (
                  <li key={b.id} className={expired ? 'is-muted' : undefined}>
                    <div className="ui-feed__head">
                      <Badge tone={bk.tone}>{bk.label}</Badge>
                      {b.style === 'promo' && <Badge tone="info">Reklama</Badge>}
                      {b.audience !== 'all' && <Badge tone="neutral">{audienceLabel(b.audience)}</Badge>}
                      {expired ? (
                        <Badge tone="neutral">Muddati oʻtgan</Badge>
                      ) : b.expiresAt ? (
                        <span className="ui-note">{formatDay(b.expiresAt)} gacha</span>
                      ) : null}
                      <span className="ui-feed__time">{formatRelative(b.createdAt)}</span>
                    </div>
                    <p className="ui-feed__title">{b.title}</p>
                    <p className="ui-feed__body">{b.body}</p>
                    {extra && <p className="ui-note">{extra}</p>}
                    <Button variant="plain" size="sm" icon="trash" onClick={() => setRemoving(b)}>
                      Oʻchirish
                    </Button>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </div>

      <ConfirmDialog
        open={confirmSend}
        onClose={() => setConfirmSend(false)}
        icon="bell"
        title={audience === 'all' ? 'Xabarni hammaga yuborish' : 'Xabarni tanlanganlarga yuborish'}
        description={`«${title.trim()}»`}
        consequences={[
          `Kimga: ${audienceLabel(audience)}${audience === 'all' ? ' — barcha bizneslarning egalari va xodimlari' : ''}.`,
          'Ularning telefonlariga bildirishnoma boradi — uni qaytarib boʻlmaydi.',
          ...(style === 'promo' ? ['Reklama: ilova ochilganda bir marta oynada ham chiqadi.'] : []),
          ...(buttonLabel ? [`Tugma: «${buttonLabel}».`] : []),
          days > 0
            ? `${DURATIONS.find((d) => d.days === days)?.label} koʻrinib turadi.`
            : 'Muddatsiz — oʻchirilguncha koʻrinadi.',
        ]}
        confirmLabel="Yuborish"
        onConfirm={async () => {
          await api.post('/api/v1/admin/broadcasts', {
            title: title.trim(),
            body: body.trim(),
            kind,
            audience,
            style,
            ...(action ? { action } : {}),
            ...(days > 0 ? { expiresAt: Date.now() + days * DAY } : {}),
          });
          toast.success('Xabar yuborildi', title.trim());
          reset();
          reload();
        }}
      />

      <ConfirmDialog
        open={removing !== null}
        onClose={() => setRemoving(null)}
        tone="danger"
        icon="trash"
        title="Xabarni oʻchirish"
        description={removing ? `«${removing.title}»` : undefined}
        consequences={[
          'Xabar ilovalardagi «Xabarlar» boʻlimidan yoʻqoladi.',
          'Yuborilgan bildirishnomalar telefonlarda qolishi mumkin.',
        ]}
        confirmLabel="Oʻchirish"
        onConfirm={async () => {
          if (!removing) return;
          await api.del(`/api/v1/admin/broadcasts/${removing.id}`);
          toast.success('Xabar oʻchirildi');
          reload();
        }}
      />
    </>
  );
}
