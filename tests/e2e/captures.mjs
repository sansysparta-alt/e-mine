#!/usr/bin/env node
// Captures ordinateur (1280 px) et mobile (375 px) des écrans, par profil, avec le test de fumée
// (leçon de recette L-01, docs/09-lecons-recette.md). Les images vont dans tests/e2e/captures/
// (exclu de Git) ; à relire avant d'ouvrir la PR d'un écran.
//
// Usage (services démarrés : pnpm infra:up, pnpm dev, pnpm db:seed) :
//   pnpm recette:captures                                   tous les profils, tous les écrans
//   pnpm recette:captures -- --chemins=/remboursements -g FISCAL   un écran, un profil
//   pnpm recette:captures -- --chemins=/tableau-de-bord,/a-traiter -g "MINISTRE|DNM"
//
// Playwright est lancé par Node, sans shell : sous Windows, cmd ne casse ni « | » ni les
// guillemets (lot 7). Des guillemets restés autour d'un argument sont retirés.
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";

const sansGuillemets = (a) => a.replace(/^(['"])(.*)\1$/, "$2");
const args = process.argv
  .slice(2)
  .map(sansGuillemets)
  .filter((a) => a !== "--");
const chemins = args.find((a) => a.startsWith("--chemins="));
const autres = args.filter((a) => a !== chemins);
// Git Bash convertit « /tableau-de-bord » en « C:/Program Files/Git/tableau-de-bord » avant que
// Node ne le reçoive : on rend le chemin de l'application.
const cheminApplication = (c) => c.replace(/^[A-Za-z]:\/.*?\/Git(?=\/)/, "");
const listeChemins = chemins
  ? chemins.slice("--chemins=".length).split(",").map(cheminApplication).join(",")
  : "";

const cli = createRequire(import.meta.url).resolve("@playwright/test/cli");
const resultat = spawnSync(
  process.execPath,
  [cli, "test", "--project=fumee", "--no-deps", ...autres],
  {
    stdio: "inherit",
    env: {
      ...process.env,
      E2E_CAPTURES: "1",
      E2E_CHEMINS: listeChemins,
    },
  },
);
process.exit(resultat.status ?? 1);
