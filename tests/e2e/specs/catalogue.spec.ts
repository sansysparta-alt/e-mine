import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { type APIRequestContext, type Browser, expect, type Page, test } from "@playwright/test";

/**
 * Catalogue administrable (US-02.2, US-02.4) de bout en bout, avec les personas fictives du seed :
 * l'administrateur propose une modification de la fiche CCC (délai) ; rien ne change avant
 * l'approbation ; le Ministre la voit sur son tableau de bord, l'approuve ; le catalogue public est
 * à jour. La fiche est ensuite remise comme avant, par le même circuit.
 */

const MOT_DE_PASSE = process.env.DEMO_PASSWORD ?? "";
const API = process.env.API_URL ?? "http://localhost:8080";
const COMPTES = { admin: "o.bah@e-mine.test", ministre: "i.soumah@e-mine.test" } as const;

async function connecter(browser: Browser, email: string): Promise<Page> {
  expect(MOT_DE_PASSE, "DEMO_PASSWORD doit être défini dans .env").not.toBe("");
  const page = await (await browser.newContext()).newPage();
  await page.goto("/");
  // Seule porte d'entrée : « / » mène directement à la page de connexion Keycloak.
  await page.locator("#username").fill(email);
  await page.locator("#password").fill(MOT_DE_PASSE);
  await page.locator("#kc-login").click();
  await expect(page).toHaveURL(/\/tableau-de-bord/);
  return page;
}

/** L'administrateur propose un nouveau délai pour la copie certifiée conforme (CCC). */
async function proposerDelai(admin: Page, jours: number, motif: string) {
  // 28 fiches depuis le décret D/2014/012 (V44) : la fiche se trouve par la recherche de la liste.
  await admin.goto("/catalogue?q=CCC");
  await admin.getByRole("link", { name: /CCC · Copie certifiée conforme/ }).click();
  await admin.getByRole("link", { name: "Proposer une modification" }).click();
  await admin.getByLabel(/Délai cible/).fill(String(jours));
  await admin.getByLabel(/Motif de la modification/).fill(motif);
  await admin.getByRole("button", { name: "Soumettre au Ministre" }).click();
  await expect(admin.getByText(/est envoyée au Ministre pour validation/)).toBeVisible();
  await expect(admin.getByText("En attente de validation").first()).toBeVisible();
}

/** Le Ministre valide depuis son tableau de bord. */
async function approuver(ministre: Page) {
  await ministre.goto("/tableau-de-bord");
  // Alerte commune aux propositions à valider (catalogue, workflows, délais : US-02.8).
  await expect(ministre.getByText(/^\d+ modifications? à valider$/)).toBeVisible();
  await ministre.getByRole("link", { name: "1 fiche du catalogue" }).click();
  await ministre.getByRole("link", { name: /CCC · Copie certifiée conforme/ }).click();
  await expect(ministre.getByText("À valider").first()).toBeVisible();
  await ministre.getByRole("button", { name: "Valider" }).click();
  await ministre.getByRole("button", { name: "Confirmer la validation" }).click();
  await expect(ministre.getByText(/La modification est validée et publiée/)).toBeVisible();
}

async function delaiPublic(request: APIRequestContext) {
  const r = await request.get(`${API}/api/v1/types-documents/CCC`);
  expect(r.ok()).toBeTruthy();
  return ((await r.json()) as { delaiJours: number }).delaiJours;
}

test("catalogue : l'administrateur propose, le Ministre approuve, le catalogue public change", async ({
  browser,
  request,
}) => {
  const initial = await delaiPublic(request);
  const nouveau = initial + 1;
  const admin = await connecter(browser, COMPTES.admin);
  const ministre = await connecter(browser, COMPTES.ministre);

  await proposerDelai(admin, nouveau, "Démonstration E2E : délai allongé d'un jour");
  expect(await delaiPublic(request)).toBe(initial);

  await approuver(ministre);
  expect(await delaiPublic(request)).toBe(nouveau);
  await expect(ministre.getByText(`Fiche publiée`).first()).toBeVisible();

  // Remise en état, par le même circuit.
  await proposerDelai(admin, initial, "Démonstration E2E : retour au délai initial");
  await approuver(ministre);
  expect(await delaiPublic(request)).toBe(initial);
});

/**
 * L-26 : l'écran des canaux (US-02.7, US-07.8) reste lisible sur un téléphone. Les colonnes des
 * canaux ont une largeur fixe : à 320 et 375 px, le libellé de l'événement garde sa place et ne passe
 * jamais sous les cases, aucun mot n'y est coupé (« Remboursement ») et le tableau ne déborde pas de
 * sa carte. Les captures laissent le curseur tel quel : la console reste sans erreur (L-23).
 */
test("canaux des notifications : à 320 et 375 px, le libellé garde sa place à côté des cases", async ({
  browser,
}) => {
  const admin = await connecter(browser, COMPTES.admin);
  const erreursConsole: string[] = [];
  admin.on("console", (m) => {
    if (m.type() === "error") erreursConsole.push(m.text().slice(0, 200));
  });
  admin.on("pageerror", (e) => erreursConsole.push(e.message.slice(0, 200)));
  await admin.goto("/parametres");
  const tableaux = admin.locator("section[aria-labelledby^='canaux-'] table");
  await expect(tableaux.first()).toBeVisible();
  await capturerCanaux(admin, "bureau");
  for (const largeur of [375, 320]) {
    await admin.setViewportSize({ width: largeur, height: 800 });
    await capturerCanaux(admin, String(largeur));
    for (const tableau of await tableaux.all()) {
      // Le tableau tient dans sa carte : aucun défilement horizontal caché.
      const deborde = await tableau.evaluate((t) => {
        const cadre = t.parentElement as HTMLElement;
        return cadre.scrollWidth > cadre.clientWidth + 1;
      });
      expect(deborde, `tableau des canaux débordant à ${largeur} px`).toBe(false);
      // Aucun mot plus large que sa cellule : il serait coupé au milieu (`break-words`).
      const motsCoupes = await tableau.evaluate((t) => {
        const contexte = document.createElement("canvas").getContext("2d");
        if (!contexte) return ["mesure impossible"];
        return [...t.querySelectorAll("th")].flatMap((cellule) => {
          const texte = (cellule.querySelector("span") ?? cellule) as HTMLElement;
          const style = getComputedStyle(texte);
          contexte.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
          const marges = getComputedStyle(cellule);
          const place =
            cellule.clientWidth - parseFloat(marges.paddingLeft) - parseFloat(marges.paddingRight);
          return (texte.textContent ?? "")
            .split(/\s+/)
            .filter((mot) => contexte.measureText(mot).width > place + 0.5);
        });
      });
      expect(motsCoupes, `mots coupés à ${largeur} px`).toEqual([]);
      for (const ligne of await tableau.locator("tbody tr").all()) {
        const libelle = await ligne.locator("th[scope=row]").boundingBox();
        const premiereCase = await ligne.locator("td").first().boundingBox();
        expect(libelle && premiereCase).toBeTruthy();
        if (!libelle || !premiereCase) continue;
        // Le libellé garde une vraie colonne (au moins 96 px) et s'arrête avant la première case.
        expect(libelle.width, `libellé écrasé à ${largeur} px`).toBeGreaterThanOrEqual(96);
        expect(libelle.x + libelle.width).toBeLessThanOrEqual(premiereCase.x + 1);
      }
    }
  }
  expect(erreursConsole, "erreurs dans la console de /parametres").toEqual([]);
});

/** Capture de l'écran des canaux (`E2E_CAPTURES=1`), à la largeur courante. */
async function capturerCanaux(page: Page, largeur: string) {
  if (process.env.E2E_CAPTURES !== "1") return;
  const dossier = fileURLToPath(
    new URL(`../captures/${process.env.E2E_DOSSIER ?? "canaux"}/`, import.meta.url),
  );
  mkdirSync(dossier, { recursive: true });
  await page.screenshot({
    path: `${dossier}parametres-canaux-${largeur}.png`,
    fullPage: true,
    caret: "initial",
  });
}
