import type {
  DocumentDelivreDto,
  EtatCircuitDto,
  EtatDecisionDto,
  SignalementDto,
} from "@emine/api-client";
import { fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import en from "../../../messages/en.json";
import fr from "../../../messages/fr.json";
import { attendrePdf } from "@/test/pdf";
import { copieDecretAffichee, DocumentDelivre } from "../delivrance/document-delivre";
import { ListeSignalements } from "../delivrance/signalements";
import { presentationStatut } from "../demande/statut";
import { type Groupe, repartirFiltres } from "../travail/file-travail";
import { ListeAvisInstances, ParapheurSecretaireGeneral } from "./circuit-instances";
import { DecisionRendue } from "./decision-rendue";
import { EnregistrerActe } from "./titre-presidentiel";

const push = vi.fn();
const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, refresh }) }));

function avecIntl(enfant: ReactNode, langue: "fr" | "en" = "fr") {
  return render(
    <NextIntlClientProvider
      locale={langue}
      messages={langue === "fr" ? fr : en}
      timeZone="Africa/Conakry"
    >
      {enfant}
    </NextIntlClientProvider>,
  );
}

/**
 * Titre attribué par décret présidentiel (US-02.12, docs/09) : le décret fait la décision, la
 * notice est scellée par la plateforme. Aucun écran ne parle d'un document « à signer », « signé
 * par » ou transmis « au signataire ».
 */
const LIBELLES_DE_SIGNATURE = [
  /au signataire/i,
  /à signer/i,
  /attente de signature/i,
  /sign[ée] par/i,
  /favorable ·/i,
  /to the signatory/i,
  /to sign/i,
  /awaiting signature/i,
  /signed by/i,
];

function sansSignature(conteneur: HTMLElement) {
  const texte = conteneur.textContent ?? "";
  for (const motif of LIBELLES_DE_SIGNATURE) expect(texte).not.toMatch(motif);
}

const circuit: EtatCircuitDto = {
  instances: [],
  serviceInstructeur: "CPDM",
  peutEnregistrer: false,
  parapheur: "transmis",
  visas: [
    {
      action: "transmise",
      motif: null,
      auteur: "Fatoumata Bah",
      auteurProfil: "Secrétaire général",
      le: "2026-11-25T09:00:00Z",
    },
  ],
  peutViser: false,
  peutPresenter: false,
  avisConformeDefavorable: false,
};

const decision: EtatDecisionDto = {
  aDecider: false,
  signataire: "Président de la République",
  signataireProfil: "MINISTRE",
  peutDecider: false,
  droitsGnf: 5_000_000,
  decisionFavorable: true,
  decisionMotif: "Décret n° D/2026/001/PRG/SGG du 30/11/2026 (Président de la République).",
  decisionRenduLe: "2026-12-01T09:00:00Z",
  decisionAuteur: "Mariama Camara",
  decisionAuteurProfil: "Guichet unique",
  favorablePossible: true,
  parDecret: true,
};

const notice: DocumentDelivreDto = {
  numero: "PEI-2026-0001",
  codeType: "PEI",
  valide: true,
  motifInvalidation: null,
  revoqueAutorite: null,
  revoqueAutoriteEn: null,
  revoqueLe: null,
  delivreLe: "2026-12-02T09:30:00Z",
  empreinteSha256: "ab".repeat(32),
  urlVerification: "http://localhost:3000/verifier/0123456789abcdef0123456789abcdef",
  signataire: "Cachet électronique de la plateforme e-mine",
  scelleParLaPlateforme: true,
  copieDecretNom: "decret.pdf",
};

const signalement: SignalementDto = {
  id: 9,
  demandeId: 41,
  numeroDemande: "DEM-2026-000041",
  numeroDocument: "PEI-2026-0001",
  statut: "ouvert",
  motif: "Notice présentée sur un site qui n'est plus exploité.",
  auteur: "Alpha Condé",
  signaleLe: "2026-12-02T10:00:00Z",
  decidePar: null,
  decideLe: null,
  motifDecision: null,
  aTraiterParMoi: true,
  annulable: false,
};

describe("titre attribué par décret : aucun vocabulaire de signature (US-02.12)", () => {
  it.each(["fr", "en"] as const)(
    "parapheur, décision, notice et signalement d'un titre par décret (%s)",
    (langue) => {
      const { container } = avecIntl(
        <>
          <ListeAvisInstances demandeId={41} circuit={circuit} langue={langue} parDecret />
          <ParapheurSecretaireGeneral
            demandeId={41}
            numero="DEM-2026-000041"
            signataire={
              langue === "fr" ? "Président de la République" : "President of the Republic"
            }
            transmettre={vi.fn()}
            renvoyer={vi.fn()}
            parDecret
          />
          <DecisionRendue etat={decision} />
          <DocumentDelivre demandeId={41} document={notice} />
          <ListeSignalements signalements={[signalement]} decider={vi.fn()} />
        </>,
        langue,
      );
      sansSignature(container);
      for (const statut of ["recevable", "avis_rendu", "droits_payes"]) {
        for (const moi of [true, false]) {
          for (const etapeCircuit of ["conseil-ministres", "decret", null]) {
            const d = {
              statut,
              fraisPayes: true,
              aTraiterParMoi: moi,
              etapeCircuit,
              parDecret: true,
            };
            const cle = presentationStatut(d, true).cle;
            if (etapeCircuit === null && statut !== "droits_payes") continue;
            const messages = (langue === "fr" ? fr : en).statutsAffiches.agent as Record<
              string,
              string
            >;
            for (const motif of LIBELLES_DE_SIGNATURE) expect(messages[cle]).not.toMatch(motif);
          }
        }
      }
    },
  );

  it("parapheur : transmis pour le Conseil des ministres, le Président ne décide pas ici", async () => {
    avecIntl(
      <>
        <ListeAvisInstances demandeId={41} circuit={circuit} langue="fr" parDecret />
        <ParapheurSecretaireGeneral
          demandeId={41}
          numero="DEM-2026-000041"
          signataire="Président de la République"
          transmettre={vi.fn()}
          renvoyer={vi.fn()}
          parDecret
        />
      </>,
    );
    expect(
      screen.getByText("Transmis pour le Conseil des ministres par Fatoumata Bah le 25/11/2026"),
    ).toBeVisible();
    fireEvent.click(
      screen.getByRole("radio", { name: /Transmettre pour le Conseil des ministres/ }),
    );
    expect(screen.getByText(/enregistrera la délibération du Conseil des ministres/)).toBeVisible();
    fireEvent.click(
      screen.getByRole("button", { name: "Transmettre pour le Conseil des ministres" }),
    );
    const dialogue = await screen.findByRole("dialog");
    expect(dialogue).toHaveTextContent(
      /Transmettre la demande DEM-2026-000041 pour le Conseil des ministres/,
    );
    expect(dialogue).toHaveTextContent(/suit le circuit du Conseil des ministres, hors plateforme/);
  });

  it("décision : « Décret enregistré par », jamais « Favorable · Par »", () => {
    avecIntl(<DecisionRendue etat={decision} />);
    expect(screen.getByText("Décret enregistré")).toBeVisible();
    expect(screen.getByText("Décret enregistré par")).toBeVisible();
    expect(screen.queryByText("Favorable")).not.toBeInTheDocument();
  });

  it("notice : « Scellé par » le cachet (traduit), copie du décret consultable à côté", async () => {
    const { unmount } = avecIntl(<DocumentDelivre demandeId={41} document={notice} />, "en");
    expect(screen.getByText("Sealed by")).toBeVisible();
    expect(screen.getByText("Electronic seal of the e-mine platform")).toBeVisible();
    unmount();
    avecIntl(<DocumentDelivre demandeId={41} document={notice} />);
    expect(screen.getByText("Scellé par")).toBeVisible();
    expect(screen.getByText("Copie du décret")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Voir la copie du décret" }));
    await attendrePdf("/api/demandes/41/document/copie-decret?inline=1");
  });

  it("notice abrogée : « Abrogée par » le décret d'abrogation", () => {
    avecIntl(
      <DocumentDelivre
        demandeId={41}
        document={{
          ...notice,
          valide: false,
          revoqueLe: "2026-12-03T09:00:00Z",
          revoqueAutorite: "Président de la République (décret n° D/2026/009 du 03/12/2026)",
          motifInvalidation: "Manquement aux obligations du titulaire.",
        }}
      />,
    );
    expect(screen.getByText("Cette notice a été abrogée")).toBeVisible();
    expect(screen.getByText("Abrogée par")).toBeVisible();
    expect(screen.queryByText("Révoqué par")).not.toBeInTheDocument();
  });

  it("signalement d'une notice : pas de révocation, renvoi au décret d'abrogation", () => {
    avecIntl(<ListeSignalements signalements={[signalement]} decider={vi.fn()} />);
    expect(screen.queryByRole("button", { name: /Révoquer/ })).not.toBeInTheDocument();
    expect(screen.getByText(/Enregistrer le décret d’abrogation/)).toBeVisible();
    expect(screen.getByRole("button", { name: /Classer/ })).toBeVisible();
  });

  it("badges : délibération, décret, notice, et avis des instances à enregistrer", () => {
    const d = (statut: string, etapeCircuit: string | null, moi = true) => ({
      statut,
      fraisPayes: true,
      aTraiterParMoi: moi,
      etapeCircuit,
      parDecret: true,
    });
    expect(presentationStatut(d("avis_rendu", "conseil-ministres"), true).cle).toBe(
      "deliberationAEnregistrer",
    );
    expect(presentationStatut(d("avis_rendu", "decret"), true).cle).toBe("decretAEnregistrer");
    // Titre décidé avant le circuit du décret (V56) : le guichet enregistre le décret.
    expect(presentationStatut(d("droits_payes", "decret"), true).cle).toBe("decretAEnregistrer");
    expect(presentationStatut(d("droits_payes", null), true).cle).toBe("noticeADelivrer");
    expect(presentationStatut(d("droits_payes", null, false), true).cle).toBe("attenteNotice");
    expect(presentationStatut(d("droits_payes", null), false).cle).toBe("noticeEnPreparation");
    expect(presentationStatut(d("avis_rendu", "conseil-ministres"), false).cle).toBe(
      "auConseilMinistres",
    );
    expect(
      presentationStatut(
        {
          statut: "en_instruction",
          fraisPayes: true,
          aTraiterParMoi: true,
          avisARendreParMoi: false,
        },
        true,
      ).cle,
    ).toBe("avisInstancesAEnregistrer");
    expect(fr.statutsAffiches.agent.avisInstancesAEnregistrer).toBe("Avis à enregistrer");
  });

  it("la délibération est confirmée avec son aperçu : sens, date, résumé, fichier, suite", async () => {
    const envoi = vi.fn().mockResolvedValue(new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", envoi);
    avecIntl(<EnregistrerActe demandeId={7} numero="DEM-2026-000007" nature="conseil-ministres" />);
    expect(screen.getByText(/rejet motivé de la demande/)).toBeVisible();
    fireEvent.click(screen.getByRole("radio", { name: /Projet de décret non adopté/ }));
    fireEvent.change(screen.getByLabelText(/Date du Conseil des ministres/), {
      target: { value: "2026-11-26" },
    });
    fireEvent.change(screen.getByLabelText(/Résumé de la délibération/), {
      target: { value: "Projet ajourné faute d'étude d'impact complète." },
    });
    fireEvent.change(screen.getByLabelText(/Copie du relevé de décisions/), {
      target: { files: [new File(["%PDF"], "releve.pdf", { type: "application/pdf" })] },
    });
    fireEvent.click(screen.getByRole("button", { name: /Enregistrer la délibération/ }));
    expect(envoi).not.toHaveBeenCalled();
    const dialogue = await screen.findByRole("dialog");
    expect(dialogue).toHaveTextContent("Projet de décret non adopté");
    expect(dialogue).toHaveTextContent("26/11/2026");
    expect(dialogue).toHaveTextContent("Projet ajourné faute d'étude d'impact complète.");
    expect(dialogue).toHaveTextContent("releve.pdf");
    expect(dialogue).toHaveTextContent(/définitif/);
    fireEvent.click(screen.getByRole("button", { name: "Confirmer" }));
    await vi.waitFor(() => expect(envoi).toHaveBeenCalled());
    vi.unstubAllGlobals();
  });
});

describe("aide du dépôt de la copie, par nature d'acte (US-02.12)", () => {
  it.each([
    ["conseil-ministres", /copie du relevé reste interne au Ministère/],
    ["decret", /remise au titulaire avec la notice d’enregistrement/],
    ["abrogation", /copie du décret d’abrogation reste interne au Ministère/],
  ] as const)("%s", (nature, aide) => {
    avecIntl(<EnregistrerActe demandeId={7} numero="DEM-2026-000007" nature={nature} />);
    expect(screen.getByText(aide)).toBeVisible();
    if (nature === "decret") expect(screen.queryByText(/reste interne/)).not.toBeInTheDocument();
  });
});

describe("notice délivrée : copie du décret (US-02.12)", () => {
  it("le type de la copie suit son extension (PDF, JPG ou PNG)", () => {
    expect(copieDecretAffichee(41, "decret.pdf").typeMime).toBe("application/pdf");
    expect(copieDecretAffichee(41, "decret.jpg").typeMime).toBe("image/*");
  });
});

describe("file « À traiter » à 4 ou 5 filtres (skill ecran)", () => {
  const groupe = (cle: Groupe["cle"], actionnable = true): Groupe => ({
    cle,
    params: { groupe: cle },
    actionnable,
  });
  const guichet = [
    groupe("tout"),
    groupe("a-examiner"),
    groupe("avis-instances"),
    groupe("sans-reponse"),
    groupe("conseil-ministres"),
    groupe("decret"),
    groupe("notice"),
    groupe("frais-attendus", false),
  ];

  it("au-delà de cinq, les files vides et l'information passent dans « Plus de filtres »", () => {
    const r = repartirFiltres(guichet, "tout", {
      tout: 4,
      "a-examiner": 3,
      decret: 1,
      "frais-attendus": 2,
    });
    expect(r.visibles.map((g) => g.cle)).toEqual([
      "tout",
      "a-examiner",
      "avis-instances",
      "sans-reponse",
      "decret",
    ]);
    expect(r.visibles).toHaveLength(5);
    expect(r.plus.map((g) => g.cle)).toEqual(["conseil-ministres", "notice", "frais-attendus"]);
    expect(r.information).toEqual([]);
  });

  it("la file affichée reste visible ; en deçà de six files, rien ne change", () => {
    const r = repartirFiltres(guichet, "notice", { tout: 0 });
    expect(r.visibles.map((g) => g.cle)).toContain("notice");
    const peu = repartirFiltres(guichet.slice(0, 4), "tout", {});
    expect(peu.visibles).toHaveLength(4);
    expect(peu.plus).toEqual([]);
  });
});
