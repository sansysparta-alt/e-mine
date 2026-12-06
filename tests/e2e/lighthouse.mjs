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
// Résultat : médiane de 3 mesures par page et par appareil, fichiers dans tests/e2e/lighthouse/
// (exclu de Git) ; code de
// sortie 1 si un score est sous le seuil.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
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

/** Dernier code de connexion (US-01.8) envoyé à cette adresse depuis `depuis` (Mailpit). */
async function codeRecu(email, depuis) {
  const mailpit = process.env.MAILPIT_URL ?? "http://localhost:8025";
  for (let essai = 0; essai < 30; essai++) {
    const requete = `${mailpit}/api/v1/search?query=${encodeURIComponent(`to:${email}`)}&limit=5`;
    const liste = await (await fetch(requete)).json();
    const recent = liste.messages.find(
      (m) =>
        /code de connexion|sign-in code/i.test(m.Subject) && Date.parse(m.Created) >= depuis - 2000,
    );
    if (recent) {
      const detail = await (await fetch(`${mailpit}/api/v1/message/${recent.ID}`)).json();
      const trouve = /^\s*(\d{4}) (\d{4})\s*$/m.exec(detail.Text);
      if (trouve) return `${trouve[1]}${trouve[2]}`;
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error(`Aucun code de connexion reçu par ${email}`);
}

/** Cookies de session de l'application après connexion du persona Ministre. */
async function cookieSession() {
  const navigateur = await chromium.launch();
  const page = await navigateur.newPage();
  await page.goto(APP);
  await page.locator("#username").fill("i.soumah@e-mine.test");
  await page.locator("#password").fill(process.env.DEMO_PASSWORD ?? "");
  const depuis = Date.now();
  await page.locator("#kc-login").click();
  // Double authentification en service sur le poste (US-01.8) : page du code, code lu dans Mailpit.
  await page.waitForURL(
    (u) => !u.href.includes("/realms/emine/") || u.href.includes("login-actions"),
  );
  if ((await page.locator("#code").count()) > 0) {
    await page.locator("#code").fill(await codeRecu("i.soumah@e-mine.test", depuis));
    await page.locator("#kc-login").click();
  }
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

/** Configuration Lighthouse CI portant le cookie de session (fichier temporaire). */
function configSession(sortie, cookie) {
  const chemin = `${sortie}/lhci-session.json`;
  writeFileSync(
    chemin,
    JSON.stringify({ ci: { collect: { settings: { extraHeaders: { Cookie: cookie } } } } }),
  );
  return chemin;
}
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
      "--numberOfRuns=3",
      `--settings.chromePath=${chromePath}`,
      "--settings.chromeFlags=--headless=new --no-sandbox",
      `--settings.onlyCategories=performance,accessibility,best-practices`,
      ...(appareil === "bureau" ? ["--settings.preset=desktop"] : []),
      // Cookie de session : fichier de configuration (les guillemets d'un JSON en argument ne
      // survivent pas au shell de Windows), supprimé après la mesure.
      ...(cookie ? [`--config=${configSession(sortie, cookie)}`] : []),
    ];
    const r = spawnSync("pnpm", args, {
      cwd: sortie,
      encoding: "utf8",
      shell: process.platform === "win32",
    });
    rmSync(`${sortie}/lhci-session.json`, { force: true });
    // Médiane de 3 mesures par catégorie (recommandation Lighthouse : une mesure varie).
    const rapports = readdirSync(`${sortie}/.lighthouseci`).filter((f) => /^lhr-.*\.json$/.test(f));
    if (r.status !== 0 || rapports.length === 0) {
      console.error(`${nom} (${appareil}) : Lighthouse n'a pas abouti\n${r.stderr}`);
      echec = true;
      continue;
    }
    const lhrs = rapports.map((f) =>
      JSON.parse(readFileSync(`${sortie}/.lighthouseci/${f}`, "utf8")),
    );
    const mediane = (valeurs) => [...valeurs].sort((x, y) => x - y)[Math.floor(valeurs.length / 2)];
    const scores = Object.keys(CATEGORIES).map((c) =>
      mediane(lhrs.map((lhr) => Math.round((lhr.categories[c]?.score ?? 0) * 100))),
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
