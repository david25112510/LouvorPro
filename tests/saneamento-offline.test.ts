import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { BIBLE_BOOKS } from "../lib/bible";
import {
  buildOfflinePrecacheUrls,
  describePrecacheReport,
  evaluatePrecacheReport,
} from "../lib/offline";

/** Saneamento P1-5 — "pronto para offline" só com tudo confirmado. */

test("P1-5: relatório só é ready com todos os obrigatórios confirmados", () => {
  const urls = buildOfflinePrecacheUrls(BIBLE_BOOKS.map((b) => b.code));
  assert.equal(urls.filter((u) => u.startsWith("/biblia/")).length, 66);
  const allOk = evaluatePrecacheReport(
    urls,
    urls.map((url) => ({ url, ok: true })),
  );
  assert.equal(allOk.ready, true);
  assert.match(describePrecacheReport(allOk), /Pronto para uso offline/);

  const oneMissing = evaluatePrecacheReport(
    urls,
    urls.slice(1).map((url) => ({ url, ok: true })),
  );
  assert.equal(oneMissing.ready, false);
  assert.equal(oneMissing.failed.length, 1);
  assert.match(describePrecacheReport(oneMissing), /incompleto/);

  const oneFailed = evaluatePrecacheReport(
    urls,
    urls.map((url, i) => ({ url, ok: i !== 0, error: "rede" })),
  );
  assert.equal(oneFailed.ready, false);
  assert.equal(oneFailed.failed[0]?.url, urls[0]);
});

test("P1-5: conteúdo externo é identificado e nunca conta como guardado", () => {
  const report = evaluatePrecacheReport(
    ["/", "https://cdn.exemplo.com/fundo.mp4"],
    [{ url: "/", ok: true }],
  );
  assert.equal(report.ready, true);
  assert.deepEqual(report.external, ["https://cdn.exemplo.com/fundo.mp4"]);
  assert.equal(report.total, 1);
});

test("P1-5: SW confirma item a item com retry e cliente aguarda (trava)", () => {
  const sw = readFileSync("public/sw.js", "utf8");
  assert.match(sw, /PRECACHE_PROGRESS/);
  assert.match(sw, /PRECACHE_DONE/);
  assert.match(sw, /addWithRetry/);
  assert.match(sw, /cache\.match\(url\)/);
  // Sem skipWaiting automático: atualização nunca assume no culto.
  const install = sw.slice(sw.indexOf('addEventListener("install"'), sw.indexOf('addEventListener("activate"'));
  assert.doesNotMatch(install, /self\.skipWaiting\(\)/);
  const client = readFileSync("lib/platform/sw-update.ts", "utf8");
  assert.match(client, /PRECACHE_DONE/);
  assert.match(client, /evaluatePrecacheReport/);
});
