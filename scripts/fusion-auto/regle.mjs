// Règle de fusion automatique des PR (tech/fusion-auto-docs).
//
// Seule une PR qui ne touche QUE des fichiers sous docs/ et vise main est fusionnée
// automatiquement, une fois la CI obligatoire verte (règle « main » du dépôt). Tout le reste
// (code, migrations, données de démo, catalogue du décret, outillage, CI) attend la recette
// du porteur et sa fusion manuelle.
//
// Utilisation dans le workflow : node scripts/fusion-auto/regle.mjs < contexte.json
// Sortie standard : « auto » ou « manuel » ; la raison va sur la sortie d'erreur.

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export const BASE_PROTEGEE = "main";
export const ETIQUETTE_MANUELLE = "fusion-manuelle";
const RACINE_DOCUMENTATION = "docs/";

/** Vrai si le chemin est un fichier sous docs/ (sensible à la casse, sans « .. »). */
export function estDocumentation(chemin) {
  return (
    typeof chemin === "string" &&
    chemin.startsWith(RACINE_DOCUMENTATION) &&
    chemin.length > RACINE_DOCUMENTATION.length &&
    !chemin.split("/").includes("..")
  );
}

/**
 * Décide si la fusion automatique peut être activée.
 *
 * @param {object} contexte
 * @param {string} contexte.base branche visée par la PR
 * @param {{filename: string, previous_filename?: string}[]} contexte.fichiers fichiers de la PR
 *   (API « pulls/:n/files » ; un fichier déplacé porte aussi son ancien chemin)
 * @param {number} contexte.nombreFichiersAnnonce nombre de fichiers annoncé par la PR
 * @param {string[]} [contexte.etiquettes]
 * @param {boolean} [contexte.brouillon]
 * @param {boolean} [contexte.depuisFork]
 * @returns {{fusionAuto: boolean, raison: string}}
 */
export function deciderFusionAuto({
  base,
  fichiers,
  nombreFichiersAnnonce,
  etiquettes = [],
  brouillon = false,
  depuisFork = false,
}) {
  const manuel = (raison) => ({ fusionAuto: false, raison });

  if (depuisFork) return manuel("PR venue d'un fork");
  if (base !== BASE_PROTEGEE)
    return manuel(`base « ${base} » : seule ${BASE_PROTEGEE} est protégée`);
  if (brouillon) return manuel("PR en brouillon");
  if (etiquettes.includes(ETIQUETTE_MANUELLE)) return manuel(`étiquette ${ETIQUETTE_MANUELLE}`);
  if (!Array.isArray(fichiers) || fichiers.length === 0) return manuel("aucun fichier lu");
  // L'API plafonne la liste des fichiers : une liste incomplète ne prouve rien.
  if (fichiers.length !== nombreFichiersAnnonce) {
    return manuel(`liste incomplète (${fichiers.length} lus sur ${nombreFichiersAnnonce})`);
  }

  for (const { filename, previous_filename: ancien } of fichiers) {
    if (!estDocumentation(filename)) return manuel(`fichier hors docs/ : ${filename}`);
    if (ancien !== undefined && ancien !== null && !estDocumentation(ancien)) {
      return manuel(`fichier déplacé depuis l'extérieur de docs/ : ${ancien}`);
    }
  }
  return { fusionAuto: true, raison: `${fichiers.length} fichier(s), tous sous docs/` };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { fusionAuto, raison } = deciderFusionAuto(JSON.parse(readFileSync(0, "utf8")));
  console.error(`Décision : ${fusionAuto ? "fusion automatique" : "fusion manuelle"} (${raison})`);
  console.log(fusionAuto ? "auto" : "manuel");
}
