import type { IndicateursEncaissementsDto, LigneJournalEncaissementsDto } from "@emine/api-client";
import { render, screen, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import fr from "../../../messages/fr.json";
import { TableauJournalEncaissements } from "./tableau-journal-encaissements";
import { VueFiscal } from "./vue-fiscal";

function afficher(enfant: ReactNode) {
  return render(
    <NextIntlClientProvider locale="fr" messages={fr} timeZone="Africa/Conakry">
      {enfant}
    </NextIntlClientProvider>,
  );
}

const totaux = {
  encaisseGnf: 5_200_000,
  rembourseGnf: 200_000,
  soldeGnf: 5_000_000,
  nombre: 3,
  tresorPayGnf: 5_000_000,
  virementGnf: 0,
};

describe("journal des encaissements et tableau de bord fiscal (US-04.11)", () => {
  it("montre un remboursement de frais en négatif, avec l'ordre du Trésor", () => {
    const lignes: LigneJournalEncaissementsDto[] = [
      {
        type: "encaissement",
        date: "2026-11-26T09:00:00Z",
        reference: "PAY-2026-000001",
        piece: "REC-2026-000001",
        montantGnf: 5_000_000,
        moyen: "TRESORPAY",
        objet: "FRAIS_DOSSIER",
        demandeId: 1,
        numeroDemande: "DEM-2026-000001",
        codeDocument: "PRE",
        sigleDocument: "PR",
        payeur: "Fodé Bangoura",
        complementMoyen: null,
        complementGnf: null,
      },
      {
        type: "remboursement",
        date: "2026-11-26T10:00:00Z",
        reference: "RMB-2026-000001",
        piece: "OR-2026-0042",
        montantGnf: -200_000,
        moyen: "VIREMENT",
        objet: "ATTESTATION",
        demandeId: 2,
        numeroDemande: "DEM-2026-000002",
        codeDocument: "EXC",
        sigleDocument: "EXC",
        payeur: "Fodé Bangoura",
        complementMoyen: null,
        complementGnf: null,
      },
    ];
    afficher(<TableauJournalEncaissements lignes={lignes} />);
    const rangees = screen.getAllByRole("row").slice(1);
    // Référence et pièce séparées, chacune insécable (US-11.8).
    expect(within(rangees[0]!).getByText("PAY-2026-000001")).toHaveClass("whitespace-nowrap");
    expect(within(rangees[0]!).getByText("· REC-2026-000001")).toBeVisible();
    // L7-Q4 : sigle officiel, jamais le code technique de la fiche.
    expect(within(rangees[0]!).getByText(/· PR$/)).toBeVisible();
    expect(within(rangees[0]!).queryByText(/PRE/)).toBeNull();
    expect(within(rangees[1]!).getByText("Remboursement de frais")).toBeVisible();
    expect(within(rangees[1]!).getByText(/^− 200\s000\sGNF$/)).toBeVisible();
    expect(within(rangees[1]!).getByText(/OR-2026-0042/)).toBeVisible();
  });

  it("ouvre depuis chaque carte la liste qui donne le même nombre", () => {
    const indicateurs: IndicateursEncaissementsDto = {
      aVerifier: 4,
      remboursementsAValider: 2,
      ordresAEnregistrer: 1,
      mois: totaux,
      debutMois: "2026-11-01",
      finMois: "2026-11-30",
    };
    afficher(<VueFiscal indicateurs={indicateurs} />);
    const lien = (nom: RegExp) => screen.getByRole("link", { name: nom });
    expect(lien(/^À vérifier/)).toHaveAttribute("href", "/a-verifier");
    expect(lien(/Remboursements en attente du Directeur/)).toHaveAttribute(
      "href",
      "/remboursements?statut=demande",
    );
    expect(lien(/Ordres à enregistrer/)).toHaveAttribute("href", "/remboursements?statut=valide");
    expect(lien(/Recettes du mois/)).toHaveAttribute(
      "href",
      "/journal-encaissements?du=2026-11-01&au=2026-11-30",
    );
    // « À ce jour » une seule fois pour le groupe (lot 6-bis, R7), lu sur chaque carte.
    const aCeJour = screen.getAllByText("À ce jour");
    expect(aCeJour.filter((e) => !e.classList.contains("sr-only"))).toHaveLength(1);
    expect(aCeJour.filter((e) => e.classList.contains("sr-only"))).toHaveLength(3);
    expect(screen.getByText("Ce mois-ci (du 01/11/2026 au 30/11/2026)")).toBeVisible();
  });
});

describe("détail des moyens d'une ligne soldée par un complément (lot 6-bis)", () => {
  it("indique les deux moyens et leurs montants", async () => {
    const { TableauJournalEncaissements } = await import("./tableau-journal-encaissements");
    afficher(
      <TableauJournalEncaissements
        lignes={[
          {
            type: "encaissement",
            date: "2026-11-20T10:00:00Z",
            reference: "PAY-2026-000026",
            piece: "REC-2026-000020",
            montantGnf: 5_000_000,
            moyen: "VIREMENT",
            objet: "FRAIS_DOSSIER",
            demandeId: 19,
            numeroDemande: "DEM-2026-000019",
            codeDocument: "PEX",
            sigleDocument: "PEX",
            payeur: "Fodé Bangoura",
            complementMoyen: "TRESORPAY",
            complementGnf: 1_000_000,
          },
        ]}
      />,
    );
    expect(
      screen.getByText(/^Virement bancaire 4\s000\s000\sGNF \+ TrésorPay 1\s000\s000\sGNF$/u),
    ).toBeVisible();
  });
});
