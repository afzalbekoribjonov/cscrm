import { Router } from 'express';

import { requireAuth, requireTenant } from '../middleware/auth.js';
import { asyncRoute } from '../middleware/error.js';
import { loadCabinetEmployees, loadCabinetPayments, loadCabinetProfile } from '../services/cabinet.js';

/**
 * Biznes egasining veb-kabineti (`cscrm.uz/kabinet`).
 *
 * Faqat EGA (token da'vosida `role: owner`) va faqat O'Z biznesi —
 * biznes ID so'rovdan emas, tokendan olinadi. Hamma yo'l faqat o'qiydi.
 * Obuna, to'lov so'rovi va xabarlar mavjud `/license/*` yo'llari orqali.
 * Hisobotlar brauzerda, bazadan jonli o'qiladi (services/cabinet.ts).
 */
export const cabinetRouter: Router = Router();

cabinetRouter.use(requireAuth);

/** Kabinetga kirish: kim va qaysi biznes. Ega bo'lmasa — 403. */
cabinetRouter.get(
  '/me',
  asyncRoute(async (req, res) => {
    const { tenantId } = requireTenant(req, 'owner');
    res.json({
      ok: true,
      profile: await loadCabinetProfile({ tenantId, email: req.user!.email, now: Date.now() }),
    });
  }),
);

cabinetRouter.get(
  '/employees',
  asyncRoute(async (req, res) => {
    const { tenantId } = requireTenant(req, 'owner');
    res.json({ ok: true, employees: await loadCabinetEmployees(tenantId) });
  }),
);

cabinetRouter.get(
  '/payments',
  asyncRoute(async (req, res) => {
    const { tenantId } = requireTenant(req, 'owner');
    res.json({ ok: true, payments: await loadCabinetPayments(tenantId) });
  }),
);
