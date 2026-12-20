/**
 * Foydalanuvchilar va panel xodimlari uchun NAMUNAVIY ma'lumot — FAQAT
 * ko'rib chiqish sahifasi (admin-preview.html) uchun. Xotirada turadi.
 */
import type { AccessOverview, AdminMember, AdminRole, PlatformUser } from '@/lib/admin-types';
import { ApiError } from '@/lib/api';
import type { Permission } from '@/lib/permissions';

const DAY = 86_400_000;
const HOUR = 3_600_000;

const FIRST = ['Ali', 'Dilnoza', 'Jasur', 'Malika', 'Sardor', 'Nodira', 'Bekzod', 'Gulnora', 'Otabek', 'Zarina'];
const LAST = ['Karimov', 'Tosheva', 'Rahimov', 'Yusupova', 'Aliyev', 'Qodirova', 'Ergashev', 'Nazarova'];
const TENANTS = ['Toza Gilam', 'Oq Parda', 'Nur Kimyoviy', 'Shabada', 'Musaffo', 'Yangi Uy', 'Orzu Servis', 'Tong Servis'];

function seedUsers(now: number): PlatformUser[] {
  const out: PlatformUser[] = [];
  TENANTS.forEach((tenantName, t) => {
    const tenantId = `t${t + 3}`;
    const archived = tenantName === 'Tong Servis';
    const login = tenantName.toLowerCase().replace(/[^a-z]/g, '');
    out.push({
      uid: `owner_${tenantId}`,
      kind: 'owner',
      tenantId,
      tenantName,
      tenantArchived: archived,
      name: login,
      login,
      active: true,
      hasAccount: true,
      createdAt: now - (t * 11 + 20) * DAY,
      lastActiveAt: t === 5 ? now - 45 * DAY : now - (t * 3 + 1) * HOUR,
      disabled: false,
    });
    for (let e = 0; e < (t % 4) + 1; e++) {
      const i = t * 3 + e;
      const never = i % 5 === 4;
      out.push({
        uid: `staff_${tenantId}_e${e + 1}`,
        kind: 'staff',
        tenantId,
        tenantName,
        tenantArchived: archived,
        name: `${FIRST[i % FIRST.length]} ${LAST[i % LAST.length]}`,
        phone: `99890${String(2000000 + i * 7331).slice(0, 7)}`,
        active: i % 7 !== 3,
        hasAccount: !never,
        createdAt: now - (i * 4 + 2) * DAY,
        lastActiveAt: never ? null : now - (i * 5 + 1) * 40 * 60_000,
        disabled: false,
      });
    }
  });
  return out;
}

export function createPeopleStore() {
  const now = Date.now();
  const users = seedUsers(now);
  let roles: Omit<AdminRole, 'memberCount'>[] = [
    {
      id: 'r1',
      name: 'Operator',
      description: 'To\'lovlarni tasdiqlaydi, bizneslarni ko\'radi',
      permissions: ['tenants.read', 'payments.manage', 'users.read'],
      createdAt: now - 20 * DAY,
      createdBy: 'preview',
    },
  ];
  let members: AdminMember[] = [
    {
      uid: 'm1',
      email: 'operator@cscrm.uz',
      roleId: 'r1',
      roleName: 'Operator',
      addedAt: now - 19 * DAY,
      lastSignInAt: now - 3 * HOUR,
      disabled: false,
    },
  ];
  let seq = 2;

  const overview = (): AccessOverview => ({
    roles: roles.map((r) => ({ ...r, memberCount: members.filter((m) => m.roleId === r.id).length })),
    members: members.map((m) => ({ ...m, roleName: roles.find((r) => r.id === m.roleId)?.name ?? null })),
    superAdmins: [{ uid: 'preview', email: 'admin@cscrm.uz', lastSignInAt: now - 5 * 60_000 }],
    permissions: [],
  });

  return function handle(method: string, pathname: string, body: Record<string, unknown>): unknown {
    const base = '/api/v1/admin';
    if (method === 'GET' && pathname === `${base}/users`) return { ok: true, users };
    const signout = pathname.match(/^\/api\/v1\/admin\/users\/([^/]+)\/signout$/);
    if (method === 'POST' && signout) return { ok: true };

    if (method === 'GET' && pathname === `${base}/access`) return { ok: true, ...overview() };

    if (method === 'POST' && pathname === `${base}/access/roles`) {
      const name = String(body.name ?? '').trim();
      if (roles.some((r) => r.name.toLowerCase() === name.toLowerCase())) {
        throw new ApiError('Bunday nomli rol bor. Boshqa nom tanlang.', 409);
      }
      const id = `r${seq++}`;
      roles.push({
        id,
        name,
        ...(body.description ? { description: String(body.description) } : {}),
        permissions: (body.permissions as Permission[]) ?? [],
        createdAt: Date.now(),
        createdBy: 'preview',
      });
      return { ok: true, id };
    }
    const role = pathname.match(/^\/api\/v1\/admin\/access\/roles\/([^/]+)$/);
    if (role) {
      const r = roles.find((x) => x.id === role[1]);
      if (!r) throw new ApiError('Rol topilmadi.', 404);
      if (method === 'PATCH') {
        Object.assign(r, {
          name: String(body.name ?? r.name),
          description: body.description ? String(body.description) : undefined,
          permissions: (body.permissions as Permission[]) ?? r.permissions,
        });
        return { ok: true, changed: ['name'] };
      }
      if (method === 'DELETE') {
        roles = roles.filter((x) => x !== r);
        return { ok: true };
      }
    }

    if (method === 'POST' && pathname === `${base}/access/members`) {
      const email = String(body.email).trim().toLowerCase();
      if (email.endsWith('@cscrm.local')) {
        throw new ApiError('Bu biznes egasining ilova logini. Panel uchun alohida email kiriting.', 400);
      }
      if (members.some((m) => m.email === email)) {
        throw new ApiError('Bu xodim allaqachon panelda. Rolini ro\'yxatdan o\'zgartiring.', 409);
      }
      members.push({
        uid: `m${seq++}`,
        email,
        roleId: String(body.roleId),
        roleName: null,
        addedAt: Date.now(),
        lastSignInAt: null,
        disabled: false,
      });
      return { ok: true, created: true, temporaryPassword: 'Kd7mPq2xRt4w' };
    }
    const member = pathname.match(/^\/api\/v1\/admin\/access\/members\/([^/]+)$/);
    if (member) {
      const m = members.find((x) => x.uid === member[1]);
      if (!m) throw new ApiError('Xodim topilmadi.', 404);
      if (method === 'PATCH') {
        m.roleId = String(body.roleId);
        return { ok: true };
      }
      if (method === 'DELETE') {
        members = members.filter((x) => x !== m);
        return { ok: true };
      }
    }
    return undefined;
  };
}

/** Xabarlar, tarif narxlari, sayt sozlamalari — xotirada. */
export function createContentStore(basePlans: { id: string; price: number; kind?: string; days?: number }[]) {
  const now = Date.now();
  let broadcasts: Record<string, unknown>[] = [
    { id: 'b0', title: 'Yangi qoʻllanma: buyurtma qabul qilish', body: 'Ilovadan foydalanish boʻyicha yangi video.', kind: 'yangilik', createdAt: now - 3_600_000, expiresAt: null, audience: ['yangi', 'managers'], style: 'promo', action: { type: 'video', videoId: 'v1' } },
    { id: 'b1', title: 'Yangi imkoniyat: qarzdorlar hisoboti', body: 'Endi qarzdor mijozlar ro\'yxatini bir bosishda ko\'rasiz.', kind: 'yangilik', createdAt: now - 2 * DAY, expiresAt: null, audience: 'all' },
    { id: 'b2', title: 'Texnik ishlar', body: 'Yakshanba 02:00–03:00 da ilova qisqa vaqt ishlamasligi mumkin.', kind: 'eslatma', createdAt: now - 12 * DAY, expiresAt: now - 5 * DAY, audience: 'all' },
  ];
  const botUrl = 'https://t.me/cscrm_namuna_bot';
  let admins = [{ id: 111, name: 'Bosh admin', username: 'cscrm_admin', linkedAt: now - 4 * DAY }];
  let videos: {
    id: string;
    title: string;
    audience: string | string[];
    published: boolean;
    publishedAt: number | null;
    createdAt: number;
    duration: number;
    size: number;
  }[] = [
    { id: 'v1', title: 'Buyurtma qabul qilish', audience: ['yangi', 'managers'], published: true, publishedAt: now - 3_600_000, createdAt: now - 2 * DAY, duration: 154, size: 18_400_000 },
    { id: 'v2', title: 'Yuvish bosqichini yakunlash', audience: ['yuvish'], published: true, publishedAt: now - DAY, createdAt: now - 3 * DAY, duration: 97, size: 11_200_000 },
    { id: 'v3', title: 'Kassa va oy yopish', audience: 'all', published: false, publishedAt: null, createdAt: now - 20 * 60_000, duration: 421, size: 52_800_000 },
  ];
  let releases: {
    id: string;
    version: string;
    build: number;
    notes: string;
    fileName: string;
    size: number;
    createdAt: number;
    publishedAt: number | null;
  }[] = [
    { id: 'r2', version: '1.1.0', build: 261210143, notes: 'Qoʻllanma videolari va yangi versiya haqida xabar.', fileName: 'cscrm-1.1.0-261210143.apk', size: 61_300_000, createdAt: now - 30 * 60_000, publishedAt: null },
    { id: 'r1', version: '1.0.0', build: 1, notes: '', fileName: 'cscrm-1.0.0-1.apk', size: 59_100_000, createdAt: now - 9 * DAY, publishedAt: now - 9 * DAY },
  ];
  const latestBuild = () =>
    releases
      .filter((r) => r.publishedAt !== null)
      .reduce<number | null>((m, r) => (m === null || r.build > m ? r.build : m), null);
  const prices = new Map<string, number>();
  // Panelda o'zgartirilgan sinov muddati (kun); `undefined` — fayldagi qiymat.
  let trialDays: number | undefined;
  let settings = { downloadUrl: 'https://example.uz/cscrm.apk', version: '1.4.0', sizeMb: 54.5, note: 'Tezroq ishlaydi', updatedAt: now - 3 * DAY };

  return function handle(method: string, pathname: string, body: Record<string, unknown>): unknown {
    const base = '/api/v1/admin';
    if (pathname === `${base}/broadcasts`) {
      if (method === 'GET') return { ok: true, broadcasts };
      if (method === 'POST') {
        broadcasts = [{ id: `b${Date.now()}`, title: String(body.title), body: String(body.body), kind: String(body.kind), createdAt: Date.now(), expiresAt: (body.expiresAt as number) ?? null, audience: body.audience ?? 'all', style: body.style ?? 'normal', action: body.action }, ...broadcasts];
        return { ok: true };
      }
    }
    if (pathname === `${base}/bot` && method === 'GET') {
      return {
        ok: true,
        status: { configured: true, username: 'cscrm_namuna_bot', botUrl, webhook: { ok: true, pending: 0, lastError: null, lastErrorAt: null } },
        admins,
        videos: videos.map((v) => ({ ...v, url: `${botUrl}?start=v_${v.id}` })),
        releases,
        latestBuild: latestBuild(),
        canLink: true,
      };
    }
    if (pathname === `${base}/bot/link` && method === 'POST') {
      return { ok: true, url: `${botUrl}?start=link_namuna`, expiresAt: Date.now() + 15 * 60_000 };
    }
    const ba = pathname.match(/^\/api\/v1\/admin\/bot\/admins\/([^/]+)$/);
    if (ba && method === 'DELETE') {
      admins = admins.filter((x) => String(x.id) !== ba[1]);
      return { ok: true };
    }
    const bv = pathname.match(/^\/api\/v1\/admin\/bot\/videos\/([^/]+)$/);
    if (bv) {
      if (method === 'DELETE') {
        videos = videos.filter((x) => x.id !== bv[1]);
        return { ok: true };
      }
      if (method === 'PATCH') {
        videos = videos.map((x) =>
          x.id !== bv[1]
            ? x
            : {
                ...x,
                ...(typeof body.title === 'string' ? { title: body.title } : {}),
                ...(body.audience ? { audience: body.audience as string | string[] } : {}),
                ...(typeof body.published === 'boolean'
                  ? { published: body.published, publishedAt: body.published ? x.publishedAt ?? Date.now() : x.publishedAt }
                  : {}),
              },
        );
        return { ok: true, announced: Boolean(body.announce) };
      }
    }
    const br = pathname.match(/^\/api\/v1\/admin\/bot\/releases\/([^/]+)(\/publish)?$/);
    if (br) {
      if (method === 'POST' && br[2]) {
        releases = releases.map((x) => (x.id === br[1] ? { ...x, publishedAt: Date.now() } : x));
        return { ok: true, sent: 37 };
      }
      if (method === 'DELETE') {
        releases = releases.filter((x) => x.id !== br[1]);
        return { ok: true };
      }
    }
    const b = pathname.match(/^\/api\/v1\/admin\/broadcasts\/([^/]+)$/);
    if (b && method === 'DELETE') {
      broadcasts = broadcasts.filter((x) => x.id !== b[1]);
      return { ok: true };
    }
    if (pathname === `${base}/plans/trial/days`) {
      if (method === 'POST') trialDays = Number(body.days);
      if (method === 'DELETE') trialDays = undefined;
      return { ok: true };
    }
    const p = pathname.match(/^\/api\/v1\/admin\/plans\/([^/]+)\/price$/);
    if (p) {
      if (method === 'POST') prices.set(p[1]!, Number(body.price));
      if (method === 'DELETE') prices.delete(p[1]!);
      return { ok: true };
    }
    if (method === 'GET' && pathname === `${base}/plans`) {
      return {
        ok: true,
        plans: basePlans.map((x) =>
          x.kind === 'trial' && trialDays !== undefined
            ? { ...x, days: trialDays }
            : { ...x, price: prices.get(x.id) ?? x.price },
        ),
      };
    }
    if (pathname === `${base}/site-settings`) {
      if (method === 'PUT') settings = { ...(body as typeof settings), updatedAt: Date.now() };
      return { ok: true, settings };
    }
    return undefined;
  };
}
