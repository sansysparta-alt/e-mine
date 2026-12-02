/**
 * Texte de l'action attendue du signataire, **une variante par état** (leçon L-21) : un texte
 * d'aide fixe ne doit jamais contredire l'écran. On n'évoque les pièces jointes que s'il y en a ;
 * après un avis conforme défavorable (Comité technique des titres, US-02.13), seul le rejet motivé
 * est proposé, et le texte le dit.
 */
export type CleEtapeSignataire =
  | "signataireDecider"
  | "signataireDeciderPieces"
  | "signataireRejetSeul"
  | "signataireRejetSeulPieces";

export function cleEtapeSignataire(p: {
  pieces: number;
  favorablePossible: boolean;
}): CleEtapeSignataire {
  const base = p.favorablePossible ? "signataireDecider" : "signataireRejetSeul";
  return p.pieces > 0 ? `${base}Pieces` : base;
}
