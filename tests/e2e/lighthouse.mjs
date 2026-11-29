#!/usr/bin/env node
// Scores Lighthouse (lot 6-ter, exigence d'ergonomie 7) : performance, accessibilité et bonnes
// pratiques ≥ 90 sur l'accueil du site et la page de connexion, sur ordinateur et sur mobile.
// À lancer sur des builds de production (`pnpm build`, puis `pnpm start` dans apps/web et apps/app),
// jamais sur `pnpm dev` (le mode développement fausse la performance).
//
// Usage :
//   pnpm --filter @emine/e2e lighthouse                 accueil et connexion (CI)
//   pnpm --filter @emine/e2e lighthouse -- --session    + tableau de bord du Ministre (poste :
//                                                        session de démonstration, DEMO_PASSWORD)
// Résultat : tableau des scores, fichiers dans tests/e2e/lighthouse/ (exclu de Git) ; code de
// sortie 1 si un score est sous le seuil.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const envRacine = fileURLToPath(new URL("../../.env", import.meta.url));
if (existsSync(envRacine)) process.loadEnvFile(envRacine);

const SITE = process.env.PUBLIC_WEB_URL ?? "http://localhost:3000";
const APP = process.env.APP_URL ?? "http://localhost:3001";
const SEUIL = 90;
const CATEGORIES = {
  performance: "Performance",
  accessibility: "Accessibilité",
  "best-practices": "Bonnes pratiques",
};
const DOSSIER = fileURLToPath(new URL("./lighthouse/", import.meta.url));

/** Cookies de session de l'application après connexion du persona Ministre. */
async function cookieSession() {
  const navigateur = await chromium.launch();
  const page = await navigateur.newPage();
  await page.goto(APP);
  await page.locator("#username").fill("i.soumah@e-mine.test");
  await page.locator("#password").fill(process.env.DEMO_PASSWORD ?? "");
  await page.locator("#kc-login").click();
  await page.waitForURL(/\/tableau-de-bord/);
  const cookies = await page.context().cookies(APP);
  await navigateur.close();
  return cookies.map((c) => `${c.name}=${c.value}`).join("; ");
}

const pages = [
  { nom: "Accueil du site", url: `${SITE}/` },
  { nom: "Connexion", url: `${APP}/api/auth/login` },
];
if (process.argv.includes("--session")) {
  pages.push({
    nom: "Tableau de bord (Ministre)",
    url: `${APP}/tableau-de-bord`,
    cookie: await cookieSession(),
  });
}

const chromePath = chromium.executablePath();
const lignes = [];
let echec = false;
rmSync(DOSSIER, { recursive: true, force: true });

for (const appareil of ["bureau", "mobile"]) {
  for (const { nom, url, cookie } of pages) {
    const sortie = `${DOSSIER}${appareil}-${nom.replace(/\W+/g, "-").toLowerCase()}`;
    mkdirSync(sortie, { recursive: true });
    const args = [
      "exec",
      "lhci",
      "collect",
      `--url=${url}`,
      "--numberOfRuns=1",
      `--settings.chromePath=${chromePath}`,
      "--settings.chromeFlags=--headless=new --no-sandbox",
      `--settings.onlyCategories=performance,accessibility,best-practices`,
      ...(appareil === "bureau" ? ["--settings.preset=desktop"] : []),
      ...(cookie ? [`--settings.extraHeaders=${JSON.stringify({ Cookie: cookie })}`] : []),
    ];
    const r = spawnSync("pnpm", args, {
      cwd: sortie,
      encoding: "utf8",
      shell: process.platform === "win32",
    });
    const rapport = readdirSync(`${sortie}/.lighthouseci`).find((f) => /^lhr-.*\.json$/.test(f));
    if (r.status !== 0 || !rapport) {
      console.error(`${nom} (${appareil}) : Lighthouse n'a pas abouti\n${r.stderr}`);
      echec = true;
      continue;
    }
    const lhr = JSON.parse(readFileSync(`${sortie}/.lighthouseci/${rapport}`, "utf8"));
    const scores = Object.keys(CATEGORIES).map((c) =>
      Math.round((lhr.categories[c]?.score ?? 0) * 100),
    );
    if (scores.some((s) => s < SEUIL)) echec = true;
    lignes.push(
      `| ${nom} | ${appareil === "bureau" ? "Ordinateur" : "Mobile"} | ${scores.join(" | ")} |`,
    );
  }
}

console.log(`\n| Page | Appareil | ${Object.values(CATEGORIES).join(" | ")} |`);
console.log(
  `|---|---|${Object.keys(CATEGORIES)
    .map(() => "---:")
    .join("|")}|`,
);
console.log(lignes.join("\n"));
if (echec) {
  console.error(`\nAu moins un score est sous ${SEUIL} (détail : tests/e2e/lighthouse/).`);
  process.exit(1);
}
