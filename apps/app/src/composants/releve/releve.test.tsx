import type { LigneReleveDto } from "@emine/api-client";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import fr from "../../../messages/fr.json";
import { controlerReleve, ImportReleve } from "./import-releve";
import { TableauLignesReleve, TableauReleves, tonLigneReleve } from "./tableaux-releve";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, refresh: vi.fn() }) }));

function afficher(enfant: ReactNode) {
  return render(
    <NextIntlClientProvider locale="fr" messages={fr} timeZone="Africa/Conakry">
      {enfant}
    </NextIntlClientProvider>,
  );
}

function ligne(partiel: Partial<LigneReleveDto>): LigneReleveDto {
  return {
    id: 1,
    numero: 2,
    dateOperation: "2026-11-26",
    libelle: "VIR HORIZON PAY-2026-000123",
    montantGnf: 5_000_000,
    sens: "C",
    statut: "rapprochee",
    nature: "conforme",
    referenceLue: "PAY-2026-000123",
    ecartGnf: 0,
    referencePaiement: "PAY-2026-000123",
    demandeId: 42,
    numeroDemande: "DEM-2026-000042",
    decision: null,
    motif: null,
    ...partiel,
  };
}

describe("import d'un relevé bancaire (US-04.8)", () => {
  beforeEach(() => {
    push.mockReset();
    vi.restoreAllMocks();
  });

  it("n'accepte qu'un CSV de 2 Mo au plus", () => {
    expect(controlerReleve({ name: "releve.csv", size: 100 })).toBeNull();
    expect(controlerReleve({ name: "releve.xlsx", size: 100 })).toBe("format");
    expect(controlerReleve({ name: "releve.csv", size: 2 * 1024 * 1024 + 1 })).toBe("taille");
  });

  it("exige le fichier, puis importe et ouvre le relevé", async () => {
    const appel = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response(JSON.stringify({ id: 7 }), { status: 201 }));
    afficher(<ImportReleve exempleDisponible={false} />);
    fireEvent.click(screen.getByRole("button", { name: "Importer et rapprocher" }));
    expect(screen.getByText("Choisissez le fichier du relevé.")).toBeVisible();
    expect(appel).not.toHaveBeenCalled();
    const csv = new File(["date_operation;libelle;montant_gnf;sens\n"], "releve.csv", {
      type: "text/csv",
    });
    fireEvent.change(screen.getByLabelText("Relevé bancaire (CSV)"), { target: { files: [csv] } });
    fireEvent.change(screen.getByLabelText("Banque"), { target: { value: "Banque de test" } });
    fireEvent.click(screen.getByRole("button", { name: "Importer et rapprocher" }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/releves/7?importe=1"));
    const corps = (appel.mock.calls[0] as [string, RequestInit])[1].body as FormData;
    expect(corps.get("fichier")).toBe(csv);
    expect(corps.get("banque")).toBe("Banque de test");
    expect(corps.get("dateReleve")).toBeNull();
    expect(screen.queryByText("Télécharger un relevé d’exemple")).toBeNull();
  });

  it("cite les lignes refusées par le contrôle de format", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          code: "VAL-001",
          message: "Données invalides.",
          details: { champs: [{ champ: "fichier", message: "Ligne 3 : Date invalide." }] },
        }),
        { status: 400 },
      ),
    );
    afficher(<ImportReleve exempleDisponible />);
    fireEvent.change(screen.getByLabelText("Relevé bancaire (CSV)"), {
      target: { files: [new File(["x"], "faux.csv", { type: "text/csv" })] },
    });
    fireEvent.click(screen.getByRole("button", { name: "Importer et rapprocher" }));
    expect(await screen.findByText("Ligne 3 : Date invalide.")).toBeVisible();
    expect(push).not.toHaveBeenCalled();
    expect(screen.getByRole("link", { name: /relevé d’exemple/ })).toHaveAttribute(
      "href",
      "/api/releves/exemple",
    );
  });
});

describe("lignes d'un relevé (US-04.8)", () => {
  it("donne un seul badge et le résultat en clair", () => {
    afficher(
      <TableauLignesReleve
        lignes={[
          ligne({}),
          ligne({ id: 2, numero: 3, statut: "ecart", nature: "inferieur", ecartGnf: -1_000_000 }),
          ligne({
            id: 3,
            numero: 4,
            statut: "inconnue",
            nature: "inconnue",
            referencePaiement: null,
            demandeId: null,
            numeroDemande: null,
          }),
        ]}
      />,
    );
    const rangees = screen.getAllByRole("row").slice(1);
    expect(within(rangees[0]!).getByText("Rapprochée")).toBeVisible();
    expect(within(rangees[0]!).getByText("Virement confirmé")).toBeVisible();
    expect(within(rangees[0]!).getByRole("link", { name: "DEM-2026-000042" })).toHaveAttribute(
      "href",
      "/demandes/42",
    );
    expect(within(rangees[1]!).getByText("À vérifier")).toBeVisible();
    expect(within(rangees[1]!).getByText(/Montant inférieur de 1\s000\s000\sGNF/)).toBeVisible();
    expect(within(rangees[2]!).getByText("Aucune référence de paiement reconnue")).toBeVisible();
  });

  it("un débit se dit comme sur « À vérifier », et la référence du libellé reste insécable", () => {
    afficher(
      <TableauLignesReleve
        lignes={[
          ligne({
            sens: "D",
            nature: "retour",
            statut: "ecart",
            libelle: "RETOUR VIR PAY-2026-000015",
          }),
        ]}
      />,
    );
    expect(screen.getByText(/Débit\s: retour ou frais bancaires/)).toBeVisible();
    expect(screen.getByText("PAY-2026-000015")).toHaveClass("whitespace-nowrap");
  });

  it("colore en orange ce qui attend la décision du Responsable fiscal", () => {
    expect(tonLigneReleve("ecart", "valide")).toBe("succes");
    expect(tonLigneReleve("inconnue", "classe")).toBe("neutre");
    expect(tonLigneReleve("rapprochee")).toBe("succes");
    expect(tonLigneReleve("ecart")).toBe("avertissement");
    expect(tonLigneReleve("inconnue")).toBe("avertissement");
  });
});

describe("compteurs et libellés après rattachement (recette N1)", () => {
  it("une ligne rattachée n'est plus « Complément probable » : un seul libellé par étape", () => {
    afficher(
      <TableauLignesReleve
        lignes={[
          ligne({ id: 5, statut: "inconnue", nature: "complement", decision: "rattache" }),
          ligne({ id: 6, statut: "ecart", nature: "complement" }),
        ]}
      />,
    );
    const rangees = screen.getAllByRole("row").slice(1);
    expect(within(rangees[0]!).getByText("Rattachée au paiement initial")).toBeVisible();
    expect(within(rangees[0]!).queryByText(/Complément probable/)).toBeNull();
    expect(within(rangees[1]!).getByText(/Complément probable/)).toBeVisible();
  });

  it("la liste des relevés additionne : lignes = rapprochées + à vérifier + traitées", () => {
    afficher(
      <TableauReleves
        releves={[
          {
            id: 1,
            banque: "Banque Fictive",
            dateReleve: "2026-12-09",
            nomFichier: "r.csv",
            importeLe: "2026-12-09T10:00:00Z",
            importePar: "Mariama Diallo",
            lignes: 1,
            rapprochees: 0,
            ecarts: 0,
            inconnues: 0,
            traitees: 1,
            totalCreditsGnf: 500_000,
          },
        ]}
      />,
    );
    expect(screen.getByRole("columnheader", { name: "Traitées" })).toBeVisible();
  });
});
