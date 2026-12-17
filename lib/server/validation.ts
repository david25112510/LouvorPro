/**
 * Validação do servidor. Os schemas de domínio vivem em lib/schemas.ts e
 * são os mesmos usados no cliente (localStorage, backup, projeção) —
 * aqui só reexportamos (credenciais/equipe vivem em lib/accounts.ts).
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

/** @deprecated Fase 16: use registerSchema/loginSchema (lib/accounts.ts). */
export { registerSchema as credentialsSchema } from "../accounts";

// Fase 16: schemas de conta/equipe (mesmos do cliente, lib/accounts.ts).
export {
  acceptInviteSchema,
  changeEmailSchema,
  changePasswordSchema,
  confirmTokenSchema,
  createChurchSchema,
  createInviteSchema,
  forgotPasswordSchema,
  loginSchema,
  memberRoleSchema,
  registerSchema,
  renameChurchSchema,
  resetPasswordSchema,
  transferAdminSchema,
} from "../accounts";

// D31: schemas da letra no celular (mesmos do cliente, lib/follow-along.ts).
export {
  followEnterSchema,
  followOperatorActionSchema,
  followOperatorHeartbeatSchema,
  followPublicStateSchema,
} from "../follow-along";
