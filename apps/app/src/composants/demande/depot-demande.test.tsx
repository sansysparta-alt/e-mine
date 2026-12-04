import type { DemandeDto, PieceDto } from "@emine/api-client";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import fr from "../../../messages/fr.json";
import { DepotDemande } from "./depot-demande";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

const demande = { id: 41, statut: "brouillon" } as DemandeDto;
const etude: PieceDto = {
  id: 6,
  typePiece: "Étude de faisabilité",
  nomFichier: "etude.pdf",
  typeMime: "application/pdf",
  tailleOctets: 4096,
  empreinteSha256: "cd".repeat(32),
  deposeLe: "2026-11-20T10:00:00Z",
  remplaceeLe: null,
  remplaceeParId: null,
};
const eies: PieceDto = {
  id: 7,
  typePiece: "EIES",
  nomFichier: "eies.pdf",
  typeMime: "application/pdf",
  tailleOctets: 2048,
  empreinteSha256: "ab".repeat(32),
  deposeLe: "2026-11-20T10:00:00Z",
  remplaceeLe: null,
  remplaceeParId: null,
};

function afficher(pieces: PieceDto[], deposer = vi.fn(), manquesOrganisation: string[] = []) {
  render(
    <NextIntlClientProvider locale="fr" messages={fr} timeZone="Africa/Conakry">
      <DepotDemande
        demande={demande}
        piecesRequises={["Étude de faisabilité", "EIES"]}
        pieces={pieces}
        manquesOrganisation={manquesOrganisation}
        deposer={deposer}
      />
    </NextIntlClientProvider>,
  );
  return deposer;
}

const declaration = () =>
  screen.getByLabelText(/Je déclare sur l’honneur l’exactitude des informations fournies/);

beforeEach(() => push.mockReset());

describe("dépôt de la demande", () => {
  it("exige la déclaration sur l'honneur et au moins une pièce avant d'appeler l'API", () => {
    const deposer = afficher([]);
    fireEvent.click(screen.getByRole("button", { name: "Déposer ma demande" }));
    const alerte = screen.getByRole("alert");
    expect(alerte).toHaveTextContent("Cochez la déclaration sur l’honneur.");
    expect(alerte).toHaveTextContent("Joignez toutes les pièces obligatoires");
    expect(declaration()).toHaveAttribute("aria-invalid", "true");
    expect(deposer).not.toHaveBeenCalled();
  });

  it("bloque le dépôt tant qu'une pièce obligatoire manque et la nomme", () => {
    const deposer = afficher([eies]);
    expect(screen.getByText("Pièces obligatoires à joindre avant le dépôt :")).toBeInTheDocument();
    expect(screen.getByText("Étude de faisabilité")).toBeInTheDocument();
    fireEvent.click(declaration());
    fireEvent.click(screen.getByRole("button", { name: "Déposer ma demande" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Joignez toutes les pièces obligatoires");
    expect(deposer).not.toHaveBeenCalled();
  });

  it("dépose puis affiche la demande déposée", async () => {
    const deposer = afficher(
      [etude, eies],
      vi.fn(async () => ({
        ok: true as const,
        valeur: { ...demande, statut: "deposee", numero: "DEM-2026-000001" },
      })),
    );
    fireEvent.click(declaration());
    fireEvent.click(screen.getByRole("button", { name: "Déposer ma demande" }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/demandes/41?deposee=1"));
    expect(deposer).toHaveBeenCalledWith(41, true);
  });

  it("affiche les pièces manquantes renvoyées par l'API", async () => {
    afficher(
      [etude, eies],
      vi.fn(async () => ({
        ok: false as const,
        erreur: {
          code: "DEM-004",
          message: "",
          champs: [],
          manques: ["pieces"],
          piecesManquantes: ["Plan de restauration"],
        },
      })),
    );
    fireEvent.click(declaration());
    fireEvent.click(screen.getByRole("button", { name: "Déposer ma demande" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Joignez toutes les pièces obligatoires",
    );
    expect(screen.getByText("Plan de restauration")).toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();
  });

  it("dit quoi faire quand l'organisation n'est pas vérifiée, avec le lien vers « Mon organisation » (US-01.9)", async () => {
    afficher(
      [etude, eies],
      vi.fn(async () => ({
        ok: false as const,
        erreur: {
          code: "DEM-004",
          message: "",
          champs: [],
          manques: ["organisationNonVerifiee"],
        },
      })),
    );
    fireEvent.click(declaration());
    fireEvent.click(screen.getByRole("button", { name: "Déposer ma demande" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Votre organisation n’a pas encore été vérifiée par la CPDM",
    );
    expect(screen.getByRole("link", { name: /Ouvrir « Mon organisation »/ })).toHaveAttribute(
      "href",
      "/organisation",
    );
  });

  it("signale en permanence la pièce d'organisation manquante, bloque le dépôt et renvoie vers « Mon organisation » (L7-Q12)", () => {
    const deposer = afficher([etude, eies], vi.fn(), ["statutsOrganisation"]);
    expect(screen.getByText(/Joignez les statuts de votre organisation/)).toBeInTheDocument();
    fireEvent.click(declaration());
    fireEvent.click(screen.getByRole("button", { name: "Déposer ma demande" }));
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Joignez les statuts de votre organisation",
    );
    expect(screen.getAllByRole("link", { name: /Ouvrir « Mon organisation »/ })[0]).toHaveAttribute(
      "href",
      "/organisation",
    );
    expect(deposer).not.toHaveBeenCalled();
  });
});
