import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { type APIRequestContext, type Browser, expect, type Page, test } from "@playwright/test";
import { saisirCodeSiDemande } from "./outils/code-email";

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
  const depuis = new Date();
  await page.locator("#kc-login").click();
  // Profil interne : code reçu par e-mail si la double authentification est en service (US-01.8).
  await saisirCodeSiDemande(page, email, depuis);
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
  await ministre.getByRole("button", { name: "Valider la version" }).click();
  await ministre.getByRole("button", { name: "Confirmer la validation" }).click();
  await expect(ministre.getByText(/La modification est validée/)).toBeVisible();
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
  await expect(ministre.getByText(`Fiche en vigueur`).first()).toBeVisible();

  // Remise en état, par le même circuit.
  await proposerDelai(admin, initial, "Démonstration E2E : retour au délai initial");
  await approuver(ministre);
  expect(await delaiPublic(request)).toBe(initial);
});

/**
 * L-26 : l'écran des canaux (US-02.7, US-07.8) reste lisible sur un téléphone, quelle que soit la
 * police (celles de Linux, en CI, sont plus larges que celles de Windows). À 320 et 375 px, avec la
 * police du poste puis avec un texte élargi de 15 % (marge) : aucun élément ne déborde de sa carte,
 * aucun mot n'est coupé (« Remboursement »), le libellé de l'événement garde au moins 96 px et ne
 * recouvre aucune case. Les captures laissent le curseur tel quel : la console reste sans erreur
 * (L-23). Chaque échec nomme l'élément fautif et l'écart en pixels.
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
  await expect(admin.locator("section[aria-labelledby^='canaux-'] table").first()).toBeVisible();
  await capturerCanaux(admin, "bureau");
  for (const largeur of [375, 320]) {
    await admin.setViewportSize({ width: largeur, height: 800 });
    await capturerCanaux(admin, String(largeur));
    expect(await anomaliesCanaux(admin), `police du poste, ${largeur} px`).toEqual([]);
  }
  // Marge : un texte 15 % plus large (police de repli plus large) ne casse rien.
  const elargi = await admin.addStyleTag({
    content: "section[aria-labelledby^='canaux-'] * { letter-spacing: 0.15em !important; }",
  });
  for (const largeur of [375, 320]) {
    await admin.setViewportSize({ width: largeur, height: 800 });
    expect(await anomaliesCanaux(admin), `texte élargi, ${largeur} px`).toEqual([]);
  }
  // `addStyleTag` rend un `ElementHandle<Node>` : retrait par le parent, propre au type `Node`.
  await elargi.evaluate((style) => style.parentNode?.removeChild(style));
  expect(erreursConsole, "erreurs dans la console de /parametres").toEqual([]);
});

/**
 * Anomalies de mise en page des tableaux des canaux, décrites pour le message d'échec : élément qui
 * déborde de la carte (et de combien), mot plus large que sa cellule, libellé écrasé ou qui recouvre
 * une case.
 */
async function anomaliesCanaux(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const anomalies: string[] = [];
    const nom = (e: Element) =>
      `<${e.tagName.toLowerCase()}> « ${(e.textContent ?? "").trim().slice(0, 40)} »`;
    const contexte = document.createElement("canvas").getContext("2d");
    if (!contexte) return ["mesure du texte impossible"];
    const espacement = (style: CSSStyleDeclaration, mot: string) =>
      style.letterSpacing === "normal" ? 0 : parseFloat(style.letterSpacing) * mot.length;
    for (const tableau of document.querySelectorAll("section[aria-labelledby^='canaux-'] table")) {
      const cadre = (tableau.parentElement as HTMLElement).getBoundingClientRect();
      for (const e of tableau.querySelectorAll("th, td, th span, td label")) {
        const r = e.getBoundingClientRect();
        if (r.width === 0) continue;
        const ecart = Math.max(r.right - cadre.right, cadre.left - r.left);
        if (ecart > 0.5) anomalies.push(`${nom(e)} déborde de la carte de ${ecart.toFixed(1)} px`);
      }
      for (const cellule of tableau.querySelectorAll("th")) {
        if (cellule.clientWidth === 0) continue; // cachée à cette largeur
        const texte = (cellule.querySelector("span") ?? cellule) as HTMLElement;
        const style = getComputedStyle(texte);
        contexte.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
        const marges = getComputedStyle(cellule);
        const place =
          cellule.clientWidth - parseFloat(marges.paddingLeft) - parseFloat(marges.paddingRight);
        for (const mot of (texte.textContent ?? "").split(/\s+/)) {
          const largeurMot = contexte.measureText(mot).width + espacement(style, mot);
          if (largeurMot > place + 0.5)
            anomalies.push(
              `mot « ${mot} » coupé : ${largeurMot.toFixed(1)} px pour ${place.toFixed(1)} px`,
            );
        }
      }
      for (const ligne of tableau.querySelectorAll("tbody tr")) {
        const libelle = ligne.querySelector("th[scope=row]")?.getBoundingClientRect();
        if (!libelle) continue;
        if (libelle.width < 96)
          anomalies.push(`${nom(ligne)} : libellé écrasé (${libelle.width.toFixed(1)} px)`);
        for (const c of ligne.querySelectorAll("td")) {
          const r = c.getBoundingClientRect();
          const recouvre =
            libelle.left < r.right - 0.5 &&
            r.left < libelle.right - 0.5 &&
            libelle.top < r.bottom - 0.5 &&
            r.top < libelle.bottom - 0.5;
          if (recouvre) anomalies.push(`${nom(ligne)} : le libellé recouvre une case`);
        }
      }
    }
    return anomalies;
  });
}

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

/**
 * Export de la liste du catalogue (charte L2) : le CSV reprend la recherche de l'écran, avec les
 * libellés et les en-têtes de la liste ; aucune donnée n'est modifiée.
 */
test("catalogue : l'export CSV reprend la liste filtrée", async ({ browser }) => {
  const admin = await connecter(browser, COMPTES.admin);
  await admin.goto("/catalogue?q=CCC");
  await expect(admin.getByRole("link", { name: /CCC · Copie certifiée conforme/ })).toBeVisible();
  const [telechargement] = await Promise.all([
    admin.waitForEvent("download"),
    admin.getByRole("button", { name: "Exporter en CSV" }).click(),
  ]);
  const chemin = await telechargement.path();
  const { readFileSync } = await import("node:fs");
  const lignes = readFileSync(chemin, "utf8")
    .replace(/^\uFEFF/, "")
    .trim()
    .split(/\r\n/);
  expect(lignes[0]).toBe("Document;Catégorie;Délai cible;Signataire;Version en vigueur;Statut");
  expect(lignes).toHaveLength(2);
  expect(lignes[1]).toMatch(/^CCC · Copie certifiée conforme[^;]*;/);
  expect(telechargement.suggestedFilename()).toMatch(
    /^catalogue-et-tarifs-\d{4}-\d{2}-\d{2}\.csv$/,
  );
});

/**
 * Cibles tactiles (charte B3, E9) : à 375 px, la pagination, « Annuler » du formulaire et les
 * résumés « Voir le changement » de la fiche font au moins 44 px de haut. Mesure réelle : une
 * capture réduite ne permet pas de l'estimer.
 */
test("catalogue : à 375 px, les cibles tactiles font au moins 44 px", async ({ browser }) => {
  const admin = await connecter(browser, COMPTES.admin);
  await admin.setViewportSize({ width: 375, height: 812 });
  const trop_petites: string[] = [];
  let mesurees = 0;
  const mesurer = async (page: Page, selecteur: string, nom: string) => {
    const hauteurs = await page
      .locator(selecteur)
      .evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().height * 10) / 10));
    for (const h of hauteurs) {
      // Hauteur 0 : élément masqué à cette largeur (numéros de page, réservés à l'ordinateur).
      if (h === 0) continue;
      mesurees += 1;
      if (h < 44) trop_petites.push(`${nom} : ${h} px`);
    }
  };
  await admin.goto("/catalogue/CCC");
  await expect(admin.locator("main h1")).toBeVisible();
  await mesurer(
    admin,
    "nav[aria-label='Pagination'] a, nav[aria-label='Pagination'] span[aria-disabled]",
    "pagination",
  );
  await mesurer(admin, "main summary", "voir le changement");
  await admin.goto("/catalogue/PEI/modifier");
  await expect(admin.locator("main h1")).toBeVisible();
  await mesurer(admin, "form a[href^='/catalogue/']", "annuler");
  expect(mesurees, "au moins la cible « Annuler » est mesurée").toBeGreaterThan(0);
  expect(trop_petites).toEqual([]);
});
