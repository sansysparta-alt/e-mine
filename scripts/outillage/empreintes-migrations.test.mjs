import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  DOSSIER_MIGRATIONS,
  ecarts,
  empreinte,
  empreintesDuDossier,
  REGISTRE,
} from "./empreintes-migrations.mjs";

test("aucune migration figée n'a été modifiée, supprimée ou oubliée (L-22)", () => {
  const registre = JSON.parse(readFileSync(REGISTRE, "utf8"));
  assert.deepEqual(ecarts(empreintesDuDossier(DOSSIER_MIGRATIONS), registre), []);
});

test("l'empreinte ignore les fins de ligne et la marque d'ordre des octets", () => {
  assert.equal(empreinte("\uFEFFSELECT 1;\r\nSELECT 2;\r\n"), empreinte("SELECT 1;\nSELECT 2;"));
  assert.notEqual(empreinte("SELECT 1;"), empreinte("SELECT 2;"));
});

test("une migration modifiée, supprimée ou sans empreinte est signalée", () => {
  const messages = ecarts({ "V1__a.sql": 2, "V3__c.sql": 3 }, { "V1__a.sql": 1, "V2__b.sql": 2 });
  assert.equal(messages.length, 3);
  assert.match(messages[0], /V1__a\.sql : migration modifiée/);
  assert.match(messages[1], /V2__b\.sql : migration supprimée/);
  assert.match(messages[2], /V3__c\.sql : empreinte absente/);
});
