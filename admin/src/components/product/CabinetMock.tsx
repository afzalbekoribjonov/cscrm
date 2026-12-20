import { Icon, type IconName } from '@/components/Icon';

/**
 * Biznes kabinetining ("Biznes boshqaruvi") HTML nusxasi — kompyuterdan
 * boshqarish shunday ko'rinadi.
 *
 * Tuzilishi haqiqiy kabinet sahifasidan olingan (yon menyu, davr
 * tanlash, "Sof tushum" kartasi va ko'rsatkich plitkalari). Raqamlar
 * namunaviy, lekin bir-biriga mos: tushum − chiqim − ishbayi = sof tushum.
 */

const NAV: { label: string; icon: IconName }[] = [
  { label: 'Biznes boshqaruvi', icon: 'grid' },
  { label: 'Buyurtmalar', icon: 'orders' },
  { label: 'Kassa', icon: 'wallet' },
  { label: 'Xodimlar', icon: 'people' },
  { label: 'Maosh', icon: 'money' },
  { label: 'Hisobotlar', icon: 'chart' },
  { label: "Obuna va to'lov", icon: 'card' },
  { label: 'Xabarlar', icon: 'bell' },
];

const TILES: {
  label: string;
  icon: IconName;
  tone: string;
  value: string;
  unit?: string;
  delta?: { text: string; up: boolean };
  note: string;
}[] = [
  { label: 'Tushum', icon: 'wallet', tone: 'var(--chart-1)', value: '4 396 500', unit: "so'm", delta: { text: '+4%', up: true }, note: 'Naqd 2,4 mln · Karta 2 mln' },
  { label: 'Chiqim', icon: 'minus', tone: 'var(--chart-2)', value: '400 000', unit: "so'm", note: '2 ta · eng kattasi: kimyo' },
  { label: 'Ishbayi', icon: 'people', tone: 'var(--chart-4)', value: '1 162 795', unit: "so'm", delta: { text: '+4%', up: true }, note: '5 xodimga yozilgan' },
  { label: 'Jami hisoblangan', icon: 'orders', tone: 'var(--chart-1)', value: '1 321 800', unit: "so'm", note: 'Olindi 7 · olib kelindi 7' },
  { label: 'Topshirildi', icon: 'check', tone: 'var(--chart-3)', value: '12', unit: 'ta', delta: { text: '−20%', up: false }, note: "O'rtacha chek 364 600" },
  { label: 'Qarzdorlik', icon: 'clock', tone: 'var(--danger)', value: '4 294 000', unit: "so'm", note: '31 ta buyurtmada' },
];

export function CabinetMock() {
  return (
    <div className="cm">
      <aside className="cm-side">
        <div className="cm-logo">
          <span className="cm-logo__mark">
            <b>CS</b> CRM
          </span>
          <span className="cm-logo__tag">Kabinet</span>
        </div>
        <div className="cm-biz">
          <span>
            <b>Namuna Gilam</b>
            <small>3 oylik</small>
          </span>
          <i />
        </div>
        {NAV.map((n, i) => (
          <span key={n.label} className={`cm-nav${i === 0 ? ' is-on' : ''}`}>
            <Icon name={n.icon} />
            {n.label}
          </span>
        ))}
      </aside>

      <div className="cm-main">
        <div className="cm-top">
          <div>
            <div className="cm-eyebrow">Namuna Gilam</div>
            <div className="cm-h">Biznes boshqaruvi</div>
            <div className="cm-sub">Barcha raqamlar ilovadagi hisob bilan bir xil</div>
          </div>
          <span className="cm-btn">
            <Icon name="download" />
            Hisobot (Excel, PDF)
          </span>
        </div>

        <div className="cm-periods">
          <span className="is-on">Bugun</span>
          <span>Kecha</span>
          <span>7 kun</span>
          <span>30 kun</span>
          <span>Shu oy</span>
          <span>O&apos;tgan oy</span>
        </div>

        <div className="cm-grid">
          <div className="cm-card">
            <div className="cm-label">Sof tushum</div>
            <div className="cm-big">
              2 833 705 <small>so&apos;m</small>
            </div>
            <div className="cm-stack">
              <i style={{ flex: 4396500, background: 'var(--chart-3)' }} />
              <i style={{ flex: 400000, background: 'var(--chart-2)' }} />
              <i style={{ flex: 1162795, background: 'var(--chart-4)' }} />
            </div>
            <div className="cm-kv">
              <span>
                <i style={{ background: 'var(--chart-3)' }} />
                Tushum
              </span>
              <b>4 396 500 so&apos;m</b>
            </div>
            <div className="cm-kv">
              <span>
                <i style={{ background: 'var(--chart-2)' }} />
                Chiqim
              </span>
              <b>−400 000 so&apos;m</b>
            </div>
            <div className="cm-kv">
              <span>
                <i style={{ background: 'var(--chart-4)' }} />
                Ishbayi
              </span>
              <b>−1 162 795 so&apos;m</b>
            </div>
            <div className="cm-kv cm-kv--total">
              <span>Sof tushum</span>
              <b>2 833 705 so&apos;m</b>
            </div>
          </div>

          <div className="cm-tiles">
            {TILES.map((t) => (
              <div key={t.label} className="cm-card cm-tile">
                <div className="cm-tile__head">
                  <span
                    className="cm-tile__icon"
                    style={{
                      color: t.tone,
                      background: `color-mix(in srgb, ${t.tone} 14%, transparent)`,
                    }}
                  >
                    <Icon name={t.icon} />
                  </span>
                  {t.label}
                </div>
                <div className="cm-tile__value">
                  {t.value} {t.unit && <small>{t.unit}</small>}
                </div>
                {t.delta && (
                  <span className={`cm-delta ${t.delta.up ? 'cm-delta--up' : 'cm-delta--down'}`}>
                    {t.delta.text}
                  </span>
                )}
                <div className="cm-tile__note">{t.note}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
