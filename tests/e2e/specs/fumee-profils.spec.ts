import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { type Browser, expect, type Page, test } from "@playwright/test";
import { saisirCodeSiDemande } from "./outils/code-email";

/**
 * Test de fumée par profil (leçons de recette L-03, L-05, L-06 : `docs/09-lecons-recette.md`).
 * Chaque compte de démonstration ouvre chaque écran de son menu, les pages hors menu, et le premier
 * élément de chaque liste. Sur chaque page : réponse < 400, un titre, aucune erreur affichée,
 * aucune requête de l'application en erreur, aucune erreur dans la console et, à 375 px, aucun
 * défilement horizontal. Toutes les anomalies d'un profil sont listées ensemble.
 *
 * Projet « fumee » : lancé après les autres specs (données du parcours complet). Captures
 * ordinateur et mobile des écrans : `pnpm recette:captures` (voir `captures.mjs`).
 */

const MOT_DE_PASSE = process.env.DEMO_PASSWORD ?? "";
const CAPTURES = process.env.E2E_CAPTURES === "1";
/** Limite les écrans visités (captures des seuls écrans touchés) : préfixes séparés par des virgules. */
const CHEMINS = (process.env.E2E_CHEMINS ?? "").split(",").filter(Boolean);
const DOSSIER_CAPTURES = fileURLToPath(new URL("../captures/", import.meta.url));

const PROFILS: { profil: string; email: string }[] = [
  { profil: "INVESTISSEUR", email: "f.bangoura@horizon-invest.test" },
  { profil: "GUICHET", email: "a.camara@e-mine.test" },
  { profil: "DNM", email: "n.sow@e-mine.test" },
  { profil: "GEOLOGUE", email: "m.keita@e-mine.test" },
  { profil: "INSPECTEUR", email: "f.barry@e-mine.test" },
  { profil: "DIRECTEUR", email: "s.kouyate@e-mine.test" },
  { profil: "MINISTRE", email: "i.soumah@e-mine.test" },
  { profil: "SECRETAIRE_GENERAL", email: "s.toure@e-mine.test" },
  { profil: "FISCAL", email: "m.diallo@e-mine.test" },
  { profil: "BRIGADE", email: "a.conde@e-mine.test" },
  { profil: "ADMIN_TECH", email: "o.bah@e-mine.test" },
];

/** Pages ouvertes par tous, hors du menu principal (`PAGES_HORS_MENU` de la navigation). */
const PAGES_HORS_MENU = ["/notifications", "/profil", "/aide"];

/** Lien étiré d'une ligne cliquable (`classesLienEtire`) : ouvre le premier élément d'une liste. */
const LIEN_LIGNE = "main a[class*='after:absolute'][href^='/']";

const BUREAU = { width: 1280, height: 800 };
const MOBILE = { width: 375, height: 812 };

async function connecter(browser: Browser, email: string): Promise<Page> {
  expect(MOT_DE_PASSE, "DEMO_PASSWORD doit être défini dans .env").not.toBe("");
  const page = await (await browser.newContext({ viewport: BUREAU })).newPage();
  await page.goto("/");
  await page.locator("#username").fill(email);
  await page.locator("#password").fill(MOT_DE_PASSE);
  const depuis = new Date();
  await page.locator("#kc-login").click();
  // Profil interne : code reçu par e-mail si la double authentification est en service (US-01.8).
  await saisirCodeSiDemande(page, email, depuis);
  await expect(page).toHaveURL(/\/tableau-de-bord/);
  return page;
}

/** Attend la fin des chargements, sans bloquer sur une page qui interroge l'API à intervalles. */
async function stabiliser(page: Page) {
  await page.waitForLoadState("networkidle", { timeout: 10_000 }).catch(() => undefined);
}

function nomCapture(chemin: string): string {
  return chemin.replace(/^\//, "").replace(/[/?=&]+/g, "_") || "accueil";
}

/** Adresses du menu principal et de l'action principale, telles qu'affichées à ce profil. */
async function adressesDuMenu(page: Page): Promise<string[]> {
  const liens = page.locator(
    "nav[aria-label='Navigation principale'] a[href^='/'], header a[href^='/']",
  );
  const hrefs = await liens.evaluateAll((elements) =>
    elements.map((e) => new URL((e as HTMLAnchorElement).href).pathname),
  );
  return [...new Set(hrefs)].filter((h) => h !== "/" && !h.startsWith("/api/"));
}

for (const { profil, email } of PROFILS) {
  test(`profil ${profil} : chaque écran s'ouvre sans erreur`, async ({ browser }) => {
    test.setTimeout(10 * 60 * 1000);
    const page = await connecter(browser, email);
    const anomalies: string[] = [];
    let cheminCourant = "/tableau-de-bord";

    const origine = new URL(page.url()).origin;
    page.on("console", (message) => {
      if (message.type() === "error")
        anomalies.push(`${cheminCourant} : console « ${message.text()} »`);
    });
    page.on("pageerror", (erreur) =>
      anomalies.push(`${cheminCourant} : exception « ${erreur.message} »`),
    );
    page.on("response", (reponse) => {
      const url = new URL(reponse.url());
      if (url.origin === origine && reponse.status() >= 400) {
        anomalies.push(`${cheminCourant} : ${reponse.status()} sur ${url.pathname}${url.search}`);
      }
    });

    async function verifier(chemin: string) {
      cheminCourant = chemin;
      const reponse = await page.goto(chemin);
      await stabiliser(page);
      const statut = reponse?.status() ?? 0;
      if (statut >= 400) return; // déjà signalé par l'écoute des réponses
      if ((await page.locator("main h1").count()) === 0) anomalies.push(`${chemin} : aucun titre`);
      // `EtatErreur` (chargement impossible) ; une `Alerte` métier (data-nature) reste permise,
      // par exemple « Ce document a été révoqué ».
      const erreursAffichees = await page
        .locator("main [role='alert']:not([data-nature]):visible")
        .allInnerTexts();
      for (const texte of erreursAffichees) {
        anomalies.push(`${chemin} : erreur affichée « ${texte.replace(/\s+/g, " ").trim()} »`);
      }
      // `caret: "initial"` : par défaut, la capture de Playwright écrit `caret-color` dans le style de
      // chaque champ ; prise avant la fin de l'hydratation (premier affichage en développement), React
      // signalait un écart avec le HTML du serveur (leçon L-23, `docs/09-lecons-recette.md`).
      if (CAPTURES) {
        mkdirSync(`${DOSSIER_CAPTURES}${profil}`, { recursive: true });
        await page.screenshot({
          path: `${DOSSIER_CAPTURES}${profil}/${nomCapture(chemin)}-bureau.png`,
          fullPage: true,
          caret: "initial",
        });
      }
      await page.setViewportSize(MOBILE);
      await page.waitForTimeout(300);
      const debord = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      if (debord > 1) anomalies.push(`${chemin} : défilement horizontal de ${debord} px à 375 px`);
      if (CAPTURES) {
        await page.screenshot({
          path: `${DOSSIER_CAPTURES}${profil}/${nomCapture(chemin)}-mobile.png`,
          fullPage: true,
          caret: "initial",
        });
      }
      // Panneau de la cloche ouvert à 375 et 320 px : il doit rester dans l'écran.
      if (CAPTURES && chemin === "/notifications") {
        for (const largeur of [375, 320]) {
          await page.setViewportSize({ width: largeur, height: MOBILE.height });
          await page.goto(chemin);
          await stabiliser(page);
          await page.getByRole("button", { name: /^Notifications/ }).click();
          const panneau = page
            .locator("section[aria-label][class*='fixed'][class*='inset-x-2']")
            .first();
          await page.waitForTimeout(400);
          await page.screenshot({
            path: `${DOSSIER_CAPTURES}${profil}/cloche-panneau-${largeur}.png`,
            caret: "initial",
          });
          if ((await panneau.count()) > 0) {
            const boite = await panneau.boundingBox();
            if (boite && (boite.x < -0.5 || boite.x + boite.width > largeur + 0.5))
              anomalies.push(`panneau de la cloche hors de l'écran à ${largeur} px`);
          }
        }
      }
      await page.setViewportSize(BUREAU);
    }

    await stabiliser(page);
    const visitees = new Set<string>();
    const aVisiter = [
      ...[...(await adressesDuMenu(page)), ...PAGES_HORS_MENU].filter(
        (c) => CHEMINS.length === 0 || CHEMINS.some((prefixe) => c.startsWith(prefixe)),
      ),
      // Fiche ou file précise demandée pour les captures (« /demandes/42 », « /a-traiter?groupe=x ») :
      // ouverte directement, même hors du menu.
      ...CHEMINS.filter((c) => /^\/[^/?]+(\/[^/]+|\?)/.test(c)),
    ];
    for (const chemin of aVisiter) {
      if (visitees.has(chemin)) continue;
      visitees.add(chemin);
      await verifier(chemin);
      // Premier élément de la liste (fiche de détail), s'il y en a un.
      const lien = page.locator(LIEN_LIGNE).first();
      if ((await lien.count()) === 0) continue;
      const href = await lien.getAttribute("href");
      if (!href || visitees.has(href)) continue;
      visitees.add(href);
      await verifier(href);
    }

    expect(anomalies, `Anomalies du profil ${profil}`).toEqual([]);
  });
}
