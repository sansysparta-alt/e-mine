import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import en from "../../../messages/en.json";
import fr from "../../../messages/fr.json";
import { RejetPaiementDepasse } from "./rejet-paiement-depasse";
import { CLES_GROUPE } from "../travail/file-travail";

const push = vi.fn();
const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, refresh }) }));

function afficher(enfant: React.ReactNode) {
  return render(
    <NextIntlClientProvider locale="fr" messages={fr} timeZone="Africa/Conakry">
      {enfant}
    </NextIntlClientProvider>,
  );
}

describe("droits non payés dans le délai (US-02.16, L7-Q10)", () => {
  it("exige un motif, annonce l'échéance, puis rejette et le confirme", async () => {
    const rejeter = vi.fn().mockResolvedValue({ ok: true, valeur: { statut: "rejetee" } });
    afficher(
      <RejetPaiementDepasse
        demandeId={7}
        numero="DEM-2026-000007"
        echeance="24/12/2026"
        rejeter={rejeter}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Rejeter pour défaut de paiement…" }));
    expect(screen.getByText(/avant le 24\/12\/2026, dernier jour du délai/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Rejeter la demande" }));
    expect(rejeter).not.toHaveBeenCalled();
    const motif = screen.getByLabelText(/Motif du rejet/);
    expect(motif).toHaveAttribute("aria-invalid", "true");
    fireEvent.change(motif, { target: { value: "Droits non payés dans le délai." } });
    fireEvent.click(screen.getByRole("button", { name: "Rejeter la demande" }));
    await waitFor(() => expect(rejeter).toHaveBeenCalledWith(7, "Droits non payés dans le délai."));
    expect(await screen.findByRole("status")).toHaveTextContent("DEM-2026-000007 rejetée");
    expect(refresh).toHaveBeenCalled();
  });

  it("affiche l'erreur de l'API sans fermer sur un champ", async () => {
    const rejeter = vi.fn().mockResolvedValue({
      ok: false,
      erreur: { code: "DEM-020", message: "Le délai n’est pas dépassé.", champs: [] },
    });
    afficher(
      <RejetPaiementDepasse
        demandeId={7}
        numero="DEM-2026-000007"
        echeance="24/12/2026"
        rejeter={rejeter}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Rejeter pour défaut de paiement…" }));
    fireEvent.change(screen.getByLabelText(/Motif du rejet/), {
      target: { value: "Droits non payés dans le délai." },
    });
    fireEvent.click(screen.getByRole("button", { name: "Rejeter la demande" }));
    expect(await screen.findByText("La demande n’a pas été rejetée")).toBeInTheDocument();
    expect(screen.getByText("Le délai n’est pas dépassé.")).toBeInTheDocument();
  });

  it("nomme la file du guichet unique en français et en anglais", () => {
    expect(CLES_GROUPE).toContain("paiement-depasse");
    for (const m of [fr, en]) {
      expect(m.travail.groupes["paiement-depasse"]).toBeTruthy();
      expect(m.travail.aide["paiement-depasse"]).toBeTruthy();
      expect(m.travail.vide["paiement-depasse"]).toBeTruthy();
      expect(m.travail.serie.titres["paiement-depasse"]).toBeTruthy();
    }
  });
});
