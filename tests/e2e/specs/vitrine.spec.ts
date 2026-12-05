import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";

/**
 * Vitrine (lot 6-ter, charte de CLAUDE.md) : site public, pages de connexion et d'inscription
 * (Keycloak, thème e-mine) et écrans de l'investisseur, à 1280 et 375 px.
 *
 * - Accessibilité WCAG 2.1 AA contrôlée par axe-core sur chaque page et à chaque largeur : toute
 *   violation fait échouer le test (CI). Exigence d'ergonomie 5, docs/09-lecons-recette.md L-14.
 * - À 375 px, aucun défilement horizontal.
 * - Captures (`E2E_CAPTURES=1`) dans tests/e2e/captures/<E2E_DOSSIER, « vitrine » par défaut>/,
 *   avec le rapport axe (axe.json) ; en mode captures, les violations sont listées sans échec,
 *   pour photographier l'état « avant » d'un lot.
 */

const SITE = process.env.PUBLIC_WEB_URL ?? "http://localhost:3000";
const MOT_DE_PASSE = process.env.DEMO_PASSWORD ?? "";
const INVESTISSEUR = "f.bangoura@horizon-invest.test";
const CAPTURES = process.env.E2E_CAPTURES === "1";
const DOSSIER = fileURLToPath(
  new URL(`../captures/${process.env.E2E_DOSSIER ?? "vitrine"}/`, import.meta.url),
);

const BUREAU = { width: 1280, height: 800 };
const MOBILE = { width: 375, height: 812 };
const NORMES = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];

/** Pages du site public (SSR/SSG). */
export const PAGES_SITE = [
  "/",
  "/catalogue",
  // Lot 7 : recherche du catalogue (résultats, puis aucun résultat).
  "/catalogue?q=permis",
  "/catalogue?q=tracteur",
  // Lot 7 (C2) : filtres de la liste (catégorie, signataire) et fiche d'un document.
  "/catalogue?categorie=AUTORISATIONS_DNM",
  "/catalogue?categorie=TITRES_CPDM&signataire=Ministre",
  "/catalogue/PRE",
  // US-10.6 (seconde moitié) : notices des actes publiés.
  "/actes-publies",
  "/verifier",
  "/aide",
  "/mentions-legales",
  "/conditions-utilisation",
  "/confidentialite",
  "/accessibilite",
];

/** Écrans de l'investisseur contrôlés par axe (hors menu : profil, aide, notifications). */
const ECRANS_INVESTISSEUR = ["/tableau-de-bord", "/demandes", "/paiements", "/profil", "/aide"];

const rapport: Record<string, unknown[]> = {};

/** Contrôle une page aux deux largeurs : axe, défilement horizontal, captures. */
async function controler(page: Page, nom: string) {
  const anomalies: string[] = [];
  for (const [largeur, taille] of [
    ["bureau", BUREAU],
    ["mobile", MOBILE],
  ] as const) {
    await page.setViewportSize(taille);
    await page.waitForLoadState("networkidle", { timeout: 10_000 }).catch(() => undefined);
    const resultat = await new AxeBuilder({ page }).withTags(NORMES).analyze();
    for (const v of resultat.violations) {
      anomalies.push(
        `${nom} (${largeur}) : ${v.id} [${v.impact}] ${v.help} — ${v.nodes
          .slice(0, 3)
          .map((n) => n.target.join(" "))
          .join(" | ")}`,
      );
    }
    rapport[`${nom}-${largeur}`] = resultat.violations.map((v) => ({
      id: v.id,
      impact: v.impact,
      aide: v.help,
      cibles: v.nodes.map((n) => n.target.join(" ")),
    }));
    if (largeur === "mobile") {
      const deborde = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
      );
      if (deborde) anomalies.push(`${nom} (mobile) : défilement horizontal`);
    }
    if (CAPTURES) {
      mkdirSync(DOSSIER, { recursive: true });
      await page.screenshot({
        path: `${DOSSIER}${nom}-${largeur}.png`,
        fullPage: true,
        caret: "initial",
      });
    }
  }
  await page.setViewportSize(BUREAU);
  return anomalies;
}

function nomPage(prefixe: string, chemin: string) {
  return `${prefixe}-${chemin.replace(/^\//, "").replace(/[/?=&]+/g, "_") || "accueil"}`;
}

test.describe.configure({ mode: "serial" });

test.afterAll(() => {
  if (CAPTURES) {
    mkdirSync(DOSSIER, { recursive: true });
    writeFileSync(`${DOSSIER}axe.json`, JSON.stringify(rapport, null, 2));
  }
});

function conclure(anomalies: string[]) {
  if (CAPTURES) {
    if (anomalies.length) console.log(anomalies.join("\n"));
    return;
  }
  expect(anomalies, anomalies.join("\n")).toEqual([]);
}

test("site public : accessible (WCAG 2.1 AA) et sans défilement à 375 px", async ({ page }) => {
  const anomalies: string[] = [];
  for (const chemin of PAGES_SITE) {
    const reponse = await page.goto(`${SITE}${chemin}`);
    expect(reponse?.status(), chemin).toBeLessThan(400);
    anomalies.push(...(await controler(page, nomPage("site", chemin))));
  }
  conclure(anomalies);
});

test("connexion, inscription et mot de passe oublié : accessibles", async ({ page }) => {
  const anomalies: string[] = [];
  await page.goto("/");
  await expect(page.locator("#kc-login")).toBeVisible();
  anomalies.push(...(await controler(page, "kc-connexion")));

  await page.getByRole("link", { name: "Créer un compte" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  anomalies.push(...(await controler(page, "kc-inscription")));
  // Formulaire envoyé vide : messages d'erreur sous chaque champ.
  await page.locator("form [type=submit]").first().click();
  anomalies.push(...(await controler(page, "kc-inscription-erreurs")));

  await page.goto("/");
  await page.getByRole("link", { name: "Mot de passe oublié ?" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  anomalies.push(...(await controler(page, "kc-mot-de-passe-oublie")));
  conclure(anomalies);
});

test("écrans de l'investisseur : accessibles", async ({ page }) => {
  expect(MOT_DE_PASSE, "DEMO_PASSWORD doit être défini dans .env").not.toBe("");
  await page.goto("/");
  await page.locator("#username").fill(INVESTISSEUR);
  await page.locator("#password").fill(MOT_DE_PASSE);
  await page.locator("#kc-login").click();
  await expect(page).toHaveURL(/\/tableau-de-bord/);
  const anomalies: string[] = [];
  for (const chemin of ECRANS_INVESTISSEUR) {
    await page.goto(chemin);
    anomalies.push(...(await controler(page, nomPage("investisseur", chemin))));
  }
  conclure(anomalies);
});

test("site public : la langue se choisit à côté de l'espace et au pied, et reste choisie", async ({
  page,
}) => {
  await page.goto(`${SITE}/`);
  const barre = page.getByRole("group", { name: "Langue du site" }).first();
  await barre.getByRole("button", { name: "English" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Mining procedures online");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await page.goto(`${SITE}/catalogue`);
  // Le lien de l’espace est en haut et au pied (lot 7) : celui de la barre, le premier.
  await expect(page.getByRole("link", { name: "Access my account" }).first()).toBeVisible();
  // Retour au français par le pied de page.
  await page
    .getByRole("contentinfo")
    .getByRole("group", { name: "Site language" })
    .getByRole("button", { name: "Français" })
    .click();
  await expect(page.locator("html")).toHaveAttribute("lang", "fr");
  await expect(
    page.getByRole("contentinfo").getByRole("button", { name: "Français" }),
  ).toHaveAttribute("aria-current", "true");
});

test("site public : la grande recherche de l'accueil ouvre le catalogue filtré (lot 7)", async ({
  page,
}) => {
  await page.goto(`${SITE}/`);
  await page.getByLabel("Quel document recherchez-vous ?").fill("permis");
  await page.getByRole("button", { name: "Rechercher", exact: true }).click();
  await expect(page).toHaveURL(/\/catalogue\?q=permis/);
  await expect(page.getByRole("status")).toContainText("à « permis »");
  await page.getByRole("link", { name: "Afficher tout le catalogue" }).click();
  await expect(page).toHaveURL(/\/catalogue$/);
});

test("site public : « Créer un compte investisseur » ouvre l'inscription (lot 7)", async ({
  page,
}) => {
  await page.goto(`${SITE}/`);
  await page
    .getByRole("contentinfo")
    .getByRole("link", { name: "Créer un compte investisseur" })
    .click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Créer un compte investisseur");
});
