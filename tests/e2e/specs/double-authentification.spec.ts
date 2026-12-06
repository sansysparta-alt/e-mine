import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { dernierCodeRecu } from "./outils/code-email";

/**
 * Double authentification des agents (US-01.8, décision V1-10) : après le mot de passe, un profil
 * interne concerné (ici l'agent du guichet unique, CPDM) reçoit un code de 8 chiffres par e-mail ;
 * code incorrect signalé sous le champ avec les essais restants ; bon code : accès à l'espace.
 * Un usager du site (investisseur) n'a jamais de code à saisir.
 *
 * Ne tourne que si la double authentification est en service (poste du porteur, DOUBLE_AUTH_ACTIVE
 * absent ou true) ; en CI, le repli global la coupe (e2e.yml) et la spec se signale ignorée.
 * Captures 1280 et 375 px de la page du code : E2E_CAPTURES=1.
 */

const MOT_DE_PASSE = process.env.DEMO_PASSWORD ?? "";
const AGENT = "a.camara@e-mine.test";
const INVESTISSEUR = "f.bangoura@horizon-invest.test";
const NORMES = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];
const DOSSIER = fileURLToPath(
  new URL(`../captures/${process.env.E2E_DOSSIER ?? "double-authentification"}/`, import.meta.url),
);

/** Captures 1280 et 375 px de l'écran courant (`E2E_CAPTURES=1`). */
async function capturer(page: Page, nom: string) {
  if (process.env.E2E_CAPTURES !== "1") return;
  mkdirSync(DOSSIER, { recursive: true });
  await page.screenshot({ path: `${DOSSIER}${nom}-bureau.png`, fullPage: true, caret: "initial" });
  await page.setViewportSize({ width: 375, height: 812 });
  await page.screenshot({ path: `${DOSSIER}${nom}-mobile.png`, fullPage: true, caret: "initial" });
  await page.setViewportSize({ width: 1280, height: 800 });
}

/** Identifiant et mot de passe ; renvoie l'instant de l'envoi (pour retrouver le bon e-mail). */
async function motDePasse(page: Page, email: string): Promise<Date> {
  await page.goto("/");
  await page.locator("#username").fill(email);
  await page.locator("#password").fill(MOT_DE_PASSE);
  const depuis = new Date();
  await page.locator("#kc-login").click();
  return depuis;
}

/** Aucune violation axe et aucun défilement horizontal, à 1280 puis 375 px. */
async function controlerAccessibilite(page: Page) {
  for (const taille of [
    { width: 1280, height: 800 },
    { width: 375, height: 812 },
  ]) {
    await page.setViewportSize(taille);
    const resultat = await new AxeBuilder({ page }).withTags(NORMES).analyze();
    expect(resultat.violations.map((v) => `${v.id} : ${v.help}`)).toEqual([]);
    const debord = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(debord, `défilement horizontal à ${taille.width} px`).toBe(false);
  }
  await page.setViewportSize({ width: 1280, height: 800 });
}

test("agent du guichet : code à 8 chiffres reçu par e-mail, essais restants, accès à l'espace", async ({
  page,
  request,
}) => {
  expect(MOT_DE_PASSE, "DEMO_PASSWORD doit être défini dans .env").not.toBe("");
  const depuis = await motDePasse(page, AGENT);
  const champ = page.locator("#code");
  await expect
    .poll(async () => (await champ.count()) > 0 || !page.url().includes("/realms/emine/"), {
      timeout: 30_000,
    })
    .toBe(true);
  test.skip(
    (await champ.count()) === 0,
    "Double authentification coupée sur cet environnement (DOUBLE_AUTH_ACTIVE=false) : spec à jouer sur le poste.",
  );

  await expect(page).toHaveTitle("Code de connexion · e-mine");
  await expect(
    page.getByRole("heading", { level: 1, name: "Confirmez votre connexion" }),
  ).toBeVisible();
  // Adresse masquée et validité dans la consigne ; aucune mention de sécurité en pied de carte
  // (l’annonce de la double authentification est réservée à la page de connexion).
  await expect(page.locator("#consigne-code")).toContainText("a.•••@e-mine.test");
  await expect(page.locator("#consigne-code")).toContainText("valable 5 minutes");
  await expect(page.locator(".emine-securite")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Confirmer le code" })).toBeVisible();
  await expect(champ).toHaveAttribute("autocomplete", "one-time-code");
  await expect(champ).toHaveAttribute("inputmode", "numeric");
  await expect(page.getByRole("button", { name: "Recevoir un nouveau code" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Retour à la connexion" })).toBeVisible();
  await controlerAccessibilite(page);
  await capturer(page, "kc-code");

  // E-mail : objet, code groupé « 1234 5678 », validité.
  const code = await dernierCodeRecu(request, AGENT, depuis);
  expect(code).toMatch(/^\d{8}$/);

  // Saisie mal formée : message sous le champ, aucun essai consommé.
  await champ.fill("1234");
  await page.locator("#kc-login").click();
  await expect(page.locator("#erreur-code")).toHaveText(/Le code compte 8 chiffres/);

  // Code incorrect : « Il vous reste 2 essais. » sous le champ, lié au champ.
  const faux = code === "00000000" ? "11111111" : "00000000";
  await page.locator("#code").fill(faux);
  await page.locator("#kc-login").click();
  await expect(page.locator("#erreur-code")).toHaveText("Code incorrect. Il vous reste 2 essais.");
  await expect(page.locator("#code")).toHaveAttribute("aria-invalid", "true");
  await capturer(page, "kc-code-incorrect");

  // Bon code (espaces tolérés) : accès à l'espace.
  await page.locator("#code").fill(`${code.slice(0, 4)} ${code.slice(4)}`);
  await page.locator("#kc-login").click();
  await expect(page).toHaveURL(/\/tableau-de-bord/);
});

test("page de connexion : la double authentification des agents est annoncée, FR et EN", async ({
  page,
}) => {
  const annoncee = (process.env.DOUBLE_AUTH_ACTIVE ?? "true").trim().toLowerCase() !== "false";
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: "Se connecter" })).toBeVisible();
  await expect(page.locator(".emine-securite")).toContainText("Chaque connexion est enregistrée");
  const annonce = page.getByText(
    "Agents du Ministère : vous confirmez chaque connexion par un code reçu par e‑mail.",
  );
  await expect(annonce).toHaveCount(annoncee ? 1 : 0);
  await capturer(page, "kc-connexion-fr");
  await page.goto("/api/auth/login?langue=en");
  await expect(page.getByRole("heading", { level: 1, name: "Sign in" })).toBeVisible();
  await expect(
    page.getByText("Ministry staff: you confirm each sign-in with a code received by email."),
  ).toHaveCount(annoncee ? 1 : 0);
  await capturer(page, "kc-connexion-en");
});

test("page du code en anglais", async ({ page }) => {
  expect(MOT_DE_PASSE, "DEMO_PASSWORD doit être défini dans .env").not.toBe("");
  await page.goto("/api/auth/login?langue=en");
  await page.locator("#username").fill(AGENT);
  await page.locator("#password").fill(MOT_DE_PASSE);
  await page.locator("#kc-login").click();
  const champ = page.locator("#code");
  await expect
    .poll(async () => (await champ.count()) > 0 || !page.url().includes("/realms/emine/"), {
      timeout: 30_000,
    })
    .toBe(true);
  test.skip((await champ.count()) === 0, "Double authentification coupée sur cet environnement.");
  await expect(page.getByRole("heading", { level: 1, name: "Confirm your sign-in" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Confirm the code" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Get a new code" })).toBeVisible();
  await capturer(page, "kc-code-en");
});

test("page d’erreur de Keycloak : phrase claire et retour à la connexion", async ({ page }) => {
  const emetteur = process.env.OIDC_ISSUER ?? "http://localhost:8081/realms/emine";
  // Lien de connexion incomplet (sans client) : Keycloak affiche sa page d’erreur.
  await page.goto(`${emetteur}/protocol/openid-connect/auth`);
  await expect(page).toHaveTitle("Connexion impossible · e-mine");
  await expect(
    page.getByRole("heading", { level: 1, name: "La connexion n’a pas pu s’ouvrir" }),
  ).toBeVisible();
  await expect(page.getByText("Nous sommes désolés")).toHaveCount(0);
  await expect(page.locator(".emine-securite")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Retour à la connexion" })).toBeVisible();
  await capturer(page, "kc-erreur");
  // Même page en anglais (lien de langue de la page d’erreur).
  await page.getByRole("link", { name: "English" }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Sign-in could not be started" }),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "Back to sign-in" })).toBeVisible();
  await capturer(page, "kc-erreur-en");
});

test("usager du site : jamais de code à saisir", async ({ page }) => {
  expect(MOT_DE_PASSE, "DEMO_PASSWORD doit être défini dans .env").not.toBe("");
  await motDePasse(page, INVESTISSEUR);
  await expect(page).toHaveURL(/\/tableau-de-bord/);
  await expect(page.locator("#code")).toHaveCount(0);
});
