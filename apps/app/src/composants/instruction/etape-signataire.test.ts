import en from "../../../messages/en.json";
import fr from "../../../messages/fr.json";
import { presentationStatut } from "../demande/statut";
import { cleEtapeSignataire } from "./etape-signataire";

/** Leçon L-21 : une variante de texte par état, jamais un texte d'aide qui contredit l'écran. */
describe("action attendue du signataire : une variante par état (L-21)", () => {
  const etapes = (m: typeof fr) => m.detail.etape as unknown as Record<string, string>;

  it("n'évoque les pièces jointes que s'il y en a", () => {
    expect(cleEtapeSignataire({ pieces: 0, favorablePossible: true })).toBe("signataireDecider");
    expect(cleEtapeSignataire({ pieces: 2, favorablePossible: true })).toBe(
      "signataireDeciderPieces",
    );
    for (const m of [fr, en]) {
      expect(etapes(m).signataireDecider).not.toMatch(/pièces|attachments/);
      expect(etapes(m).signataireRejetSeul).not.toMatch(/pièces|attachments/);
      expect(etapes(m).signataireDeciderPieces).toMatch(/pièces jointes|attachments/);
      expect(etapes(m).signataireRejetSeulPieces).toMatch(/pièces jointes|attachments/);
    }
  });

  it("après un avis conforme défavorable, ne propose que le rejet motivé", () => {
    expect(cleEtapeSignataire({ pieces: 0, favorablePossible: false })).toBe("signataireRejetSeul");
    expect(cleEtapeSignataire({ pieces: 1, favorablePossible: false })).toBe(
      "signataireRejetSeulPieces",
    );
    for (const m of [fr, en]) {
      for (const cle of ["signataireRejetSeul", "signataireRejetSeulPieces"]) {
        expect(etapes(m)[cle] ?? "").not.toMatch(/favorable ou|favourable or/);
        expect(etapes(m)[cle] ?? "").toMatch(/rejet motivé|reasoned rejection/);
      }
    }
    const d = {
      statut: "avis_rendu",
      fraisPayes: true,
      aTraiterParMoi: true,
      etapeCircuit: null,
      avisConformeDefavorable: true,
    };
    expect(presentationStatut(d, true).cle).toBe("aDecider");
    expect(presentationStatut({ ...d, avisConformeDefavorable: false }, true).cle).toBe("aSigner");
  });

  it("le Secrétaire général lit une seule phrase, avec le signataire", () => {
    for (const m of [fr, en]) {
      expect(
        (etapes(m).sgViser ?? "").split(/[.!?](\s|$)/).filter((x) => x.trim().length > 1),
      ).toHaveLength(1);
      expect(etapes(m).sgViser).toContain("{signataire}");
    }
  });

  it("l'aide de la file « Tout » dit l'ordre réel (par échéance)", () => {
    expect(fr.travail.aide.tout).toMatch(/échéance/);
    expect(en.travail.aide.tout).toMatch(/deadline/);
    expect(fr.travail.aide["frais-attendus"]).not.toMatch(/Pour information/);
  });

  it("« À cette étape depuis » n'est pas suivi d'un second « depuis »", () => {
    expect(fr.dates.depuis).not.toMatch(/Depuis/);
    expect(en.dates.depuis).not.toMatch(/Since/);
  });
});
