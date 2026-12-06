import type { DemandeDto } from "@emine/api-client";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import fr from "../../../messages/fr.json";
import { VueTableauDeBord } from "../vue-tableau-de-bord";
import { BarreSerie } from "./barre-serie";
import { HistoriquePassages } from "./historique-passages";
import { MentionPassages } from "./mention-passages";

const naviguer = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: naviguer, refresh: vi.fn() }) }));
const passerDossier = vi.fn();
vi.mock("@/serveur/actions-demande", () => ({
  passerDossier: (...args: unknown[]) => passerDossier(...args),
}));
import {
  actionPour,
  adresseApresAction,
  type CleGroupe,
  cleLibelleFile,
  groupesDepuis,
  lireFileJusquAuCourant,
  lireParametresTravail,
  parametresListe,
  positionDansFile,
} from "./file-travail";
import { TableauTravail } from "./tableau-travail";

function afficher(enfant: ReactNode) {
  return render(
    <NextIntlClientProvider locale="fr" messages={fr} timeZone="Africa/Conakry">
      {enfant}
    </NextIntlClientProvider>,
  );
}

const ministre = { interne: true, permissions: ["SIGNER"], profil: { code: "MINISTRE" } };
const guichet = { interne: true, permissions: ["INSTRUIRE"], profil: { code: "GUICHET" } };

function dossier(id: number, statut: string, fraisPayes = true): DemandeDto {
  return {
    id,
    numero: `DEM-2026-00000${id}`,
    statut,
    typeDocumentCode: "PEX",
    demandeur: { prenom: "Fodé", nom: "Bangoura", email: "f@exemple.test", organisation: null },
    prefectureId: null,
    prefectureNom: null,
    substanceCode: null,
    substanceLibelle: null,
    superficieHa: null,
    creeLe: "2026-11-15T10:00:00Z",
    deposeLe: "2026-11-15T10:00:00Z",
    fraisPayes,
    paiementEnVerification: false,
    motifRejet: null,
    etapeDepuis: "2026-11-15T10:00:00Z",
    aTraiterParMoi: false,
    passages: 0,
    bloque: false,
    enRetard: false,
    joursRestants: null,
    procheDepassement: false,
    delaiSuspendu: false,
    motifSuspension: null,
    delaiDemarre: true,
    documentRevoque: false,
    etapeCircuit: null,
    avisConformeDefavorable: false,
    parDecret: false,
    avisARendreParMoi: false,
    sigle: "PEX",
    libelleDocument: "Permis d'exploitation",
    libelleDocumentEn: null,
    avancement: null,
    delaiDroits: null,
  };
}

describe("file de travail selon le profil (correctifs J5)", () => {
  it("construit les groupes à partir du compteur de l'API (règle unique)", () => {
    const signataire = {
      total: 3,
      groupes: [
        { cle: "a-decider", nombre: 1 },
        { cle: "a-signer", nombre: 2 },
      ],
    };
    const groupes = groupesDepuis(signataire, ministre);
    expect(groupes.map((g) => g.cle)).toEqual(["tout", "a-decider", "a-signer"]);
    expect(groupes.map((g) => g.nombre)).toEqual([3, 1, 2]);
    expect(parametresListe(groupes[0]!)).toEqual({ aTraiter: true, tri: "echeance", sens: "asc" });
    expect(parametresListe(groupes[1]!)).toMatchObject({ groupe: "a-decider" });
    const auGuichet = groupesDepuis(
      { total: 1, groupes: [{ cle: "a-examiner", nombre: 1 }] },
      guichet,
    );
    expect(auGuichet.map((g) => g.cle)).toEqual(["a-examiner", "frais-attendus"]);
    expect(auGuichet[1]).toMatchObject({ actionnable: false });
    expect(
      groupesDepuis(
        { total: 1, groupes: [{ cle: "payer-frais", nombre: 1 }] },
        { interne: false, permissions: ["DEPOSER"], profil: { code: "INVESTISSEUR" } },
      ),
    ).toEqual([]);
  });

  it("dit l'action attendue de chaque dossier", () => {
    expect(actionPour("deposee", true)).toBe("examiner");
    expect(actionPour("deposee", false)).toBeNull();
    expect(actionPour("recevable", true)).toBe("decider");
    expect(actionPour("droits_payes", true)).toBe("signer");
    expect(actionPour("delivree", true)).toBeNull();
  });

  it("ignore un groupe qui n'est pas celui du profil", () => {
    const groupes = groupesDepuis(
      { total: 1, groupes: [{ cle: "a-examiner", nombre: 1 }] },
      guichet,
    );
    expect(lireParametresTravail({ groupe: "a-signer" }, groupes).groupe.cle).toBe("a-examiner");
    expect(
      lireParametresTravail(
        { traitee: "DEM-2026-000001", resultat: "delivree", document: "<x>" },
        groupes,
      ).faite,
    ).toEqual({ numero: "DEM-2026-000001", resultat: "delivree" });
  });
});

describe("traitement en série", () => {
  it("situe le dossier dans la file et donne ses voisins", () => {
    expect(positionDansFile([4, 7, 9], 7)).toEqual({
      dansLaFile: true,
      total: 3,
      position: 2,
      precedent: 4,
      suivant: 9,
    });
    expect(positionDansFile([4, 7, 9], 12)).toEqual({ dansLaFile: false, total: 3, premier: 4 });
  });

  it("ouvre le dossier suivant après l'action, ou revient à la file quand c'était le dernier", () => {
    const faite = { numero: "DEM-2026-000007", resultat: "decision" as const };
    expect(adresseApresAction({ groupe: "tout", suivant: 9 }, "a-decider", faite)).toBe(
      "/demandes/9?file=tout&fait=DEM-2026-000007&resultat=decision",
    );
    expect(adresseApresAction({ groupe: "tout", suivant: null }, "a-decider", faite)).toBe(
      "/a-traiter?groupe=tout&traitee=DEM-2026-000007&resultat=decision",
    );
    expect(adresseApresAction(null, "a-decider", faite)).toBe(
      "/a-traiter?groupe=a-decider&traitee=DEM-2026-000007&resultat=decision",
    );
  });

  it("affiche la position, précédent, passer et quitter", () => {
    afficher(
      <BarreSerie
        demandeId={7}
        groupe="tout"
        cleLibelle="signataire"
        position={2}
        total={3}
        precedent={4}
        suivant={9}
      />,
    );
    const barre = screen.getByRole("navigation", { name: "Traitement en série" });
    // Texte brut du paragraphe : espace insécable avant « : » (charte T3).
    expect(
      within(barre).getByText(
        (_, n) => n?.tagName === "P" && n.textContent === "Documents à signer : 2 sur 3",
      ),
    ).toBeVisible();
    expect(within(barre).getByRole("link", { name: /Précédent/ })).toHaveAttribute(
      "href",
      "/demandes/4?file=tout",
    );
    expect(within(barre).getByRole("button", { name: /Passer ce dossier/ })).toBeVisible();
    expect(within(barre).getByRole("link", { name: /Quitter le traitement/ })).toHaveAttribute(
      "href",
      "/a-traiter?groupe=tout",
    );
  });

  it("montre l'action attendue de chaque dossier et ouvre la fiche en série", () => {
    afficher(
      <TableauTravail
        demandes={[
          { ...dossier(4, "recevable"), aTraiterParMoi: true },
          { ...dossier(9, "droits_payes"), aTraiterParMoi: true },
          dossier(12, "recevable"),
        ]}
        libelles={{ PEX: "Permis d'exploitation" }}
        legende="Tout"
        groupe="tout"
        maintenant={new Date("2026-11-22T10:00:00Z")}
      />,
    );
    // Porteur (30/11/2026) : « À signer » pour le signataire, avant comme après la décision.
    expect(screen.getAllByText("À signer")).toHaveLength(2);
    // Même table que partout : pas d'orange pour un dossier qui n'attend pas le profil connecté.
    expect(screen.getByText("En attente de décision")).toBeVisible();
    expect(screen.getByRole("columnheader", { name: "Statut" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "DEM-2026-000004" })).toHaveAttribute(
      "href",
      "/demandes/4?file=tout",
    );
    // R3 : le numéro ne se coupe jamais sur deux lignes (lot 6-ter, relecture).
    expect(screen.getByText("DEM-2026-000004").closest("span")?.className).toContain(
      "whitespace-nowrap",
    );
  });
});

describe("tableau de bord de l'agent", () => {
  it("ne montre que ses dossiers à traiter et propose de commencer le traitement", () => {
    afficher(
      <VueTableauDeBord
        prenom="Ibrahima"
        nom="Soumah"
        profilLibelle="Ministre"
        profil="decideur"
        aTraiterTotal={1}
        indicateurs={{
          periode: "mois",
          debut: "2026-11-01T00:00:00Z",
          fin: "2026-11-22T10:00:00Z",
          enRetard: 0,
          procheDepassement: 0,
          bloques: 0,
          complementsAttendus: 0,
          fraisAttendus: 0,
          traitesAujourdhui: 0,
          delivrees: 0,
          delivreesDansLeDelai: 0,
          tauxDansLeDelai: null,
          rejetees: 0,
          delaiMoyenJours: null,
          parametresDelai: {
            depart: "paiement_frais",
            pauseComplement: true,
            pauseDroits: true,
            seuilProchePourcent: 20,
            seuilProcheMinJours: 2,
          },
          encaissementsGnf: 0,
          parDocument: [],
        }}
        travail={{ groupe: "tout", dossiers: [dossier(4, "recevable")], total: 1 }}
      />,
    );
    expect(screen.getByRole("heading", { name: "Dossiers à traiter (1)" })).toBeVisible();
    expect(screen.getByRole("link", { name: /Commencer le traitement \(1\)/ })).toHaveAttribute(
      "href",
      "/demandes/4?file=tout",
    );
    expect(screen.queryByText(/Brouillon/)).not.toBeInTheDocument();
  });
});

describe("passer ce dossier (correctifs ergonomie)", () => {
  beforeEach(() => {
    naviguer.mockClear();
    passerDossier.mockReset();
  });

  function ouvrirDialogue() {
    afficher(
      <BarreSerie
        demandeId={7}
        groupe="tout"
        cleLibelle="signataire"
        position={2}
        total={3}
        precedent={4}
        suivant={9}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /Passer ce dossier/ }));
    // Nom accessible non normalisé : espace insécable avant « ? » (charte T3).
    return screen.getByRole("dialog", { name: "Passer ce dossier ?" });
  }

  it("exige un motif avant d'enregistrer le passage", () => {
    const dialogue = ouvrirDialogue();
    fireEvent.change(within(dialogue).getByLabelText(/Motif/), { target: { value: " a " } });
    fireEvent.click(within(dialogue).getByRole("button", { name: "Passer et ouvrir le suivant" }));
    expect(within(dialogue).getByText("Indiquez un motif d’au moins 3 caractères.")).toBeVisible();
    expect(passerDossier).not.toHaveBeenCalled();
    expect(naviguer).not.toHaveBeenCalled();
  });

  it("enregistre le motif puis ouvre le dossier suivant de la file", async () => {
    passerDossier.mockResolvedValue({
      ok: true,
      valeur: { aLEtape: 1, bloque: false, passages: [] },
    });
    const dialogue = ouvrirDialogue();
    fireEvent.change(within(dialogue).getByLabelText(/Motif/), {
      target: { value: "Pièce illisible" },
    });
    fireEvent.click(within(dialogue).getByRole("button", { name: "Passer et ouvrir le suivant" }));
    await waitFor(() => expect(naviguer).toHaveBeenCalledWith("/demandes/9?file=tout"));
    expect(passerDossier).toHaveBeenCalledWith(7, "Pièce illisible");
  });

  it("reste sur le dossier et explique l'échec si l'API refuse", async () => {
    passerDossier.mockResolvedValue({
      ok: false,
      erreur: { message: "Ce dossier n’est plus à traiter." },
    });
    const dialogue = ouvrirDialogue();
    fireEvent.change(within(dialogue).getByLabelText(/Motif/), {
      target: { value: "Attente d'un avis" },
    });
    fireEvent.click(within(dialogue).getByRole("button", { name: "Passer et ouvrir le suivant" }));
    expect(await within(dialogue).findByText("Ce dossier n’est plus à traiter.")).toBeVisible();
    expect(naviguer).not.toHaveBeenCalled();
  });

  it("ne propose pas de passer un dossier qui n'est plus dans la file", () => {
    afficher(
      <BarreSerie
        demandeId={7}
        groupe="tout"
        cleLibelle="tout"
        position={null}
        total={3}
        precedent={null}
        suivant={9}
      />,
    );
    expect(screen.queryByRole("button", { name: /Passer ce dossier/ })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Dossier suivant/ })).toHaveAttribute(
      "href",
      "/demandes/9?file=tout",
    );
  });
});

describe("passages tracés (correctifs ergonomie)", () => {
  const ligne = (motif: string) => ({
    auteur: "Aïcha Camara",
    statut: "deposee",
    motif,
    le: "2026-11-21T09:15:00Z",
  });

  it("liste les passages et signale le dossier bloqué au 3e passage à l'étape", () => {
    afficher(
      <HistoriquePassages
        historique={{
          aLEtape: 3,
          bloque: true,
          passages: [ligne("Pièce illisible"), ligne("Avis attendu"), ligne("Demandeur absent")],
        }}
      />,
    );
    expect(
      screen.getByRole("heading", { name: /Passages dans le traitement en série \(3\)/ }),
    ).toBeVisible();
    expect(screen.getByText("Dossier bloqué : passé 3 fois à cette étape")).toBeVisible();
    expect(screen.getByText("Pièce illisible")).toBeVisible();
    expect(screen.getAllByText(/Aïcha Camara/)).toHaveLength(3);
  });

  it("ne montre ni alerte ni carte sans passage", () => {
    const { container } = afficher(
      <HistoriquePassages historique={{ aLEtape: 0, bloque: false, passages: [] }} />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("mentionne les passages sous le numéro, « Bloqué » en évidence", () => {
    const { rerender } = afficher(<MentionPassages passages={2} bloque={false} />);
    expect(screen.getByText("Passé 2 fois")).toBeVisible();
    rerender(
      <NextIntlClientProvider locale="fr" messages={fr} timeZone="Africa/Conakry">
        <MentionPassages passages={3} bloque />
      </NextIntlClientProvider>,
    );
    expect(screen.getByText("Bloqué · passé 3 fois")).toBeVisible();
  });
});

describe("libellé de la file (recette du lot 6-ter)", () => {
  const g = (cle: CleGroupe) => ({ cle, params: {}, actionnable: true });
  it("« Documents à signer » quand « Tout » ne réunit que décisions et signatures", () => {
    expect(cleLibelleFile("tout", [g("tout"), g("a-decider"), g("a-signer")])).toBe("signataire");
  });
  it("« Dossiers à traiter » dès qu'une autre action s'y ajoute", () => {
    expect(cleLibelleFile("tout", [g("tout"), g("a-examiner"), g("a-signer")])).toBe("tout");
    expect(cleLibelleFile("a-examiner", [g("a-examiner")])).toBe("a-examiner");
  });
});

describe("lecture de la file en série sans limite fixe ni lecture inutile", () => {
  const file = Array.from({ length: 450 }, (_, i) => i + 1);
  const lirePage = vi.fn(async (page: number) => ({
    ids: file.slice((page - 1) * 100, page * 100),
    total: file.length,
  }));
  beforeEach(() => lirePage.mockClear());

  it("trouve un dossier au-delà de 100 et s'arrête dès que son suivant est connu", async () => {
    const r = await lireFileJusquAuCourant(lirePage, 150);
    expect(positionDansFile(r.ids, 150)).toMatchObject({ dansLaFile: true, position: 150 });
    expect(r.total).toBe(450);
    expect(r.appels).toBe(2);
  });

  it("ne lit qu'une page quand le dossier est dans la première", async () => {
    expect((await lireFileJusquAuCourant(lirePage, 3)).appels).toBe(1);
  });

  it("lit la page suivante quand le dossier est le dernier d'une page (son suivant y est)", async () => {
    const r = await lireFileJusquAuCourant(lirePage, 100);
    expect(r.appels).toBe(2);
    expect(r.ids[100]).toBe(101);
  });

  it("se termine sur une file vide ou un dossier absent", async () => {
    const r = await lireFileJusquAuCourant(lirePage, 9999);
    expect(r.appels).toBe(5);
    expect(r.ids).toHaveLength(450);
  });
});
