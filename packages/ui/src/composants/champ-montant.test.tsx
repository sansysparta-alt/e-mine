import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { formaterSaisieMontant, lireSaisieMontant } from "../format";
import { ChampMontant } from "./champ-montant";

const ESPACE = String.fromCharCode(0xa0);

describe("montants saisis avec des espaces (lot 6-bis, R4)", () => {
  it("groupe les chiffres par trois et ignore le reste", () => {
    expect(formaterSaisieMontant("4500000")).toBe(`4${ESPACE}500${ESPACE}000`);
    expect(formaterSaisieMontant("4 500 000 GNF")).toBe(`4${ESPACE}500${ESPACE}000`);
    expect(formaterSaisieMontant("0500")).toBe("500");
    expect(formaterSaisieMontant("")).toBe("");
    expect(lireSaisieMontant(`4${ESPACE}500${ESPACE}000`)).toBe(4_500_000);
    expect(lireSaisieMontant("")).toBeNull();
  });

  it("met en forme pendant la frappe et affiche l'unité", () => {
    function Exemple() {
      const [valeur, setValeur] = useState("");
      return (
        <label>
          Montant
          <ChampMontant value={valeur} onChange={(e) => setValeur(e.target.value)} />
        </label>
      );
    }
    render(<Exemple />);
    const champ = screen.getByLabelText(/Montant/);
    fireEvent.change(champ, { target: { value: "1000000" } });
    expect(champ).toHaveValue(`1${ESPACE}000${ESPACE}000`);
    expect(champ).toHaveAttribute("inputmode", "numeric");
    expect(screen.getByText("GNF")).toBeInTheDocument();
  });
});
