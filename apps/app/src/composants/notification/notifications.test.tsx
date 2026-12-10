import type { NotificationDto } from "@emine/api-client";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import en from "../../../messages/en.json";
import fr from "../../../messages/fr.json";
import { affichageVue } from "./accueil";
import { ClocheNotifications, pastille } from "./cloche-notifications";
import {
  adresseOuverture,
  etatLigne,
  ListeNotifications,
  resume,
  texteLigne,
  titreAffiche,
  titreInsecable,
} from "./liste-notifications";

vi.mock("next/navigation", () => ({ usePathname: () => "/demandes" }));

function enFrancais(enfant: ReactNode) {
  return render(
    <NextIntlClientProvider locale="fr" messages={fr} timeZone="Africa/Conakry">
      {enfant}
    </NextIntlClientProvider>,
  );
}

const notification = (n: Partial<NotificationDto>): NotificationDto => ({
  id: 1,
  modele: "DEMANDE_DEPOSEE",
  titre: "Demande déposée · DEM-2026-000123",
  texte:
    "Votre demande DEM-2026-000123 est bien déposée.\n\nProchaine étape : le paiement des frais.",
  demandeId: 42,
  numeroDemande: "DEM-2026-000123",
  creeLe: "2026-11-22T10:30:00Z",
  lue: false,
  montantGnf: null,
  action: null,
  dossier: null,
  etatAction: null,
  organisationId: null,
  ...n,
});

const MAINTENANT = new Date("2026-11-24T09:00:00Z");

describe("centre de notifications (US-07.2)", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("chaque ligne est un vrai lien qui ouvre le dossier et marque la notification lue", () => {
    enFrancais(
      <ListeNotifications
        notifications={[notification({}), notification({ id: 2, lue: true, demandeId: null })]}
        maintenant={MAINTENANT}
      />,
    );
    const liens = screen.getAllByRole("link");
    expect(liens[0]).toHaveAttribute("href", "/notifications/1/ouvrir?vers=%2Fdemandes%2F42");
    expect(liens[1]).toHaveAttribute("href", "/notifications/2/ouvrir?vers=%2Fnotifications");
    // Non lue : annoncée en texte (jamais la couleur seule), titre en gras.
    expect(liens[0]).toHaveAccessibleName("Non lue : Demande déposée · DEM-2026-000123");
    expect(liens[0]).toHaveClass("font-semibold");
    // Point médian collé aux deux mots (espaces insécables) : jamais seul en début ou fin de ligne.
    expect(liens[1]).toHaveAccessibleName("Demande déposée\u00a0·\u00a0DEM-2026-000123");
    // Groupées sous leur jour (date au format de l'application), heure de Conakry sur la ligne ;
    // résumé = premier paragraphe.
    expect(screen.getByRole("heading", { name: "22/11/2026" })).toBeVisible();
    expect(screen.getAllByText("10:30")).toHaveLength(2);
    expect(screen.queryByText(/Prochaine étape/)).toBeNull();
  });

  it("groupe les notifications par jour : Aujourd'hui, Hier, puis la date", () => {
    enFrancais(
      <ListeNotifications
        maintenant={MAINTENANT}
        notifications={[
          notification({ id: 3, creeLe: "2026-11-24T08:00:00Z" }),
          notification({ id: 4, creeLe: "2026-11-23T18:00:00Z" }),
          notification({ id: 5, creeLe: "2026-11-20T18:00:00Z" }),
        ]}
      />,
    );
    // D3 : jamais un « Aujourd'hui » seul, la date suit.
    expect(screen.getAllByRole("heading").map((h) => h.textContent)).toEqual([
      "Aujourd’hui · 24/11/2026",
      "Hier · 23/11/2026",
      "20/11/2026",
    ]);
  });

  it("une notification d'agent nomme le dossier ; le point médian reste collé au numéro (US-07.8)", () => {
    enFrancais(
      <ListeNotifications
        maintenant={MAINTENANT}
        notifications={[
          notification({
            modele: "AVIS_TECHNIQUE_ATTENDU",
            titre: "Avis technique attendu · DEM-2026-000123",
            texte: "Traité : cette action n’est plus attendue de vous.\n\nContexte.",
            dossier: "PR · Permis de recherche · Aïssatou Diallo",
            etatAction: "traite",
          }),
          notification({ id: 2, dossier: null }),
          notification({
            id: 3,
            modele: "DOSSIER_AU_PARAPHEUR",
            titre: "Dossier au parapheur · DEM-2026-000124",
            texte: "À faire : signer le titre.\n\nContexte.",
            etatAction: "a-faire",
          }),
        ]}
      />,
    );
    expect(screen.getByText("PR · Permis de recherche · Aïssatou Diallo")).toBeVisible();
    expect(screen.getAllByText(/PR · Permis de recherche/)).toHaveLength(1);
    // Un seul badge par ligne : « À faire » (orange) ou « Traité » (gris), en toutes lettres ; la
    // phrase complète « Traité : … » est lue avec le badge, pas répétée à l'écran.
    const traite = screen.getByText("Traité");
    expect(traite.closest("[data-ton]")).toHaveAttribute("data-ton", "neutre");
    expect(screen.getByText(/cette action n’est plus attendue de vous/)).toHaveClass("sr-only");
    expect(screen.getAllByText("À faire")).toHaveLength(1);
    expect(screen.getByText("À faire").closest("[data-ton]")).toHaveAttribute(
      "data-ton",
      "avertissement",
    );
    // L'action attendue se lit sans « À faire : » (le badge le dit) ; le contexte suit pour le traité.
    expect(screen.getByText("Signer le titre.")).toHaveClass("font-medium", "text-navy");
    // Traitée : ni phrase d'attente ni contexte au présent, seulement le titre, le dossier et le badge.
    expect(screen.queryByText("Contexte.", { selector: "p.text-texte-doux" })).toBeNull();
    // Traitée, une ligne n'est ni en gras ni « non lue » (rien à lire) ; à faire et non lue, si.
    expect(screen.getByRole("link", { name: /Avis technique attendu/ })).toHaveClass("font-normal");
    expect(screen.getByRole("link", { name: /Dossier au parapheur/ })).toHaveAccessibleName(
      "Non lue : Dossier au parapheur · DEM-2026-000124",
    );
    expect(titreInsecable("Avis technique attendu · DEM-2026-000123")).toBe(
      "Avis technique attendu\u00a0·\u00a0DEM-2026-000123",
    );
  });

  it("des droits encore à payer : le montant et le bouton « Payer les droits »", () => {
    enFrancais(
      <ListeNotifications
        maintenant={MAINTENANT}
        notifications={[
          notification({
            modele: "DECISION_DROITS",
            montantGnf: 15_000_000,
            action: "payer-droits",
          }),
          notification({ id: 6, modele: "DECISION_DROITS", montantGnf: 15_000_000 }),
        ]}
      />,
    );
    expect(screen.getByText(/Droits à payer : 15\s000\s000 GNF/)).toBeVisible();
    const payer = screen.getAllByRole("link", { name: /Payer les droits/ });
    expect(payer).toHaveLength(1);
    expect(payer[0]).toHaveAttribute("href", "/demandes/42/paiement");
  });

  it("des frais à payer ou une organisation à corriger ont leur bouton, sans montant ambigu", () => {
    enFrancais(
      <ListeNotifications
        maintenant={MAINTENANT}
        notifications={[
          notification({ modele: "PAIEMENT_COMPLEMENT", action: "payer-droits", montantGnf: 100 }),
          notification({ id: 2, action: "payer-frais" }),
          notification({
            id: 3,
            modele: "ORGANISATION_REFUSEE",
            action: "corriger-organisation",
            demandeId: null,
            numeroDemande: null,
          }),
        ]}
      />,
    );
    expect(screen.queryByText(/Droits à payer :/)).toBeNull();
    expect(screen.getByRole("link", { name: /Payer les frais/ })).toHaveAttribute(
      "href",
      "/demandes/42/paiement",
    );
    expect(screen.getByRole("link", { name: "Corriger mon organisation" })).toHaveAttribute(
      "href",
      "/organisation",
    );
  });

  it("le texte d'une ligne : l'action sans « À faire : », rien d'attente pour un traité, information sans sa phrase d'ouverture", () => {
    const texte = "À faire : signer le titre.\n\nContexte du dossier.";
    expect(texteLigne({ texte, action: null, etatAction: "a-faire" })).toBe("Signer le titre.");
    expect(texteLigne({ texte, action: null, etatAction: "traite" })).toBe("");
    expect(
      texteLigne({
        texte:
          "Pour information\u00a0: aucune action n’est attendue de vous.\n\nUne demande est déposée.",
        action: null,
        etatAction: null,
      }),
    ).toBe("Une demande est déposée.");
    expect(texteLigne({ texte: "Reçu.", action: null, etatAction: null })).toBe("Reçu.");
    expect(etatLigne({ action: "payer-frais", etatAction: null })).toBe("a-faire");
  });

  it("résume un message à son premier paragraphe", () => {
    expect(resume("Premier.\n\nSecond.")).toBe("Premier.");
    // US-07.8 : pour un agent, le premier paragraphe est l'action attendue et le motif du renvoi.
    expect(
      resume(
        "À faire : reprendre le dossier, puis le présenter de nouveau au parapheur. Motif du" +
          " renvoi : Copie illisible.\n\nLe Secrétaire général a renvoyé le dossier DEM-2026-000123.",
      ),
    ).toBe(
      "À faire : reprendre le dossier, puis le présenter de nouveau au parapheur. Motif du renvoi : Copie illisible.",
    );
    expect(adresseOuverture({ id: 7, demandeId: 9, modele: "DEMANDE_DEPOSEE" })).toBe(
      "/notifications/7/ouvrir?vers=%2Fdemandes%2F9",
    );
  });

  it("la pastille ne compte que les actions à faire (9+ au-delà de 9)", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ aFaire: 12, informationsNonLues: 4 })),
    );
    enFrancais(<ClocheNotifications initial={{ aFaire: 3, informationsNonLues: 0 }} />);
    const cloche = screen.getByRole("button");
    expect(cloche).toHaveAttribute("aria-expanded", "false");
    expect(cloche).toHaveAccessibleName("Notifications, 3 actions à faire");
    await waitFor(() =>
      expect(cloche).toHaveAccessibleName(
        "Notifications, 12 actions à faire, 4 informations non lues",
      ),
    );
    expect(screen.getByText("9+")).toBeInTheDocument();
    expect(pastille(1)).toBe("1");
  });

  it("des informations non lues sont dites, sans pastille d'alerte", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ aFaire: 0, informationsNonLues: 1 })),
    );
    enFrancais(<ClocheNotifications />);
    await waitFor(() =>
      expect(screen.getByRole("button")).toHaveAccessibleName(
        "Notifications, 1 information non lue",
      ),
    );
    expect(screen.queryByText(/^\d+\+?$/)).toBeNull();
  });

  it("la pastille affiche les seules actions, jamais les informations en plus", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ aFaire: 2, informationsNonLues: 4 })),
    );
    enFrancais(<ClocheNotifications />);
    await waitFor(() => expect(screen.getByText("2")).toBeInTheDocument());
    expect(screen.queryByText("6")).toBeNull();
  });

  it("sans réseau, la cloche reste utilisable sans pastille", async () => {
    const appel = vi.fn(async () => {
      throw new Error("hors ligne");
    });
    vi.stubGlobal("fetch", appel);
    enFrancais(<ClocheNotifications />);
    await waitFor(() => expect(appel).toHaveBeenCalled());
    expect(screen.getByRole("button")).toHaveAccessibleName("Notifications");
    expect(screen.queryByText(/^\d/)).toBeNull();
  });

  it("la cloche ouvre les dernières notifications, avec « Voir toutes » ; Échap la referme", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) =>
        url === "/api/notifications"
          ? new Response(
              JSON.stringify({
                elements: [
                  notification({
                    id: 4,
                    titre: "Frais à payer",
                    lue: false,
                    demandeId: 9,
                    action: "payer-frais",
                  }),
                  notification({ id: 3, titre: "Demande déposée", lue: true }),
                ],
                aFaire: 1,
                informationsNonLues: 0,
              }),
              { status: 200 },
            )
          : Response.json({ aFaire: 1, informationsNonLues: 0 }),
      ),
    );
    enFrancais(<ClocheNotifications initial={{ aFaire: 1, informationsNonLues: 0 }} />);
    const cloche = screen.getByRole("button");
    fireEvent.click(cloche);
    expect(cloche).toHaveAttribute("aria-expanded", "true");
    const panneau = await screen.findByRole("region", { name: "Notifications" });
    const nonLue = await screen.findByRole("link", { name: /Non lue : Frais à payer/ });
    expect(nonLue).toHaveAttribute("href", "/notifications/4/ouvrir?vers=%2Fdemandes%2F9");
    expect(panneau).toContainElement(
      screen.getByRole("link", { name: "Voir toutes les notifications" }),
    );
    // Mobile : le panneau se cale sur la barre du haut (jamais coupé à gauche), puis sous le bouton.
    expect(panneau).toHaveClass("fixed", "inset-x-2", "sm:absolute", "sm:right-0");
    // Accès direct à ce qui est à faire ; la ligne concernée le dit.
    expect(screen.getByRole("link", { name: "Voir ce qui est à faire" })).toHaveAttribute(
      "href",
      "/notifications?filtre=a-faire",
    );
    expect(nonLue).toHaveTextContent("À faire ·");
    fireEvent.keyDown(document, { key: "Escape" });
    expect(cloche).toHaveAttribute("aria-expanded", "false");
    expect(cloche).toHaveFocus();
  });

  it("les libellés existent en français et en anglais", () => {
    const cles = (m: Record<string, unknown>, prefixe = ""): string[] =>
      Object.entries(m).flatMap(([k, v]) =>
        typeof v === "object" && v !== null
          ? cles(v as Record<string, unknown>, `${prefixe}${k}.`)
          : [`${prefixe}${k}`],
      );
    expect(cles(en.notifications)).toEqual(cles(fr.notifications));
  });
});

describe("liste des notifications : état, ordre et repli (US-07.8)", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("une information porte le badge « Information » sans la phrase « Pour information »", () => {
    enFrancais(
      <ListeNotifications
        maintenant={MAINTENANT}
        notifications={[
          notification({
            titre: "Nouvelle demande déposée · DEM-2026-000123",
            texte:
              "Pour information : aucune action n’est attendue de vous.\n\nUne nouvelle demande est déposée.",
          }),
        ]}
      />,
    );
    const badge = screen.getByText("Information");
    expect(badge.closest("[data-ton]")).toHaveAttribute("data-ton", "neutre");
    expect(screen.queryByText(/aucune action n’est attendue/)).toBeNull();
    expect(screen.getByText("Une nouvelle demande est déposée.")).toBeVisible();
  });

  it("une ligne traitée n'affiche aucune phrase d'attente au présent", () => {
    enFrancais(
      <ListeNotifications
        maintenant={MAINTENANT}
        notifications={[
          notification({
            titre: "Dossier au parapheur · DEM-2026-000123",
            texte:
              "Traité : cette action n’est plus attendue de vous.\n\nIl est à votre parapheur.",
            etatAction: "traite",
          }),
        ]}
      />,
    );
    expect(screen.queryByText(/à votre parapheur/)).toBeNull();
    expect(screen.queryByText(/Traité : cette action/)).toBeNull();
    expect(screen.getByText("Traité")).toBeVisible();
  });

  it("les lignes « À faire » forment un bloc en tête, avec leur date, avant l'historique par jour", () => {
    enFrancais(
      <ListeNotifications
        maintenant={MAINTENANT}
        notifications={[
          notification({
            id: 1,
            titre: "Ancienne action",
            etatAction: "a-faire",
            texte: "À faire : x.",
          }),
          notification({ id: 2, titre: "Message récent", creeLe: "2026-11-24T08:00:00Z" }),
        ]}
      />,
    );
    const titres = screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
    expect(titres[0]).toBe("À faire · 1");
    expect(titres[1]).toBe("Aujourd’hui · 24/11/2026");
    expect(screen.getByText("22/11/2026 · 10:30")).toBeVisible();
  });

  it("une notification sans titre se lit « Notification · DEM-… »", () => {
    const sans = (numero: string) => (numero ? `Notification · ${numero}` : "Notification");
    expect(titreAffiche({ titre: "e-mine · DEM-2026-000006" }, sans)).toBe(
      "Notification · DEM-2026-000006",
    );
    expect(titreAffiche({ titre: "e-mine" }, sans)).toBe("Notification");
    expect(titreAffiche({ titre: "Document délivré · DEM-2026-000006" }, sans)).toBe(
      "Document délivré · DEM-2026-000006",
    );
  });

  it("le nombre du filtre « À faire » = des lignes, ou l'encadré des actions sans notification", () => {
    // Des lignes : la liste. Sans ligne mais des actions sans notification : l'encadré, pas « Rien à faire ».
    expect(affichageVue({ total: 3, sansNotification: 0, vue: "a-faire" })).toBe("liste");
    expect(affichageVue({ total: 0, sansNotification: 2, vue: "a-faire" })).toBe(
      "encadre-a-la-place-du-vide",
    );
    expect(affichageVue({ total: 0, sansNotification: 0, vue: "a-faire" })).toBe("vide");
    // Sur les autres vues, l'état vide reste honnête.
    expect(affichageVue({ total: 0, sansNotification: 2, vue: "information" })).toBe("vide");
  });

  it("le panneau de la cloche dit « Aucune action n’est attendue de vous. » en tête", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json({
          aFaire: 0,
          informationsNonLues: 0,
          elements: [notification({ titre: "e-mine · DEM-2026-000006" })],
        }),
      ),
    );
    enFrancais(<ClocheNotifications />);
    fireEvent.click(screen.getByRole("button"));
    expect(await screen.findByText("Aucune action n’est attendue de vous.")).toBeVisible();
    expect(
      await screen.findByRole("link", { name: /Notification.·.DEM-2026-000006/ }),
    ).toBeVisible();
  });

  it("le panneau sans aucune notification ne dit qu'une chose : « Aucune notification »", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ aFaire: 0, informationsNonLues: 0, elements: [] })),
    );
    enFrancais(<ClocheNotifications />);
    fireEvent.click(screen.getByRole("button"));
    expect(await screen.findByText("Aucune notification")).toBeVisible();
    expect(screen.queryByText("Aucune action n’est attendue de vous.")).toBeNull();
  });
});
