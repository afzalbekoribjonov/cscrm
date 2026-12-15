import { Suspense } from 'react';
import { Outlet } from 'react-router-dom';

import { RouteLoading } from '@/components/RouteLoading';

import '@/styles/help.css';

import { Assistant } from './Assistant';
import { AssistantProvider } from './assistant-context';

/**
 * Yordam markazi karkasi: bosh sahifa, bo'limlar va maqolalar shu
 * ichida almashadi, yordamchi esa o'z joyida qoladi — suhbat sahifadan
 * sahifaga o'tganda uzilmaydi.
 *
 * Ichki `Suspense` shuning uchun: sahifa yuklanayotganda faqat mazmun
 * qismi kutadi — yordamchi oynasi yopilib-ochilib ketmaydi.
 */
export function HelpLayout() {
  return (
    <AssistantProvider>
      <div className="hc">
        <Suspense fallback={<RouteLoading />}>
          <Outlet />
        </Suspense>
      </div>
      <Assistant />
    </AssistantProvider>
  );
}
