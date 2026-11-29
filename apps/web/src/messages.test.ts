import { ecartsLexique } from "@emine/ui/lexique";

import en from "../messages/en.json";
import fr from "../messages/fr.json";

function cles(objet: object, prefixe = ""): string[] {
  return Object.entries(objet).flatMap(([cle, valeur]) =>
    typeof valeur === "object" && valeur !== null
      ? cles(valeur, `${prefixe}${cle}.`)
      : [`${prefixe}${cle}`],
  );
}

describe("traductions du site public", () => {
  it("chaque texte existe en français et en anglais", () => {
    expect(cles(en).sort()).toEqual(cles(fr).sort());
  });

  it("apostrophe typographique (’) dans tous les textes (charte T3)", () => {
    const valeurs = (o: object): string[] =>
      Object.values(o).flatMap((v) => (typeof v === "object" && v ? valeurs(v) : [String(v)]));
    expect([...valeurs(fr), ...valeurs(en)].filter((v) => v.includes("'"))).toEqual([]);
  });

  it("aucun texte vide", () => {
    const valeurs = (o: object): unknown[] =>
      Object.values(o).flatMap((v) => (typeof v === "object" && v ? valeurs(v) : [v]));
    expect(valeurs(fr).every((v) => typeof v === "string" && v.trim() !== "")).toBe(true);
    expect(valeurs(en).every((v) => typeof v === "string" && v.trim() !== "")).toBe(true);
  });

  it("chaque terme métier a une seule traduction anglaise (lexique, L-02)", () => {
    expect(ecartsLexique(fr, en)).toEqual([]);
  });

  it("aucun nombre de documents écrit en dur : il vient du catalogue (lot 6 bis)", () => {
    const texte = JSON.stringify(fr) + JSON.stringify(en);
    expect(texte).not.toMatch(/\b\d+ (documents?|types de documents)\b/i);
  });

  it("la mention de démonstration n'est dite qu'une fois, dans le pied de page (R7)", () => {
    // Le titre et la description du site (métadonnées) ne sont pas affichés dans la page.
    const affiches: Record<string, unknown> = { ...fr, site: {} };
    const avecMention = cles(affiches).filter((cle) => {
      const valeur = cle
        .split(".")
        .reduce<unknown>((o, k) => (o as Record<string, unknown>)[k], affiches);
      return /fictiv|démonstration/i.test(String(valeur));
    });
    expect(avecMention).toEqual(["gabarit.pied.demonstration"]);
  });
});
