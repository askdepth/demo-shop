// server/actions/demo.ts
'use server';

import { revalidatePath, updateTag } from 'next/cache';
import prisma from '@/lib/prisma';
import { requireAdmin } from '@/lib/roles';
import { CACHE_TAGS } from '@/lib/cache';
import { seedDemoData } from '../../prisma/seed-lib';

/** Wipes catalog, carts, orders and reviews and re-creates the deterministic demo data set. */
export async function resetDemoData() {
  await requireAdmin();
  try {
    const result = await seedDemoData(prisma, () => {});
    // Admin must see the fresh catalog immediately, not a stale-while-revalidate copy.
    for (const tag of Object.values(CACHE_TAGS)) updateTag(tag);
    revalidatePath('/', 'layout');
    return { success: true as const, ...result };
  } catch (error) {
    console.error('Reset demo data failed:', error);
    return { success: false as const, error: 'Reset failed. Check the server logs.' };
  }
}
