import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it, vi } from "vitest";
import fr from "../../../messages/fr.json";
import { BoutonsExport, nomFichier, versCsv } from "./boutons-export";

describe("export des listes des agents (lot 6-bis, R8)", () => {
  it("produit un CSV lisible par un tableur français", () => {
    const csv = versCsv({
      colonnes: ["Demande", "Motif"],
      lignes: [["DEM-2026-000016", 'Pièce "illisible"; à refaire']],
    });
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(csv.slice(1)).toBe(
      'Demande;Motif\r\nDEM-2026-000016;"Pièce ""illisible""; à refaire"\r\n',
    );
  });

  it("nomme le fichier d'après la liste et le jour", () => {
    expect(nomFichier("À vérifier", new Date("2026-11-28T10:00:00Z"))).toBe(
      "a-verifier-2026-11-28",
    );
  });

  it("charge toute la liste filtrée et annonce un échec", async () => {
    const charger = vi.fn().mockResolvedValue({ ok: false, erreur: { message: "x", champs: [] } });
    render(
      <NextIntlClientProvider locale="fr" messages={fr}>
        <BoutonsExport titre="Demandes" charger={charger} />
      </NextIntlClientProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Exporter en CSV" }));
    await waitFor(() => expect(charger).toHaveBeenCalledTimes(1));
    expect(await screen.findByText(/L’export n’a pas pu être préparé/)).toBeVisible();
    expect(screen.getByRole("button", { name: "Exporter en PDF" })).toBeVisible();
  });
});
