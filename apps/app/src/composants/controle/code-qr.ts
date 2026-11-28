/**
 * Code de vérification contenu dans un QR de document délivré (lot 6-bis) : le QR porte l'adresse
 * publique `…/verifier/<code>`, où le code est un identifiant de 32 caractères hexadécimaux. On
 * accepte l'adresse entière, collée ou scannée, ou le code seul ; sinon `null` (recherche par numéro).
 */
export function codeDuQr(texte: string): string | null {
  const t = texte.trim();
  const dansAdresse = /\/verifier\/([0-9a-f]{32})(?:[/?#]|$)/i.exec(t);
  if (dansAdresse?.[1]) return dansAdresse[1].toLowerCase();
  return /^[0-9a-f]{32}$/i.test(t) ? t.toLowerCase() : null;
}
