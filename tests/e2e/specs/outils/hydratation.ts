import { expect, type Page } from "@playwright/test";

/**
 * L'application est hydratée (`<html data-hydrate="ok">`, `MarqueHydratation`) : React a branché ses
 * gestionnaires. À attendre avant d'agir sur un composant client : sur un poste chargé, un clic donné
 * avant l'hydratation est perdu (menu de l'avatar qui ne s'ouvre pas, lot 7).
 */
export async function attendreHydratation(page: Page): Promise<void> {
  await expect(page.locator("html[data-hydrate='ok']")).toHaveCount(1);
}

/**
 * Ouvre une adresse de l'application et attend son hydratation. `domcontentloaded` plutôt que
 * `load` : la page est utilisable dès que son HTML est lu et hydraté ; attendre chaque ressource
 * (polices, images) ne fait qu'allonger l'attente sur un poste chargé.
 */
export async function allerA(page: Page, adresse: string): Promise<void> {
  await page.goto(adresse, { waitUntil: "domcontentloaded" });
  await attendreHydratation(page);
}
