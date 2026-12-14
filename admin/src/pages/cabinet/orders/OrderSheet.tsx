import { useMemo } from 'react';

import { Icon } from '@/components/Icon';
import { Alert, AnchorButton, Badge, Button, Spinner } from '@/components/ui';
import { cx } from '@/components/ui/logic';
import { useOrderHistory } from '@/lib/cabinet/data/queries';
import { som } from '@/lib/cabinet/format';
import { ITEM_STATUS_LABEL, type ItemStatus, type Order } from '@/lib/cabinet/model';
import {
  dueOf,
  finalPrice,
  isDelivered,
  isOverdue,
  itemMeasure,
  itemsSummary,
  methodText,
  orderStage,
  orderTimeline,
  paidOf,
  STAGE_META,
  whenText,
} from '@/lib/cabinet/orders';
import { dayLabel } from '@/lib/cabinet/time';
import { formatPhone } from '@/lib/format';

import { Sheet } from '../Sheet';

const ITEM_TONE: Record<ItemStatus, 'neutral' | 'info' | 'warning' | 'success' | 'danger'> = {
  navbatda: 'neutral',
  yuvilmoqda: 'info',
  qadoqlashda: 'warning',
  tayyor: 'success',
  qayta_yuvildi: 'danger',
};

/**
 * Buyurtma kartasi — o'ng tomonda (telefonda pastdan).
 *
 * Ma'lumot ro'yxatdagi yozuvning o'zidan; faqat TARIX alohida o'qiladi —
 * va faqat karta ochilganda (`orderId` indeksi, bitta buyurtmaniki).
 */
export function OrderSheet({
  order,
  loading,
  missing,
  missingText,
  now,
  onClose,
  onShowCustomer,
}: {
  order: Order | null;
  loading: boolean;
  /** Bunday raqamli buyurtma yo'q (o'chirilgan yoki xato raqam) yoki o'qib bo'lmadi. */
  missing: boolean;
  /** O'qishdagi xato matni (bo'lmasa — "topilmadi"). */
  missingText?: string | null;
  now: number;
  onClose: () => void;
  /** "Mijozning barcha buyurtmalari" — telefon bo'yicha qidiruvga o'tadi. */
  onShowCustomer?: (phone: string) => void;
}) {
  const open = order !== null || loading || missing;
  const title = order ? `№ ${order.id} · ${order.customerName || 'Mijoz'}` : 'Buyurtma';
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={title}
      subtitle={order ? <StageLine order={order} now={now} /> : undefined}
      actions={
        order?.customerPhone ? (
          <AnchorButton variant="outline" size="sm" icon="phone" href={`tel:+${order.customerPhone.replace(/\D/g, '')}`}>
            Qo'ng'iroq
          </AnchorButton>
        ) : undefined
      }
    >
      {order ? (
        <OrderBody order={order} now={now} onShowCustomer={onShowCustomer} />
      ) : missing ? (
        missingText ? (
          <Alert tone="danger" title="Buyurtmani o'qib bo'lmadi">
            {missingText}
          </Alert>
        ) : (
          <Alert tone="warning" title="Buyurtma topilmadi">
            Bu raqamli buyurtma bazada yo'q — o'chirilgan yoki raqam noto'g'ri.
          </Alert>
        )
      ) : (
        <div className="cab-ord-wait">
          <Spinner />
          <span role="status">Buyurtma yuklanmoqda…</span>
        </div>
      )}
    </Sheet>
  );
}

function StageLine({ order, now }: { order: Order; now: number }) {
  const stage = orderStage(order);
  return (
    <span className="cab-ord-stage">
      <Badge tone={STAGE_META[stage].tone} dot>
        {STAGE_META[stage].label}
      </Badge>
      {isOverdue(order, now) && (
        <Badge tone="danger" icon="clock">
          Muddati o'tgan
        </Badge>
      )}
      {isDelivered(order) && order.debtAmount > 0 && <Badge tone="warning">Qarz bor</Badge>}
      <span className="cab-muted">{itemsSummary(order)}</span>
    </span>
  );
}

function OrderBody({ order: o, now, onShowCustomer }: { order: Order; now: number; onShowCustomer?: (phone: string) => void }) {
  const history = useOrderHistory(o.id);
  const delivered = isDelivered(o);

  const events = useMemo(() => orderTimeline(o, history.data), [history.data, o]);

  return (
    <div className="cab-ord">
      <section className="cab-ord__sec" aria-label="Mijoz">
        <h3 className="cab-ord__h">Mijoz</h3>
        <dl className="cab-facts">
          <div>
            <dt>Ism</dt>
            <dd>{o.customerName || '—'}</dd>
          </div>
          <div>
            <dt>Telefon</dt>
            <dd>{o.customerPhone ? <a href={`tel:+${o.customerPhone.replace(/\D/g, '')}`}>{formatPhone(o.customerPhone)}</a> : '—'}</dd>
          </div>
          {o.address && (
            <div>
              <dt>Manzil</dt>
              <dd>{o.address}</dd>
            </div>
          )}
          <div>
            <dt>Qabul turi</dt>
            <dd>{o.deliveryType === 'olib_kelish' ? 'Olib kelish xizmati' : 'Mijoz o\'zi olib keldi'}</dd>
          </div>
        </dl>
      </section>

      <section className="cab-ord__sec" aria-label="Sanalar">
        <h3 className="cab-ord__h">Sanalar</h3>
        <dl className="cab-facts">
          <Fact label="Qabul qilindi" at={o.createdAt} by={o.createdByName} now={now} />
          {o.pickedUpAt && <Fact label="Olib kelindi" at={o.pickedUpAt} by={o.pickedUpByName} now={now} />}
          {o.courierName && !delivered && (
            <div>
              <dt>Dastavchik</dt>
              <dd>{o.courierName}</dd>
            </div>
          )}
          {o.deadline ? (
            <div>
              <dt>Muddat</dt>
              <dd className={cx(isOverdue(o, now) && 'cab-neg')}>{whenText(o.deadline, now)}</dd>
            </div>
          ) : null}
          {o.readyAt && <Fact label="Tayyor bo'ldi" at={o.readyAt} now={now} />}
          {o.deliveredAt && <Fact label="Topshirildi" at={o.deliveredAt} by={o.deliveredByName} now={now} />}
        </dl>
      </section>

      <section className="cab-ord__sec" aria-label="Xizmatlar">
        <h3 className="cab-ord__h">
          Xizmatlar <span className="cab-ord__count">{o.items.length}</span>
        </h3>
        {o.items.length === 0 ? (
          <p className="cab-muted cab-small">{o.status === 'olib_kelish' ? 'Xizmatlar mijozdan olib kelingach kiritiladi.' : 'Xizmat kiritilmagan.'}</p>
        ) : (
          <ul className="cab-ord__items">
            {o.items.map((i) => (
              <li key={i.key}>
                <span className="cab-ord__item-name">{i.productName || 'Xizmat'}</span>
                <span className="cab-ord__item-sub">
                  {[itemMeasure(i), i.handedAt ? `topshirildi ${dayLabel(i.handedAt, now)}` : '', i.rewashReason ? `qayta yuvish: ${i.rewashReason}` : '']
                    .filter(Boolean)
                    .join(' · ') || '—'}
                </span>
                <span className="cab-ord__item-price">{som(i.price)}</span>
                <span className="cab-ord__item-status">
                  <Badge tone={ITEM_TONE[i.status]}>{ITEM_STATUS_LABEL[i.status]}</Badge>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="cab-ord__sec" aria-label="To'lov">
        <h3 className="cab-ord__h">To'lov</h3>
        <dl className="cab-facts">
          <div>
            <dt>Narxi</dt>
            <dd>{som(o.totalPrice)}</dd>
          </div>
          {delivered && o.discountAmount > 0 && (
            <>
              <div>
                <dt>Chegirma</dt>
                <dd>−{som(o.discountAmount)}</dd>
              </div>
              <div>
                <dt>Yakuniy narx</dt>
                <dd>{som(finalPrice(o))}</dd>
              </div>
            </>
          )}
          {o.prepaidAmount > 0 && (
            <div>
              <dt>Oldindan olingan</dt>
              <dd>{som(o.prepaidAmount)}</dd>
            </div>
          )}
          <div>
            <dt>{delivered ? 'To\'langan' : 'Hozircha olingan'}</dt>
            <dd>{som(paidOf(o))}</dd>
          </div>
          <div className={cx('cab-ord__due', dueOf(o) > 0 && (delivered ? 'is-debt' : 'is-due'))}>
            <dt>{delivered ? 'Qarz' : 'Topshirishda olinadi'}</dt>
            <dd>{som(dueOf(o))}</dd>
          </div>
          {o.paymentMethod && (
            <div>
              <dt>To'lov usuli</dt>
              <dd>{methodText(o.paymentMethod)}</dd>
            </div>
          )}
        </dl>
      </section>

      {o.comments && o.comments.length > 0 && (
        <section className="cab-ord__sec" aria-label="Izohlar">
          <h3 className="cab-ord__h">
            Izohlar <span className="cab-ord__count">{o.comments.length}</span>
          </h3>
          <ul className="cab-ord__notes">
            {o.comments.map((c) => (
              <li key={c.key}>
                <p>{c.text}</p>
                <span className="cab-muted cab-small">
                  {[c.authorName, c.at ? whenText(c.at, now) : ''].filter(Boolean).join(' · ')}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="cab-ord__sec" aria-label="Tarix">
        <h3 className="cab-ord__h">
          Tarix
          {history.loading && <Spinner label="Tarix yuklanmoqda" className="cab-ord__spin" />}
        </h3>
        {history.error && <p className="cab-muted cab-small">To'liq tarixni o'qib bo'lmadi — asosiy bosqichlar ko'rsatilmoqda.</p>}
        {history.unavailable && <p className="cab-muted cab-small">Tarixni o'qishga ruxsat yo'q — asosiy bosqichlar ko'rsatilmoqda.</p>}
        <ol className="cab-ord__tl">
          {events.map((e) => (
            <li key={e.key} className={`is-${e.tone}`}>
              <span className="cab-ord__tl-icon" aria-hidden="true">
                <Icon name={e.icon} size={14} />
              </span>
              <span className="cab-ord__tl-text">{e.text}</span>
              <span className="cab-ord__tl-meta">{[e.by, e.at ? whenText(e.at, now) : ''].filter(Boolean).join(' · ')}</span>
            </li>
          ))}
        </ol>
      </section>

      {onShowCustomer && o.customerPhone && (
        <div className="cab-ord__actions">
          <Button variant="outline" size="sm" icon="search" onClick={() => onShowCustomer(o.customerPhone)}>
            Mijozning barcha buyurtmalari
          </Button>
        </div>
      )}
      <p className="cab-ord__foot">
        Buyurtma ilovada o'zgartiriladi: holat, to'lov va xodimlar ishi ilovadagi amallardan hisoblanadi.
      </p>
    </div>
  );
}

function Fact({ label, at, by, now }: { label: string; at: number; by?: string; now: number }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>
        {whenText(at, now)}
        {by ? <span className="cab-ord__by">{by}</span> : null}
      </dd>
    </div>
  );
}
