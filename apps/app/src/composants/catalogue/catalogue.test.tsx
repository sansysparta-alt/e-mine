import type { LigneFicheDto, VersionDto } from "@emine/api-client";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import en from "../../../messages/en.json";
import fr from "../../../messages/fr.json";
import { DecisionVersion } from "./decision-version";
import {
  baremeApprouve,
  FormulaireFiche,
  lignesPieces,
  lignesPiecesEn,
  schemaFiche,
} from "./formulaire-fiche";
import { lireParametresCatalogue, presentationLigne, presentationVersion } from "./presentation";
import { TableauFiches } from "./tableau-fiches";

const push = vi.fn();
const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, refresh }) }));

function avecTraductions(enfant: React.ReactNode, langue: "fr" | "en" = "fr") {
  return render(
    <NextIntlClientProvider
      locale={langue}
      messages={langue === "en" ? en : fr}
      timeZone="Africa/Conakry"
    >
      {enfant}
    </NextIntlClientProvider>,
  );
}

beforeEach(() => {
  push.mockReset();
  refresh.mockReset();
});

describe("présentation des versions (US-02.2)", () => {
  it("orange pour le Ministre qui doit approuver, gris pour l'administrateur qui attend", () => {
    expect(presentationVersion("a_valider", "DECIDER")).toEqual({
      ton: "avertissement",
      cle: "aApprouver",
    });
    expect(presentationVersion("a_valider", "ATTENDRE")).toEqual({
      ton: "neutre",
      cle: "enAttenteMinistre",
    });
    expect(presentationVersion("publiee", "AUCUNE").ton).toBe("succes");
    // Approuvée, date d'effet à venir (US-02.15) : bleu, jamais « en vigueur ».
    expect(presentationVersion("programmee", "AUCUNE")).toEqual({ ton: "info", cle: "programmee" });
    expect(presentationVersion("refusee", "AUCUNE").ton).toBe("danger");
    expect(presentationVersion("retiree", "AUCUNE").ton).toBe("neutre");
    expect(presentationVersion("remplacee", "AUCUNE").ton).toBe("neutre");
  });

  it("un seul badge par ligne : la proposition prime, puis le retrait du catalogue", () => {
    expect(presentationLigne({ actif: false, numeroProposee: 3, action: "DECIDER" }).cle).toBe(
      "aApprouver",
    );
    expect(presentationLigne({ actif: false, numeroProposee: null, action: "AUCUNE" }).cle).toBe(
      "inactif",
    );
    expect(presentationLigne({ actif: true, action: "AUCUNE" }).cle).toBe("enVigueur");
  });

  it("chaque libellé de statut existe en français et en anglais", () => {
    for (const messages of [fr, en]) {
      for (const cle of [
        "aApprouver",
        "enAttenteMinistre",
        "enVigueur",
        "refusee",
        "retiree",
        "remplacee",
        "inactif",
      ]) {
        expect(messages.catalogue.statuts).toHaveProperty(cle);
      }
    }
  });

  it("les paramètres d'adresse inconnus sont ignorés", () => {
    expect(lireParametresCatalogue({ filtre: "PIRATE", page: "-2", taille: "7" })).toEqual({
      filtre: "TOUS",
      q: undefined,
      page: 1,
      taille: 20,
    });
    expect(lireParametresCatalogue({ filtre: "A_VALIDER", q: "  pex " }).q).toBe("pex");
  });
});

const ligne: LigneFicheDto = {
  code: "PEX",
  sigle: "PEX",
  categorie: "TITRES_CPDM",
  libelleFr: "Permis d'exploitation",
  famille: "Titres miniers",
  delaiJours: 60,
  signataire: "Ministre",
  actif: true,
  numeroEnVigueur: 2,
  numeroProposee: 3,
  proposeeLe: "2026-11-20T10:00:00Z",
  action: "DECIDER",
};

describe("liste du catalogue", () => {
  it("la ligne entière ouvre la fiche, avec un seul badge", () => {
    avecTraductions(<TableauFiches lignes={[ligne]} legende="Catalogue" />);
    expect(screen.getByRole("link", { name: /PEX · Permis d'exploitation/ })).toHaveAttribute(
      "href",
      "/catalogue/PEX",
    );
    expect(screen.getAllByText("À valider")).toHaveLength(1);
    expect(screen.getAllByText("60 jours").length).toBeGreaterThan(0);
  });
});

describe("décision sur une proposition (US-02.4)", () => {
  it("le refus exige un motif, puis est envoyé avec lui", async () => {
    const decider = vi.fn().mockResolvedValue({ ok: true, valeur: null });
    avecTraductions(
      <DecisionVersion
        code="PEX"
        numero={3}
        action="DECIDER"
        changeSignataire={false}
        desactive={false}
        decider={decider}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Refuser la version" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirmer le refus" }));
    expect(decider).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText(/Motif du refus/), {
      target: { value: "Délai incompatible avec l'arrêté" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Confirmer le refus" }));
    await waitFor(() =>
      expect(decider).toHaveBeenCalledWith("PEX", 3, "refuser", "Délai incompatible avec l'arrêté"),
    );
    await waitFor(() => expect(push).toHaveBeenCalledWith("/catalogue/PEX?resultat=refuser"));
  });

  it("le refus d'une règle la nomme et dit que la règle en vigueur ne change pas (US-02.10)", async () => {
    const decider = vi.fn().mockResolvedValue({ ok: true, valeur: null });
    avecTraductions(
      <DecisionVersion
        code="delais"
        numero={2}
        action="DECIDER"
        changeSignataire={false}
        desactive={false}
        decider={decider}
        adresseApres="/parametres?regle=delais"
        objet="la règle des délais"
        texteRefus={fr.catalogue.decision.confirmation.refuser.texteRegle}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Refuser la version" }));
    const dialogue = screen.getByRole("dialog", {
      name: "Refuser la version 2 de la règle des délais ?",
    });
    expect(dialogue).toHaveTextContent("La règle en vigueur ne change pas.");
    expect(dialogue).not.toHaveTextContent("fiche");
    fireEvent.change(screen.getByLabelText(/Motif du refus/), {
      target: { value: "Pause des droits à garder (test)" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Confirmer le refus" }));
    await waitFor(() =>
      expect(push).toHaveBeenCalledWith("/parametres?regle=delais&resultat=refuser"),
    );
  });

  it("un changement de signataire est signalé avant l'approbation", () => {
    avecTraductions(
      <DecisionVersion
        code="PEX"
        numero={3}
        action="DECIDER"
        changeSignataire
        desactive={false}
        decider={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Valider la version" }));
    expect(screen.getByText("Le signataire change")).toBeInTheDocument();
  });

  it("l'administrateur ne voit que le retrait de sa proposition", () => {
    avecTraductions(
      <DecisionVersion
        code="PEX"
        numero={3}
        action="ATTENDRE"
        changeSignataire={false}
        desactive={false}
        decider={vi.fn()}
      />,
    );
    expect(screen.queryByRole("button", { name: "Valider la version" })).toBeNull();
    expect(screen.getByRole("button", { name: "Retirer la proposition" })).toBeInTheDocument();
  });
});

const enVigueur: VersionDto = {
  numero: 2,
  statut: "publiee",
  sigle: "PEX",
  categorie: "TITRES_CPDM",
  serviceRegistre: "CPDM",
  valeursProvisoires: false,
  dureeValiditeMois: 6,
  libelleFr: "Permis d'exploitation",
  libelleEn: null,
  pieces: ["Étude de faisabilité", "EIES"],
  piecesEn: [],
  delaiJours: 60,
  instruitPar: "DNM + Inspection",
  instruitParEn: null,
  signataire: "Ministre",
  avis: [{ code: "DNM", libelle: "Agent DNM" }],
  instances: [],
  visaSecretaireGeneral: false,
  actif: true,
  fraisDossierGnf: 5_000_000,
  droitsGnf: 15_000_000,
  attestationGnf: null,
  dateEffet: "2026-01-01",
  motif: "Version initiale",
  proposeePar: null,
  proposeeLe: "2026-01-01T00:00:00Z",
  decideePar: null,
  decideeLe: "2026-01-01T00:00:00Z",
  motifRefus: null,
  changements: [],
};

describe("proposition d'une modification (US-02.2)", () => {
  it("les pièces se saisissent une par ligne, sans doublon ni ligne vide", () => {
    expect(lignesPieces(" EIES \n\nEIES\nPlan  de restauration\n")).toEqual([
      "EIES",
      "Plan de restauration",
    ]);
    const base = {
      sigle: "PEX",
      categorie: "TITRES_CPDM",
      serviceRegistre: "CPDM",
      valeursProvisoires: false,
      dureeValiditeMois: "6",
      libelleFr: "Permis d'exploitation",
      libelleEn: "",
      delaiJours: "60",
      instruitPar: "DNM",
      signataire: "Ministre",
      avis: [],
      instances: [],
      actif: true,
      motif: "Motif suffisamment long",
      fraisDossierGnf: "5000000",
      droitsGnf: "",
      attestationGnf: "",
      dateEffet: "2026-11-23",
      piecesEn: "",
      instruitParEn: "",
    };
    expect(schemaFiche.safeParse({ ...base, pieces: "EIES" }).success).toBe(true);
    // Sigle du décret (V44) : majuscules, tiret facultatif.
    expect(schemaFiche.safeParse({ ...base, pieces: "EIES", sigle: "AEXP-A" }).success).toBe(true);
    expect(schemaFiche.safeParse({ ...base, pieces: "EIES", sigle: "pex" }).success).toBe(false);
    // Anglais (US-02.9) : une traduction par pièce, dans le même ordre, ou aucune.
    const deux = "EIES\nPlan";
    expect(schemaFiche.safeParse({ ...base, pieces: deux, piecesEn: "ESIA\nPlan" }).success).toBe(
      true,
    );
    expect(schemaFiche.safeParse({ ...base, pieces: deux, piecesEn: "ESIA" }).success).toBe(false);
    expect(lignesPiecesEn("ESIA\n\nPlan\n")).toEqual(["ESIA", "", "Plan"]);
    expect(schemaFiche.safeParse({ ...base, pieces: "EIES, statuts" }).success).toBe(false);
    expect(schemaFiche.safeParse({ ...base, pieces: "\n \n" }).success).toBe(false);
    expect(schemaFiche.safeParse({ ...base, pieces: "EIES", delaiJours: "0" }).success).toBe(false);
  });

  it("le formulaire est pré-rempli, exige un motif et envoie la proposition", async () => {
    const proposer = vi.fn().mockResolvedValue({ ok: true, valeur: { numero: 3 } });
    avecTraductions(
      <FormulaireFiche
        code="PEX"
        enVigueur={enVigueur}
        aujourdhui="2026-11-23"
        signataires={["Ministre", "Directeur national des Mines"]}
        profilsAvis={[
          { code: "DNM", libelle: "Agent DNM" },
          { code: "GEOLOGUE", libelle: "Géologue (DNG)" },
        ]}
        instances={[
          {
            code: "COMITE_TECHNIQUE",
            libelle: "Comité technique des titres",
            libelleEn: "Technical Committee on Mining Titles",
            conforme: true,
          },
          {
            code: "SERVICE_JURIDIQUE",
            libelle: "Service juridique",
            libelleEn: "Legal Department",
            conforme: false,
          },
        ]}
        signatairesAvecVisa={["Ministre"]}
        proposer={proposer}
      />,
    );
    expect(screen.getByLabelText(/Délai cible/)).toHaveValue(60);
    // US-02.13 : parapheur du Secrétaire général selon le signataire.
    expect(screen.getByText(/passent par le parapheur du Secrétaire général/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Soumettre au Ministre" }));
    expect(
      await screen.findByText("Expliquez la modification en 10 à 2 000 caractères."),
    ).toBeInTheDocument();
    expect(proposer).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText(/Délai cible/), { target: { value: "45" } });
    fireEvent.change(screen.getByLabelText(/Signataire/), {
      target: { value: "Directeur national des Mines" },
    });
    expect(screen.getByText("Changement de signataire")).toBeInTheDocument();
    expect(screen.getByText(/ne passent pas par le parapheur/)).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText("Géologue (DNG)"));
    fireEvent.click(screen.getByLabelText("Service juridique"));
    fireEvent.change(screen.getByLabelText(/Motif de la modification/), {
      target: { value: "Arrêté du 20/11/2026 : délai réduit" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Soumettre au Ministre" }));
    await waitFor(() =>
      expect(proposer).toHaveBeenCalledWith(
        "PEX",
        expect.objectContaining({
          delaiJours: 45,
          signataire: "Directeur national des Mines",
          avis: ["DNM", "GEOLOGUE"],
          instances: ["SERVICE_JURIDIQUE"],
          pieces: ["Étude de faisabilité", "EIES"],
          actif: true,
          libelleEn: null,
          fraisDossierGnf: 5_000_000,
          droitsGnf: 15_000_000,
          attestationGnf: null,
          dateEffet: "2026-11-23",
        }),
      ),
    );
    expect(push).toHaveBeenCalledWith("/catalogue/PEX?proposee=3");
  });
});

describe("tableau de bord du Ministre (US-02.4)", () => {
  it("annonce les propositions à valider et ouvre chaque liste", async () => {
    const { VueTableauDeBord } = await import("../vue-tableau-de-bord");
    avecTraductions(
      <VueTableauDeBord
        prenom="Awa"
        nom="Test"
        profilLibelle="Ministre"
        profil="autre"
        aValider={{ catalogue: 2, workflows: 1, delais: 0, remboursement: 1 }}
      />,
    );
    // Le total additionne les listes ; chaque lien ouvre la liste qui donne le même nombre.
    expect(screen.getByText("4 modifications à valider")).toBeInTheDocument();
    // Règle de remboursement (US-02.10) : même alerte que les autres propositions.
    expect(
      screen.getByRole("link", { name: "La règle de remboursement des frais" }),
    ).toHaveAttribute("href", "/parametres#titre-remboursement");
    expect(screen.getByRole("link", { name: "2 fiches du catalogue" })).toHaveAttribute(
      "href",
      "/catalogue?filtre=A_VALIDER",
    );
    expect(screen.getByRole("link", { name: "1 workflow" })).toHaveAttribute("href", "/workflows");
    expect(screen.queryByRole("link", { name: /règle des délais/ })).toBeNull();
  });
});

describe("tarifs versionnés (US-02.3)", () => {
  function formulaire(
    proposer = vi.fn().mockResolvedValue({ ok: true, valeur: { numero: 4 } }),
    langue: "fr" | "en" = "fr",
  ) {
    avecTraductions(
      <FormulaireFiche
        code="PEX"
        enVigueur={enVigueur}
        tarifsAVenir={[{ objet: "DROITS", montantGnf: 16_000_000, dateEffet: "2026-12-01" }]}
        aujourdhui="2026-11-23"
        signataires={["Ministre"]}
        profilsAvis={[{ code: "DNM", libelle: "Agent DNM" }]}
        proposer={proposer}
      />,
      langue,
    );
    return proposer;
  }

  it("en anglais, les montants se saisissent et s'envoient avec des virgules (« 16,000,000 »)", async () => {
    const proposer = formulaire(undefined, "en");
    expect(screen.getByLabelText(/^Duties/)).toHaveValue("16,000,000");
    fireEvent.change(screen.getByLabelText(/^Filing fee/), { target: { value: "6000000" } });
    expect(screen.getByLabelText(/^Filing fee/)).toHaveValue("6,000,000");
    fireEvent.change(screen.getByLabelText(/Reason for the change/), {
      target: { value: "Test order: fees revised" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Submit to the Minister/ }));
    await waitFor(() =>
      expect(proposer).toHaveBeenCalledWith(
        "PEX",
        expect.objectContaining({ fraisDossierGnf: 6_000_000, droitsGnf: 16_000_000 }),
      ),
    );
  });

  it("le barème de référence reprend un tarif approuvé à venir", () => {
    expect(
      baremeApprouve(enVigueur, [
        { objet: "DROITS", montantGnf: 16_000_000, dateEffet: "2026-12-01" },
      ]),
    ).toEqual({ fraisDossierGnf: 5_000_000, droitsGnf: 16_000_000, attestationGnf: null });
    formulaire();
    // Montant affiché avec des espaces (lot 6-bis, R4).
    expect(screen.getByLabelText(/^Droits/)).toHaveValue("16 000 000");
    expect(screen.queryByLabelText(/Paiement unique/)).toBeNull();
    // La date d'effet concerne toute la fiche : proposée aujourd'hui par défaut (US-02.15).
    expect(screen.getByLabelText(/Date d’effet/)).toHaveValue("23/11/2026");
  });

  it("une date d'effet vide dit de la saisir, au lieu de parler d'une date à venir", async () => {
    const proposer = formulaire();
    fireEvent.change(screen.getByLabelText(/Motif de la modification/), {
      target: { value: "Arrêté de test : frais revus" },
    });
    fireEvent.change(screen.getByLabelText(/Date d’effet/), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Soumettre au Ministre" }));
    expect(
      await screen.findByText("Saisissez une date d’effet, au format JJ/MM/AAAA."),
    ).toBeInTheDocument();
    expect(proposer).not.toHaveBeenCalled();
  });

  it("la date d'effet est refusée si elle est passée, et envoyée avec la proposition", async () => {
    const proposer = formulaire();
    fireEvent.change(screen.getByLabelText(/^Frais de dossier/), { target: { value: "6000000" } });
    fireEvent.change(screen.getByLabelText(/Motif de la modification/), {
      target: { value: "Arrêté de test : frais revus" },
    });
    fireEvent.change(screen.getByLabelText(/Date d’effet/), { target: { value: "01/11/2026" } });
    fireEvent.click(screen.getByRole("button", { name: "Soumettre au Ministre" }));
    expect(
      await screen.findByText("Choisissez aujourd’hui ou une date à venir."),
    ).toBeInTheDocument();
    expect(proposer).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText(/Date d’effet/), { target: { value: "15/12/2026" } });
    fireEvent.click(screen.getByRole("button", { name: "Soumettre au Ministre" }));
    await waitFor(() =>
      expect(proposer).toHaveBeenCalledWith(
        "PEX",
        expect.objectContaining({
          fraisDossierGnf: 6_000_000,
          droitsGnf: 16_000_000,
          dateEffet: "2026-12-15",
        }),
      ),
    );
  });
});
