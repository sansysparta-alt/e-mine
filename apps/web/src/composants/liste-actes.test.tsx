import type { ActePublicDto } from "@emine/api-client";
import { render, screen, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import en from "../../messages/en.json";
import fr from "../../messages/fr.json";
import { TableauActes } from "./liste-actes";

const acte: ActePublicDto = {
  numero: "PR-2026-0007",
  sigle: "PR",
  libelleFr: "Permis de recherche",
  libelleEn: "Research permit",
  societeTitulaire: "Horizon Invest SARL (fictive)",
  substanceFr: "Or",
  substanceEn: "Gold",
  prefecture: "Siguiri",
  dateActe: "2026-12-04",
  codeQr: "0123456789abcdef0123456789abcdef",
};

function afficher(actes: ActePublicDto[], langue: "fr" | "en" = "fr") {
  return render(
    <NextIntlClientProvider locale={langue} messages={langue === "fr" ? fr : en}>
      <TableauActes actes={actes} />
    </NextIntlClientProvider>,
  );
}

describe("TableauActes (actes publiés, L7-Q9)", () => {
  it("affiche la notice : type, numéro, société, substance, préfecture, date", () => {
    afficher([acte]);
    expect(screen.getByText("Permis de recherche")).toBeInTheDocument();
    expect(screen.getByText("PR-2026-0007")).toBeInTheDocument();
    expect(screen.getByText("Horizon Invest SARL (fictive)")).toBeInTheDocument();
    expect(screen.getByText("Or")).toBeInTheDocument();
    expect(screen.getByText("Siguiri")).toBeInTheDocument();
    expect(screen.getByText("04/12/2026")).toBeInTheDocument();
  });

  it("la ligne entière ouvre la vérification publique, colonne Actions « Vérifier »", () => {
    afficher([acte]);
    const liens = screen.getAllByRole("link");
    expect(liens.length).toBeGreaterThan(0);
    for (const lien of liens) {
      expect(lien).toHaveAttribute("href", "/verifier/0123456789abcdef0123456789abcdef");
    }
    expect(screen.getByRole("columnheader", { name: "Actions" })).toBeInTheDocument();
    expect(screen.getAllByText("Vérifier").length).toBeGreaterThan(0);
  });

  it("n'affiche que les colonnes de la notice, aucune donnée personnelle", () => {
    afficher([acte]);
    const entetes = screen.getAllByRole("columnheader").map((e) => e.textContent);
    expect(entetes).toEqual([
      "Acte",
      "Société titulaire",
      "Substance",
      "Préfecture",
      "Date",
      "Actions",
    ]);
    const ligne = screen.getAllByRole("row")[1]!;
    expect(within(ligne).queryByText(/@|\+224|NIF|RCCM/)).toBeNull();
  });

  it("dit « Non précisée » quand la substance ou la préfecture manque", () => {
    afficher([{ ...acte, substanceFr: null, substanceEn: null, prefecture: null }]);
    expect(screen.getAllByText("Non précisée")).toHaveLength(2);
  });

  it("en anglais : libellé et substance anglais, avec repli sur le français", () => {
    afficher([acte, { ...acte, codeQr: "f".repeat(32), libelleEn: null, substanceEn: null }], "en");
    expect(screen.getByText("Research permit")).toBeInTheDocument();
    expect(screen.getByText("Gold")).toBeInTheDocument();
    expect(screen.getByText("Permis de recherche")).toBeInTheDocument();
    expect(screen.getByText("Or")).toBeInTheDocument();
  });
});
