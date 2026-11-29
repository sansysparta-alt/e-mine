// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import en from "../messages/en.json";
import fr from "../messages/fr.json";

/**
 * Leçon de recette L-12 (`docs/09-lecons-recette.md`) : une valeur que la base peut écrire et que
 * l'écran affiche a son libellé en français et en anglais. Les valeurs sont lues dans les
 * migrations (dernière version d'une contrainte CHECK, ou type énuméré et ses ajouts) : une valeur
 * ajoutée par une migration sans libellé fait échouer ce test, au lieu d'afficher une clé.
 * Une nouvelle colonne affichée par un écran s'ajoute à `LIBELLES`.
 */
const LIBELLES: { source: { contrainte: string } | { type: string }; messages: string }[] = [
  { source: { contrainte: "ligne_releve_decision_check" }, messages: "releves.ligne.decisions" },
  { source: { type: "statut_ligne_releve" }, messages: "releves.ligne.statuts" },
];

const DOSSIER = join(__dirname, "../../../api/src/main/resources/db/migration");

/** Migrations dans l'ordre de Flyway (V1, V2… V10), commentaires SQL retirés. */
function migrations(): string[] {
  return readdirSync(DOSSIER)
    .filter((f) => /^V\d+__.*\.sql$/.test(f))
    .sort((a, b) => Number(a.slice(1, a.indexOf("__"))) - Number(b.slice(1, b.indexOf("__"))))
    .map((f) => readFileSync(join(DOSSIER, f), "utf8").replace(/--.*$/gm, ""));
}

function valeursEntreQuotes(liste: string): string[] {
  return [...liste.matchAll(/'([^']+)'/g)].map((m) => m[1]!);
}

function valeursDe(source: { contrainte: string } | { type: string }): string[] {
  const sql = migrations().join("\n");
  if ("contrainte" in source) {
    const definitions = [
      ...sql.matchAll(
        new RegExp(`ADD CONSTRAINT ${source.contrainte}\\s+CHECK \\(\\w+ IN \\(([^)]*)\\)`, "g"),
      ),
    ];
    return valeursEntreQuotes(definitions.at(-1)?.[1] ?? "");
  }
  const creation = new RegExp(`CREATE TYPE (?:\\w+\\.)?${source.type} AS ENUM \\(([^)]*)\\)`).exec(
    sql,
  );
  const ajouts = [
    ...sql.matchAll(
      new RegExp(
        `ALTER TYPE (?:\\w+\\.)?${source.type} ADD VALUE (?:IF NOT EXISTS )?'([^']+)'`,
        "g",
      ),
    ),
  ].map((m) => m[1]!);
  return [...valeursEntreQuotes(creation?.[1] ?? ""), ...ajouts];
}

function libelle(messages: object, chemin: string): unknown {
  return chemin.split(".").reduce<unknown>((o, k) => (o as Record<string, unknown>)?.[k], messages);
}

describe("chaque valeur écrite par la base a son libellé (L-12)", () => {
  it.each(LIBELLES)("$messages", ({ source, messages }) => {
    const valeurs = valeursDe(source);
    expect(valeurs.length, "valeurs introuvables dans les migrations").toBeGreaterThan(0);
    for (const [langue, fichier] of [
      ["fr", fr],
      ["en", en],
    ] as const) {
      const manquantes = valeurs.filter(
        (v) => typeof libelle(fichier, `${messages}.${v}`) !== "string",
      );
      expect(manquantes, `libellés manquants (${langue})`).toEqual([]);
    }
  });
});
