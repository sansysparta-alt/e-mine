import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { test } from "node:test";

/** Aucun emoji dans le dépôt : projet institutionnel (L-46). Les flèches typographiques restent permises. */
const EMOJI = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}]|\u{FE0F}|\u{200D}/u;
/** Motifs de sortie d'outils (croix de statut) lus par un hook ou un sous-agent : pas de l'affichage. */
const PERMIS = new Set(["scripts/hooks/controle-avant-pr.mjs", ".claude/agents/executant.md"]);
const BINAIRES = /\.(png|jpe?g|ico|pdf|woff2?|jar|p12|webp|gif|pptx|xlsx|sql\.gz)$/i;

test("aucun fichier suivi ne contient d'emoji (L-46)", () => {
  const fichiers = execFileSync("git", ["ls-files"], { encoding: "utf8" })
    .split("\n")
    .filter((f) => f && !BINAIRES.test(f) && !PERMIS.has(f));
  const fautifs = fichiers.filter((f) => {
    try {
      return EMOJI.test(readFileSync(f, "utf8"));
    } catch {
      return false;
    }
  });
  assert.deepEqual(fautifs, []);
});
