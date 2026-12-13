import { NextResponse } from "next/server";
import {
  canDeviceAct,
  effectiveDeviceStatus,
  isOperatorOnline,
  REMOTE_ROLE_LABELS,
  snapshotForRole,
} from "@/lib/remote";
import { databaseErrorResponse, jsonError } from "@/lib/server/http";
import {
  clearRemoteCookie,
  isSameOrigin,
  remoteStore,
  resolveRemoteDevice,
} from "@/lib/server/remote";

/**
 * Sessão do dispositivo remoto (polling da tela /remoto): status do
 * pareamento, papel, validade, estado refletido publicado pelo
 * operador principal (recortado pelo papel) e o destino do último
 * comando deste dispositivo (confirmação aplicada/expirada).
 * Sem cookie válido, 401 — sem pareamento, nada responde.
 */
export async function GET() {
  try {
    const now = Date.now();
    const device = await resolveRemoteDevice(now);
    if (!device) {
      return jsonError(401, "Este aparelho não está pareado. Peça o código ao operador.");
    }
    const status = effectiveDeviceStatus(device, now);
    const store = await remoteStore();
    const approved = canDeviceAct(device, now);
    const [room, lastCommand] = await Promise.all([
      approved ? store.getRoom(device.roomKey) : Promise.resolve(null),
      approved ? store.lastCommandForDevice(device.id) : Promise.resolve(null),
    ]);
    return NextResponse.json({
      status,
      deviceId: device.id,
      deviceName: device.name,
      role: device.role,
      roleLabel: REMOTE_ROLE_LABELS[device.role],
      expiresAt: device.expiresAt ?? null,
      operatorOnline: room ? isOperatorOnline(room.stateUpdatedAt, now) : false,
      state:
        approved && room?.state
          ? snapshotForRole(room.state, device.role)
          : null,
      lastCommand,
      serverTime: now,
    });
  } catch (error) {
    return databaseErrorResponse(error);
  }
}

/** O próprio aparelho se desconecta: sessão revogada e cookie limpo. */
export async function DELETE(request: Request) {
  try {
    if (!isSameOrigin(request)) return jsonError(403, "Origem não permitida.");
    const now = Date.now();
    const device = await resolveRemoteDevice(now);
    if (device) {
      const store = await remoteStore();
      await store.transitionDevice(device.roomKey, device.id, { action: "revoke" }, now);
    }
    await clearRemoteCookie();
    return NextResponse.json({ ok: true });
  } catch (error) {
    return databaseErrorResponse(error);
  }
}
