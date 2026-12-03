import type { EtapeSuiviDto, EtatTitrePresidentielDto } from "@emine/api-client";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import en from "../../../messages/en.json";
import fr from "../../../messages/fr.json";
import { FriseSuivi } from "../demande/frise-suivi";
import { presentationStatut } from "../demande/statut";
import { SignerDelivrer } from "../delivrance/signer-delivrer";
import { groupesDepuis, lireActionFaite } from "../travail/file-travail";
import {
  ActesPresidentiels,
  EnregistrerActe,
  RejeterTitrePresidentiel,
} from "./titre-presidentiel";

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

beforeEach(() => {
  push.mockReset();
  refresh.mockReset();
});
afterEach(() => vi.unstubAllGlobals());

const vide: EtatTitrePresidentielDto = {
  decretRequis: true,
  aRegulariser: false,
  signataire: "Président de la République",
  pretPourConseil: true,
  avisConformeDefavorable: false,
  conseilAdopte: null,
  conseilDate: null,
  conseilMotif: null,
  conseilCopieNom: null,
  conseilEnregistrePar: null,
  conseilEnregistreLe: null,
  decretNumero: null,
  decretDate: null,
  decretCopieNom: null,
  decretEnregistrePar: null,
  decretEnregistreLe: null,
  abrogationNumero: null,
  abrogationDate: null,
  abrogationMotif: null,
  abrogationCopieNom: null,
  abrogationEnregistrePar: null,
  abrogationEnregistreLe: null,
  peutConseil: true,
  peutDecret: false,
  peutRejeter: false,
  peutAbroger: false,
};

const decrete: EtatTitrePresidentielDto = {
  ...vide,
  conseilAdopte: true,
  conseilDate: "2026-11-26",
  conseilMotif: "Projet adopté sans réserve lors de la séance ordinaire.",
  conseilCopieNom: "releve.pdf",
  conseilEnregistrePar: "Mariama Camara",
  conseilEnregistreLe: "2026-11-27T09:00:00Z",
  decretNumero: "D/2026/001/PRG/SGG",
  decretDate: "2026-11-30",
  decretCopieNom: "decret.pdf",
  decretEnregistrePar: "Mariama Camara",
  decretEnregistreLe: "2026-12-01T09:00:00Z",
  peutConseil: false,
  peutAbroger: true,
};

describe("titre attribué par décret présidentiel (US-02.12)", () => {
  it("liste les actes enregistrés : délibération, décret, auteur et copie", () => {
    avecIntl(<ActesPresidentiels demandeId={7} etat={decrete} />);
    expect(screen.getByText(/Délibération du 26\/11\/2026 · projet adopté/)).toBeInTheDocument();
    expect(screen.getByText(/Décret n° D\/2026\/001\/PRG\/SGG du 30\/11\/2026/)).toBeVisible();
    expect(screen.getAllByText("Enregistré par Mariama Camara le 01/12/2026")).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Voir la copie du relevé" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Voir la copie du décret" })).toBeVisible();
    expect(screen.getByText(/enregistre chaque acte avec sa copie/)).toBeInTheDocument();
  });

  it("notice délivrée : la copie du décret ne se propose qu'une fois, avec la notice", () => {
    avecIntl(<ActesPresidentiels demandeId={7} etat={decrete} copieDecretAvecLaNotice />);
    expect(screen.getByRole("button", { name: "Voir la copie du relevé" })).toBeVisible();
    expect(
      screen.queryByRole("button", { name: "Voir la copie du décret" }),
    ).not.toBeInTheDocument();
  });

  it("la délibération exige le sens, la date et la copie avant tout envoi", async () => {
    const envoi = vi.fn();
    vi.stubGlobal("fetch", envoi);
    avecIntl(<EnregistrerActe demandeId={7} numero="DEM-2026-000007" nature="conseil-ministres" />);
    fireEvent.click(screen.getByRole("button", { name: /Enregistrer la délibération/ }));
    expect(await screen.findByText(/Indiquez si le projet de décret a été adopté/)).toBeVisible();
    expect(screen.getByText(/Indiquez la date/)).toBeInTheDocument();
    expect(screen.getByText(/Joignez la copie/)).toBeInTheDocument();
    expect(envoi).not.toHaveBeenCalled();
  });

  it("le décret est confirmé, envoyé avec sa copie, puis la file des décrets s'ouvre", async () => {
    const envoi = vi
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify({ demandeId: 7, statut: "decision" }), { status: 200 }),
      );
    vi.stubGlobal("fetch", envoi);
    avecIntl(
      <EnregistrerActe
        demandeId={7}
        numero="DEM-2026-000007"
        nature="decret"
        dateMin="2026-11-26"
      />,
    );
    fireEvent.change(screen.getByLabelText(/Numéro du décret/), {
      target: { value: "D/2026/001/PRG/SGG" },
    });
    // Avant la délibération : refusé dans le navigateur.
    fireEvent.change(screen.getByLabelText(/Date du décret/), { target: { value: "2026-11-20" } });
    const copie = new File(["%PDF"], "decret.pdf", { type: "application/pdf" });
    fireEvent.change(screen.getByLabelText(/Copie du décret signé/), {
      target: { files: [copie] },
    });
    fireEvent.click(screen.getByRole("button", { name: /Enregistrer le décret/ }));
    expect(await screen.findByText("La date ne peut pas être avant le 26/11/2026.")).toBeVisible();
    fireEvent.change(screen.getByLabelText(/Date du décret/), { target: { value: "2026-11-30" } });
    fireEvent.click(screen.getByRole("button", { name: /Enregistrer le décret/ }));
    expect(
      await screen.findByText(/Le décret n° D\/2026\/001\/PRG\/SGG vaut décision/),
    ).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Confirmer" }));
    await waitFor(() => expect(push).toHaveBeenCalled());
    const [adresse, options] = envoi.mock.calls[0] as [string, RequestInit];
    expect(adresse).toBe("/api/demandes/7/titre-presidentiel/decret");
    const corps = options.body as FormData;
    expect(corps.get("numero")).toBe("D/2026/001/PRG/SGG");
    expect(corps.get("dateActe")).toBe("2026-11-30");
    expect(push).toHaveBeenCalledWith(
      "/a-traiter?groupe=decret&traitee=DEM-2026-000007&resultat=decret",
    );
  });

  it("le rejet motivé est lu par le demandeur et confirmé ; l'erreur de l'API s'affiche", async () => {
    const envoi = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ code: "DEM-019", message: "Étape non ouverte." }), {
        status: 409,
      }),
    );
    vi.stubGlobal("fetch", envoi);
    avecIntl(<RejeterTitrePresidentiel demandeId={7} numero="DEM-2026-000007" groupe="decret" />);
    fireEvent.click(screen.getByRole("button", { name: /Enregistrer le rejet motivé/ }));
    expect(await screen.findByText(/10 caractères au moins/)).toBeVisible();
    fireEvent.change(screen.getByLabelText(/Motif du rejet/), {
      target: { value: "Projet de décret non adopté par le Conseil des ministres." },
    });
    fireEvent.click(screen.getByRole("button", { name: /Enregistrer le rejet motivé/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Confirmer" }));
    expect(await screen.findByText("Étape non ouverte.")).toBeVisible();
    expect(push).not.toHaveBeenCalled();
  });

  it("la notice est délivrée au nom du cachet de la plateforme, jamais du Président", () => {
    avecIntl(
      <SignerDelivrer
        demandeId={7}
        numero="DEM-2026-000007"
        document="Permis d’exploitation industrielle"
        signataire="Président de la République"
        signerEtDelivrer={vi.fn()}
        notice
      />,
    );
    expect(screen.getByText(/cachet électronique de la plateforme/)).toBeVisible();
    expect(screen.getByRole("button", { name: "Délivrer la notice…" })).toBeVisible();
    expect(screen.queryByText(/Vous signez en tant que signataire/)).not.toBeInTheDocument();
  });

  it("frise, statut et files : Conseil des ministres, décret présidentiel et notice", () => {
    const etapes: EtapeSuiviDto[] = (
      ["depot", "visa", "conseil-ministres", "decision", "signe"] as const
    ).map((cle) => ({
      cle,
      etat:
        cle === "conseil-ministres"
          ? "en-cours"
          : cle === "depot" || cle === "visa"
            ? "faite"
            : "a-venir",
      date: null,
      actionDemandeur: false,
      enVerification: false,
    }));
    avecIntl(<FriseSuivi etapes={etapes} interne={false} />, "en");
    expect(screen.getByText("Council of Ministers")).toBeVisible();
    expect(screen.getByText("Presidential decree")).toBeVisible();
    expect(screen.getByText("Registration notice")).toBeVisible();

    const d = (etapeCircuit: string, moi: boolean) => ({
      statut: "avis_rendu",
      fraisPayes: true,
      aTraiterParMoi: moi,
      etapeCircuit,
    });
    expect(presentationStatut(d("conseil-ministres", true), true).cle).toBe(
      "deliberationAEnregistrer",
    );
    expect(presentationStatut(d("conseil-ministres", false), true).cle).toBe("auConseilMinistres");
    expect(presentationStatut(d("decret", false), true).cle).toBe("decretAttendu");

    const groupes = groupesDepuis(
      {
        total: 3,
        groupes: [
          { cle: "conseil-ministres", nombre: 1 },
          { cle: "decret", nombre: 1 },
          { cle: "notice", nombre: 1 },
        ],
      },
      { interne: true, permissions: ["INSTRUIRE"], profil: { code: "GUICHET" } },
    );
    expect(groupes.map((g) => g.cle)).toEqual([
      "tout",
      "conseil-ministres",
      "decret",
      "notice",
      "frais-attendus",
    ]);
    expect(lireActionFaite({ numero: "DEM-2026-000007", resultat: "decret" })?.resultat).toBe(
      "decret",
    );
  });
});
