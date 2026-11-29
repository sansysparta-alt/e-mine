#!/usr/bin/env node
// Captures ordinateur (1280 px) et mobile (375 px) des écrans, par profil, avec le test de fumée
// (leçon de recette L-01, docs/09-lecons-recette.md). Les images vont dans tests/e2e/captures/
// (exclu de Git) ; à relire avant d'ouvrir la PR d'un écran.
//
// Usage (services démarrés : pnpm infra:up, pnpm dev, pnpm db:seed) :
//   pnpm recette:captures                                   tous les profils, tous les écrans
//   pnpm recette:captures -- --chemins=/remboursements -g FISCAL   un écran, un profil
import { spawnSync } from "node:child_process";

const chemins = process.argv.find((a) => a.startsWith("--chemins="));
const autres = process.argv.slice(2).filter((a) => a !== chemins && a !== "--");

const resultat = spawnSync(
  "pnpm",
  ["exec", "playwright", "test", "--project=fumee", "--no-deps", ...autres],
  {
    stdio: "inherit",
    shell: process.platform === "win32",
    env: {
      ...process.env,
      E2E_CAPTURES: "1",
      E2E_CHEMINS: chemins ? chemins.slice("--chemins=".length) : "",
    },
  },
);
process.exit(resultat.status ?? 1);
