import { expect, type Locator, type Page } from "@playwright/test";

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

/**
 * Le champ est branché par React (propriétés `__reactProps$…` posées à l'hydratation de son
 * composant). `html[data-hydrate]` ne suffit pas pour une page servie en flux : le composant d'une
 * zone en attente (Suspense) s'hydrate après la racine, et un fichier déposé avant est perdu
 * (pièces de « Mon organisation », CI du 05/12/2026, L-19).
 */
export async function attendreChampPret(champ: Locator): Promise<void> {
  await expect
    .poll(() => champ.evaluate((el) => Object.keys(el).some((k) => k.startsWith("__reactProps"))))
    .toBe(true);
}
