// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Les règles d'écran (skill `ecran`, `.claude/skills/ecran/SKILL.md`) ne citent que des noms qui
 * existent : un composant renommé ou supprimé fait échouer ce test, au lieu de laisser une règle
 * périmée guider les écrans suivants.
 */
const RACINE = join(__dirname, "../../..");
const SKILL = join(RACINE, ".claude/skills/ecran/SKILL.md");
const SOURCES = ["packages/ui/src", "apps/app/src", "apps/web/src", "api/src/main/java"];
/** Fonctions SQL citées par préfixe (`fn_proposer_*`) : cherchées dans les migrations. */
const MIGRATIONS = "api/src/main/resources/db/migration";

function fichiers(dossier: string, extensions: RegExp): string[] {
  return readdirSync(join(RACINE, dossier), { recursive: true, encoding: "utf8" })
    .filter((f) => extensions.test(f) && !f.includes("node_modules"))
    .map((f) => join(RACINE, dossier, f));
}

/** Identifiants de code cités entre accents graves (composants, fonctions, props). */
function nomsCites(texte: string): string[] {
  const noms = [...texte.matchAll(/`([A-Za-z][A-Za-z0-9]+)(?:\(\w*\))?`/g)].map((m) => m[1]!);
  return [...new Set(noms)];
}

describe("skill « ecran » : les noms cités existent (L-01)", () => {
  it("chaque composant, fonction ou prop cité est présent dans le code", () => {
    const code = SOURCES.flatMap((d) => fichiers(d, /\.(tsx?|java)$/))
      .filter((f) => !/\.test\.tsx?$/.test(f))
      .map((f) => readFileSync(f, "utf8"))
      .join("\n");
    const absents = nomsCites(readFileSync(SKILL, "utf8")).filter(
      (nom) => !new RegExp(`\\b${nom}\\b`).test(code),
    );
    expect(absents).toEqual([]);
  });

  it("les fonctions de gouvernance citées existent en base", () => {
    const sql = fichiers(MIGRATIONS, /\.sql$/)
      .map((f) => readFileSync(f, "utf8"))
      .join("\n");
    for (const prefixe of ["fn_proposer_", "fn_decider_"]) expect(sql).toContain(prefixe);
  });
});
