import { z } from "zod";

/**
 * Validação do servidor. Os schemas de domínio vivem em lib/schemas.ts e
 * são os mesmos usados no cliente (localStorage, backup, projeção) —
 * aqui só reexportamos e mantemos o que é exclusivo da API (credenciais).
 */
export {
  bibleHistorySchema,
  bibleProjectionSchema,
  verseOfDaySchema,
  firstZodError,
  phraseSchema,
  planItemSchema,
  projectionMessageSchema,
  projectionStateSchema,
  settingsSchema,
  servicePlanSchema,
  servicesSchema,
  setlistSchema,
  snapshotSchema,
  songSchema,
  songsSchema,
} from "../schemas";

// Fase 12: schemas do controle remoto (mesmos do cliente, lib/remote.ts).
export {
  remoteCommandSchema,
  remoteDeviceActionSchema,
  remoteOperatorHeartbeatSchema,
  remotePairRequestSchema,
  remoteStateSnapshotSchema,
} from "../remote";

export const credentialsSchema = z.object({
  name: z.string().trim().max(120).optional(),
  email: z.string().trim().toLowerCase().email("E-mail inválido."),
  password: z
    .string()
    .min(8, "A senha precisa de pelo menos 8 caracteres.")
    .max(72, "A senha pode ter no máximo 72 caracteres."),
});
