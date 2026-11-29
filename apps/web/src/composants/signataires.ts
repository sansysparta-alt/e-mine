import { CLES_SIGNATAIRES } from "@emine/ui";

type Traduire = { (cle: string): string; has(cle: string): boolean };

/** Intitulé officiel du signataire (R10) ; repli : le titre de la base. */
export function libelleSignataire(titre: string, t: Traduire): string {
  const cle = CLES_SIGNATAIRES[titre];
  return cle && t.has(`signataires.${cle}`) ? t(`signataires.${cle}`) : titre;
}
