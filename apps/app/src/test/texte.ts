/**
 * Cherche un élément par son texte complet, même découpé en plusieurs éléments (une référence
 * insécable dans une phrase, lot 6-bis R3) : l'élément le plus profond dont le texte est exact.
 */
export function texteComplet(attendu: string) {
  return (_: string, element: Element | null): boolean =>
    element?.textContent === attendu &&
    [...element.children].every((enfant) => enfant.textContent !== attendu);
}
