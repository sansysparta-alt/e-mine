import assert from "node:assert/strict";
import { test } from "node:test";
import { perimees } from "./migrations-perimees.mjs";

test("une migration compilée absente des sources est signalée (L-32)", () => {
  assert.deepEqual(
    perimees(["V54__a.sql", "V56__b.sql", "V55__c.sql"], ["V54__a.sql", "V61__d.sql"]),
    ["V55__c.sql", "V56__b.sql"],
  );
});

test("des migrations identiques, ou une cible vide, ne signalent rien", () => {
  assert.deepEqual(perimees(["V1__a.sql"], ["V1__a.sql", "V2__b.sql"]), []);
  assert.deepEqual(perimees([], ["V1__a.sql"]), []);
});
