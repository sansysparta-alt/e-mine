import type { ActiviteMensuelleDto, ParDocumentDto } from "@emine/api-client";
import { render, screen, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import fr from "../../../messages/fr.json";
import { BarresVerticales, hauteurBarre, maximumRond } from "./barres-verticales";
import { DelaisParDocument, documentsAvecDelai } from "./delais-par-document";
import { fichierRapportPilotage } from "./fichier-rapport";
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

describe("nom du rapport de pilotage (lot 7)", () => {
  it("porte la période : mois, année ou 30 jours jusqu'au jour de l'export", () => {
    const fin = "2026-11-30T14:00:00Z";
    expect(fichierRapportPilotage("mois", "2026-11-01T00:00:00Z", fin)).toBe(
      "rapport-pilotage-2026-11",
    );
    expect(fichierRapportPilotage("annee", "2026-01-01T00:00:00Z", fin)).toBe(
      "rapport-pilotage-2026",
    );
    expect(fichierRapportPilotage("30-jours", "2026-11-01T00:00:00Z", fin)).toBe(
      "rapport-pilotage-30-jours-au-2026-11-30",
    );
  });
});

describe("barres verticales dessinées sur le serveur (lot 7)", () => {
  it("arrondit l'échelle à un maximum lisible", () => {
    expect(maximumRond(0)).toBe(1);
    expect(maximumRond(7)).toBe(10);
    expect(maximumRond(18)).toBe(20);
    expect(maximumRond(23)).toBe(25);
    expect(maximumRond(252_000_000)).toBe(500_000_000);
    // Effectifs : maximum pair, donc graduation du milieu entière (jamais « 12,5 »).
    expect(maximumRond(23, true)).toBe(40);
    expect(maximumRond(0, true)).toBe(2);
    expect(maximumRond(7, true) / 2).toBe(5);
  });

  it("garde visible une petite valeur, et rien pour zéro", () => {
    expect(hauteurBarre(0, 100)).toBe(0);
    expect(hauteurBarre(1, 1000)).toBe(1.5);
    expect(hauteurBarre(50, 100)).toBe(50);
  });

  it("dessine une barre par série et par mois, sans bibliothèque de graphiques", () => {
    const { container } = render(
      <BarresVerticales
        series={[
          { nom: "Demandes déposées", couleur: "#1e6fd9" },
          { nom: "Documents délivrés", couleur: "#a8841a" },
        ]}
        colonnes={[
          {
            cle: "1",
            etiquette: "oct.",
            etiquetteLongue: "octobre",
            valeurs: [4, 2],
            libelles: ["4", "2"],
          },
          {
            cle: "2",
            etiquette: "nov.",
            etiquetteLongue: "novembre",
            valeurs: [8, 0],
            libelles: ["8", "0"],
          },
        ]}
        formaterAxe={String}
      />,
    );
    const barres = container.querySelectorAll(".rounded-t-\\[4px\\]");
    expect(barres).toHaveLength(4);
    // Échelle de 0 à 10 : 8 → 80 %, 4 → 40 %.
    expect((barres[2] as HTMLElement).style.height).toBe("80%");
    expect((barres[0] as HTMLElement).style.height).toBe("40%");
  });
});

describe("délai moyen par document (lot 6 bis)", () => {
  it("ne garde que les documents délivrés sur la période, le plus long d'abord", () => {
    const tries = documentsAvecDelai([ligne("CAR", 12), ligne("PEX", null), ligne("AEX", 40)]);
    expect(tries.map((d) => d.code)).toEqual(["AEX", "CAR"]);
  });

  it("annonce chaque délai moyen avec le délai cible, en phrase", () => {
    enFrancais(
      <DelaisParDocument
        lignes={[ligne("CAR", 12.5, 30)]}
        libelles={{ CAR: "Autorisation de carrière" }}
        periode="Ce mois-ci"
      />,
    );
    expect(
      screen.getByText(
        "Autorisation de carrière : 12,5 jours en moyenne, pour un délai cible de 30 jours.",
      ),
    ).toBeInTheDocument();
    // Barres HTML (lot 6-ter) : délai moyen au dixième, délai cible en jours entiers.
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
