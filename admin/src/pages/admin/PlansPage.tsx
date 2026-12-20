import { useEffect, useState } from 'react';

import { MoneyInput } from '@/components/MoneyInput';
import {
  Alert,
  Badge,
  Button,
  Card,
  Cluster,
  ConfirmDialog,
  Field,
  Input,
  PageHeader,
  SkeletonText,
  Stack,
  useToast,
} from '@/components/ui';
import { api } from '@/lib/api';
import { formatSom } from '@/lib/format';
import { plans as basePlans, TRIAL_DAYS_MAX, TRIAL_DAYS_MIN, trialDaysOf, type Plan } from '@/lib/plans';
import { useApi } from '@/lib/use-api';

interface PendingChange {
  plan: Plan;
  price: number;
  feeUsd?: number;
}

/** Fayldagi (dastlabki) sinov muddati — "Dastlabki" tugmasi uchun. */
const BASE_TRIAL_DAYS = trialDaysOf(basePlans);

/**
 * Tarif narxlarini boshqarish.
 *
 * Narx BAZADA saqlanadi: o'zgartirilishi bilan ilova ham, websayt ham
 * yangisini ko'radi — qayta joylash shart emas.
 *
 * Reja TUZILISHI (necha oy, turi) bu yerdan o'zgartirilmaydi: u dastur
 * mantiqiga bog'liq. Masalan "3 oylik" rejaning oyi 5 bo'lib qolsa,
 * muddat hisobi buzilardi.
 *
 * Istisno — SINOV MUDDATI (kun, 2026-12-20): u faqat yangi biznesning
 * tugash sanasini belgilaydi, shuning uchun bu yerda o'zgartiriladi.
 */
export function PlansPage() {
  const toast = useToast();
  const { data: plans, error, loading, refreshing, reload } = useApi(
    '/api/v1/admin/plans',
    (json) => (json as { plans: Plan[] }).plans,
  );
  const [saving, setSaving] = useState<PendingChange | null>(null);
  const [resetting, setResetting] = useState<Plan | null>(null);
  const [trialSaving, setTrialSaving] = useState<{ from: number; to: number } | null>(null);
  const [trialResetting, setTrialResetting] = useState(false);

  const header = (
    <PageHeader
      title="Tariflar"
      description="Narx va sinov muddati o'zgartirilishi bilan ilovada ham, saytda ham darhol ko'rinadi. Pullik rejalarning muddati va turi o'zgarmaydi — ular obuna hisobiga bog'liq."
      actions={
        <Button variant="outline" size="sm" icon="refresh" loading={refreshing} onClick={reload}>
          Yangilash
        </Button>
      }
    />
  );

  if (error && !plans) {
    return (
      <>
        {header}
        <Alert
          tone="danger"
          title="Tariflarni yuklab bo'lmadi"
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

  const paid = plans?.filter((p) => p.kind !== 'trial') ?? [];
  const trial = plans?.find((p) => p.kind === 'trial');

  return (
    <>
      {header}
      <Stack gap={4}>
        <div className="ui-grid" style={{ ['--min' as string]: '300px' }}>
          {loading || !plans
            ? [0, 1, 2, 3].map((i) => (
                <Card key={i}>
                  <SkeletonText lines={4} />
                </Card>
              ))
            : [
                trial && (
                  <TrialCard
                    key={trial.id}
                    plan={trial}
                    onSave={(to) => setTrialSaving({ from: trial.days ?? 0, to })}
                    onReset={() => setTrialResetting(true)}
                  />
                ),
                ...paid.map((plan) => (
                  <PlanCard
                    key={plan.id}
                    plan={plan}
                    onSave={(price, feeUsd) => setSaving({ plan, price, ...(feeUsd !== undefined ? { feeUsd } : {}) })}
                    onReset={() => setResetting(plan)}
                  />
                )),
              ]}
        </div>
      </Stack>

      <ConfirmDialog
        open={saving !== null}
        onClose={() => setSaving(null)}
        icon="money"
        title="Narxni o'zgartirish"
        description={saving ? `${saving.plan.name}: ${formatSom(saving.plan.price)} → ${formatSom(saving.price)}` : undefined}
        consequences={[
          'Yangi narx ilovadagi to\'lov ekranida va saytda darhol ko\'rinadi.',
          'Mavjud obunalar o\'zgarmaydi — narx keyingi to\'lovlarga qo\'llanadi.',
        ]}
        confirmLabel="Saqlash"
        onConfirm={async () => {
          if (!saving) return;
          await api.post(`/api/v1/admin/plans/${saving.plan.id}/price`, {
            price: saving.price,
            ...(saving.feeUsd !== undefined ? { lifetimeAnnualFeeUsd: saving.feeUsd } : {}),
          });
          toast.success('Narx yangilandi', saving.plan.name);
          reload();
        }}
      />

      <ConfirmDialog
        open={trialSaving !== null}
        onClose={() => setTrialSaving(null)}
        icon="gift"
        title="Sinov muddatini o'zgartirish"
        description={trialSaving ? `${trialSaving.from} kun → ${trialSaving.to} kun` : undefined}
        consequences={[
          'Faqat bundan keyin ro\'yxatdan o\'tadigan bizneslarga amal qiladi.',
          'Hozir sinovda turgan bizneslarning muddati o\'zgarmaydi.',
          'Saytdagi «… kun bepul» yozuvlari va ommaviy oferta yangi muddatni ko\'rsatadi.',
        ]}
        confirmLabel="Saqlash"
        onConfirm={async () => {
          if (!trialSaving) return;
          await api.post('/api/v1/admin/plans/trial/days', { days: trialSaving.to });
          toast.success('Sinov muddati yangilandi', `${trialSaving.to} kun`);
          reload();
        }}
      />

      <ConfirmDialog
        open={trialResetting}
        onClose={() => setTrialResetting(false)}
        icon="restore"
        title="Dastlabki sinov muddatiga qaytarish"
        description={`${BASE_TRIAL_DAYS} kun`}
        consequences={['Panelda qo\'yilgan muddat bekor qilinadi. Faqat yangi bizneslarga amal qiladi.']}
        confirmLabel="Qaytarish"
        onConfirm={async () => {
          await api.del('/api/v1/admin/plans/trial/days');
          toast.success('Dastlabki sinov muddati tiklandi', `${BASE_TRIAL_DAYS} kun`);
          reload();
        }}
      />

      <ConfirmDialog
        open={resetting !== null}
        onClose={() => setResetting(null)}
        icon="restore"
        title="Dastlabki narxga qaytarish"
        description={
          resetting
            ? `${resetting.name}: ${formatSom(basePlans.find((p) => p.id === resetting.id)?.price ?? 0)}`
            : undefined
        }
        consequences={['Panelda qo\'yilgan narx bekor qilinadi, ilova va sayt dastlabki narxni ko\'rsatadi.']}
        confirmLabel="Qaytarish"
        onConfirm={async () => {
          if (!resetting) return;
          await api.del(`/api/v1/admin/plans/${resetting.id}/price`);
          toast.success('Dastlabki narx tiklandi', resetting.name);
          reload();
        }}
      />
    </>
  );
}

function PlanCard({
  plan,
  onSave,
  onReset,
}: {
  plan: Plan;
  onSave: (price: number, feeUsd?: number) => void;
  onReset: () => void;
}) {
  const base = basePlans.find((p) => p.id === plan.id);
  const [price, setPrice] = useState(String(plan.price));
  const [fee, setFee] = useState(plan.lifetimeAnnualFeeUsd !== undefined ? String(plan.lifetimeAnnualFeeUsd) : '');

  // Narx serverdan yangilangach maydon ham yangilansin.
  useEffect(() => {
    setPrice(String(plan.price));
    if (plan.lifetimeAnnualFeeUsd !== undefined) setFee(String(plan.lifetimeAnnualFeeUsd));
  }, [plan.price, plan.lifetimeAnnualFeeUsd]);

  const parsed = Number(price);
  const valid = price !== '' && Number.isFinite(parsed) && parsed >= 0;
  const feeParsed = fee === '' ? undefined : Number(fee);
  const changed =
    parsed !== plan.price || (plan.kind === 'lifetime' && feeParsed !== plan.lifetimeAnnualFeeUsd);
  const overridden =
    base !== undefined &&
    (base.price !== plan.price || (plan.kind === 'lifetime' && base.lifetimeAnnualFeeUsd !== plan.lifetimeAnnualFeeUsd));
  const perMonth = plan.months && plan.months > 1 && parsed > 0 ? Math.round(parsed / plan.months) : null;

  return (
    <Card
      title={plan.name}
      description={plan.kind === 'lifetime' ? 'Muddatsiz' : `${plan.months} oy`}
      actions={
        <Cluster gap={1}>
          {plan.highlight && <Badge tone="brand">Ommabop</Badge>}
          {overridden && <Badge tone="neutral">O'zgartirilgan</Badge>}
        </Cluster>
      }
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (valid && changed) onSave(parsed, plan.kind === 'lifetime' ? feeParsed : undefined);
        }}
      >
        <Stack gap={3}>
          <Field
            label="Narx (so'm)"
            error={!valid ? 'Narxni kiriting.' : undefined}
            hint={perMonth !== null ? `Oyiga ${formatSom(perMonth)}` : undefined}
          >
            <MoneyInput value={price} onChange={setPrice} />
          </Field>
          {plan.kind === 'lifetime' && (
            <Field label="Yillik baza to'lovi ($)" hint="Bir umrlik obuna uchun har yili olinadigan to'lov.">
              <Input type="number" inputMode="decimal" min={0} value={fee} onChange={(e) => setFee(e.target.value)} />
            </Field>
          )}
          <Cluster gap={2}>
            <Button type="submit" disabled={!valid || !changed}>
              Saqlash
            </Button>
            {overridden && (
              <Button variant="plain" icon="restore" onClick={onReset}>
                Dastlabki narx
              </Button>
            )}
          </Cluster>
        </Stack>
      </form>
    </Card>
  );
}

/**
 * Sinov muddati (kun). Bepul — narx qo'yilmaydi.
 *
 * Faqat yangi ro'yxatdan o'tadigan bizneslarga amal qiladi: hozir sinovda
 * turganlarning tugash sanasi ro'yxatdan o'tganda yozilgan.
 */
function TrialCard({
  plan,
  onSave,
  onReset,
}: {
  plan: Plan;
  onSave: (days: number) => void;
  onReset: () => void;
}) {
  const current = plan.days ?? 0;
  const [days, setDays] = useState(String(current));

  // Qiymat serverdan yangilangach maydon ham yangilansin.
  useEffect(() => {
    setDays(String(current));
  }, [current]);

  const parsed = Number(days);
  const valid = days !== '' && Number.isInteger(parsed) && parsed >= TRIAL_DAYS_MIN && parsed <= TRIAL_DAYS_MAX;
  const changed = parsed !== current;
  const overridden = current !== BASE_TRIAL_DAYS;

  return (
    <Card
      title={plan.name}
      description="Bepul · yangi ro'yxatdan o'tgan har bir biznesga"
      actions={overridden ? <Badge tone="neutral">O'zgartirilgan</Badge> : undefined}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (valid && changed) onSave(parsed);
        }}
      >
        <Stack gap={3}>
          <Field
            label="Muddat (kun)"
            error={!valid ? `${TRIAL_DAYS_MIN} dan ${TRIAL_DAYS_MAX} gacha butun son kiriting.` : undefined}
            hint="Hozir sinovda turgan bizneslarning muddati o'zgarmaydi."
          >
            <Input
              type="number"
              inputMode="numeric"
              min={TRIAL_DAYS_MIN}
              max={TRIAL_DAYS_MAX}
              step={1}
              value={days}
              onChange={(e) => setDays(e.target.value)}
            />
          </Field>
          <Cluster gap={2}>
            <Button type="submit" disabled={!valid || !changed}>
              Saqlash
            </Button>
            {overridden && (
              <Button variant="plain" icon="restore" onClick={onReset}>
                Dastlabki ({BASE_TRIAL_DAYS} kun)
              </Button>
            )}
          </Cluster>
        </Stack>
      </form>
    </Card>
  );
}
