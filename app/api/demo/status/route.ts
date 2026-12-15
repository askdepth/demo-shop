import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { HERO_PERSONAS } from '@/lib/demo-personas';
import { ensureDemoDbSchema } from '@/lib/ensure-demo-db';

export const dynamic = 'force-dynamic';

export async function GET() {
  // Resolve actual seeded emails for the 5 hero personas (supports DEMO_INBOX_EMAIL +tag aliases)
  let dbUsersById = new Map<string, { email: string; name: string | null }>();
  let dbError: string | null = null;
  let dbInfo: { database?: string; user?: string } = {};
  try {
    await ensureDemoDbSchema();
    const rows = await prisma.user.findMany({
      where: {
        id: { in: HERO_PERSONAS.map(p => p.id) },
      },
      select: {
        id: true,
        email: true,
        name: true,
      },
    });
    dbUsersById = new Map(rows.map(r => [r.id, r]));

    const raw = await prisma.$queryRaw<Array<{ current_database: string; current_user: string }>>`SELECT current_database(), current_user;`;
    if (raw?.[0]) {
      dbInfo = { database: raw[0].current_database, user: raw[0].current_user };
    }
  } catch (err) {
    dbError = err instanceof Error ? err.message : String(err);
  }

  const personas = HERO_PERSONAS.map(persona => {
    const dbMatch = dbUsersById.get(persona.id);
    return {
      id: persona.id,
      aliasKey: persona.aliasKey,
      email: dbMatch?.email ?? persona.defaultEmail,
      name: dbMatch?.name ?? persona.name,
      passwordPlain: persona.passwordPlain,
      segment: persona.segment,
      loyaltyTier: persona.loyaltyTier,
      badgeLabel: persona.badgeLabel,
      storyHint: persona.storyHint,
      recommendedPath: persona.recommendedPath,
      seededInDb: Boolean(dbMatch),
    };
  });

  return NextResponse.json({
    database: {
      connected: dbUsersById.size > 0,
      heroUsersFound: dbUsersById.size,
      serverInfo: dbInfo,
      error: dbError,
    },
    personas,
  });
}
