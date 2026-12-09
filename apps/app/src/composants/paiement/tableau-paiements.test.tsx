import type { PaiementDto } from "@emine/api-client";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import fr from "../../../messages/fr.json";
import { LienRecu } from "./lien-recu";
import { adresseRecu } from "./recu";
import { rattacheAuPaiementInitial, resteRattache } from "./statut";
import { lienPaiement, TableauPaiements } from "./tableau-paiements";
import { attendrePdf } from "@/test/pdf";

const paye: PaiementDto = {
  reference: "PAY-2026-000002",
  demandeId: 42,
  objet: "FRAIS_DOSSIER",
  moyen: "TRESORPAY",
  montantGnf: 5_000_000,
  statut: "paye",
  dateExpiration: "2026-11-21T10:15:00Z",
  montantRecuGnf: 5_000_000,
  datePaiement: "2026-11-21T10:03:00Z",
  recuNumero: "REC-2026-000001",
  creeLe: "2026-11-21T10:00:00Z",
  virementDeclareLe: null,
  justificatif: false,
  motifRejet: null,
  justificatifFichier: null,
  remboursements: null,
  coordonnees: null,
  complementDe: null,
  resteAPayerGnf: null,
  motifComplement: null,
  complementEcheance: null,
  solde: null,
  plafondRemboursement: null,
};
const refuse: PaiementDto = {
  ...paye,
  reference: "PAY-2026-000001",
  statut: "echoue",
  montantRecuGnf: null,
  datePaiement: null,
  recuNumero: null,
};

function afficher(enfant: React.ReactNode) {
  render(
    <NextIntlClientProvider locale="fr" messages={fr} timeZone="Africa/Conakry">
      {enfant}
    </NextIntlClientProvider>,
  );
}

describe("historique des paiements et reçu (US-04.4, US-04.6)", () => {
  it("affiche statut, montant et reçu téléchargeable ; la ligne ouvre le détail", async () => {
    afficher(<TableauPaiements paiements={[paye, refuse]} />);
    const [premiere, seconde] = screen.getAllByRole("row").slice(1) as [HTMLElement, HTMLElement];
    expect(within(premiere).getByText("Payé")).toBeInTheDocument();
    expect(within(premiere).getByText("Frais de dossier")).toBeInTheDocument();
    expect(within(premiere).getByText(/5\s000\s000/)).toBeInTheDocument();
    fireEvent.click(within(premiere).getByRole("button", { name: /REC-2026-000001/ }));
    await attendrePdf("/api/paiements/PAY-2026-000002/recu?inline=1");
    expect(within(seconde).getByText("Refusé")).toBeInTheDocument();
    expect(within(seconde).queryByRole("button", { name: /REC-/ })).not.toBeInTheDocument();
    expect(lienPaiement(paye)).toBe("/demandes/42/paiement/retour?reference=PAY-2026-000002");
  });

  it("ouvre le reçu dans le visualiseur, qui propose le téléchargement", async () => {
    afficher(<LienRecu reference="PAY-2026-000002" numero="REC-2026-000001" />);
    fireEvent.click(screen.getByRole("button", { name: "Voir le reçu REC-2026-000001" }));
    await attendrePdf(`${adresseRecu("PAY-2026-000002")}?inline=1`);
    expect(screen.getByRole("link", { name: /Télécharger/ })).toHaveAttribute(
      "href",
      adresseRecu("PAY-2026-000002"),
    );
  });
});

describe("« Paiements & reçus » (historique de l'usager)", () => {
  const demande = () => ({ numero: "DEM-2026-000042", document: "Permis d’exploitation" });

  it("le numéro de demande ouvre le dossier, le reçu se télécharge, la ligne ouvre le détail", () => {
    afficher(<TableauPaiements paiements={[paye, refuse]} demande={demande} recherche="000042" />);
    const lignes = screen.getAllByRole("row").slice(1);
    const premiere = within(lignes[0]!);
    expect(premiere.getByRole("link", { name: "DEM-2026-000042" })).toHaveAttribute(
      "href",
      "/demandes/42",
    );
    const recu = premiere.getByRole("link", { name: /Télécharger le reçu/ });
    expect(recu).toHaveAttribute("href", adresseRecu("PAY-2026-000002"));
    expect(recu).toHaveAttribute("download", "recu-REC-2026-000001.pdf");
    expect(premiere.getByRole("link", { name: /PAY-2026-000002/ })).toHaveAttribute(
      "href",
      "/paiements/PAY-2026-000002",
    );
    // Sans reçu, la colonne Actions n'est jamais vide.
    expect(within(lignes[1]!).getByRole("link", { name: /Voir le détail/ })).toHaveAttribute(
      "href",
      "/paiements/PAY-2026-000001",
    );
    expect(lignes[0]!.querySelector("mark")).toHaveTextContent("000042");
  });
});

describe("complément de paiement (lot 6-bis)", () => {
  const initial: PaiementDto = {
    ...paye,
    reference: "PAY-2026-000026",
    moyen: "VIREMENT",
    solde: {
      recuAvantComplementGnf: 4_000_000,
      complementReference: "PAY-2026-000027",
      complementMoyen: "TRESORPAY",
      complementGnf: 1_000_000,
    },
  };
  const complement: PaiementDto = {
    ...paye,
    reference: "PAY-2026-000027",
    montantGnf: 1_000_000,
    complementDe: "PAY-2026-000026",
  };

  it("l'initial dit ce qu'il a reçu et par quoi il est soldé ; le complément dit son objet", () => {
    afficher(<TableauPaiements paiements={[complement, initial]} />);
    expect(screen.getByText(/^4\s000\s000\sGNF reçus$/u)).toBeVisible();
    expect(screen.getByText("soldé par PAY-2026-000027")).toBeVisible();
    expect(screen.getByText("Complément des frais de dossier")).toBeVisible();
    expect(screen.queryByText(/^5\s000\s000\sGNF$/u)).toBeNull();
  });
});

describe("reste rattaché au paiement initial (recette N1)", () => {
  const initial: PaiementDto = { ...paye, reference: "PAY-2026-000010", moyen: "VIREMENT" };
  const reste: PaiementDto = {
    ...paye,
    reference: "PAY-2026-000011",
    moyen: "VIREMENT",
    statut: "annule",
    montantRecuGnf: null,
    recuNumero: null,
    complementDe: "PAY-2026-000010",
  };

  it("dit pourquoi le paiement du reste est annulé quand son complément a été rattaché", () => {
    afficher(<TableauPaiements paiements={[reste, initial]} />);
    expect(screen.getByText("Annulé : le reste a été rattaché à PAY-2026-000010")).toBeVisible();
  });

  it("ne le dit pas pour un paiement annulé autrement (changement de moyen)", () => {
    const initialEnAttente: PaiementDto = { ...initial, statut: "complement_attendu" };
    expect(rattacheAuPaiementInitial(reste, [reste, initialEnAttente])).toBeNull();
    expect(rattacheAuPaiementInitial(reste, [reste, initial])).toBe("PAY-2026-000010");
    expect(resteRattache(initial, [reste, initial])).toBe(true);
    expect(resteRattache(initial, [initial])).toBe(false);
    // Initial soldé par un complément payé (lignes « Montant reçu » et « Soldé par ») : jamais les deux.
    const solde = { ...initial, solde: { complementReference: "PAY-2026-000012" } };
    expect(resteRattache(solde, [reste, solde])).toBe(false);
  });
});

describe("mise en page de l'historique (recette N1)", () => {
  it("la date avec son heure et le bouton du reçu ne passent pas à la ligne", () => {
    afficher(<TableauPaiements paiements={[paye]} demande={() => null} />);
    const ligne = screen.getAllByRole("row")[1]!;
    expect(within(ligne).getByText(/21\/11\/2026/).className).toContain("whitespace-nowrap");
    expect(within(ligne).getByRole("link", { name: /Télécharger le reçu/ }).className).toContain(
      "whitespace-nowrap",
    );
  });
});
