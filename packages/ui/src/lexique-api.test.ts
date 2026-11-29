// @vitest-environment node
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { ecartsLexique } from "./lexique";

/**
 * Le lexique anglais (L-02) vaut aussi pour les textes envoyés par l'API : e-mails, SMS et
 * messages d'erreur (`api/src/main/resources/messages`). Contrôlé ici pour garder une seule liste
 * de termes, partagée avec les deux applications.
 */
const DOSSIER = join(__dirname, "../../../api/src/main/resources/messages");

function lireProprietes(fichier: string): Record<string, string> {
  const texte = readFileSync(join(DOSSIER, fichier), "utf8");
  const resultat: Record<string, string> = {};
  for (const ligne of texte.split(/\r?\n/)) {
    if (!ligne.trim() || ligne.startsWith("#")) continue;
    const separateur = ligne.indexOf("=");
    resultat[ligne.slice(0, separateur).trim()] = ligne.slice(separateur + 1);
  }
  return resultat;
}

describe("lexique anglais des textes de l'API (L-02)", () => {
  it.each(["notifications", "erreurs"])("%s_en.properties suit le lexique", (nom) => {
    const fr = lireProprietes(`${nom}.properties`);
    const en = lireProprietes(`${nom}_en.properties`);
    expect(ecartsLexique(fr, en)).toEqual([]);
  });
});
