import { render, screen, within } from "@testing-library/react";
import { FiltresPastilles, TableauDonnees } from "./liste";

type Ligne = { id: number; numero: string; actions: boolean };

const lignes: Ligne[] = [
  { id: 1, numero: "RMB-2026-000001", actions: true },
  { id: 2, numero: "RMB-2026-000002", actions: false },
];

describe("TableauDonnees : colonne Actions jamais vide (US-11.8)", () => {
  it("propose « Voir le détail » quand la ligne n'a aucune action", () => {
    render(
      <TableauDonnees
        legende="Remboursements"
        lignes={lignes}
        cleLigne={(l) => l.id}
        lienLigne={(l) => `/remboursements/${l.id}`}
        colonnes={[
          { cle: "numero", entete: "Numéro", rendu: (l) => l.numero },
          {
            cle: "actions",
            entete: "Actions",
            interactive: true,
            voirSiVide: "Voir le détail",
            rendu: (l) => (l.actions ? <button type="button">Valider</button> : null),
          },
        ]}
      />,
    );
    const [avecAction, sansAction] = screen.getAllByRole("row").slice(1);
    expect(within(avecAction!).getByRole("button", { name: "Valider" })).toBeVisible();
    expect(within(avecAction!).queryByRole("link", { name: "Voir le détail" })).toBeNull();
    const voir = within(sansAction!).getByRole("link", { name: "Voir le détail" });
    expect(voir).toHaveAttribute("href", "/remboursements/2");
    expect(voir).toHaveClass("whitespace-nowrap", "min-h-11");
  });
});

describe("FiltresPastilles « onglets » (lot 6-ter)", () => {
  it("période sur une seule ligne : rangée sans retour à la ligne, choix courant annoncé", () => {
    render(
      <FiltresPastilles
        variante="onglets"
        libelle="Période des indicateurs"
        options={[
          { valeur: "mois", libelle: "Ce mois-ci", href: "/tableau-de-bord", actif: true },
          { valeur: "annee", libelle: "Année en cours", href: "/?periode=annee", actif: false },
        ]}
      />,
    );
    const nav = screen.getByRole("navigation", { name: "Période des indicateurs" });
    expect(within(nav).getByRole("list").className).not.toContain("flex-wrap");
    expect(within(nav).getByRole("link", { name: "Ce mois-ci" })).toHaveAttribute(
      "aria-current",
      "true",
    );
  });
});

describe("TableauDonnees en carte étroite (320 px)", () => {
  it("laisse la valeur passer sous son intitulé au lieu de couper une référence insécable", () => {
    render(
      <TableauDonnees
        legende="Paiements"
        lignes={lignes}
        cleLigne={(l) => l.id}
        colonnes={[{ cle: "numero", entete: "Référence", rendu: (l) => l.numero }]}
      />,
    );
    const cellule = screen.getAllByRole("cell")[0]!;
    expect(cellule).toHaveClass("flex-wrap");
    const valeur = screen.getAllByText("RMB-2026-000001")[0]!.closest("span.min-w-0");
    expect(valeur).toHaveClass("grow", "basis-36");
  });
});

describe("FiltresPastilles : pastille sans résultat grisée (catalogue public)", () => {
  const options = [
    { valeur: "", libelle: "Tous", href: "/c", actif: true, nombre: 4 },
    { valeur: "a", libelle: "Ministre", href: "/c?s=a", actif: false, nombre: 4 },
    { valeur: "b", libelle: "Président", href: "/c?s=b", actif: false, nombre: 0 },
  ];

  it("grise et désactive une pastille à zéro résultat, sans lien", () => {
    render(<FiltresPastilles libelle="Signataire" options={options} griserSiVide />);
    expect(screen.queryByRole("link", { name: /Président/ })).toBeNull();
    expect(screen.getByText("Président").closest("[aria-disabled='true']")).not.toBeNull();
    expect(screen.getByRole("link", { name: /Ministre/ })).toBeInTheDocument();
  });

  it("garde le comportement habituel sans l'option (autres listes)", () => {
    render(<FiltresPastilles libelle="Signataire" options={options} />);
    expect(screen.getByRole("link", { name: /Président/ })).toBeInTheDocument();
  });
});
