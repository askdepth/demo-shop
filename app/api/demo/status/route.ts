import { NextResponse } from 'next/server';
import { unstable_cache } from 'next/cache';
import prisma from '@/lib/prisma';
import { HERO_PERSONAS } from '@/lib/demo-personas';
import { CACHE_TAGS } from '@/lib/cache';

// Resolves the seeded emails of the hero personas (they can differ from the
// defaults when db:seed ran with DEMO_INBOX_EMAIL +tag aliases) for the
// sign-in page's quick-login cards. Read-only and cached: it used to run
// ALTER TABLE + bcrypt + 5 user upserts on every cold start and leak DB info.
const getSeededPersonas = unstable_cache(
  async () =>
    prisma.user.findMany({
      where: { id: { in: HERO_PERSONAS.map(p => p.id) } },
      select: { id: true, email: true, name: true },
    }),
  ['demo-hero-personas-v1'],
  { tags: [CACHE_TAGS.user], revalidate: 60 * 60 }
);

export async function GET() {
  const rows = await getSeededPersonas().catch(
    () => [] as Awaited<ReturnType<typeof getSeededPersonas>>
  );
  const dbUsersById = new Map(rows.map(r => [r.id, r] as const));

  const personas = HERO_PERSONAS.map(persona => {
    const dbMatch = dbUsersById.get(persona.id);
    return {
      id: persona.id,
      aliasKey: persona.aliasKey,
      email: dbMatch?.email ?? persona.defaultEmail,
      name: dbMatch?.name ?? persona.name,
      // Public demo credentials (also bundled client-side in lib/demo-personas).
      passwordPlain: persona.passwordPlain,
      segment: persona.segment,
      loyaltyTier: persona.loyaltyTier,
      badgeLabel: persona.badgeLabel,
      storyHint: persona.storyHint,
      recommendedPath: persona.recommendedPath,
      seededInDb: Boolean(dbMatch),
    };
  });

  return NextResponse.json({ personas });
}
