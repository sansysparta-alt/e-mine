import type { ParametresDelaiDto } from "@emine/api-client";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import fr from "../../../messages/fr.json";
import { problemeDroits, problemesFeries } from "./champs-droits-feries";
import { FormulaireDelais } from "./formulaire-delais";
import { ResumeRegleDelais } from "./resume-regle-delais";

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

const regle: ParametresDelaiDto = {
  depart: "paiement_frais",
  pauseComplement: true,
  pauseDroits: true,
  seuilProchePourcent: 20,
  seuilProcheMinJours: 2,
  delaiDroitsJours: 15,
  rappelDroitsJours: 5,
  joursFeries: [
    {
      date: "2026-12-25",
      libelleFr: "Noël",
      libelleEn: "Christmas Day",
      source: null,
      aConfirmer: true,
    },
  ],
};

describe("droits et jours fériés dans la règle des délais (US-02.16, L7-Q7, L7-Q10)", () => {
  it("contrôle le délai, le rappel et le calendrier", () => {
    expect(problemeDroits(15, 5)).toBeNull();
    expect(problemeDroits(0, 5)).toBe("delai");
    expect(problemeDroits(15, 15)).toBe("rappel");
    expect(
      problemesFeries([
        { date: "2027-01-01", libelleFr: "Jour de l’An", libelleEn: null, source: null },
        { date: "2027-01-01", libelleFr: "Doublon", libelleEn: null, source: null },
        { date: "", libelleFr: "Sans date", libelleEn: null, source: null },
        { date: "2027-05-01", libelleFr: " ", libelleEn: null, source: null },
      ]),
    ).toEqual([null, "doublon", "date", "libelle"]);
  });

  it("résume la règle : délai des droits et dates « à confirmer »", () => {
    afficher(<ResumeRegleDelais regle={regle} />);
    expect(
      screen.getByText(
        "sous 15 jours ouvrables après la décision, rappel 5 jours ouvrables avant l’échéance",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText("25/12/2026")).toBeInTheDocument();
    expect(screen.getByText(/à confirmer/)).toBeInTheDocument();
  });

  it("ajoute un jour férié avec sa source et l'envoie au Ministre", async () => {
    const proposer = vi.fn().mockResolvedValue({ ok: true, valeur: { version: 4 } });
    afficher(<FormulaireDelais initial={regle} proposer={proposer} />);
    fireEvent.click(screen.getByRole("button", { name: "Ajouter un jour férié" }));
    fireEvent.change(screen.getByLabelText("Motif de la modification"), {
      target: { value: "Calendrier complété (test)" },
    });
    // Ligne ajoutée vide : rien n'est envoyé, l'erreur est sous la ligne.
    fireEvent.click(screen.getByRole("button", { name: "Soumettre au Ministre" }));
    expect(screen.getByText("Saisissez la date du jour férié.")).toBeInTheDocument();
    expect(proposer).not.toHaveBeenCalled();

    const dates = screen.getAllByLabelText("Date");
    fireEvent.change(dates[1]!, { target: { value: "2027-10-02" } });
    fireEvent.change(screen.getAllByLabelText("Nom en français")[1]!, {
      target: { value: " Fête de l’Indépendance " },
    });
    fireEvent.change(screen.getAllByLabelText("Texte source")[1]!, {
      target: { value: "Texte de test n° 1" },
    });
    fireEvent.change(screen.getByLabelText("Rappel avant l’échéance"), {
      target: { value: "3" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Soumettre au Ministre" }));
    await waitFor(() =>
      expect(proposer).toHaveBeenCalledWith(
        expect.objectContaining({
          delaiDroitsJours: 15,
          rappelDroitsJours: 3,
          joursFeries: [
            { date: "2026-12-25", libelleFr: "Noël", libelleEn: "Christmas Day", source: null },
            {
              date: "2027-10-02",
              libelleFr: "Fête de l’Indépendance",
              libelleEn: null,
              source: "Texte de test n° 1",
            },
          ],
        }),
      ),
    );
  });

  it("retire un jour férié", () => {
    afficher(<FormulaireDelais initial={regle} proposer={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: /Retirer Noël/ }));
    expect(screen.queryAllByLabelText("Date")).toHaveLength(0);
  });
});
