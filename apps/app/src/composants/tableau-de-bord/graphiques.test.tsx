import type { ActiviteMensuelleDto, ParDocumentDto } from "@emine/api-client";
import { render, screen, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import fr from "../../../messages/fr.json";
import { DelaisParDocument, documentsAvecDelai } from "./delais-par-document";
import { EvolutionMensuelle } from "./evolution-mensuelle";

function enFrancais(enfant: ReactNode) {
  return render(
    <NextIntlClientProvider locale="fr" messages={fr} timeZone="Africa/Conakry">
      {enfant}
    </NextIntlClientProvider>,
  );
}

const ligne = (code: string, delaiMoyenJours: number | null, delaiJours = 30): ParDocumentDto => ({
  code,
  enCours: 1,
  enRetard: 0,
  delaiJours,
  delivrees: delaiMoyenJours == null ? 0 : 2,
  delivreesDansLeDelai: 0,
  tauxDansLeDelai: null,
  rejetees: 0,
  delaiMoyenJours,
  encaissementsGnf: 0,
});

describe("évolution des 12 derniers mois (lot 6 bis)", () => {
  const mois: ActiviteMensuelleDto[] = Array.from({ length: 12 }, (_, i) => ({
    mois: `2026-${String(i + 1).padStart(2, "0")}-01`,
    deposees: i,
    delivrees: i === 10 ? 1 : 0,
    encaissementsGnf: i === 10 ? 25_000_000 : 0,
  }));

  it("donne les chiffres de chaque mois dans un tableau lisible sans le graphique", () => {
    enFrancais(<EvolutionMensuelle mois={mois} />);
    expect(screen.getByRole("heading", { name: "Évolution des 12 derniers mois" })).toBeVisible();
    const tableau = screen.getByRole("table", { hidden: true });
    const lignes = within(tableau).getAllByRole("row", { hidden: true });
    expect(lignes).toHaveLength(13);
    expect(lignes[11]).toHaveTextContent(/novembre 2026/);
    expect(lignes[11]?.textContent?.replace(/\s/g, " ")).toContain("25 000 000 GNF");
  });

  it("dit qu'il n'y a aucune activité plutôt que des graphiques vides", () => {
    enFrancais(
      <EvolutionMensuelle
        mois={mois.map((m) => ({ ...m, deposees: 0, delivrees: 0, encaissementsGnf: 0 }))}
      />,
    );
    expect(screen.getByText(/Aucune demande, délivrance ni encaissement/)).toBeVisible();
  });
});

describe("délai moyen par document (lot 6 bis)", () => {
  it("ne garde que les documents délivrés sur la période, le plus long d'abord", () => {
    const tries = documentsAvecDelai([ligne("CAR", 12), ligne("PEX", null), ligne("AEX", 40)]);
    expect(tries.map((d) => d.code)).toEqual(["AEX", "CAR"]);
  });

  it("annonce chaque délai moyen avec le délai du catalogue, en phrase", () => {
    enFrancais(
      <DelaisParDocument
        lignes={[ligne("CAR", 12.5, 30)]}
        libelles={{ CAR: "Autorisation de carrière" }}
        periode="Ce mois-ci"
      />,
    );
    expect(
      screen.getByText(
        "Autorisation de carrière : 12,5 jours en moyenne, pour un délai de 30 jours au catalogue.",
      ),
    ).toBeInTheDocument();
    // Barres HTML (lot 6-ter) : délai moyen au dixième, délai du catalogue en jours entiers.
    expect(screen.getByText("12,5 j")).toBeInTheDocument();
    expect(screen.getByText("30 j")).toBeInTheDocument();
  });

  it("sans délivrance sur la période, invite à choisir une période plus longue", () => {
    enFrancais(
      <DelaisParDocument lignes={[ligne("PEX", null)]} libelles={{}} periode="Ce mois-ci" />,
    );
    expect(screen.getByText(/choisissez une période plus longue/)).toBeVisible();
  });
});
