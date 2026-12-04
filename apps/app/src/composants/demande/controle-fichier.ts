/** Contrôle d'un fichier avant envoi, commun aux pièces d'une demande et d'une organisation. */
/** 10 Mo, comme l'API (DOC-002 au-delà). */
export const TAILLE_MAX_OCTETS = 10 * 1024 * 1024;
const TYPES_ACCEPTES = ["application/pdf", "image/jpeg", "image/png"];
const EXTENSIONS = /\.(pdf|jpe?g|png)$/i;
/** Libellé enregistré pour une pièce supplémentaire (facultative). */
export const AUTRE_PIECE = "Autre pièce";

/** Contrôle côté navigateur (l'API refait le contrôle, par la signature du fichier). */
export function controlerFichier(f: { name: string; size: number; type: string }): string | null {
  if (f.size > TAILLE_MAX_OCTETS) return "DOC-002";
  if (f.size === 0 || !(TYPES_ACCEPTES.includes(f.type) || EXTENSIONS.test(f.name))) {
    return "DOC-001";
  }
  return null;
}
