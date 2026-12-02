// Preuve de la règle de fusion automatique : node --test scripts/
import assert from "node:assert/strict";
import { test } from "node:test";

import { deciderFusionAuto, estDocumentation } from "./regle.mjs";

const pr = (fichiers, autres = {}) => ({
  base: "main",
  fichiers: fichiers.map((f) => (typeof f === "string" ? { filename: f } : f)),
  nombreFichiersAnnonce: fichiers.length,
  ...autres,
});

test("PR uniquement docs/ vers main : fusion automatique", () => {
  const d = deciderFusionAuto(pr(["docs/08-reprise.md", "docs/adr/0001-stack.md"]));
  assert.equal(d.fusionAuto, true);
});

test("PR mixte docs et code : fusion manuelle", () => {
  const d = deciderFusionAuto(pr(["docs/03-product-backlog.md", "apps/app/src/page.tsx"]));
  assert.equal(d.fusionAuto, false);
  assert.match(d.raison, /apps\/app\/src\/page\.tsx/);
});

for (const chemin of [
  "api/src/main/resources/db/migration/V60__catalogue.sql", // migration, catalogue du décret
  "scripts/db-seed.mjs", // données de démo
  ".github/workflows/fusion-auto.yml", // la règle elle-même
  "CLAUDE.md",
  "README.md",
  "Docs/08-reprise.md", // casse différente
  "docs", // le dossier, pas un fichier dessous
  "docs/../api/pom.xml",
]) {
  test(`fichier hors docs/ (${chemin}) : fusion manuelle`, () => {
    assert.equal(deciderFusionAuto(pr(["docs/08-reprise.md", chemin])).fusionAuto, false);
  });
}

test("fichier déplacé de api/ vers docs/ : fusion manuelle", () => {
  const d = deciderFusionAuto(
    pr([{ filename: "docs/archive/Ancien.java", previous_filename: "api/src/Ancien.java" }]),
  );
  assert.equal(d.fusionAuto, false);
});

test("fichier déplacé à l'intérieur de docs/ : fusion automatique", () => {
  const d = deciderFusionAuto(
    pr([{ filename: "docs/adr/0002.md", previous_filename: "docs/brouillon.md" }]),
  );
  assert.equal(d.fusionAuto, true);
});

test("PR empilée (base autre que main) : fusion manuelle", () => {
  assert.equal(
    deciderFusionAuto(pr(["docs/08-reprise.md"], { base: "us-02.11-x" })).fusionAuto,
    false,
  );
});

test("étiquette fusion-manuelle : fusion manuelle", () => {
  const d = deciderFusionAuto(pr(["docs/08-reprise.md"], { etiquettes: ["fusion-manuelle"] }));
  assert.equal(d.fusionAuto, false);
});

test("brouillon, fork, liste vide ou incomplète : fusion manuelle", () => {
  assert.equal(deciderFusionAuto(pr(["docs/a.md"], { brouillon: true })).fusionAuto, false);
  assert.equal(deciderFusionAuto(pr(["docs/a.md"], { depuisFork: true })).fusionAuto, false);
  assert.equal(deciderFusionAuto(pr([])).fusionAuto, false);
  assert.equal(
    deciderFusionAuto(pr(["docs/a.md"], { nombreFichiersAnnonce: 3001 })).fusionAuto,
    false,
  );
});

test("estDocumentation", () => {
  assert.equal(estDocumentation("docs/09-lecons-recette.md"), true);
  assert.equal(estDocumentation("docs/"), false);
  assert.equal(estDocumentation(undefined), false);
});
