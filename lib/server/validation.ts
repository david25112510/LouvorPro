import { z } from "zod";

export const credentialsSchema = z.object({
  name: z.string().trim().max(120).optional(),
  email: z.string().trim().toLowerCase().email("E-mail inválido."),
  password: z
    .string()
    .min(8, "A senha precisa de pelo menos 8 caracteres.")
    .max(72, "A senha pode ter no máximo 72 caracteres."),
});

export const phraseSchema = z.object({
  id: z.string().min(1).max(120),
  text: z.string().max(500),
  section: z.string().max(80).optional(),
});

export const songSchema = z.object({
  id: z.string().min(1).max(120),
  title: z.string().trim().min(1).max(200),
  artist: z.string().max(200).optional(),
  phrases: z.array(phraseSchema).max(500),
  createdAt: z.string().max(40),
  updatedAt: z.string().max(40),
});

export const settingsSchema = z.object({
  themeIndex: z.number().int().min(0).max(20),
  wordMs: z.number().int().min(80).max(3000),
  bpm: z.number().int().min(30).max(240),
  sensitivity: z.number().min(0.1).max(5),
  pulseMode: z.enum(["off", "demo", "mic"]),
});

export const snapshotSchema = z.object({
  songs: z.array(songSchema).max(2000),
  setlist: z.array(z.string().max(120)).max(500),
  settings: settingsSchema,
  updatedAt: z.string().max(40),
});

export function firstZodError(error: z.ZodError): string {
  return error.issues[0]?.message ?? "Dados inválidos.";
}
