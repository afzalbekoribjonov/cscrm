import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';

import { RouteLoading } from '@/components/RouteLoading';
import { ToastProvider } from '@/components/ui';
import { OwnerAuthProvider, useOwnerAuth } from '@/lib/owner-auth';
import { useNoIndex } from '@/lib/seo';
// Kabinet panel komponentlaridan foydalanadi — uslublari shu bo'lak bilan.
import '@/styles/ui.css';
import '@/styles/cabinet.css';

import { CabinetLayout } from './CabinetLayout';
import { CabinetLogin } from './CabinetLogin';
import { CabinetMessages } from './CabinetMessages';
import { CabinetSubscription } from './CabinetSubscription';
import { CabinetHome } from './home/CabinetHome';
import { KassaPage } from './kassa/KassaPage';
import { EmployeePayrollPage } from './payroll/EmployeePayrollPage';
import { PayrollPage } from './payroll/PayrollPage';
import { EmployeePage } from './staff/EmployeePage';
import { StaffPage } from './staff/StaffPage';

// Hisobotlar (Excel yozuvchisi, hujjat) — faqat shu sahifa ochilganda yuklanadi.
const ReportsPage = lazy(() => import('./reports/ReportsPage').then((m) => ({ default: m.ReportsPage })));
// Buyurtmalar ro'yxati — o'z sahifasi ochilganda.
const OrdersPage = lazy(() => import('./orders/OrdersPage').then((m) => ({ default: m.OrdersPage })));

function RequireOwner() {
  const { profile, ready } = useOwnerAuth();
  if (!ready) return <RouteLoading label="Tekshirilmoqda…" />;
  if (!profile) return <Navigate to="/kabinet/kirish" replace />;
  return <CabinetLayout />;
}

/** Kabinet ichki marshrutlari — ilova va ko'rib chiqish sahifasi uchun bitta ro'yxat. */
export function cabinetRoutes() {
  return (
    <>
      <Route path="kirish" element={<CabinetLogin />} />
      <Route element={<RequireOwner />}>
        <Route index element={<CabinetHome />} />
        <Route
          path="buyurtmalar"
          element={
            <Suspense fallback={<RouteLoading label="Buyurtmalar yuklanmoqda…" />}>
              <OrdersPage />
            </Suspense>
          }
        />
        <Route path="kassa" element={<KassaPage />} />
        <Route path="obuna" element={<CabinetSubscription />} />
        <Route path="xodimlar" element={<StaffPage />} />
        <Route path="xodimlar/:id" element={<EmployeePage />} />
        <Route path="maosh" element={<PayrollPage />} />
        <Route path="maosh/:id" element={<EmployeePayrollPage />} />
        <Route
          path="hisobotlar"
          element={
            <Suspense fallback={<RouteLoading label="Hisobotlar yuklanmoqda…" />}>
              <ReportsPage />
            </Suspense>
          }
        />
        <Route path="xabarlar" element={<CabinetMessages />} />
        <Route path="*" element={<Navigate to="/kabinet" replace />} />
      </Route>
    </>
  );
}

/**
 * Biznes egasining veb-kabineti (`/kabinet/*`) — ALOHIDA bo'lak.
 *
 * Ilovadagi login va parol bilan kiriladi. Biznes boshqaruvi
 * (2026-12-11): ma'lumot Realtime Database'dan brauzerda JONLI o'qiladi —
 * ilova bilan bir xil so'rovlar va bir xil baza qoidalari
 * (`lib/cabinet`). Server faqat profil, obuna va to'lovlar uchun.
 */
export default function CabinetArea() {
  useNoIndex();
  return (
    <OwnerAuthProvider>
      <ToastProvider>
        <Routes>{cabinetRoutes()}</Routes>
      </ToastProvider>
    </OwnerAuthProvider>
  );
}
