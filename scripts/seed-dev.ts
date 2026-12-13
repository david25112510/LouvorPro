/**
 * Seed SOMENTE de desenvolvimento (Fase 15).
 *
 * Cria uma conta, uma igreja de exemplo, duas músicas originais de
 * teste e um culto de exemplo num banco de DESENVOLVIMENTO, para
 * testar login/sync/remoto sem tocar em dado real. Idempotente:
 * rodar de novo não duplica.
 *
 * Travas (lib/database.ts `seedGuard`, todas obrigatórias):
 * NODE_ENV diferente de production, LOUVORPRO_SEED_DEV=1, banco
 * local (ou branch dev/test/staging do Neon com
 * LOUVORPRO_SEED_ALLOW_REMOTE_DEV=1) e SEED_DEV_PASSWORD no
 * ambiente — nenhuma credencial fica no código e nenhum dado
 * fictício entra em produção.
 *
 * Uso:
 *   LOUVORPRO_SEED_DEV=1 SEED_DEV_PASSWORD='...' npm run db:seed:dev
 */
import bcrypt from "bcryptjs";
import { seedGuard } from "../lib/database";
import { getDb } from "../lib/server/db";

const DEV_EMAIL = "dev@louvorpro.local";

async function main(): Promise<void> {
  const guard = seedGuard(process.env);
  if (!guard.allowed) {
    console.error(guard.reason);
    process.exit(1);
  }
  const db = await getDb();
  const passwordHash = await bcrypt.hash(process.env.SEED_DEV_PASSWORD!, 12);

  const user = (await db.user.upsert({
    where: { email: DEV_EMAIL },
    create: { name: "Desenvolvimento LouvorPro", email: DEV_EMAIL, passwordHash },
    update: { passwordHash },
    select: { id: true },
  })) as { id: string };

  const church = (await db.church.upsert({
    where: { slug: "igreja-de-desenvolvimento" },
    create: { name: "Igreja de Desenvolvimento", slug: "igreja-de-desenvolvimento" },
    update: {},
    select: { id: true },
  })) as { id: string };

  await db.churchMember.upsert({
    where: { churchId_userId: { churchId: church.id, userId: user.id } },
    create: { churchId: church.id, userId: user.id, role: "administrador" },
    update: { role: "administrador" },
  });

  const songs = [
    {
      clientId: "seed-dev-musica-1",
      title: "Canção de Teste Um (desenvolvimento)",
      phrases: [
        "Primeira frase de teste para o telão",
        "Segunda frase de teste para conferir a projeção",
      ],
    },
    {
      clientId: "seed-dev-musica-2",
      title: "Canção de Teste Dois (desenvolvimento)",
      phrases: ["Frase única de teste do seed de desenvolvimento"],
    },
  ];
  for (const song of songs) {
    const row = (await db.song.upsert({
      where: { userId_clientId: { userId: user.id, clientId: song.clientId } },
      create: {
        userId: user.id,
        churchId: church.id,
        clientId: song.clientId,
        title: song.title,
        artist: "Seed de desenvolvimento",
      },
      update: { title: song.title, churchId: church.id },
      select: { id: true },
    })) as { id: string };
    await db.phrase.deleteMany({ where: { songId: row.id } });
    await db.phrase.createMany({
      data: song.phrases.map((text, position) => ({
        songId: row.id,
        clientId: `${song.clientId}-frase-${position + 1}`,
        text,
        section: "Verso",
        position,
      })),
    });
  }

  const service = (await db.service.upsert({
    where: {
      userId_clientId: { userId: user.id, clientId: "seed-dev-culto-1" },
    },
    create: {
      userId: user.id,
      churchId: church.id,
      clientId: "seed-dev-culto-1",
      name: "Culto de teste (desenvolvimento)",
      type: "personalizado",
    },
    update: { churchId: church.id },
    select: { id: true },
  })) as { id: string };
  await db.serviceItem.deleteMany({ where: { serviceId: service.id } });
  await db.serviceItem.createMany({
    data: songs.map((song, position) => ({
      serviceId: service.id,
      clientId: `seed-dev-item-${position + 1}`,
      type: "musica",
      title: song.title,
      songClientId: song.clientId,
      position,
    })),
  });

  await db.userSettings.upsert({
    where: { userId: user.id },
    create: { userId: user.id, activeServiceClientId: "seed-dev-culto-1" },
    update: {},
  });
  await db.syncState.upsert({
    where: { userId: user.id },
    create: { userId: user.id },
    update: {},
  });

  console.log(
    `Seed de desenvolvimento pronto: ${DEV_EMAIL} (senha = SEED_DEV_PASSWORD), ` +
      `igreja de exemplo, ${songs.length} músicas de teste e 1 culto de teste.`,
  );
}

main().catch((error: unknown) => {
  console.error(
    "Seed de desenvolvimento falhou:",
    error instanceof Error ? error.message : error,
  );
  process.exit(1);
});
