// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";

/**
 * Garde L-36 : tout appel d'un format du socle (`formaterGnf`, `formaterDate`…) passe la langue
 * d'affichage. Sans elle, le français s'affiche en anglais (« 5 000 000 GNF » au lieu de
 * « 5,000,000 GNF », « à » au lieu de « at »). Une langue écrite en dur (« fr ») est refusée aussi :
 * la langue vient de `useLocale()` (client) ou de `getLocale()` (serveur).
 */
const RACINE = join(__dirname, "../../..");
const SOURCES = ["apps/app/src", "apps/web/src", "packages/ui/src"];

/** Nombre d'arguments attendu, langue comprise (la langue est le dernier obligatoire). */
const FORMATS: Record<string, { attendus: number }> = {
  formaterGnf: { attendus: 2 },
  formaterGnfSigne: { attendus: 3 },
  formaterGnfAbrege: { attendus: 2 },
  formaterNombre: { attendus: 2 },
  formaterSuperficie: { attendus: 2 },
  formaterDate: { attendus: 2 },
  formaterHeure: { attendus: 2 },
  formaterDateHeure: { attendus: 2 },
  formaterMois: { attendus: 2 },
  formaterTaille: { attendus: 2 },
};

function sources(dossier: string): string[] {
  const resultat: string[] = [];
  for (const e of readdirSync(dossier, { withFileTypes: true })) {
    if (e.name === "node_modules" || e.name === ".next") continue;
    const chemin = join(dossier, e.name);
    if (e.isDirectory()) resultat.push(...sources(chemin));
    else if (/\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name) && e.name !== "format.ts") {
      resultat.push(chemin);
    }
  }
  return resultat;
}

/** Appels fautifs d'un texte source : « fichier:ligne appel ». */
export function appelsSansLangue(nom: string, texte: string): string[] {
  const fichier = ts.createSourceFile(nom, texte, ts.ScriptTarget.Latest, true);
  const fautes: string[] = [];
  const visiter = (noeud: ts.Node) => {
    if (ts.isCallExpression(noeud) && ts.isIdentifier(noeud.expression)) {
      const format = FORMATS[noeud.expression.text];
      if (format) {
        const ligne = fichier.getLineAndCharacterOfPosition(noeud.getStart()).line + 1;
        const langue = noeud.arguments[format.attendus === 3 ? 2 : 1];
        const enDur = langue;
        if (noeud.arguments.length < format.attendus) {
          fautes.push(`${nom}:${ligne} ${noeud.expression.text} sans langue`);
        } else if (enDur && ts.isStringLiteralLike(enDur)) {
          fautes.push(
            `${nom}:${ligne} ${noeud.expression.text} avec la langue « ${enDur.text} » écrite en dur`,
          );
        }
      }
    }
    ts.forEachChild(noeud, visiter);
  };
  visiter(fichier);
  return fautes;
}

describe("garde L-36 : la langue est passée aux formats", () => {
  it("détecte un appel sans langue ou avec une langue écrite en dur", () => {
    expect(appelsSansLangue("a.ts", "formaterGnf(5)")).toHaveLength(1);
    expect(appelsSansLangue("a.ts", "formaterGnfSigne(5, true)")).toHaveLength(1);
    expect(appelsSansLangue("a.ts", 'formaterNombre(5, "fr", 1)')).toHaveLength(1);
    expect(appelsSansLangue("a.ts", "formaterGnf(5, langue)")).toHaveLength(0);
  });

  it("aucun appel du code ne l'oublie", () => {
    const fautes = SOURCES.flatMap((d) =>
      sources(join(RACINE, d)).flatMap((f) =>
        appelsSansLangue(f.slice(RACINE.length + 1), readFileSync(f, "utf8")),
      ),
    );
    expect(fautes).toEqual([]);
  });
});
