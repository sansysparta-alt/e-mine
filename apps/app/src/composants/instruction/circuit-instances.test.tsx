import type { EtatCircuitDto, LigneInstanceDto } from "@emine/api-client";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import fr from "../../../messages/fr.json";
import { presentationStatut } from "../demande/statut";
import { groupesDepuis } from "../travail/file-travail";
import {
  controlerCopie,
  EnregistrerAvisInstance,
  ListeAvisInstances,
  ParapheurSecretaireGeneral,
  PresenterAuSecretaireGeneral,
} from "./circuit-instances";
import { PriseDecision } from "./prise-decision";

const push = vi.fn();
const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, refresh }) }));

function avecIntl(enfant: ReactNode) {
  return render(
    <NextIntlClientProvider locale="fr" messages={fr} timeZone="Africa/Conakry">
      {enfant}
    </NextIntlClientProvider>,
  );
}

beforeEach(() => {
  push.mockReset();
  refresh.mockReset();
});

const comite: LigneInstanceDto = {
  code: "COMITE_TECHNIQUE",
  libelleFr: "Comité technique des titres",
  libelleEn: "Technical Committee on Mining Titles",
  conforme: true,
  enregistre: true,
  favorable: false,
  dateAvis: "2026-11-28",
  motif: "Programme de travaux insuffisant.",
  copieNom: "avis-comite.pdf",
  enregistrePar: "Mariama Camara",
  enregistreLe: "2026-11-30T09:00:00Z",
};
const juridique: LigneInstanceDto = {
  code: "SERVICE_JURIDIQUE",
  libelleFr: "Service juridique",
  libelleEn: "Legal Department",
  conforme: false,
  enregistre: false,
  favorable: null,
  dateAvis: null,
  motif: null,
  copieNom: null,
  enregistrePar: null,
  enregistreLe: null,
};

describe("avis des instances consultées et parapheur du SG (US-02.13)", () => {
  it("liste chaque instance requise : sens, date, agent, motif et copie ; attente explicite", () => {
    const circuit: EtatCircuitDto = {
      instances: [comite, juridique],
      serviceInstructeur: "CPDM",
      peutEnregistrer: true,
      parapheur: "renvoye",
      visas: [
        {
          action: "renvoyee",
          motif: "Copie de l’avis juridique illisible.",
          auteur: "Aïssatou Diallo",
          auteurProfil: "Secrétaire général",
          le: "2026-12-01T10:00:00Z",
        },
      ],
      peutViser: false,
      peutPresenter: false,
      avisConformeDefavorable: true,
    };
    avecIntl(<ListeAvisInstances demandeId={7} circuit={circuit} langue="fr" />);
    expect(screen.getByText(/guichet unique \(CPDM\)/)).toBeInTheDocument();
    expect(screen.getByText(/avis conforme/)).toBeInTheDocument();
    expect(screen.getByText(/défavorable/)).toBeInTheDocument();
    expect(
      screen.getByText("Avis du 28/11/2026, enregistré par Mariama Camara le 30/11/2026"),
    ).toBeInTheDocument();
    expect(screen.getByText(/avis attendu/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Voir la copie de l’avis" })).toBeInTheDocument();
    expect(screen.getByText(/Renvoyé au service instructeur par Aïssatou Diallo/)).toBeVisible();
    expect(screen.getByText("Copie de l’avis juridique illisible.")).toBeInTheDocument();
  });

  it("l'avis exige instance, sens, date, motif et copie ; la copie est contrôlée avant l'envoi", async () => {
    const envoi = vi.fn().mockResolvedValue(new Response(null, { status: 201 }));
    vi.stubGlobal("fetch", envoi);
    avecIntl(<EnregistrerAvisInstance demandeId={7} attendues={[juridique]} langue="fr" />);
    fireEvent.click(screen.getByRole("button", { name: /Enregistrer l’avis/ }));
    expect(await screen.findByText(/Choisissez le sens de l’avis/)).toBeInTheDocument();
    expect(screen.getByText(/Indiquez la date de l’avis/)).toBeInTheDocument();
    expect(screen.getByText(/Joignez la copie de l’avis signé/)).toBeInTheDocument();
    expect(envoi).not.toHaveBeenCalled();
    expect(controlerCopie({ name: "avis.exe", size: 10, type: "" })).toBe("format");
    expect(controlerCopie({ name: "avis.pdf", size: 11 * 1024 * 1024, type: "" })).toBe("taille");
    expect(controlerCopie({ name: "avis.pdf", size: 10, type: "application/pdf" })).toBeNull();
    vi.unstubAllGlobals();
  });

  it("le Secrétaire général transmet, ou renvoie avec un motif lu par le service instructeur", async () => {
    const transmettre = vi.fn().mockResolvedValue({ ok: true, valeur: null });
    const renvoyer = vi.fn().mockResolvedValue({ ok: true, valeur: null });
    avecIntl(
      <ParapheurSecretaireGeneral
        demandeId={7}
        numero="DEM-2026-000007"
        signataire="Ministre"
        transmettre={transmettre}
        renvoyer={renvoyer}
      />,
    );
    expect(screen.getByText(/le signataire \(Ministre\) pourra décider/)).toBeInTheDocument();
    // Rien n'est choisi : le bouton ne présume pas de l'action (L-21).
    expect(screen.getByRole("button", { name: "Choisissez une action" })).toBeDisabled();
    fireEvent.click(
      screen.getByLabelText(/Renvoyer au service instructeur/, { selector: "input" }),
    );
    expect(screen.getByText("* champ obligatoire")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Renvoyer au service instructeur" }));
    expect(renvoyer).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText(/Motif du renvoi/), {
      target: { value: "Copie de l’avis juridique illisible." },
    });
    expect(screen.getByText(/le service instructeur lira ce motif/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Renvoyer au service instructeur" }));
    fireEvent.click(await screen.findByRole("button", { name: "Confirmer" }));
    await waitFor(() =>
      expect(renvoyer).toHaveBeenCalledWith(7, "Copie de l’avis juridique illisible."),
    );
    expect(transmettre).not.toHaveBeenCalled();
    await waitFor(() => expect(push).toHaveBeenCalledWith(expect.stringContaining("renvoyee")));
  });

  it("le service instructeur présente de nouveau le dossier renvoyé, motif sous les yeux", async () => {
    const presenter = vi.fn().mockResolvedValue({ ok: true, valeur: null });
    avecIntl(
      <PresenterAuSecretaireGeneral
        demandeId={7}
        numero="DEM-2026-000007"
        motifRenvoi="Copie illisible."
        presenter={presenter}
      />,
    );
    expect(screen.getByText("Copie illisible.")).toBeInTheDocument();
    // Seul, le bloc donne la consigne.
    expect(screen.getByText(/vous a renvoyé ce dossier/)).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: "Présenter de nouveau au Secrétaire général" }),
    );
    await waitFor(() => expect(presenter).toHaveBeenCalledWith(7));
  });

  it("dans la carte « Action attendue », qui dit déjà la consigne, le bloc ne la répète pas", () => {
    avecIntl(
      <PresenterAuSecretaireGeneral
        demandeId={7}
        numero="DEM-2026-000007"
        motifRenvoi="Copie illisible."
        presenter={vi.fn()}
        avecExplication={false}
      />,
    );
    expect(screen.queryByText(/vous a renvoyé ce dossier/)).not.toBeInTheDocument();
    expect(screen.getByText("Copie illisible.")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Présenter de nouveau au Secrétaire général" }),
    ).toBeInTheDocument();
  });

  it("un avis conforme défavorable ne laisse au signataire que le rejet motivé", () => {
    avecIntl(
      <PriseDecision
        demandeId={7}
        numero="DEM-2026-000007"
        signataire="Ministre"
        droitsGnf={null}
        decider={vi.fn()}
        favorablePossible={false}
      />,
    );
    expect(screen.getByText("Avis conforme défavorable")).toBeInTheDocument();
    expect(screen.queryByText("Décision favorable")).not.toBeInTheDocument();
    expect(screen.getByLabelText(/Rejet/, { selector: "input" })).toBeChecked();
  });

  it("le statut dit à chacun l'étape du circuit : avis à enregistrer, à viser, à présenter", () => {
    const d = (etapeCircuit: string | null, aTraiterParMoi: boolean) => ({
      statut: "avis_rendu",
      fraisPayes: true,
      aTraiterParMoi,
      etapeCircuit,
    });
    expect(presentationStatut(d("avis-instances", true), true).cle).toBe(
      "avisInstancesAEnregistrer",
    );
    expect(presentationStatut(d("avis-instances", false), true).cle).toBe("avisInstancesAttendus");
    expect(presentationStatut(d("visa", true), true)).toMatchObject({
      cle: "aViser",
      ton: "avertissement",
    });
    expect(presentationStatut(d("visa", false), true).cle).toBe("auParapheur");
    expect(presentationStatut(d("renvoi", true), true).cle).toBe("aPresenter");
    expect(presentationStatut(d(null, true), true).cle).toBe("aSigner");
    // L'usager voit son dossier en instruction, sans le détail interne.
    expect(presentationStatut(d("visa", false), false).cle).toBe("instruction");
  });

  it("la file « À traiter » du Secrétaire général et du service instructeur", () => {
    const groupes = groupesDepuis(
      {
        total: 3,
        groupes: [
          { cle: "avis-instances", nombre: 2 },
          { cle: "au-parapheur", nombre: 1 },
        ],
      },
      {
        interne: true,
        permissions: ["CONSULTER", "VISER"],
        profil: { code: "SECRETAIRE_GENERAL" },
      },
    );
    expect(groupes.map((g) => g.cle)).toEqual(["tout", "avis-instances", "au-parapheur"]);
  });
});
