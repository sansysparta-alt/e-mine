import { fireEvent, render, screen } from "@testing-library/react";
import { NavigationPublique } from "./navigation-publique";

vi.mock("next/navigation", () => ({ usePathname: () => "/catalogue" }));

const liens = [
  { href: "/", libelle: "Accueil" },
  { href: "/catalogue", libelle: "Catalogue" },
];

function afficher() {
  render(
    <NavigationPublique
      liens={liens}
      libelle="Menu du site"
      ouvrir="Ouvrir le menu"
      fermer="Fermer le menu"
    />,
  );
}

describe("menu mobile du site public (recette du lot 6-ter)", () => {
  it("le bouton à trois traits ouvre et ferme le menu", () => {
    afficher();
    const bouton = screen.getByRole("button", { name: "Ouvrir le menu" });
    expect(bouton).toHaveAttribute("aria-expanded", "false");
    expect(document.getElementById("menu-site-mobile")).not.toBeVisible();
    fireEvent.click(bouton);
    expect(screen.getByRole("button", { name: "Fermer le menu" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    expect(document.getElementById("menu-site-mobile")).toBeVisible();
  });

  it("Échap referme le menu et rend le focus au bouton", () => {
    afficher();
    fireEvent.click(screen.getByRole("button", { name: "Ouvrir le menu" }));
    fireEvent.keyDown(document, { key: "Escape" });
    const bouton = screen.getByRole("button", { name: "Ouvrir le menu" });
    expect(bouton).toHaveFocus();
    expect(document.getElementById("menu-site-mobile")).not.toBeVisible();
  });

  it("la page active garde aria-current dans le menu mobile", () => {
    afficher();
    fireEvent.click(screen.getByRole("button", { name: "Ouvrir le menu" }));
    const actifs = screen
      .getAllByRole("link", { name: "Catalogue", hidden: true })
      .filter((l) => l.getAttribute("aria-current") === "page");
    expect(actifs.length).toBeGreaterThan(0);
  });
});
