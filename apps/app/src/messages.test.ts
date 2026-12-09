import { ecartsLexique, ecartsTypographie } from "@emine/ui/lexique";

import en from "../messages/en.json";
import fr from "../messages/fr.json";

function cles(objet: object, prefixe = ""): string[] {
  return Object.entries(objet).flatMap(([cle, valeur]) =>
    typeof valeur === "object" && valeur !== null
      ? cles(valeur, `${prefixe}${cle}.`)
      : [`${prefixe}${cle}`],
  );
}

describe("traductions de l'application", () => {
  it("chaque texte existe en français et en anglais", () => {
    expect(cles(en).sort()).toEqual(cles(fr).sort());
  });

  it("typographie française : ’, espaces insécables, « e‑mail » insécable (charte T3)", () => {
    expect(ecartsTypographie(fr, en)).toEqual([]);
  });

  it("temps d'attente : jamais « aujourd'hui » seul, la date ou une durée (charte D3)", () => {
    for (const [messages, mot] of [
      [fr, "aujourd"],
      [en, "today"],
    ] as const) {
      const dates = messages.dates as Record<string, string>;
      const fautifs = ["attente", "attenteMinistere", "attenteVous", "attenteDemandeur", "depuis"]
        .filter((c) => dates[c]?.toLowerCase().includes(mot) || dates[c]?.includes("hier"))
        .map((c) => `dates.${c}`);
      expect(fautifs).toEqual([]);
    }
  });

  it("aucun texte vide", () => {
    const valeurs = (o: object): unknown[] =>
      Object.values(o).flatMap((v) => (typeof v === "object" && v ? valeurs(v) : [v]));
    expect(valeurs(fr).every((v) => typeof v === "string" && v.trim() !== "")).toBe(true);
    expect(valeurs(en).every((v) => typeof v === "string" && v.trim() !== "")).toBe(true);
  });

  it("les exemples des champs de recherche tiennent sur un mobile (30 caractères au plus)", () => {
    // Un exemple plus long est coupé dans le champ à 375 px de large (correction 8 du lot 4).
    const trop = (messages: object) =>
      cles(messages)
        .filter((c) => /recherche\.exemple$|\.placeholder$/.test(c))
        .map((c) => [c, c.split(".").reduce<unknown>((o, k) => (o as never)[k], messages)])
        .filter(([, v]) => String(v).length > 30);
    expect(trop(fr)).toEqual([]);
    expect(trop(en)).toEqual([]);
  });

  it("les noms comptés s’accordent : « 1 élément » (US-11.8)", () => {
    // Chaque « elements » (résumé de la pagination) a sa forme au singulier, accordée par
    // `accorder` ; un nombre suivi d’un nom au pluriel passe par un message ICU `plural`.
    for (const messages of [fr, en]) {
      const toutes = cles(messages);
      const sansSingulier = toutes
        .filter((c) => c.endsWith(".elements"))
        .filter((c) => !toutes.includes(c.replace(/elements$/, "element")));
      expect(sansSingulier).toEqual([]);
      const valeur = (c: string) =>
        String(c.split(".").reduce<unknown>((o, k) => (o as never)[k], messages));
      const nonAccordes = toutes.filter((c) =>
        /\{(nombre|n|total)\} (?!fois\b)\p{L}+s\b/u.test(valeur(c)),
      );
      expect(nonAccordes).toEqual([]);
    }
  });

  it("chaque terme métier a une seule traduction anglaise (lexique, L-02)", () => {
    expect(ecartsLexique(fr, en)).toEqual([]);
  });

  it("recette N1 : « délai cible » partout, jamais « délai du catalogue » (documents du 30/11)", () => {
    const textes = (o: object): string[] =>
      Object.values(o).flatMap((v) => (typeof v === "object" && v ? textes(v) : [String(v)]));
    expect(
      textes(fr).filter((t) => /délai (du|fixé au) catalogue|au catalogue\./i.test(t)),
    ).toEqual([]);
    expect(textes(en).filter((t) => /catalogue time limit/i.test(t))).toEqual([]);
  });

  it("recette N1 : l'aide des relevés reprend le libellé exact du badge « rattachée », sur 2 lignes au plus", () => {
    expect(fr.releves.description).toContain(fr.releves.ligne.decisions.rattache);
    expect(en.releves.description).toContain(en.releves.ligne.decisions.rattache);
    expect(fr.releves.description.length).toBeLessThanOrEqual(200);
    expect(en.releves.description.length).toBeLessThanOrEqual(200);
  });

  it("recette N1 : un seul libellé pour les lignes rapprochées (carte, filtre, colonne)", () => {
    for (const m of [fr, en]) {
      const r = m.releves;
      expect(
        new Set([r.detail.rapprochees, r.detail.filtreRapprochees, r.colonnes.rapprochees]).size,
      ).toBe(1);
    }
  });

  it("recette N1 : une seule formulation pour une référence inconnue", () => {
    expect(fr.releves.ligne.natures.inconnue).toBe(fr.aVerifier.natures.inconnue);
    expect(en.releves.ligne.natures.inconnue).toBe(en.aVerifier.natures.inconnue);
  });
});
