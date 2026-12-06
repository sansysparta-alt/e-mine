import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import fr from "../messages/fr.json";

/**
 * Contrôles statiques du socle, sur le code source : des erreurs que les tests de composants (jsdom)
 * ne voient pas, mais qui cassent une page à l'exécution.
 */
const SRC = resolve(__dirname);

function fichiers(dossier: string): string[] {
  return readdirSync(dossier, { recursive: true, encoding: "utf8" })
    .filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f))
    .map((f) => join(dossier, f));
}

const SOURCES = fichiers(SRC).map((chemin) => ({ chemin, texte: readFileSync(chemin, "utf8") }));
const estClient = (texte: string) => /^\s*["']use client["']/.test(texte);
const relatif = (chemin: string) => chemin.slice(SRC.length + 1).replaceAll("\\", "/");

function existe(cle: string): boolean {
  let noeud: unknown = fr;
  for (const partie of cle.split(".")) {
    if (typeof noeud !== "object" || noeud === null || !(partie in noeud)) return false;
    noeud = (noeud as Record<string, unknown>)[partie];
  }
  return true;
}

describe("socle : contrôles du code source", () => {
  it("après une action, la page et le gabarit sont actualisés ensemble (lot 6-bis, R1)", () => {
    // `actualiser(router)` relit la page ET les pastilles, la cloche, les compteurs ; un
    // `router.refresh()` seul laisserait le menu en retard. Seul le changement de langue y échappe.
    const fautifs = SOURCES.filter(
      ({ chemin, texte }) =>
        texte.includes("router.refresh()") &&
        !relatif(chemin).startsWith("composants/session/") &&
        relatif(chemin) !== "composants/actualisation.ts",
    ).map(({ chemin }) => relatif(chemin));
    expect(fautifs).toEqual([]);
  });

  it("chaque texte appelé par une clé écrite en toutes lettres existe dans messages/fr.json", () => {
    const manquants: string[] = [];
    for (const { chemin, texte } of SOURCES) {
      // Un fichier peut déclarer plusieurs `t` (une par fonction) : chaque appel se rattache à la
      // déclaration la plus proche qui le précède.
      const declarations = [
        ...texte.matchAll(
          /const (\w+) = (?:await )?(?:useTranslations|getTranslations)\(\s*(?:"([^"]*)")?\s*\)/g,
        ),
      ].map((m) => ({ variable: m[1]!, espace: m[2] ?? "", position: m.index }));
      for (const variable of new Set(declarations.map((d) => d.variable))) {
        for (const m of texte.matchAll(new RegExp(`\\b${variable}\\(\\s*"([\\w.]+)"`, "g"))) {
          const portee = declarations
            .filter((d) => d.variable === variable && d.position < m.index)
            .at(-1);
          if (!portee) continue;
          const cle = portee.espace ? `${portee.espace}.${m[1]}` : m[1]!;
          // Une clé testée par `.has(…)` avant usage peut manquer volontairement.
          if (texte.includes(`${variable}.has("${m[1]}")`)) continue;
          if (!existe(cle)) manquants.push(`${relatif(chemin)} : ${cle}`);
        }
      }
    }
    expect(manquants).toEqual([]);
  });

  it("aucun écran ne remet la bande nationale pleine largeur : le gabarit porte le drapeau (I1)", () => {
    const fautifs = SOURCES.filter(({ texte }) => /BandeNationale|bg-guinee-/.test(texte)).map(
      ({ chemin }) => relatif(chemin),
    );
    expect(fautifs).toEqual([]);
  });

  it("un module serveur n'appelle aucune fonction exportée par un module client", () => {
    const resoudre = (depuis: string, source: string): string | null => {
      const base = source.startsWith("@/")
        ? join(SRC, source.slice(2))
        : source.startsWith(".")
          ? resolve(dirname(depuis), source)
          : null;
      if (!base) return null;
      for (const suffixe of [".ts", ".tsx", "/index.ts", "/index.tsx"]) {
        if (existsSync(base + suffixe)) return base + suffixe;
      }
      return null;
    };
    const fautifs: string[] = [];
    for (const { chemin, texte } of SOURCES.filter((s) => !estClient(s.texte))) {
      for (const m of texte.matchAll(/import\s*\{([^}]*)\}\s*from\s*"([^"]+)"/g)) {
        const cible = resoudre(chemin, m[2]!);
        if (!cible || !estClient(readFileSync(cible, "utf8"))) continue;
        // Un composant (Majuscule) se rend, un type s'efface ; une fonction ou une constante
        // ordinaire n'est, côté serveur, qu'une référence client inutilisable.
        const valeurs = m[1]!
          .split(",")
          .map((n) => n.trim())
          .filter((n) => n && !n.startsWith("type ") && /^[a-z]/.test(n));
        for (const nom of valeurs) fautifs.push(`${relatif(chemin)} : ${nom} (${relatif(cible)})`);
      }
    }
    expect(fautifs).toEqual([]);
  });
});

/**
 * L-28 : un écran ne recrée pas un composant qui existe. Toute pièce jointe passe par
 * `SectionPieces` (consulter, remplacer, retirer, glisser-déposer, erreurs) ; seuls ces écrans ont
 * un champ fichier propre, pour une autre raison (import d'un relevé, preuve de virement, copie
 * d'un avis ou du décret d'un acteur sans compte, L7-Q8). Un nouveau champ fichier ailleurs : réutiliser `SectionPieces` (le faire évoluer si
 * besoin), ou justifier l'exception en l'ajoutant ici.
 */
describe("socle : un seul composant de pièces jointes (L-28)", () => {
  const AUTORISES = [
    "composants/demande/section-pieces.tsx",
    "composants/instruction/circuit-instances.tsx",
    "composants/instruction/titre-presidentiel.tsx",
    "composants/paiement/declaration-virement.tsx",
    "composants/releve/import-releve.tsx",
  ];
  it("aucun hook d'état dans un fichier sans « use client » (L-37)", () => {
    // Un Server Component qui importe un fichier à hooks sans directive ne compile pas : l'espace
    // connecté répond 500 alors que les tests de composants restent verts.
    const HOOKS = /\b(useState|useEffect|useRef|useReducer|useTransition|useCallback|useMemo)\(/;
    const fautifs = SOURCES.filter(
      (f) =>
        /\.tsx?$/.test(f.chemin) &&
        !/\.test\./.test(f.chemin) &&
        HOOKS.test(f.texte) &&
        !estClient(f.texte),
    ).map((f) => relatif(f.chemin));
    expect(fautifs).toEqual([]);
  });

  it("« Annuler » est un lien secondaire, jamais un second bouton à bordure (B2)", () => {
    const boutons = /<Bouton(?:(?!<\/Bouton>).)*?<\/Bouton>/gs;
    const fautifs = SOURCES.filter((f) =>
      (f.texte.match(boutons) ?? []).some(
        (b) => b.includes('variante="secondaire"') && /\{t\("(?:[a-z]+\.)?annuler"\)\}/.test(b),
      ),
    ).map((f) => relatif(f.chemin));
    expect(fautifs).toEqual([]);
  });

  it("aucun champ fichier hors des composants prévus", () => {
    const hors = SOURCES.filter((s) => /type=["']file["']/.test(s.texte))
      .map((s) => relatif(s.chemin))
      .filter((c) => !AUTORISES.includes(c));
    expect(hors).toEqual([]);
  });
});

/**
 * L-30 : un texte ne promet pas une notification qui n'existe pas (« vous serez prévenu »). Chaque
 * message de la liste ci-dessous a été vérifié : la notification correspondante existe (module
 * `notification`). Une nouvelle promesse ne passe qu'une fois sa notification livrée et la clé
 * ajoutée ici ; sinon, dire où consulter la décision (« revenez sur cette page »).
 */
describe("socle : aucune promesse de notification sans notification (L-30)", () => {
  const PROMESSE =
    /serez prévenu|vous préviendr|sera informé|serez informé|sera prévenu|serez averti|sera averti|sont informés|en sera informé|vous serez notifié|recevrez une notification/i;
  const VERIFIEES = new Set([
    "tableauDeBord.aFaire.videAide",
    "detail.etape.demandeurAttenteGuichet",
    "detail.etape.demandeurPaiementVerification",
    "paiement.retour.issue.payeDroits.texte",
    "paiement.retour.issue.payeComplementDroits.texte",
    "paiement.enVerificationTexte",
    "instruction.recevabilite.dialogue.explication",
    "instruction.complement.demande.explication",
    "instruction.complement.sansReponse.dialogue.explication",
    "detailPaiement.virementDeclare.texte",
    "remboursements.actions.executer.effet",
    "organisation.etat.aVerifier",
  ]);
  function promesses(noeud: unknown, chemin = ""): string[] {
    if (typeof noeud === "string") return PROMESSE.test(noeud) ? [chemin] : [];
    if (typeof noeud !== "object" || noeud === null) return [];
    return Object.entries(noeud).flatMap(([k, v]) => promesses(v, chemin ? `${chemin}.${k}` : k));
  }
  it("seules les promesses vérifiées subsistent", () => {
    expect(promesses(fr).filter((c) => !VERIFIEES.has(c))).toEqual([]);
  });
});
