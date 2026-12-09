import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { type APIRequestContext, type Browser, expect, type Page, test } from "@playwright/test";
import { allerA, attendreChampPret, attendreHydratation } from "./outils/hydratation";
import { saisirCodeSiDemande } from "./outils/code-email";

const DOSSIER_CAPTURES = fileURLToPath(
  new URL(`../captures/${process.env.E2E_DOSSIER ?? "parcours"}/`, import.meta.url),
);

/**
 * Captures 1280 et 375 px de l'écran courant (`E2E_CAPTURES=1`) : états qui n'existent qu'au
 * milieu du parcours (renvoi en attente, notification traitée à côté de la nouvelle).
 */
async function capturer(page: Page, nom: string) {
  if (process.env.E2E_CAPTURES !== "1") return;
  mkdirSync(DOSSIER_CAPTURES, { recursive: true });
  const taille = page.viewportSize() ?? { width: 1280, height: 800 };
  await page.screenshot({
    path: `${DOSSIER_CAPTURES}${nom}-bureau.png`,
    fullPage: true,
    caret: "initial",
  });
  await page.setViewportSize({ width: 375, height: 812 });
  await page.screenshot({
    path: `${DOSSIER_CAPTURES}${nom}-mobile.png`,
    fullPage: true,
    caret: "initial",
  });
  await page.setViewportSize(taille);
}

/**
 * Démonstration V1 de bout en bout (docs/07 §1, US-07.4), avec les personas fictives du seed :
 * l'investisseur dépose un permis de recherche (PR) et paie les frais (TrésorPay simulé) ; le guichet le déclare
 * recevable ; le DNM et l'Inspection rendent leur avis motivé (requis par le catalogue, US-05.3) ;
 * le guichet enregistre les avis des instances sans compte (Comité technique des titres, Service
 * juridique), avec leur copie, et le Secrétaire général transmet le dossier (US-02.13) ;
 * le Ministre (signataire du catalogue) décide au vu des avis ; l'investisseur paie les droits ; le
 * Ministre signe et délivre ; n'importe qui vérifie le QR (« Document authentique ») ; la Brigade
 * anti-fraude signale le document, qui reste authentique ; son signataire (le Ministre) le révoque
 * (US-06.8) et la vérification affiche « NON VALIDE ». À chaque étape,
 * l'investisseur est prévenu par e-mail et par SMS (Mailpit, SMS simulés) et retrouve ses
 * notifications dans l'application (US-07.2). Chaque agent dans la file duquel le dossier entre
 * (DNM, géologue, Secrétaire général, Ministre) est prévenu par la cloche et par e-mail
 * (US-07.8).
 */

/** Mot de passe commun des personas, lu dans .env (chargé par playwright.config.ts). */
const MOT_DE_PASSE = process.env.DEMO_PASSWORD ?? "";
const SITE = process.env.PUBLIC_WEB_URL ?? "http://localhost:3000";
/** Mailpit : e-mails et SMS simulés de la démonstration (US-07.1). */
const MAILPIT = process.env.MAILPIT_URL ?? "http://localhost:8025";

type MessageMailpit = { Subject: string; To: { Address: string }[] };

/** Messages reçus par Mailpit qui citent ce texte (objet ou corps). */
async function messagesCitant(request: APIRequestContext, texte: string) {
  const reponse = await request.get(`${MAILPIT}/api/v1/search`, {
    params: { query: `"${texte}"`, limit: 100 },
  });
  expect(reponse.ok()).toBeTruthy();
  return ((await reponse.json()) as { messages: MessageMailpit[] }).messages;
}

const COMPTES = {
  investisseur: "f.bangoura@horizon-invest.test",
  guichet: "a.camara@e-mine.test",
  dnm: "n.sow@e-mine.test",
  geologue: "m.keita@e-mine.test",
  secretaireGeneral: "s.toure@e-mine.test",
  ministre: "i.soumah@e-mine.test",
  brigade: "a.conde@e-mine.test",
} as const;

/** PDF minimal : l'API reconnaît le format par la signature « %PDF- » du fichier. */
function pdf(nom: string) {
  const contenu = `%PDF-1.4\n% Pièce fictive de démonstration : ${nom}\n%%EOF\n`;
  return { name: `${nom}.pdf`, mimeType: "application/pdf", buffer: Buffer.from(contenu, "utf8") };
}

/** Nouvelle session (contexte de navigateur séparé) connectée par Keycloak. */
async function connecter(browser: Browser, email: string): Promise<Page> {
  expect(MOT_DE_PASSE, "DEMO_PASSWORD doit être défini dans .env").not.toBe("");
  const contexte = await browser.newContext();
  const page = await contexte.newPage();
  await page.goto("/");
  // Seule porte d'entrée : « / » mène directement à la page de connexion Keycloak.
  await page.locator("#username").fill(email);
  await page.locator("#password").fill(MOT_DE_PASSE);
  const depuis = new Date();
  await page.locator("#kc-login").click();
  // Profil interne : code reçu par e-mail si la double authentification est en service (US-01.8).
  await saisirCodeSiDemande(page, email, depuis);
  await expect(page).toHaveURL(/\/tableau-de-bord/);
  await attendreHydratation(page);
  return page;
}

/** Choisit TrésorPay, paie sur le simulateur (scénario « succès » par défaut), attend la confirmation. */
async function payerParTresorPay(page: Page, lien: RegExp) {
  await page.getByRole("link", { name: lien }).first().click();
  await page.getByRole("radio", { name: /TrésorPay/ }).check();
  await page.getByRole("button", { name: /avec TrésorPay/ }).click();
  await expect(page).toHaveURL(/localhost:8090\/payer\//);
  await page.getByRole("button", { name: /^Payer/ }).click();
  await expect(page.getByText("Paiement confirmé")).toBeVisible({ timeout: 30_000 });
}

/**
 * US-07.8 : l'agent dans la file duquel le dossier vient d'entrer trouve la notification dans son
 * centre de notifications ; le clic ouvre le dossier.
 */
async function ouvrirNotification(page: Page, titre: string, id: string | undefined) {
  await allerA(page, "/notifications");
  // Espaces souples : le point médian du titre est collé au numéro par une espace insécable.
  const echappe = titre.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/ /g, "\\s");
  // La plus récente d'abord : un dossier revenu dans la file a une nouvelle notification.
  const lien = page.getByRole("link", { name: new RegExp(`${echappe}$`) }).first();
  await expect(lien).toBeVisible();
  await lien.click();
  await expect(page).toHaveURL(new RegExp(`/demandes/${id}$`));
}

test("parcours V1 : dépôt, paiements, recevabilité, décision, délivrance, vérification, révocation", async ({
  browser,
  request,
}) => {
  // 1. L'investisseur dépose un permis d'exploitation avec ses pièces obligatoires.
  const investisseur = await connecter(browser, COMPTES.investisseur);

  // 0. Statuts et extrait du RCCM de l'organisation : obligatoires pour tout dépôt d'une personne
  //    morale (L7-Q12). Une pièce jointe remet l'organisation à vérifier : la CPDM la vérifie.
  await allerA(investisseur, "/organisation");
  let jointes = 0;
  for (const piece of ["Statuts", "Extrait du RCCM"]) {
    const champ = investisseur.getByLabel(`Fichier pour la pièce « ${piece} »`);
    if ((await champ.count()) === 0) continue;
    await attendreChampPret(champ);
    await champ.setInputFiles(pdf(piece));
    // Si la pièce existe déjà, le fichier la remplace (« remplacée »).
    await expect(
      investisseur.getByText(
        new RegExp(`Pièce (« ${piece}\\.pdf » ajoutée\\.|remplacée par « ${piece}\\.pdf »\\.)`),
      ),
    ).toBeVisible();
    jointes += 1;
  }
  if (jointes > 0) {
    const guichetOrg = await connecter(browser, COMPTES.guichet);
    await allerA(guichetOrg, "/organisations");
    await guichetOrg
      .getByRole("link", { name: /Horizon/ })
      .first()
      .click();
    await guichetOrg.getByRole("button", { name: "Vérifier l’organisation" }).click();
    await guichetOrg.getByRole("button", { name: "Confirmer la vérification" }).click();
    await expect(guichetOrg.getByRole("button", { name: "Vérifier l’organisation" })).toHaveCount(
      0,
    );
    await guichetOrg.context().close();
  }

  await allerA(investisseur, "/demandes/nouvelle");
  await investisseur.locator("#typeDocumentCode").selectOption("PRE");
  await investisseur.getByRole("button", { name: "Enregistrer et continuer" }).click();
  for (const piece of ["Programme de travaux", "Capacités financières", "Périmètre"]) {
    await investisseur.getByLabel(`Fichier pour la pièce « ${piece} »`).setInputFiles(pdf(piece));
    await expect(investisseur.getByText(`Pièce « ${piece}.pdf » ajoutée.`)).toBeVisible();
  }
  await expect(investisseur.getByText("3 sur 3 pièces obligatoires fournies")).toBeVisible();
  await investisseur.getByRole("button", { name: "Enregistrer et continuer" }).click();
  await investisseur.getByLabel(/Je déclare sur l’honneur/).check();
  await investisseur.getByRole("button", { name: "Déposer ma demande" }).click();
  await expect(investisseur).toHaveURL(/\/demandes\/\d+\?deposee=1/);
  const id = /\/demandes\/(\d+)/.exec(investisseur.url())?.[1];
  expect(id).toBeTruthy();
  const numero = (await investisseur.getByRole("heading", { level: 1 }).textContent())?.match(
    /DEM-\d{4}-\d{6}/,
  )?.[0];
  expect(numero).toBeTruthy();
  // US-07.3 : la frise de suivi lui dit où en est son dossier et que c'est à lui d'agir.
  const frise = investisseur.getByRole("list", { name: "Suivi de la demande" });
  await expect(frise.getByRole("listitem").nth(1)).toContainText("Paiement des frais");
  await expect(frise.getByRole("listitem").nth(1)).toContainText("à vous d’agir");

  // 2. Il paie les frais de dossier par TrésorPay (simulé).
  await payerParTresorPay(investisseur, /Payer les frais de dossier/);

  // 3. L'agent du guichet déclare la demande recevable.
  const guichet = await connecter(browser, COMPTES.guichet);
  // Le dossier figure dans sa file « À traiter », action attendue « À examiner ».
  await allerA(guichet, "/a-traiter");
  await expect(
    guichet.getByRole("row", { name: new RegExp(numero ?? "") }).getByText("À examiner"),
  ).toBeVisible();
  // Traitement en série : la fiche s'ouvre dans la file, puis le dossier suivant (ou la file).
  await allerA(guichet, `/demandes/${id}?file=a-examiner`);
  await expect(guichet.getByRole("navigation", { name: "Traitement en série" })).toBeVisible();
  await guichet.getByLabel(/J’ai ouvert et vérifié chaque pièce jointe/).check();
  await guichet.getByLabel(/Le dossier est rédigé en français/).check();
  await guichet.getByRole("button", { name: "Déclarer recevable" }).click();
  await expect(
    guichet.getByText(
      `Demande ${numero} déclarée recevable : elle part à l’instruction technique.`,
    ),
  ).toBeVisible();
  // Rôle du guichet terminé : sa page, rafraîchie toutes les 30 s, est fermée (E2E fiables).
  await guichet.context().close();

  // 3 bis. Le catalogue requiert pour le PR l'avis de la DNM et du géologue (US-05.3).
  for (const [compte, motif] of [
    [COMPTES.dnm, "Programme de travaux et capacités financières conformes au code minier."],
    [COMPTES.geologue, "Périmètre et programme de recherche géologiquement cohérents."],
  ] as const) {
    const agent = await connecter(browser, compte);
    // US-07.8 : le dossier est entré dans la file de chaque service consulté ; sa cloche le dit.
    await ouvrirNotification(agent, `Avis technique attendu · ${numero}`, id);
    await allerA(agent, "/a-traiter?groupe=avis-a-rendre");
    await expect(
      agent.getByRole("row", { name: new RegExp(numero ?? "") }).getByText("Avis à rendre"),
    ).toBeVisible();
    await allerA(agent, `/demandes/${id}?file=avis-a-rendre`);
    await agent.getByRole("radio", { name: "Favorable", exact: true }).check();
    await agent.getByRole("textbox", { name: /Motivation/ }).fill(motif);
    await agent.getByRole("button", { name: "Enregistrer mon avis" }).click();
    await expect(
      agent.getByText(new RegExp(`Avis enregistré pour la demande ${numero}`)),
    ).toBeVisible();
    await agent.context().close();
  }

  // 3 ter. Les instances consultées n'ont pas de compte : le guichet unique (CPDM), service
  //    instructeur du PR, enregistre leurs avis avec la copie signée (US-02.13, fiche du dépôt).
  const instructeur = await connecter(browser, COMPTES.guichet);
  await allerA(instructeur, `/demandes/${id}`);
  for (const instance of ["Comité technique des titres", "Service juridique"]) {
    // Page diffusée en flux : sans cette attente, le choix peut être perdu à l'hydratation.
    await attendreChampPret(instructeur.getByRole("radio", { name: instance }));
    await instructeur.getByRole("radio", { name: instance }).check();
    await instructeur.getByRole("radio", { name: "Favorable", exact: true }).check();
    await instructeur.getByLabel("Date de l’avis").fill(new Date().toISOString().slice(0, 10));
    await instructeur
      .getByRole("textbox", { name: /Motif de l’avis/ })
      .fill("Avis favorable de démonstration : dossier conforme au décret.");
    await instructeur.getByLabel("Copie de l’avis signé").setInputFiles(pdf("Avis"));
    await instructeur.getByRole("button", { name: "Enregistrer l’avis" }).click();
    // Dernier avis enregistré : le formulaire disparaît, la liste des avis fait foi.
    await expect(instructeur.getByRole("radio", { name: instance })).toHaveCount(0);
  }
  await expect(
    instructeur.getByRole("heading", { name: "Avis des instances consultées (2/2)" }),
  ).toBeVisible();
  await instructeur.context().close();

  // 3 quater. Le Secrétaire général ne signe rien : il transmet le dossier au Ministre.
  const secretaire = await connecter(browser, COMPTES.secretaireGeneral);
  // US-07.8 : le dossier est entré dans sa file ; la cloche le prévient, le clic ouvre le dossier.
  await expect(
    secretaire.getByRole("button", { name: /^Notifications, \d+ actions? à faire/ }),
  ).toBeVisible();
  await ouvrirNotification(secretaire, `Dossier au parapheur · ${numero}`, id);
  // Il renvoie d'abord le dossier au service instructeur, avec un motif (US-02.13).
  const motifRenvoi = "Copie de l’avis juridique illisible : joindre une copie lisible.";
  await allerA(secretaire, `/demandes/${id}?file=au-parapheur`);
  await secretaire.getByRole("radio", { name: /Renvoyer au service instructeur/ }).check();
  await secretaire.getByRole("textbox", { name: /Motif du renvoi/ }).fill(motifRenvoi);
  await secretaire.getByRole("button", { name: "Renvoyer au service instructeur" }).click();
  await secretaire.getByRole("button", { name: "Confirmer", exact: true }).click();
  await expect(
    secretaire.getByText(`Demande ${numero} renvoyée au service instructeur.`),
  ).toBeVisible();

  // US-07.8 : le service instructeur lit l'action et le motif dans sa liste, ouvre le dossier et
  // le présente de nouveau ; le Secrétaire général est prévenu du retour au parapheur.
  const service = await connecter(browser, COMPTES.guichet);
  await allerA(service, "/notifications");
  await expect(
    service.getByText(new RegExp(`Motif du renvoi\\s: ${motifRenvoi.replace(/\s/g, "\\s")}`)),
  ).toBeVisible();
  await capturer(service, "guichet-notifications-renvoi");
  await ouvrirNotification(service, `Dossier renvoyé par le Secrétaire général · ${numero}`, id);
  // Contenu chargé (pas le squelette) avant la capture : le bouton de l'action et le motif.
  const presenter = service.getByRole("button", {
    name: "Présenter de nouveau au Secrétaire général",
  });
  await expect(presenter).toBeVisible();
  await expect(service.getByText(motifRenvoi).first()).toBeVisible();
  await capturer(service, "guichet-dossier-renvoye-a-traiter");
  await presenter.click();
  await expect(
    service.getByText(`Demande ${numero} présentée de nouveau au Secrétaire général.`),
  ).toBeVisible();
  await service.context().close();

  // La première présentation est « Traitée » ; la nouvelle porte l'action.
  await allerA(secretaire, "/notifications");
  await expect(
    secretaire.getByText(/^Traité\s: cette action n’est plus attendue/).first(),
  ).toBeVisible();
  await capturer(secretaire, "sg-notifications-traitee-et-nouvelle");
  await ouvrirNotification(secretaire, `Dossier au parapheur · ${numero}`, id);
  await allerA(secretaire, `/demandes/${id}?file=au-parapheur`);
  await secretaire.getByRole("radio", { name: /Transmettre au signataire/ }).check();
  await secretaire.getByRole("button", { name: "Transmettre au signataire" }).click();
  await secretaire.getByRole("button", { name: "Confirmer", exact: true }).click();
  await expect(secretaire.getByText(`Demande ${numero} transmise au signataire.`)).toBeVisible();
  await secretaire.context().close();

  // 4. Le Ministre, signataire du PR au catalogue (D4), rend une décision favorable.
  const ministre = await connecter(browser, COMPTES.ministre);
  // Recette du lot 6-ter : la file du signataire s'intitule « Documents à signer ».
  await expect(ministre.getByRole("heading", { name: /Documents à signer/ })).toBeVisible();
  // US-07.8 : la transmission du Secrétaire général est annoncée au signataire.
  await ouvrirNotification(ministre, `Dossier transmis par le Secrétaire général · ${numero}`, id);
  await allerA(ministre, `/demandes/${id}?file=tout`);
  await expect(ministre.getByRole("heading", { name: "Avis techniques (2/2)" })).toBeVisible();
  await ministre.getByRole("radio", { name: /Décision favorable/ }).check();
  await expect(ministre.getByText(/payer les droits \(6\s000\s000\sGNF\)/).first()).toBeVisible();
  await ministre.getByRole("button", { name: "Enregistrer la décision…" }).click();
  await ministre.getByRole("button", { name: "Confirmer la décision" }).click();
  await expect(
    ministre.getByText(`Décision favorable enregistrée pour la demande ${numero}.`),
  ).toBeVisible();

  // 5. L'investisseur paie les droits.
  await allerA(investisseur, `/demandes/${id}`);
  await payerParTresorPay(investisseur, /Payer les droits/);

  // 6. Le Ministre, prévenu que le document est à signer (US-07.8), le signe et le délivre
  //    (PDF/A, QR, PAdES).
  await ouvrirNotification(ministre, `Document à signer et délivrer · ${numero}`, id);
  await allerA(ministre, `/demandes/${id}?file=a-signer`);
  await ministre.getByRole("button", { name: "Signer et délivrer…" }).click();
  await ministre.getByRole("button", { name: "Signer et délivrer", exact: true }).click();
  // Numéro par sigle officiel de la fiche (V49) : « PR » pour le permis de recherche (code PRE).
  await expect(
    ministre.getByText(
      new RegExp(`Document PR-\\d{4}-\\d{4} signé et délivré pour la demande ${numero}`),
    ),
  ).toBeVisible();

  // 7. L'investisseur voit son document ; n'importe qui le vérifie par le QR.
  await allerA(investisseur, `/demandes/${id}`);
  await expect(investisseur.getByText("Valide", { exact: true })).toBeVisible();
  await investisseur.getByRole("button", { name: "Voir le document" }).click();
  // Lecteur PDF du socle (pdf.js) : pages rendues dans le panneau, compteur « Page X sur Y ».
  await expect(investisseur.getByText(/^Page 1 sur \d+$/)).toBeVisible();
  await expect(investisseur.getByRole("img", { name: /^Page 1 sur \d+$/ })).toBeVisible();
  await investisseur.getByRole("button", { name: "Fermer le document" }).click();
  const verification = await investisseur
    .getByRole("link", { name: /Page de vérification/ })
    .getAttribute("href");
  expect(verification).toMatch(/\/verifier\/[0-9a-f]{32}$/);
  const adressePublique = `${SITE}${new URL(verification ?? "").pathname}`;

  const publicContexte = await browser.newContext();
  const visiteur = await publicContexte.newPage();
  await visiteur.goto(adressePublique);
  await expect(visiteur.getByRole("heading", { name: "Document authentique" })).toBeVisible();
  await expect(visiteur.getByText("Bangoura")).toHaveCount(0);

  // 8. L'investisseur a été prévenu à chaque étape par e-mail (envoyés par l'outbox, toutes les
  //    15 s), par SMS aux étapes clés seulement (dépôt, droits à payer, document délivré : le SMS a
  //    un coût ; lot N1, V66), et retrouve ses notifications dans l'application. Le SMS du paiement
  //    confirmé cite la référence du paiement, pas le numéro de la demande : il n'est pas compté.
  const sujets = [
    `Demande déposée · ${numero}`,
    `Dossier complet · ${numero}`,
    `Décision favorable, droits à payer · ${numero}`,
    `Document délivré · ${numero}`,
    // US-07.8 : les agents sont prévenus par e-mail de chaque passage de main (sans SMS).
    `Dossier au parapheur · ${numero}`,
    `Dossier transmis par le Secrétaire général · ${numero}`,
  ];
  await expect
    .poll(async () => (await messagesCitant(request, numero ?? "")).map((m) => m.Subject), {
      timeout: 90_000,
      intervals: [3_000],
    })
    .toEqual(expect.arrayContaining(sujets));
  const sms = (await messagesCitant(request, numero ?? "")).filter((m) =>
    m.To.some((d) => d.Address.endsWith("@sms.test")),
  );
  expect(sms.length).toBe(3);
  await allerA(investisseur, "/notifications");
  const notification = investisseur.getByRole("link", {
    name: new RegExp(`Document délivré · ${numero}$`),
  });
  await expect(notification).toBeVisible();
  await notification.click();
  await expect(investisseur).toHaveURL(new RegExp(`/demandes/${id}$`));
  await investisseur.context().close();

  // 9. La Brigade signale le document à son signataire : il reste authentique (US-06.8).
  // Lot 6-bis : la Brigade n'ouvre pas le dossier ; elle contrôle le document et le signale.
  const brigade = await connecter(browser, COMPTES.brigade);
  expect((await brigade.goto(`/demandes/${id}`))?.status()).toBe(404);
  await allerA(brigade, `/controle-documents?q=${numero}`);
  await brigade.getByRole("link", { name: "Contrôler" }).first().click();
  await expect(brigade).toHaveURL(new RegExp(`/controle-documents/${id}$`));
  await expect(brigade.getByRole("button", { name: "Révoquer…" })).toHaveCount(0);
  await expect(brigade.getByRole("button", { name: /Déclarer recevable/ })).toHaveCount(0);
  await brigade.getByRole("button", { name: "Signaler au signataire…" }).click();
  await brigade
    .getByLabel(/Motif du signalement/)
    .fill("Copie falsifiée présentée lors de la démonstration de bout en bout.");
  await brigade.getByRole("button", { name: "Envoyer le signalement" }).click();
  await expect(brigade.getByText(/est signalé à son signataire/)).toBeVisible();
  await brigade.context().close();
  await visiteur.reload();
  await expect(visiteur.getByRole("heading", { name: "Document authentique" })).toBeVisible();

  // 10. Le signataire (le Ministre) révoque le document depuis le signalement.
  await allerA(ministre, "/signalements");
  await expect(ministre.getByText(numero ?? "DEM-").first()).toBeVisible();
  await allerA(ministre, `/demandes/${id}`);
  await ministre.getByRole("button", { name: "Révoquer le document…" }).click();
  await ministre
    .getByLabel(/Motif de la révocation/)
    .fill("Document retiré lors de la démonstration de bout en bout.");
  await ministre.getByRole("button", { name: "Révoquer définitivement" }).click();
  await expect(ministre.getByText(/est révoqué\s:\ssa vérification affiche/)).toBeVisible();

  await visiteur.reload();
  await expect(visiteur.getByRole("heading", { name: "NON VALIDE" })).toBeVisible();
});
