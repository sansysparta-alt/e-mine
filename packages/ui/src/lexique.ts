/**
 * Lexique anglais des termes métier (leçon de recette L-02, `docs/09-lecons-recette.md`) : un même
 * terme français a une seule traduction dans l'application et sur le site public. Vérifié par les
 * tests `messages.test.ts` des deux applications ; un terme nouveau s'ajoute ici et dans
 * `docs/06-glossaire.md`.
 */
export type RegleLexique = {
  /** Terme français, cherché dans le texte français. */
  fr: RegExp;
  /** Terme français écrit en clair dans le message d'erreur du test. */
  terme: string;
  /** Traduction attendue dans le texte anglais correspondant. */
  en: RegExp;
  /** Traduction écrite en clair dans le message d'erreur du test. */
  traduction: string;
};

export const LEXIQUE: RegleLexique[] = [
  {
    fr: /frais de dossier/i,
    terme: "frais de dossier",
    en: /filing fee/i,
    traduction: "filing fee",
  },
  // « Droits » : 2e paiement (duties) ; dans l'administration, droits d'accès (permissions).
  {
    fr: /\bdroits?\b/i,
    terme: "droits",
    en: /\bdut(y|ies)\b|\bpermissions?\b/i,
    traduction: "duties",
  },
  { fr: /\bguichet\b/i, terme: "guichet", en: /one-stop shop/i, traduction: "one-stop shop" },
];

/** Traductions à ne jamais employer, quel que soit le texte français. */
export const TERMES_INTERDITS_EN: { terme: RegExp; libelle: string; employer: string }[] = [
  { terme: /\bapplications?\b/i, libelle: "application", employer: "request (demande)" },
  { terme: /\bfront desk\b/i, libelle: "front desk", employer: "one-stop shop (guichet)" },
];

/** Noms propres qui gardent leurs accents en anglais. */
const NOMS_PROPRES = [/TrésorPay/g, /Guinée/g, /Conakry/g];

/** Marques d'un texte resté en français dans le fichier anglais. */
const MARQUES_FRANCAIS = /[éèêàùçô]|\b(le|la|les|des|du|une|votre|vos|est|pour|avec)\b/;

function aplatir(objet: object, prefixe = "", resultat: Record<string, string> = {}) {
  for (const [cle, valeur] of Object.entries(objet)) {
    const chemin = `${prefixe}${cle}`;
    if (typeof valeur === "object" && valeur !== null) aplatir(valeur, `${chemin}.`, resultat);
    else resultat[chemin] = String(valeur);
  }
  return resultat;
}

/** Variables ICU retirées avant comparaison : `{montant}`, `{n, plural, …}` gardent leur texte. */
function sansVariables(texte: string): string {
  return texte.replace(/\{\w+(, \w+)?[,}]/g, " ");
}

/**
 * Écarts au lexique entre deux fichiers de messages (clé, termes en cause) ; un tableau vide si
 * tout est conforme. Les clés (identifiants techniques) ne sont pas contrôlées, seulement les
 * textes affichés.
 */
export function ecartsLexique(fr: object, en: object): string[] {
  const textesFr = aplatir(fr);
  const textesEn = aplatir(en);
  const ecarts: string[] = [];
  for (const [cle, texteEn] of Object.entries(textesEn)) {
    const texteFr = textesFr[cle] ?? "";
    for (const regle of LEXIQUE) {
      if (regle.fr.test(texteFr) && !regle.en.test(texteEn)) {
        ecarts.push(`${cle} : « ${regle.terme} » se traduit « ${regle.traduction} »`);
      }
    }
    for (const { terme, libelle, employer } of TERMES_INTERDITS_EN) {
      if (terme.test(texteEn))
        ecarts.push(`${cle} : « ${libelle} » interdit, employer ${employer}`);
    }
    const nettoye = NOMS_PROPRES.reduce((t, nom) => t.replace(nom, ""), sansVariables(texteEn));
    if (MARQUES_FRANCAIS.test(nettoye)) ecarts.push(`${cle} : texte resté en français`);
  }
  return ecarts;
}

/**
 * Typographie des textes affichés (charte T3, recette du lot 6-ter) : apostrophe ’ en français et
 * en anglais ; en français, espace insécable avant « : ; ? ! » ; « e‑mail » insécable (trait
 * d'union insécable U+2011) dans les deux langues, pour ne jamais le couper en fin de ligne.
 * Rend la liste des écarts (vide si tout est conforme).
 */
export function ecartsTypographie(fr: object, en: object): string[] {
  const ecarts: string[] = [];
  for (const [langue, messages] of [
    ["fr", fr],
    ["en", en],
  ] as const) {
    for (const [cle, texte] of Object.entries(aplatir(messages))) {
      if (texte.includes("'")) ecarts.push(`${langue}.${cle} : apostrophe droite, employer ’`);
      if (/\be-mail/i.test(texte)) ecarts.push(`${langue}.${cle} : « e-mail » sécable`);
      if (langue === "fr" && /\S [:;?!]/.test(texte))
        ecarts.push(`${langue}.${cle} : espace sécable avant « : ; ? ! »`);
    }
  }
  return ecarts;
}
