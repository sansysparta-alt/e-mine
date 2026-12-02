// @vitest-environment node
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Les règles d'écran (skill `ecran`, `.claude/skills/ecran/SKILL.md`) ne citent que des noms qui
 * existent : un composant renommé ou supprimé fait échouer ce test, au lieu de laisser une règle
 * périmée guider les écrans suivants.
 */
const RACINE = join(__dirname, "../../..");
const SKILL = join(RACINE, ".claude/skills/ecran/SKILL.md");
const CLAUDE = join(RACINE, "CLAUDE.md");

/** Section « Charte des écrans » de la skill `ecran` (lot 6-ter, déplacée de CLAUDE.md le 02/12). */
function charte(): string {
  const texte = readFileSync(SKILL, "utf8");
  const debut = texte.indexOf("## 3. Charte des écrans");
  const fin = texte.indexOf("\n## ", debut + 1);
  return debut < 0 ? "" : texte.slice(debut, fin < 0 ? undefined : fin);
}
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

describe("charte des écrans de la skill « ecran » (lot 6-ter)", () => {
  it("CLAUDE.md renvoie à la charte de la skill au lieu de la recopier", () => {
    const claude = readFileSync(CLAUDE, "utf8");
    expect(claude).toContain("skill `ecran`, § 3");
    expect(claude).not.toContain("**Identité (I)**");
  });

  it("reprend les règles de recette R1 à R11 et les exigences d'ergonomie E1 à E10", () => {
    const texte = charte();
    expect(texte).not.toBe("");
    const absentes = [
      ...Array.from({ length: 11 }, (_, i) => `R${i + 1}`),
      ...Array.from({ length: 10 }, (_, i) => `E${i + 1}`),
    ].filter((code) => !new RegExp(`\\b${code}\\b`).test(texte));
    expect(absentes).toEqual([]);
  });

  it("donne un code unique à chaque règle (tableau de relecture)", () => {
    const codes = [...charte().matchAll(/^- \*\*([A-Z]\d+) /gm)].map((m) => m[1]!);
    expect(codes.length).toBeGreaterThan(30);
    expect(new Set(codes).size).toBe(codes.length);
  });

  it("la skill renvoie à la charte et demande le tableau de relecture avant la recette", () => {
    const skill = readFileSync(SKILL, "utf8");
    expect(skill).toContain("Charte des écrans");
    expect(skill).toContain("Relecture de la charte avant chaque recette");
  });
});

describe("skill « ecran » : les noms cités existent (L-01)", () => {
  // Lit tout le code source : long quand les tests tournent en parallèle (Turborepo).
  it(
    "chaque composant, fonction ou prop cité est présent dans le code",
    { timeout: 30_000 },
    () => {
      const code = SOURCES.flatMap((d) => fichiers(d, /\.(tsx?|java)$/))
        .filter((f) => !/\.test\.tsx?$/.test(f))
        .map((f) => readFileSync(f, "utf8"))
        .join("\n");
      // Noms de skills (`ecran`) : ce ne sont pas des noms de code.
      const absents = nomsCites(readFileSync(SKILL, "utf8") + charte())
        .filter((nom) => nom !== "ecran")
        .filter((nom) => !new RegExp(`\\b${nom}\\b`).test(code));
      expect(absents).toEqual([]);
    },
  );

  it("la revue avant la PR lance le sous-agent relecteur-ecrans", () => {
    expect(readFileSync(SKILL, "utf8")).toContain("relecteur-ecrans");
  });

  it("les fonctions de gouvernance citées existent en base", () => {
    const sql = fichiers(MIGRATIONS, /\.sql$/)
      .map((f) => readFileSync(f, "utf8"))
      .join("\n");
    for (const prefixe of ["fn_proposer_", "fn_decider_"]) expect(sql).toContain(prefixe);
  });
});

/**
 * Sous-agent `relecteur-ecrans` (`.claude/agents/relecteur-ecrans.md`) : il relit les captures
 * (L-01, L-09). Il reste en lecture seule, sur Sonnet, et ne cite que des fichiers qui existent.
 */
describe("sous-agent « relecteur-ecrans » (L-01)", () => {
  const AGENT = join(RACINE, ".claude/agents/relecteur-ecrans.md");
  const texte = readFileSync(AGENT, "utf8");
  const entete = texte.split("---")[1] ?? "";

  it("est déclaré sur Sonnet, en lecture seule", () => {
    expect(entete).toMatch(/^name: relecteur-ecrans$/m);
    expect(entete).toMatch(/^model: sonnet$/m);
    const outils = (/^tools: (.+)$/m.exec(entete)?.[1] ?? "").split(",").map((o) => o.trim());
    expect(outils.sort()).toEqual(["Glob", "Grep", "Read"]);
  });

  it("chaque fichier cité existe", () => {
    const chemins = [
      ...texte.matchAll(/`((?:\.claude|apps|packages|docs)\/[^`*<]+\.(?:md|ts|json))`/g),
    ];
    expect(chemins.length).toBeGreaterThan(0);
    const absents = chemins.map((m) => m[1]!).filter((c) => !existsSync(join(RACINE, c)));
    expect(absents).toEqual([]);
  });
});
