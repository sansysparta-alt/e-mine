import { ecartsLexique, ecartsTypographie } from "./lexique";

describe("lexique anglais des termes métier (L-02)", () => {
  it("accepte des traductions conformes", () => {
    const fr = {
      a: "Payer les frais de dossier",
      b: "Droits à payer",
      c: "Au guichet",
      d: "Droits",
    };
    const en = {
      a: "Pay the filing fee",
      b: "Duties to pay",
      c: "At the one-stop shop",
      d: "Permissions",
    };
    expect(ecartsLexique(fr, en)).toEqual([]);
  });

  it("signale un terme mal traduit, un terme interdit et un texte resté en français", () => {
    const fr = {
      frais: "Frais de dossier",
      droits: "Payer les droits",
      suivi: "Suivi",
      reste: "Reçu",
    };
    const en = {
      frais: "Application fee",
      droits: "Pay the fees",
      suivi: "Your application",
      reste: "Reçu de paiement",
    };
    const ecarts = ecartsLexique(fr, en);
    expect(ecarts).toHaveLength(5);
    expect(ecarts).toContain("frais : « frais de dossier » se traduit « filing fee »");
    expect(ecarts).toContain("frais : « application » interdit, employer request (demande)");
    expect(ecarts.some((e) => e.startsWith("droits :"))).toBe(true);
    expect(ecarts.some((e) => e.startsWith("suivi :"))).toBe(true);
    expect(ecarts).toContain("reste : texte resté en français");
  });

  it("garde les noms propres et ignore les variables", () => {
    expect(ecartsLexique({ a: "x" }, { a: "Pay {montant} with TrésorPay in Conakry" })).toEqual([]);
  });
});

describe("typographie des textes (charte T3)", () => {
  it("signale apostrophe droite, espace sécable et « e-mail » sécable", () => {
    expect(
      ecartsTypographie({ a: "L'examen : demain", b: "Votre e-mail" }, { a: "Don't" }),
    ).toEqual([
      "fr.a : apostrophe droite, employer ’",
      "fr.a : espace sécable avant « : ; ? ! »",
      "fr.b : « e-mail » sécable",
      "en.a : apostrophe droite, employer ’",
    ]);
  });

  it("accepte la typographie française", () => {
    expect(ecartsTypographie({ a: "L’examen : votre e‑mail" }, { a: "Don’t" })).toEqual([]);
  });
});
