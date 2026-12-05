import { fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import fr from "../../../messages/fr.json";
import { RecepisseDepot } from "./recepisse-depot";

const ouvrir = vi.fn();
vi.mock("../documents/visualiseur", () => ({
  useVisualiseurDocument: () => ({ ouvrir, visualiseur: null }),
}));

describe("récépissé de dépôt (US-02.16)", () => {
  it("ouvre le PDF de la demande dans le visualiseur", () => {
    render(
      <NextIntlClientProvider locale="fr" messages={fr} timeZone="Africa/Conakry">
        <RecepisseDepot demandeId={41} numero="DEM-2026-000041" />
      </NextIntlClientProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: fr.detail.recepisse.voir }));
    expect(ouvrir).toHaveBeenCalledWith({
      nomFichier: "recepisse-DEM-2026-000041.pdf",
      typeMime: "application/pdf",
      urlAffichage: "/api/demandes/41/recepisse?inline=1",
      urlTelechargement: "/api/demandes/41/recepisse",
    });
  });
});
