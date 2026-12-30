import assert from "node:assert/strict";
import { test } from "node:test";
import {
  buildEventIcs,
  buildPixPayload,
  formatBrl,
  goalProgress,
  validatePixKey,
} from "../lib/pix-event";

/**
 * QR Pix (BR Code/EMV) e QR de evento (iCalendar) locais: a prova
 * aqui é estrutural — o payload é desmontado campo a campo por um
 * leitor EMV do próprio teste e o CRC16 é recalculado por uma
 * implementação independente (tabela), além de um vetor completo
 * conferido à mão campo a campo.
 */

// CRC16-CCITT (0xFFFF/0x1021) por tabela — caminho diferente do da
// implementação (bit a bit), para um erro não se esconder nos dois.
const CRC_TABLE = Array.from({ length: 256 }, (_, byte) => {
  let crc = byte << 8;
  for (let bit = 0; bit < 8; bit += 1) {
    crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc;
});

function crc16Independent(text: string): string {
  let crc = 0xffff;
  for (let i = 0; i < text.length; i += 1) {
    crc = ((crc << 8) ^ CRC_TABLE[((crc >> 8) ^ text.charCodeAt(i)) & 0xff]) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

/** Lê campos EMV id+tamanho+valor até acabar o texto. */
function parseEmv(text: string): Map<string, string> {
  const fields = new Map<string, string>();
  let offset = 0;
  while (offset < text.length) {
    const id = text.slice(offset, offset + 2);
    const length = Number(text.slice(offset + 2, offset + 4));
    assert.match(id, /^\d{2}$/, `id EMV inválido em ${offset}`);
    assert.ok(Number.isInteger(length), `tamanho EMV inválido em ${offset}`);
    const value = text.slice(offset + 4, offset + 4 + length);
    assert.equal(value.length, length, `campo ${id} truncado`);
    fields.set(id, value);
    offset += 4 + length;
  }
  assert.equal(offset, text.length);
  return fields;
}

function assertCrcOk(payload: string): void {
  assert.equal(payload.slice(-8, -4), "6304");
  assert.equal(payload.slice(-4), crc16Independent(payload.slice(0, -4)));
}

test("pix: vetor completo conhecido, campo a campo e CRC conferido", () => {
  const payload = buildPixPayload({
    key: "igreja@exemplo.com.br",
    name: "Igreja Templo da Glória",
    city: "Contagem",
    amountCents: 1234,
    txid: "oferta123",
  });
  // Vetor montado à mão: 00=01, 26=GUI+chave, 52=0000, 53=986,
  // 54=12.34, 58=BR, 59/60 sem acento, 62/05=txid, 63=CRC CB9C
  // (recalculado fora da implementação).
  assert.equal(
    payload,
    "00020126430014br.gov.bcb.pix0121igreja@exemplo.com.br" +
      "520400005303986540512.345802BR5923IGREJA TEMPLO DA GLORIA" +
      "6008CONTAGEM62130509oferta1236304CB9C",
  );
  assertCrcOk(payload);

  const fields = parseEmv(payload);
  assert.equal(fields.get("00"), "01");
  const account = parseEmv(fields.get("26")!);
  assert.equal(account.get("00"), "br.gov.bcb.pix");
  assert.equal(account.get("01"), "igreja@exemplo.com.br");
  assert.equal(fields.get("52"), "0000");
  assert.equal(fields.get("53"), "986");
  assert.equal(fields.get("54"), "12.34");
  assert.equal(fields.get("58"), "BR");
  assert.equal(fields.get("59"), "IGREJA TEMPLO DA GLORIA");
  assert.equal(fields.get("60"), "CONTAGEM");
  assert.equal(parseEmv(fields.get("62")!).get("05"), "oferta123");
});

test("pix: sem valor não tem campo 54 e txid ausente vira ***", () => {
  const payload = buildPixPayload({
    key: "+5531999998888",
    name: "José Ávila",
    city: "São Paulo",
  });
  const fields = parseEmv(payload);
  assert.equal(fields.has("54"), false);
  assert.equal(parseEmv(fields.get("62")!).get("05"), "***");
  // Acento removido e maiúsculas em nome/cidade.
  assert.equal(fields.get("59"), "JOSE AVILA");
  assert.equal(fields.get("60"), "SAO PAULO");
  assertCrcOk(payload);

  // Valor zero também é "quem paga digita".
  const zero = buildPixPayload({
    key: "+5531999998888",
    name: "José Ávila",
    city: "São Paulo",
    amountCents: 0,
  });
  assert.equal(parseEmv(zero).has("54"), false);
});

test("pix: nome/cidade truncados em 25/15 e txid saneado", () => {
  const payload = buildPixPayload({
    key: "123.456.789-09",
    name: "Igreja Evangélica Assembleia de Deus Ministério Central",
    city: "São José dos Campos",
    amountCents: 10000,
    description: "Dízimo e oferta",
    txid: "oferta da ceia #42! (dezembro de 2026)",
  });
  const fields = parseEmv(payload);
  assert.equal(fields.get("59")!.length, 25);
  assert.equal(fields.get("60")!.length, 15);
  assert.equal(fields.get("54"), "100.00");
  // CPF vai só com dígitos; descrição sem acento no subcampo 02.
  const account = parseEmv(fields.get("26")!);
  assert.equal(account.get("01"), "12345678909");
  assert.equal(account.get("02"), "Dizimo e oferta");
  const txid = parseEmv(fields.get("62")!).get("05")!;
  assert.match(txid, /^[A-Za-z0-9]{1,25}$/);
  assertCrcOk(payload);
});

test("pix: chave vazia, longa demais ou inválida lança erro em pt-BR", () => {
  assert.throws(
    () => buildPixPayload({ key: "  ", name: "Igreja", city: "Contagem" }),
    /Informe a chave Pix/,
  );
  assert.throws(
    () =>
      buildPixPayload({
        key: `${"a".repeat(80)}@exemplo.com`,
        name: "Igreja",
        city: "Contagem",
      }),
    /longa demais/,
  );
  assert.throws(
    () => buildPixPayload({ key: "não-é-chave", name: "Igreja", city: "Contagem" }),
    /Não reconheci essa chave Pix/,
  );
  assert.throws(
    () =>
      buildPixPayload({
        key: "igreja@exemplo.com.br",
        name: "Igreja",
        city: "Contagem",
        amountCents: -500,
      }),
    /Valor do Pix inválido/,
  );
});

test("validatePixKey: reconhece os cinco tipos de chave", () => {
  assert.deepEqual(validatePixKey("igreja@exemplo.com.br"), {
    ok: true,
    kind: "email",
  });
  assert.deepEqual(validatePixKey("+5531999998888"), {
    ok: true,
    kind: "telefone",
  });
  assert.deepEqual(validatePixKey("+553132221111"), {
    ok: true,
    kind: "telefone",
  });
  assert.deepEqual(validatePixKey("123.456.789-09"), { ok: true, kind: "cpf" });
  assert.deepEqual(validatePixKey("12345678909"), { ok: true, kind: "cpf" });
  assert.deepEqual(validatePixKey("11.222.333/0001-81"), {
    ok: true,
    kind: "cnpj",
  });
  assert.deepEqual(validatePixKey("11222333000181"), { ok: true, kind: "cnpj" });
  assert.deepEqual(
    validatePixKey("123e4567-e89b-12d3-a456-426614174000"),
    { ok: true, kind: "aleatoria" },
  );
});

test("validatePixKey: recusa formato errado e dígito verificador", () => {
  assert.equal(validatePixKey("").ok, false);
  assert.equal(validatePixKey("igreja@").ok, false);
  // Telefone sem +55 não é chave de telefone (11 dígitos caem no CPF
  // e o dígito verificador não confere).
  const semDdi = validatePixKey("31999998888");
  assert.equal(semDdi.ok, false);
  assert.match(semDdi.error!, /\+55/);
  assert.equal(validatePixKey("+553199999888").ok, false); // curto demais
  assert.equal(validatePixKey("123.456.789-00").ok, false); // CPF DV errado
  assert.equal(validatePixKey("11111111111").ok, false); // CPF repetido
  assert.equal(validatePixKey("11.222.333/0001-82").ok, false); // CNPJ DV
  assert.equal(validatePixKey("chave qualquer").ok, false);
  assert.match(validatePixKey("a".repeat(78)).error!, /longa demais/);
});

test("formatBrl: milhares, centavos, zero e negativo", () => {
  assert.equal(formatBrl(0), "R$ 0,00");
  assert.equal(formatBrl(5), "R$ 0,05");
  assert.equal(formatBrl(123456), "R$ 1.234,56");
  assert.equal(formatBrl(100000000), "R$ 1.000.000,00");
  assert.equal(formatBrl(-123456), "-R$ 1.234,56");
});

test("goalProgress: percentual, falta, teto e sem meta", () => {
  assert.deepEqual(goalProgress(100000, 25000), {
    percent: 25,
    remainingCents: 75000,
  });
  assert.deepEqual(goalProgress(300, 100), {
    percent: 33.3,
    remainingCents: 200,
  });
  // Passou da meta: barra cheia, nada faltando.
  assert.deepEqual(goalProgress(100000, 150000), {
    percent: 100,
    remainingCents: 0,
  });
  assert.deepEqual(goalProgress(100000), { percent: 0, remainingCents: 100000 });
  assert.equal(goalProgress(undefined, 500), null);
  assert.equal(goalProgress(0, 500), null);
  assert.equal(goalProgress(-100, 500), null);
});

test("ics: evento completo com UTC, escapes e UID estável", () => {
  const input = {
    title: "Culto da Virada, especial; venha!",
    startsAt: "2026-12-31T20:00:00-03:00",
    location: "Templo, Contagem; MG",
    description: "Traga a família\nComeça às 20h",
    url: "https://exemplo.com/virada",
  };
  const ics = buildEventIcs(input);
  assert.ok(ics.startsWith("BEGIN:VCALENDAR\r\n"));
  assert.ok(ics.endsWith("END:VCALENDAR\r\n"));
  // 20h em -03:00 = 23h UTC; sem endsAt, termina 1h depois.
  assert.match(ics, /DTSTART:20261231T230000Z\r\n/);
  assert.match(ics, /DTEND:20270101T000000Z\r\n/);
  // Vírgula, ponto e vírgula e quebra de linha escapados.
  assert.match(ics, /SUMMARY:Culto da Virada\\, especial\\; venha!\r\n/);
  assert.match(ics, /LOCATION:Templo\\, Contagem\\; MG\r\n/);
  assert.match(ics, /DESCRIPTION:Traga a família\\nComeça às 20h\r\n/);
  assert.match(ics, /URL:https:\/\/exemplo\.com\/virada\r\n/);
  // Mesmo conteúdo, mesmo UID (escanear de novo não duplica).
  const uid = /UID:(.+)\r\n/.exec(ics)![1];
  assert.match(uid, /^louvorpro-[0-9a-f]{16}@louvorpro\.local$/);
  assert.equal(/UID:(.+)\r\n/.exec(buildEventIcs(input))![1], uid);
  assert.notEqual(
    /UID:(.+)\r\n/.exec(buildEventIcs({ ...input, title: "Outro culto" }))![1],
    uid,
  );
});

test("ics: endsAt explícito e linhas dobradas a 75 octetos", () => {
  const ics = buildEventIcs({
    title: "Conferência de jovens — louvor, palavra e comunhão para toda a igreja da cidade",
    startsAt: "2027-01-15T19:30:00-03:00",
    endsAt: "2027-01-15T22:00:00-03:00",
    description: "Descrição bem longa ".repeat(12).trim(),
  });
  assert.match(ics, /DTSTART:20270115T223000Z/);
  assert.match(ics, /DTEND:20270116T010000Z/);
  const encoder = new TextEncoder();
  for (const line of ics.split("\r\n")) {
    assert.ok(
      encoder.encode(line).length <= 75,
      `linha com ${encoder.encode(line).length} octetos: ${line}`,
    );
  }
  // Desdobrando (CRLF+espaço some), o título volta inteiro.
  const unfolded = ics.replace(/\r\n /g, "");
  assert.match(
    unfolded,
    /SUMMARY:Conferência de jovens — louvor\\, palavra e comunhão para toda a igreja da cidade/,
  );
});

test("ics: data inválida, fim antes do início e título vazio lançam erro", () => {
  assert.throws(
    () => buildEventIcs({ title: "Culto", startsAt: "não é data" }),
    /início do evento inválida/,
  );
  assert.throws(
    () =>
      buildEventIcs({
        title: "Culto",
        startsAt: "2026-12-31T20:00:00-03:00",
        endsAt: "amanhã",
      }),
    /término do evento inválida/,
  );
  assert.throws(
    () =>
      buildEventIcs({
        title: "Culto",
        startsAt: "2026-12-31T20:00:00-03:00",
        endsAt: "2026-12-31T19:00:00-03:00",
      }),
    /depois do início/,
  );
  assert.throws(
    () => buildEventIcs({ title: "  ", startsAt: "2026-12-31T20:00:00-03:00" }),
    /título do evento/,
  );
});
