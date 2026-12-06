import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { amorcagePour, baseAutorisee, baseVisee, confirmationValide } from "../demo-reset.mjs";

const script = fileURLToPath(new URL("../demo-reset.mjs", import.meta.url));

test("la base « emine » et toute base hors « _demo » sont refusées", () => {
  for (const nom of [
    "emine",
    "emine_b1",
    "postgres",
    "demo",
    "emine_demo2",
    "",
    " emine_demo",
    "emine_demo ",
    "EMINE_DEMO",
    "emine_demo\n",
    "x; DROP",
  ]) {
    assert.throws(() => baseAutorisee(nom), /Refus/, nom);
  }
  assert.equal(baseAutorisee("emine_demo"), "emine_demo");
  assert.equal(baseAutorisee("recette_demo"), "recette_demo");
});

test("DEMO_DB=emine est refusé, l'absence de variable donne emine_demo", () => {
  assert.throws(() => baseVisee({ DEMO_DB: "emine" }), /Refus/);
  assert.equal(baseVisee({}), "emine_demo");
});

test("sans le nom exact de la base (ou --oui), pas de confirmation", () => {
  assert.equal(confirmationValide("", "emine_demo"), false);
  assert.equal(confirmationValide("oui", "emine_demo"), false);
  assert.equal(confirmationValide("emine", "emine_demo"), false);
  assert.equal(confirmationValide(" emine_demo ", "emine_demo"), true);
  assert.equal(confirmationValide("", "emine_demo", true), true);
});

test("l'amorçage vise la base de démo, pas emine", () => {
  const sql = amorcagePour("emine_demo", "ALTER DATABASE emine OWNER TO emine_owner;");
  assert.match(sql, /ALTER DATABASE emine_demo OWNER/);
});

test("le script refuse DEMO_DB=emine, même avec --oui, sans rien exécuter", () => {
  const r = spawnSync(process.execPath, [script, "--oui"], {
    // PATH vidé : même si le garde-fou régressait, docker serait introuvable (aucun DROP possible).
    env: { ...process.env, DEMO_DB: "emine", PATH: "", Path: "" },
    encoding: "utf8",
  });
  assert.equal(r.status, 2);
  assert.match(r.stderr, /Refus/);
});

test("le script refuse sans confirmation (entrée vide)", () => {
  const r = spawnSync(process.execPath, [script], {
    env: { ...process.env, DEMO_DB: "emine_demo", PATH: "", Path: "" },
    input: "\n",
    encoding: "utf8",
  });
  assert.equal(r.status, 3);
  assert.match(r.stderr, /rien n'a été fait/);
});

test("l'amorçage échoue si la ligne attendue a changé (jamais d'ALTER sur emine)", () => {
  assert.throws(() => amorcagePour("emine_demo", "SELECT 1;"), /Refus/);
});
