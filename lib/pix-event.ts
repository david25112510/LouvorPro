/**
 * QR Pix (BR Code/EMV) e QR de evento (iCalendar), 100% locais.
 *
 * Nada aqui toca rede, navegador ou relógio: as funções só montam o
 * texto que depois vira QR pela codificação local de lib/qr.ts
 * (`encodeQr`). A chave Pix da igreja nunca sai do computador do
 * operador para um serviço externo gerar o código — quem lê o QR é
 * o aplicativo do banco de quem oferta.
 *
 * Pix estático no padrão BR Code (EMV QRCPS-MPM, manual do Banco
 * Central): campos id+tamanho+valor, GUI `br.gov.bcb.pix`, moeda
 * 986 (real), país BR e CRC16-CCITT (inicial 0xFFFF, polinômio
 * 0x1021) no campo 63. Nome/cidade vão sem acento, em maiúsculas e
 * truncados (25/15), como o padrão pede.
 */

export interface PixPayloadInput {
  /** Chave Pix: CPF, CNPJ, e-mail, telefone (+55…) ou aleatória (UUID). */
  key: string;
  /** Nome do recebedor (sem acento no payload, até 25 caracteres). */
  name: string;
  /** Cidade do recebedor (sem acento no payload, até 15 caracteres). */
  city: string;
  /** Valor em centavos; ausente ou 0 = quem paga digita o valor. */
  amountCents?: number;
  /** Descrição opcional exibida no banco de quem paga. */
  description?: string;
  /** Identificador da transação: [A-Za-z0-9]{1,25}; ausente vira "***". */
  txid?: string;
}

/** Teto da chave Pix no BR Code (campo 26/01 do manual do BCB). */
const PIX_KEY_MAX_LENGTH = 77;

/** Campo EMV: id de 2 dígitos + tamanho de 2 dígitos + valor. */
function emvField(id: string, value: string): string {
  return `${id}${String(value.length).padStart(2, "0")}${value}`;
}

/** CRC16-CCITT (0xFFFF, polinômio 0x1021) em 4 hex maiúsculas. */
function crc16Ccitt(text: string): string {
  let crc = 0xffff;
  for (let i = 0; i < text.length; i += 1) {
    crc ^= text.charCodeAt(i) << 8;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

/**
 * Nome/cidade do recebedor no formato do BR Code: sem acento, só
 * letras/números/espaço, maiúsculas, truncado no limite do campo.
 */
function sanitizeReceiverText(value: string, maxLength: number): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLength)
    .trim();
}

/** Descrição: sem acento nem controle, espaços colapsados. */
function sanitizeDescription(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\x20-\x7e]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Chave como vai no payload: CPF/CNPJ só com dígitos (sem a
 * pontuação de exibição), o resto como informado (aparado).
 */
function normalizePixKey(key: string, kind: PixKeyKind): string {
  const trimmed = key.trim();
  if (kind === "cpf" || kind === "cnpj") return trimmed.replace(/\D/g, "");
  if (kind === "aleatoria") return trimmed.toLowerCase();
  return trimmed;
}

/**
 * Monta o payload Pix estático completo (o texto do "copia e cola",
 * que também é o conteúdo do QR). Lança `Error` em pt-BR quando a
 * chave é inválida/vazia/longa demais, nome ou cidade ficam vazios
 * depois da limpeza, ou o valor não é um inteiro de centavos válido.
 */
export function buildPixPayload(input: PixPayloadInput): string {
  const check = validatePixKey(input.key ?? "");
  if (!check.ok || !check.kind) {
    throw new Error(check.error ?? "Chave Pix inválida.");
  }
  const key = normalizePixKey(input.key, check.kind);

  const name = sanitizeReceiverText(input.name ?? "", 25);
  if (!name) {
    throw new Error("Informe o nome do recebedor do Pix.");
  }
  const city = sanitizeReceiverText(input.city ?? "", 15);
  if (!city) {
    throw new Error("Informe a cidade do recebedor do Pix.");
  }

  // Campo 26 (conta do recebedor): GUI + chave + descrição opcional.
  // O campo inteiro cabe em 99 caracteres; a descrição é truncada
  // para o que sobra depois de GUI e chave (ou omitida sem espaço).
  const gui = emvField("00", "br.gov.bcb.pix");
  const keyField = emvField("01", key);
  let descriptionField = "";
  const description = sanitizeDescription(input.description ?? "");
  if (description) {
    const room = 99 - gui.length - keyField.length - 4;
    if (room > 0) {
      descriptionField = emvField("02", description.slice(0, room).trim());
    }
  }

  let payload = emvField("00", "01"); // formato do payload
  payload += emvField("26", gui + keyField + descriptionField);
  payload += emvField("52", "0000"); // categoria do recebedor (não informada)
  payload += emvField("53", "986"); // moeda: real

  const amountCents = input.amountCents;
  if (amountCents !== undefined && amountCents !== 0) {
    if (
      !Number.isFinite(amountCents) ||
      !Number.isInteger(amountCents) ||
      amountCents < 0
    ) {
      throw new Error("Valor do Pix inválido: informe centavos inteiros, sem sinal.");
    }
    const amount = `${Math.floor(amountCents / 100)}.${String(
      amountCents % 100,
    ).padStart(2, "0")}`;
    if (amount.length > 13) {
      throw new Error("Valor do Pix alto demais para o QR.");
    }
    payload += emvField("54", amount);
  }

  payload += emvField("58", "BR");
  payload += emvField("59", name);
  payload += emvField("60", city);

  const txid =
    (input.txid ?? "").replace(/[^A-Za-z0-9]/g, "").slice(0, 25) || "***";
  payload += emvField("62", emvField("05", txid));

  // Campo 63: o CRC cobre o payload inteiro, inclusive o "6304".
  payload += "6304";
  return payload + crc16Ccitt(payload);
}

// ---------------------------------------------------------- chave Pix

export type PixKeyKind = "cpf" | "cnpj" | "email" | "telefone" | "aleatoria";

export interface PixKeyCheck {
  ok: boolean;
  kind?: PixKeyKind;
  error?: string;
}

/** Dígitos verificadores do CPF (módulo 11). */
function cpfCheckDigitsOk(digits: string): boolean {
  if (/^(\d)\1{10}$/.test(digits)) return false;
  const digit = (length: number) => {
    let sum = 0;
    for (let i = 0; i < length; i += 1) {
      sum += Number(digits[i]) * (length + 1 - i);
    }
    const rest = (sum * 10) % 11;
    return rest === 10 ? 0 : rest;
  };
  return digit(9) === Number(digits[9]) && digit(10) === Number(digits[10]);
}

/** Dígitos verificadores do CNPJ (módulo 11, pesos 2–9 em ciclo). */
function cnpjCheckDigitsOk(digits: string): boolean {
  if (/^(\d)\1{13}$/.test(digits)) return false;
  const digit = (length: number) => {
    let sum = 0;
    for (let i = 0; i < length; i += 1) {
      sum += Number(digits[i]) * (((length - 1 - i) % 8) + 2);
    }
    const rest = sum % 11;
    return rest < 2 ? 0 : 11 - rest;
  };
  return digit(12) === Number(digits[12]) && digit(13) === Number(digits[13]);
}

/**
 * Reconhece o tipo da chave Pix pelo formato: e-mail, telefone
 * brasileiro com +55 e DDD, CPF (11 dígitos, com ou sem pontuação,
 * dígito verificador conferido), CNPJ (14 dígitos, idem) ou chave
 * aleatória (UUID). Não confirma se a chave existe no banco — isso
 * só o banco de quem paga sabe; aqui é formato, para o operador não
 * projetar um QR com a chave digitada errada.
 */
export function validatePixKey(key: string): PixKeyCheck {
  const value = (key ?? "").trim();
  if (!value) {
    return { ok: false, error: "Informe a chave Pix." };
  }
  if (value.length > PIX_KEY_MAX_LENGTH) {
    return {
      ok: false,
      error: `Chave Pix longa demais (máximo ${PIX_KEY_MAX_LENGTH} caracteres). Confira se colou só a chave.`,
    };
  }

  if (value.includes("@")) {
    const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value);
    return emailOk
      ? { ok: true, kind: "email" }
      : { ok: false, error: "E-mail da chave Pix inválido. Confira o endereço completo." };
  }

  if (
    /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(
      value,
    )
  ) {
    return { ok: true, kind: "aleatoria" };
  }

  if (value.startsWith("+")) {
    // +55 + DDD (2 dígitos) + celular (9 + 8) ou fixo (8, começando 2–5).
    const phoneOk = /^\+55[1-9]\d(?:9\d{8}|[2-5]\d{7})$/.test(value);
    return phoneOk
      ? { ok: true, kind: "telefone" }
      : {
          ok: false,
          error:
            "Telefone da chave Pix inválido. Use o formato +55, DDD e número, só com dígitos (ex.: +5511999998888).",
        };
  }

  const digits = value.replace(/\D/g, "");
  const onlyDigitsAndPunctuation = /^[\d.\-/ ]+$/.test(value);
  if (onlyDigitsAndPunctuation && digits.length === 11) {
    return cpfCheckDigitsOk(digits)
      ? { ok: true, kind: "cpf" }
      : {
          ok: false,
          error:
            "CPF da chave Pix não confere (dígito verificador). Se a chave for telefone, inclua o +55 e o DDD.",
        };
  }
  if (onlyDigitsAndPunctuation && digits.length === 14) {
    return cnpjCheckDigitsOk(digits)
      ? { ok: true, kind: "cnpj" }
      : { ok: false, error: "CNPJ da chave Pix não confere (dígito verificador)." };
  }

  return {
    ok: false,
    error:
      "Não reconheci essa chave Pix. Use CPF, CNPJ, e-mail, telefone com +55 e DDD, ou a chave aleatória do banco.",
  };
}

/** Centavos → "R$ 1.234,56" (negativo: "-R$ 1.234,56"). */
export function formatBrl(cents: number): string {
  const safe = Number.isFinite(cents) ? Math.round(cents) : 0;
  const sign = safe < 0 ? "-" : "";
  const absolute = Math.abs(safe);
  const reais = String(Math.floor(absolute / 100)).replace(
    /\B(?=(\d{3})+(?!\d))/g,
    ".",
  );
  const centavos = String(absolute % 100).padStart(2, "0");
  return `${sign}R$ ${reais},${centavos}`;
}

/**
 * Andamento de uma meta de arrecadação (ex.: oferta para um projeto):
 * percentual de 0 a 100 (uma casa) e quanto falta, em centavos.
 * Sem meta válida (ausente, zero ou negativa) devolve `null` — a
 * tela mostra só o valor arrecadado, sem barra inventada.
 */
export function goalProgress(
  goalCents?: number,
  raisedCents?: number,
): { percent: number; remainingCents: number } | null {
  if (
    goalCents === undefined ||
    !Number.isFinite(goalCents) ||
    goalCents <= 0
  ) {
    return null;
  }
  const raised =
    raisedCents !== undefined && Number.isFinite(raisedCents)
      ? Math.max(0, raisedCents)
      : 0;
  const percent = Math.min(100, Math.round((raised / goalCents) * 1000) / 10);
  return {
    percent,
    remainingCents: Math.max(0, Math.round(goalCents - raised)),
  };
}

// ---------------------------------------------------------- evento (ICS)

export interface EventQrInput {
  title: string;
  /** Início em ISO (ex.: "2026-12-31T20:00:00-03:00"). */
  startsAt: string;
  /** Fim em ISO; ausente = uma hora depois do início. */
  endsAt?: string;
  location?: string;
  description?: string;
  url?: string;
}

/** Data → "20261231T230000Z" (UTC, formato do iCalendar). */
function icsUtc(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return (
    `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}` +
    `T${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}Z`
  );
}

/** Escape de texto do iCalendar: barra, ponto e vírgula, vírgula, quebra. */
function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r\n|\r|\n/g, "\\n");
}

/**
 * Dobra a linha em 75 octetos (regra do iCalendar), com continuação
 * "CRLF + espaço", sem partir um caractere UTF-8 no meio.
 */
function foldIcsLine(line: string): string {
  const encoder = new TextEncoder();
  const parts: string[] = [];
  let current = "";
  let currentBytes = 0;
  let limit = 75;
  for (const char of line) {
    const charBytes = encoder.encode(char).length;
    if (currentBytes + charBytes > limit && current) {
      parts.push(current);
      current = "";
      currentBytes = 0;
      limit = 74; // a continuação já gasta 1 octeto com o espaço
    }
    current += char;
    currentBytes += charBytes;
  }
  parts.push(current);
  return parts.join("\r\n ");
}

/**
 * UID estável derivado do conteúdo (FNV-1a de 64 bits): o mesmo
 * evento gera sempre o mesmo UID, então escanear o QR duas vezes
 * atualiza o compromisso em vez de duplicar na agenda.
 */
function eventUid(seed: string): string {
  let hash = 0xcbf29ce484222325n;
  const prime = 0x100000001b3n;
  const mask = 0xffffffffffffffffn;
  for (const byte of new TextEncoder().encode(seed)) {
    hash = ((hash ^ BigInt(byte)) * prime) & mask;
  }
  return `louvorpro-${hash.toString(16).padStart(16, "0")}@louvorpro.local`;
}

/**
 * Monta o iCalendar (VCALENDAR/VEVENT) do evento — o texto que vira
 * QR para a congregação salvar na agenda do celular. Horários em
 * UTC, textos escapados, linhas dobradas a 75 octetos e UID estável.
 * Data inválida (ou fim antes do início) lança `Error` em pt-BR.
 */
export function buildEventIcs(input: EventQrInput): string {
  const title = (input.title ?? "").trim();
  if (!title) {
    throw new Error("Informe o título do evento.");
  }
  const starts = new Date(input.startsAt);
  if (Number.isNaN(starts.getTime())) {
    throw new Error("Data/hora de início do evento inválida.");
  }
  let ends: Date;
  if (input.endsAt !== undefined && input.endsAt !== "") {
    ends = new Date(input.endsAt);
    if (Number.isNaN(ends.getTime())) {
      throw new Error("Data/hora de término do evento inválida.");
    }
    if (ends.getTime() <= starts.getTime()) {
      throw new Error("O término do evento precisa ser depois do início.");
    }
  } else {
    ends = new Date(starts.getTime() + 60 * 60 * 1000);
  }

  const location = (input.location ?? "").trim();
  const description = (input.description ?? "").trim();
  const url = (input.url ?? "").replace(/[\r\n\s]+/g, "");

  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//LouvorPro//Evento//PT-BR",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${eventUid(
      [title, starts.toISOString(), ends.toISOString(), location, description, url].join(
        "|",
      ),
    )}`,
    // DTSTAMP determinístico (= início): a função é pura e o mesmo
    // evento sempre gera o mesmo texto/QR, sem depender do relógio.
    `DTSTAMP:${icsUtc(starts)}`,
    `DTSTART:${icsUtc(starts)}`,
    `DTEND:${icsUtc(ends)}`,
    `SUMMARY:${escapeIcsText(title)}`,
  ];
  if (location) lines.push(`LOCATION:${escapeIcsText(location)}`);
  if (description) lines.push(`DESCRIPTION:${escapeIcsText(description)}`);
  if (url) lines.push(`URL:${url}`);
  lines.push("END:VEVENT", "END:VCALENDAR");

  return `${lines.map(foldIcsLine).join("\r\n")}\r\n`;
}


/** Mensagem local, sem registrar a chave em histórico/logs.
 * Campos vazios representam ausência; o saneamento também apara espaços.
 */
export function pixKeyChangeMessage(
  current?: string,
  next?: string,
): string | null {
  const previous = current?.trim() ?? "";
  const proposed = next?.trim() ?? "";
  if (previous === proposed) return null;
  return `A chave Pix muda de "${previous || "(sem chave)"}" para "${proposed || "(sem chave)"}". Confira com a tesouraria antes de confirmar.`;
}
