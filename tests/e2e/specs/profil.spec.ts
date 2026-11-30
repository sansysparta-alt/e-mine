import { expect, type Page, test } from "@playwright/test";

/**
 * Profil de l'investisseur (lot 7, recette du lot 6-ter, constat 3) : « Modifier mes informations »
 * ouvre la page Keycloak « Mes informations » (e-mail en lecture seule) ; après l'enregistrement,
 * l'application affiche le nouveau prénom (fiche recopiée par l'API). Le prénom d'origine est
 * rétabli à la fin (données de démonstration partagées).
 */

const MOT_DE_PASSE = process.env.DEMO_PASSWORD ?? "";

async function changerPrenom(page: Page, prenom: string) {
  await page.goto("/profil");
  await page.getByRole("link", { name: "Modifier mes informations" }).click();
  await expect(page).toHaveTitle("Mes informations · e-mine");
  // L'e-mail, identifiant, n'est pas un champ modifiable.
  await expect(page.locator("input[name='email']")).toHaveCount(0);
  await expect(page.getByText("f.bangoura@horizon-invest.test")).toBeVisible();
  await page.getByLabel(/^Prénom/).fill(prenom);
  await page.getByRole("button", { name: "Enregistrer mes informations" }).click();
  await expect(page).toHaveURL(/\/profil/);
}

test("l'investisseur modifie son prénom ; l'application affiche le nouveau", async ({ page }) => {
  expect(MOT_DE_PASSE, "DEMO_PASSWORD doit être défini dans .env").not.toBe("");
  await page.goto("/");
  await page.locator("#username").fill("f.bangoura@horizon-invest.test");
  await page.locator("#password").fill(MOT_DE_PASSE);
  await page.locator("#kc-login").click();
  await expect(page).toHaveURL(/\/tableau-de-bord/);

  try {
    await changerPrenom(page, "Fodéba");
    // Dès le retour, sans nouvelle connexion : la fiche est recopiée et relue par l'API.
    await expect(page.locator("main dd").getByText("Fodéba", { exact: true })).toBeVisible();
  } finally {
    await changerPrenom(page, "Fodé");
  }
  await expect(page.locator("main dd").getByText("Fodé", { exact: true })).toBeVisible();
});
