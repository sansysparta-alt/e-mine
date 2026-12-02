import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const SPECS = fileURLToPath(new URL("../../tests/e2e/specs", import.meta.url));

test("chaque capture des specs E2E laisse le curseur tel quel (L-23)", () => {
  const fautives = [];
  let captures = 0;
  for (const fichier of readdirSync(SPECS, { recursive: true })) {
    if (!fichier.endsWith(".ts")) continue;
    const source = readFileSync(join(SPECS, fichier), "utf8");
    for (const [, options] of source.matchAll(/\.screenshot\(([\s\S]*?)\);/g)) {
      captures += 1;
      if (!/caret:\s*"initial"/.test(options)) fautives.push(`${fichier} : ${options.trim()}`);
    }
  }
  assert.ok(captures > 0, "aucune capture trouvée : le contrôle ne vérifie plus rien");
  assert.deepEqual(fautives, []);
});
