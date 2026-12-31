'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

/** setTimeout overflows above ~24.8 days and would fire immediately. */
const MAX_TIMEOUT_MS = 2_147_483_647;

/**
 * Refreshes server-rendered promo surfaces when `endsAt` passes.
 * Open homepage and sale-page tabs otherwise keep the sale hero until navigation.
 */
export function PromoExpiryRefresh({ endsAt }: { endsAt: string }) {
  const router = useRouter();

  useEffect(() => {
    const remaining = Date.parse(endsAt) - Date.now();
    if (Number.isNaN(remaining) || remaining > MAX_TIMEOUT_MS) return;
    const timer = window.setTimeout(() => router.refresh(), Math.max(0, remaining));
    return () => window.clearTimeout(timer);
  }, [endsAt, router]);

  return null;
}
