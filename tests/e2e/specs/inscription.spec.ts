import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, type Page, test } from "@playwright/test";

/**
 * Inscription d'un investisseur (lot 6-ter, demande du porteur, point 3 ; charte F1 à F5, B1, B2) :
 * l'e-mail sert d'identifiant ; Prénom et Nom sur une ligne, e-mail, téléphone, case des
 * conditions, « Créer mon compte », « Déjà un compte ? Se connecter » ; e-mail de confirmation
 * « Bonjour [prénom], », lien valable 24 heures, adresse du lien en texte ; puis « Choisissez
 * votre mot de passe » (Keycloak 26 : après la vérification de l'e-mail, docs/02 §6), sans case
 * « Se déconnecter des autres appareils » ; puis premier accès à l'espace.
 */

const MAILPIT = process.env.MAILPIT_URL ?? "http://localhost:8025";
/** Mot de passe fictif conforme à la politique (12 caractères, majuscule, chiffre, symbole). */
const MOT_DE_PASSE_TEST = "Essai-Inscription-2026";
const DOSSIER = fileURLToPath(
  new URL(`../captures/${process.env.E2E_DOSSIER ?? "vitrine"}/`, import.meta.url),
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

test("inscription : formulaire dans l'ordre, erreurs sous les champs, e-mail, premier accès", async ({
  page,
  request,
}) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Créer un compte" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Créer un compte investisseur");

  // Aucun identifiant à choisir : l'e-mail en tient lieu.
  await expect(page.locator("#username")).toHaveCount(0);
  const ordre = await page
    .locator("#kc-register-form input:not([type=hidden]):not([type=submit])")
    .evaluateAll((champs) => champs.map((c) => c.id));
  expect(ordre).toEqual(["firstName", "lastName", "email", "telephone", "termsAccepted"]);
  // Prénom et Nom sur une ligne (ordinateur) ; astérisque collé au libellé.
  const prenom = await page.locator("#firstName").boundingBox();
  const nom = await page.locator("#lastName").boundingBox();
  expect(Math.abs((prenom?.y ?? 0) - (nom?.y ?? 1))).toBeLessThanOrEqual(1);
  await expect(page.locator("label[for=firstName]")).toHaveText(/^Prénom\s*\*$/);
  const libelle = await page.locator("label[for=firstName]").boundingBox();
  expect(libelle?.height ?? 99).toBeLessThan(30);
  await expect(page.getByText("Exemple : +224 620 00 00 00")).toBeVisible();
  await expect(page.getByText(/Vous choisirez votre mot de passe après/)).toBeVisible();
  await expect(page.getByRole("link", { name: "Se connecter" })).toBeVisible();
  await expect(page.getByRole("link", { name: "conditions d’utilisation" })).toHaveAttribute(
    "href",
    /\/conditions-utilisation$/,
  );

  // Envoi vide : erreurs sous les champs, liées par aria-describedby.
  await page.getByRole("button", { name: "Créer mon compte" }).click();
  await expect(page.locator("#firstName")).toHaveAttribute("aria-invalid", "true");
  await expect(page.locator("#termsAccepted")).toHaveAttribute("aria-invalid", "true");
  await expect(page.locator("#firstName")).toHaveAttribute("aria-describedby", /erreur-firstName/);

  const email = `inscription.${Date.now()}@exemple.test`;
  await page.locator("#firstName").fill("Aïssata");
  await page.locator("#lastName").fill("Kaba");
  await page.locator("#email").fill(email);
  await page.locator("#telephone").fill("+224 620 00 00 00");
  await page.locator("#termsAccepted").check();
  await page.getByRole("button", { name: "Créer mon compte" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    // « e‑mail » insécable (U+2011, charte T3).
    "Confirmez votre adresse e‑mail",
  );
  await capturer(page, "kc-confirmez-email");

  // E-mail : prénom, durée de 24 heures, adresse du lien en texte sous le bouton.
  let message: { HTML: string; Text: string } | undefined;
  await expect
    .poll(
      async () => {
        const liste = await request.get(`${MAILPIT}/api/v1/search`, {
          params: { query: `to:${email}`, limit: 1 },
        });
        const id = ((await liste.json()) as { messages: { ID: string }[] }).messages[0]?.ID;
        if (!id) return false;
        message = await (await request.get(`${MAILPIT}/api/v1/message/${id}`)).json();
        return true;
      },
      { timeout: 30_000 },
    )
    .toBe(true);
  expect(message?.Text).toContain("Bonjour Aïssata,");
  expect(message?.Text).toContain("Ce lien est valable 24 heures.");
  expect(message?.HTML).toContain("Bonjour Aïssata,");
  expect(message?.HTML).toContain("copiez cette adresse dans votre navigateur");
  const lien = /href="([^"]+action-token[^"]+)"/
    .exec(message?.HTML ?? "")?.[1]
    ?.replaceAll("&amp;", "&");
  expect(lien, "lien d'activation").toBeTruthy();
  // Le jeton du lien figure deux fois : dans le bouton et en texte sous le bouton.
  const jeton = new URL(lien!).searchParams.get("key") ?? "";
  expect(jeton).not.toBe("");
  expect(message?.HTML.split(jeton).length).toBe(3);

  // Activation, choix du mot de passe, puis premier accès à l'espace.
  await page.goto(lien!);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Choisissez votre mot de passe");
  await expect(page.getByText(/autres appareils/)).toHaveCount(0);
  await expect(page.getByText(/Vous devez changer/)).toHaveCount(0);
  await capturer(page, "kc-choisir-mot-de-passe");
  await expect(page.getByText(/Au moins 12 caractères/)).toBeVisible();
  await page.locator("#password-new").fill(MOT_DE_PASSE_TEST);
  await page.locator("#password-confirm").fill(MOT_DE_PASSE_TEST);
  await page.getByRole("button", { name: "Enregistrer mon mot de passe" }).click();
  await expect(page).toHaveURL(/\/tableau-de-bord/, { timeout: 30_000 });
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
});

test("mot de passe oublié : « Retour à la connexion » sous le bouton, sans guillemets", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Mot de passe oublié ?" }).click();
  const bouton = await page.getByRole("button", { name: "Recevoir le lien" }).boundingBox();
  const retour = page.getByRole("link", { name: "Retour à la connexion", exact: true });
  await expect(retour).toHaveText("Retour à la connexion");
  expect((await retour.boundingBox())?.y ?? 0).toBeGreaterThan(bouton?.y ?? 0);
  // L'identifiant ou l'e-mail : agents comme investisseurs.
  await expect(page.getByLabel("Identifiant ou e‑mail")).toBeVisible();
});
