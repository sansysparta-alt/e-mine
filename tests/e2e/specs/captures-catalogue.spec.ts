import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  type Browser,
  type BrowserContext,
  expect,
  type Locator,
  type Page,
  test,
} from "@playwright/test";
import { saisirCodeSiDemande } from "./outils/code-email";

/**
 * Captures du catalogue pour la relecture de charte (fiche d'un document, formulaire de
 * proposition, vue du Ministre). Lecture seule : aucune proposition n'est soumise, validée ni
 * refusée. Ne tourne que si E2E_CAPTURES=1 ; images dans tests/e2e/captures/catalogue-charte/.
 */

const MOT_DE_PASSE = process.env.DEMO_PASSWORD ?? "";
const DOSSIER = fileURLToPath(
  new URL(`../captures/${process.env.E2E_DOSSIER ?? "catalogue-charte"}/`, import.meta.url),
);
const COMPTES = { admin: "o.bah@e-mine.test", ministre: "i.soumah@e-mine.test" } as const;
const LANGUES = ["fr", "en"] as const;

test.skip(process.env.E2E_CAPTURES !== "1", "Captures : E2E_CAPTURES=1");

async function ouvrirSession(browser: Browser, email: string) {
  expect(MOT_DE_PASSE, "DEMO_PASSWORD doit être défini dans .env").not.toBe("");
  const contexte = await browser.newContext();
  const page = await contexte.newPage();
  await page.goto("/");
  await page.locator("#username").fill(email);
  await page.locator("#password").fill(MOT_DE_PASSE);
  const depuis = new Date();
  await page.locator("#kc-login").click();
  await saisirCodeSiDemande(page, email, depuis);
  await expect(page).toHaveURL(/\/tableau-de-bord/);
  return { contexte, page };
}

async function langue(contexte: BrowserContext, code: "fr" | "en") {
  await contexte.addCookies([
    { name: "NEXT_LOCALE", value: code, url: process.env.APP_URL ?? "http://localhost:3001" },
  ]);
}

/**
 * Les en-têtes et menus collés (sticky, fixed) se répètent au milieu d'une capture pleine page :
 * ils sont posés à plat le temps de la capture (artefact d'outil, pas un défaut de l'écran).
 */
async function aPlat(page: Page) {
  await page.addStyleTag({
    content: "header, aside { position: static !important; }",
  });
}

async function capturer(page: Page, nom: string) {
  mkdirSync(DOSSIER, { recursive: true });
  await aPlat(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.screenshot({ path: `${DOSSIER}${nom}-bureau.png`, fullPage: true, caret: "initial" });
  await page.setViewportSize({ width: 375, height: 812 });
  await page.screenshot({ path: `${DOSSIER}${nom}-mobile.png`, fullPage: true, caret: "initial" });
  await page.setViewportSize({ width: 1280, height: 800 });
}

/** Capture de la seule fenêtre (dialogues, bloc à l'écran) : une page entière les rend illisibles. */
async function capturerVue(
  page: Page,
  nom: string,
  cible?: Locator,
  place: ScrollLogicalPosition = "center",
) {
  mkdirSync(DOSSIER, { recursive: true });
  for (const [suffixe, largeur, hauteur] of [
    ["bureau", 1280, 800],
    ["mobile", 375, 812],
  ] as const) {
    await page.setViewportSize({ width: largeur, height: hauteur });
    await cible?.evaluate((el, p) => el.scrollIntoView({ block: p }), place);
    await page.waitForTimeout(200);
    await page.screenshot({ path: `${DOSSIER}${nom}-${suffixe}.png`, caret: "initial" });
  }
  await page.setViewportSize({ width: 1280, height: 800 });
}

function passee(): string {
  const d = new Date(Date.now() - 3 * 86_400_000);
  return d.toISOString().slice(0, 10).split("-").reverse().join("/");
}
function future(): string {
  const d = new Date(Date.now() + 30 * 86_400_000);
  return d.toISOString().slice(0, 10).split("-").reverse().join("/");
}

test("catalogue : captures de l'administrateur technique (sans soumettre)", async ({ browser }) => {
  const { contexte, page } = await ouvrirSession(browser, COMPTES.admin);
  for (const l of LANGUES) {
    await langue(contexte, l);
    for (const code of ["PEI", "CCC"]) {
      await page.goto(`/catalogue/${code}`);
      await page.waitForLoadState("networkidle");
      const propose = await page
        .getByRole("link", { name: /Proposer une modification|Propose a change/ })
        .count();
      console.log(`CONSTAT ${l} fiche ${code} : lien « proposer » présent = ${propose > 0}`);
      await capturer(page, `admin-fiche-${code}-${l}`);
    }
    // Formulaire (PEI : sans proposition ouverte si le lien est présent).
    await page.goto("/catalogue/PEI/modifier");
    await page.waitForLoadState("networkidle");
    if (!page.url().includes("/modifier")) {
      console.log(`CONSTAT ${l} : /catalogue/PEI/modifier redirige vers ${page.url()}`);
      continue;
    }
    await capturer(page, `admin-formulaire-vide-${l}`);

    const motif = page.locator("#motif");
    const date = page.locator("#dateEffet");
    // Erreur : motif vide (date du jour par défaut).
    await page.locator("form button[type=submit]").click();
    await page.waitForTimeout(500);
    await capturer(page, `admin-formulaire-erreur-motif-${l}`);
    // Erreur : date d'effet passée (motif valide ; bloquée côté écran, rien n'est envoyé).
    await motif.fill("Relecture de charte : motif de démonstration non soumis");
    await date.fill(passee());
    await page.locator("form button[type=submit]").click();
    await page.waitForTimeout(500);
    expect(page.url()).toContain("/modifier");
    await capturer(page, `admin-formulaire-erreur-date-passee-${l}`);
    // Date future, sans soumettre.
    await date.fill(future());
    await page.waitForTimeout(300);
    await capturer(page, `admin-formulaire-date-future-${l}`);
    // Champ vidé : le format attendu (JJ/MM/AAAA) se lit dans le champ lui-même.
    await date.fill("");
    await date.scrollIntoViewIfNeeded();
    await capturerVue(page, `admin-formulaire-date-vide-${l}`, date, "center");
    // Envoi avec le champ vide : l'erreur se lit sous le champ (rien n'est envoyé).
    await page.locator("form button[type=submit]").click();
    await page.waitForTimeout(500);
    expect(page.url()).toContain("/modifier");
    await capturerVue(page, `admin-formulaire-date-vide-erreur-${l}`, date);
  }
  await contexte.close();
});

test("catalogue : captures du Ministre (dialogue ouvert puis annulé)", async ({ browser }) => {
  const { contexte, page } = await ouvrirSession(browser, COMPTES.ministre);
  for (const l of LANGUES) {
    await langue(contexte, l);
    await page.goto("/catalogue?filtre=A_VALIDER");
    await page.waitForLoadState("networkidle");
    await capturer(page, `ministre-liste-${l}`);
    // Fiche portant la proposition à valider : celle dont le bouton de validation existe.
    const liens = await page
      .locator("a[href^='/catalogue/']")
      .evaluateAll((a) => [
        ...new Set(a.map((x) => (x as HTMLAnchorElement).getAttribute("href"))),
      ]);
    let trouve = false;
    for (const href of liens) {
      if (!href || href.includes("modifier")) continue;
      await page.goto(href);
      await page.waitForLoadState("networkidle");
      const bouton = page.getByRole("button", { name: /Valider la version|Approve the version/ });
      if ((await bouton.count()) === 0) continue;
      trouve = true;
      console.log(`CONSTAT ${l} : proposition à valider sur ${href}`);
      await capturer(page, `ministre-fiche-a-valider-${l}`);
      const titreBloc = page.getByRole("heading", {
        name: /Modification proposée|Proposed change/,
      });
      await capturerVue(page, `ministre-bloc-proposition-${l}`, titreBloc, "start");
      // Les boutons de décision, en bas du bloc, sur leur propre capture.
      const refuser = page
        .getByRole("button", { name: /Refuser la version|Reject the version/ })
        .first();
      await capturerVue(page, `ministre-bloc-decision-${l}`, refuser, "end");
      await bouton.first().click();
      await page.getByRole("dialog").waitFor();
      await capturerVue(page, `ministre-dialogue-validation-${l}`);
      await page.getByRole("button", { name: /Annuler|Cancel/ }).click();
      break;
    }
    expect(trouve, "aucune fiche avec proposition à valider").toBe(true);
  }
  await contexte.close();
});
