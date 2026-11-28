import { render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import fr from "../../../messages/fr.json";
import { StatutDemande } from "./statut-demande";

function afficher(statut: string, fraisPayes: boolean, aTraiterParMoi: boolean, interne: boolean) {
  return render(
    <NextIntlClientProvider locale="fr" messages={fr} timeZone="Africa/Conakry">
      <StatutDemande demande={{ statut, fraisPayes, aTraiterParMoi }} interne={interne} />
    </NextIntlClientProvider>,
  );
}

describe("StatutDemande : un seul badge, libellé selon le profil", () => {
  it("l'investisseur lit « Contrôle du dossier » (distinct de « Paiement en vérification », R11), le guichet « À examiner »", () => {
    const { unmount } = afficher("deposee", true, false, false);
    expect(screen.getByText("Contrôle du dossier")).toBeInTheDocument();
    expect(screen.queryByText("Frais payés")).not.toBeInTheDocument();
    unmount();
    afficher("deposee", true, true, true);
    expect(screen.getByText("À examiner")).toBeInTheDocument();
  });

  it("n'affiche qu'un seul badge par demande", () => {
    const { container } = afficher("decision", true, true, false);
    expect(screen.getByText("Droits à payer")).toBeInTheDocument();
    expect(container.querySelectorAll("svg")).toHaveLength(1);
  });
});

describe("libellés de statut distincts (lot 6-bis, R11)", () => {
  it("« Paiement en vérification » (étape 2) et « Contrôle du dossier » (étape 3) ne se confondent pas", async () => {
    const fr = (await import("../../../messages/fr.json")).default;
    const d = fr.statutsAffiches.demandeur;
    expect(d.paiementEnVerification).toBe("Paiement en vérification");
    expect(d.verification).toBe("Contrôle du dossier");
    expect(d.verification).toBe(fr.suivi.etapes.controle);
    expect(fr.statutsPaiementAffiches.enVerification).toBe(d.paiementEnVerification);
    // Aucun libellé partagé par deux statuts différents d'un même profil.
    for (const profil of [fr.statutsAffiches.demandeur, fr.statutsAffiches.agent]) {
      const libelles = Object.values(profil);
      expect(new Set(libelles).size).toBe(libelles.length);
    }
  });
});
