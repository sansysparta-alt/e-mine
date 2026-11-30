import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { basename, dirname, join, relative, resolve } from "node:path";

/**
 * Traductions envoyées au navigateur (lot 7, Lighthouse mobile) : chaque fichier de route (page,
 * gabarit, page introuvable) déclare dans `<TraductionsClient espaces={[…]}>` exactement les espaces
 * de noms utilisés par les composants client qu'il affiche. Analyse statique des imports : un
 * module est client s'il commence par « use client » ou s'il est importé par un module client ; un
 * gabarit couvre aussi la page d'erreur de son dossier (affichée sous lui).
 */

const SRC = resolve(__dirname);
const APP = join(SRC, "app");

function fichiersSource(dossier: string): string[] {
  return readdirSync(dossier).flatMap((nom) => {
    const chemin = join(dossier, nom);
    if (statSync(chemin).isDirectory()) return fichiersSource(chemin);
    return /\.(ts|tsx)$/.test(nom) && !/\.test\./.test(nom) ? [chemin] : [];
  });
}

const sources = new Map(fichiersSource(SRC).map((f) => [f, readFileSync(f, "utf8")]));

function resoudre(depuis: string, spec: string): string | null {
  const base = spec.startsWith("@/") ? join(SRC, spec.slice(2)) : resolve(dirname(depuis), spec);
  for (const suffixe of ["", ".tsx", ".ts", "/index.tsx", "/index.ts"]) {
    if (sources.has(base + suffixe)) return base + suffixe;
  }
  return null;
}

function importsDe(fichier: string): string[] {
  const source = sources.get(fichier) ?? "";
  return [...source.matchAll(/(?:from|import)\s*\(?\s*"((?:\.{1,2}\/|@\/)[^"]+)"/g)]
    .map((m) => resoudre(fichier, m[1] ?? ""))
    .filter((f): f is string => f !== null);
}

const estClient = (f: string) => /^\s*["']use client["']/.test(sources.get(f) ?? "");

/** Espaces de noms utilisés par les modules client atteints depuis ces fichiers. */
function espacesClient(depart: string[]): string[] {
  const espaces = new Set<string>();
  const vus = new Set<string>();
  const pile = depart.map((f) => ({ f, client: estClient(f) }));
  while (pile.length > 0) {
    const { f, client } = pile.pop()!;
    const cle = `${f}|${client}`;
    if (vus.has(cle)) continue;
    vus.add(cle);
    if (client) {
      for (const m of (sources.get(f) ?? "").matchAll(/useTranslations\(\s*"([^"]+)"\s*\)/g)) {
        espaces.add((m[1] ?? "").split(".")[0] ?? "");
      }
    }
    for (const i of importsDe(f)) pile.push({ f: i, client: client || estClient(i) });
  }
  return [...espaces].sort();
}

/** Espaces déclarés dans `<TraductionsClient espaces={[…]}>` (vide sans déclaration). */
function espacesDeclares(fichier: string): string[] {
  const m = /espaces=\{\[([^\]]*)\]\}/.exec(sources.get(fichier) ?? "");
  return m ? [...(m[1] ?? "").matchAll(/"([^"]+)"/g)].map((x) => x[1] ?? "").sort() : [];
}

const fichiersDeRoute = [...sources.keys()].filter(
  (f) => f.startsWith(APP) && /^(page|layout|not-found)\.tsx$/.test(basename(f)),
);

describe("traductions envoyées au navigateur (lot 7)", () => {
  it("chaque page et chaque gabarit déclare exactement les espaces de ses composants client", () => {
    const ecarts: string[] = [];
    for (const fichier of fichiersDeRoute) {
      const depart = [fichier];
      const erreur = join(dirname(fichier), "error.tsx");
      if (basename(fichier) === "layout.tsx" && existsSync(erreur)) depart.push(erreur);
      const attendus = espacesClient(depart);
      const declares = espacesDeclares(fichier);
      if (attendus.join() !== declares.join()) {
        ecarts.push(
          `${relative(SRC, fichier)} : déclarer espaces={${JSON.stringify(attendus)}} (aujourd'hui ${JSON.stringify(declares)})`,
        );
      }
    }
    expect(ecarts).toEqual([]);
  });

  it("aucun composant client ne lit toutes les traductions ni un espace calculé", () => {
    const fautifs = [...sources]
      .filter(([, s]) => /useTranslations\(\s*(\)|[^"\s])/.test(s))
      .map(([f]) => relative(SRC, f));
    expect(fautifs).toEqual([]);
  });

  it("le gabarit racine ne fournit plus toutes les traductions", () => {
    const racine = sources.get(join(APP, "layout.tsx")) ?? "";
    expect(racine).not.toMatch(/<NextIntlClientProvider>/);
  });
});
