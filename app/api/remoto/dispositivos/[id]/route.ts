import { NextResponse } from "next/server";
import type { DeviceTransition } from "@/lib/remote";
import { databaseErrorResponse, jsonError, readJson } from "@/lib/server/http";
import { isSameOrigin, remoteStore, resolveOperator } from "@/lib/server/remote";
import {
  firstZodError,
  remoteDeviceActionSchema,
} from "@/lib/server/validation";

/**
 * Decisão do operador principal sobre um dispositivo: aprovar (com
 * papel e duração de sessão), recusar, revogar (corta na hora) ou
 * trocar o papel de quem já está aprovado. As transições válidas
 * são decididas pela lógica pura (lib/remote.ts).
 */
export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    if (!isSameOrigin(request)) return jsonError(403, "Origem não permitida.");
    const operator = await resolveOperator({});
    if (!operator.ok) return jsonError(operator.status, operator.error);
    const parsed = remoteDeviceActionSchema.safeParse(await readJson(request));
    if (!parsed.success) return jsonError(400, firstZodError(parsed.error));
    const { action, role, sessionHours } = parsed.data;
    let transition: DeviceTransition;
    switch (action) {
      case "approve":
        transition = {
          action,
          role: role ?? "avancar",
          sessionHours: sessionHours ?? 4,
        };
        break;
      case "setRole":
        if (!role) return jsonError(400, "Informe o novo papel do dispositivo.");
        transition = { action, role };
        break;
      case "refuse":
        transition = { action };
        break;
      case "revoke":
        transition = { action };
        break;
    }
    const { id } = await context.params;
    const store = await remoteStore();
    const result = await store.transitionDevice(
      operator.roomKey,
      id,
      transition,
      Date.now(),
    );
    if (!result.ok) return jsonError(409, result.error);
    return NextResponse.json({ device: result.device });
  } catch (error) {
    return databaseErrorResponse(error);
  }
}
