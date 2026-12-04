import type { LigneRegistreDto } from "@emine/api-client";
import { render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import fr from "../../../messages/fr.json";
import { TableauRegistre } from "./tableau-registre";

const ligne: LigneRegistreDto = {
  reference: "CPDM-2026-000007",
  numeroOrdre: 7,
  nature: "depot",
  demandeId: 41,
  demandeNumero: "DEM-2026-000041",
  documentNumero: "",
  sigle: "PEX",
  libelleFr: "Permis d’exploitation",
  libelleEn: "Mining permit",
  demandeur: "Alpha Condé",
  auNomDe: "",
  enregistreLe: "2026-11-27T10:00:00Z",
};

function afficher(lignes: LigneRegistreDto[]) {
  return render(
    <NextIntlClientProvider locale="fr" messages={fr} timeZone="Africa/Conakry">
      <TableauRegistre lignes={lignes} />
    </NextIntlClientProvider>,
  );
}

describe("tableau d'un registre (US-02.16)", () => {
  it("montre la référence, la demande et le document, et ouvre la demande", () => {
    afficher([ligne]);
    expect(screen.getByText("CPDM-2026-000007")).toBeInTheDocument();
    expect(screen.getByText("DEM-2026-000041")).toBeInTheDocument();
    expect(screen.getByText("Permis d’exploitation (PEX)")).toBeInTheDocument();
    expect(screen.getAllByRole("link").some((a) => a.getAttribute("href") === "/demandes/41")).toBe(
      true,
    );
  });

  it("signale le dépôt reçu pour le secrétariat et le numéro du document délivré", () => {
    afficher([
      { ...ligne, auNomDe: "CPDM" },
      { ...ligne, reference: "DNM-2026-000002", nature: "acte", documentNumero: "PEX-2026-0001" },
    ]);
    expect(screen.getByText(fr.registres.auNomDuSecretariat)).toBeInTheDocument();
    expect(screen.getByText(/PEX-2026-0001/)).toBeInTheDocument();
  });
});
