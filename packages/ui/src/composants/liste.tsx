import { ArrowDown, ArrowUp, ArrowUpDown, Eye } from "lucide-react";
import type { ComponentType, MouseEvent, ReactNode } from "react";
import { cn } from "../cn";

/** Composant de lien fourni par l'application (par exemple `next/link`), `<a>` par défaut. */
export type ComposantLien = ComponentType<{
  href: string;
  className?: string;
  children: ReactNode;
  "aria-current"?: "page" | "step" | "true";
  "aria-label"?: string;
  title?: string;
  onClick?: (e: MouseEvent<HTMLAnchorElement>) => void;
  /** Lien utilisé comme élément de menu (`MenuUtilisateur`). */
  role?: string;
  tabIndex?: number;
  "data-element-menu"?: string;
}>;

const LienParDefaut: ComposantLien = ({ children, ...props }) => <a {...props}>{children}</a>;

export type SensTri = "asc" | "desc";

export type ColonneTableau<T> = {
  cle: string;
  entete: string;
  rendu: (ligne: T) => ReactNode;
  /** Colonne triable : l'en-tête devient un lien vers la liste triée. */
  triable?: boolean;
  alignement?: "gauche" | "droite";
  /** En-tête sur une seule ligne (« Version en vigueur ») : la colonne s'élargit au lieu de couper. */
  enteteSurUneLigne?: boolean;
  /**
   * Cellule contenant ses propres boutons ou liens d'action : placée au-dessus du lien de ligne,
   * elle garde son comportement (règle des lignes cliquables).
   */
  interactive?: boolean;
  /**
   * Colonne Actions (socle, US-11.8) : jamais vide. Quand `rendu` ne propose aucune action
   * (`null`), la cellule affiche ce libellé (« Voir le détail »), lien vers l’adresse de la ligne.
   */
  voirSiVide?: string;
};

/** Lien d’action d’une ligne (« Voir le détail », « Payer ») : cible de 44 px, au-dessus du lien de ligne. */
export const classesActionLigne =
  "relative z-10 inline-flex min-h-11 items-center gap-1 whitespace-nowrap rounded-lg px-2 text-sm font-semibold text-royal hover:bg-ice";

function estVide(contenu: ReactNode): boolean {
  return contenu === null || contenu === undefined || contenu === false || contenu === "";
}

/**
 * Lien étiré (socle) : le lien couvre toute la ligne (pseudo-élément), la ligne entière est donc
 * cliquable tout en restant un vrai lien : Tab, Entrée, Ctrl+clic et clic du milieu (nouvel
 * onglet), lecteurs d'écran. Le conteneur de la ligne doit être en `relative`.
 */
export const classesLienEtire =
  "after:absolute after:inset-0 after:content-[''] focus-visible:outline-none focus-visible:after:outline-3 focus-visible:after:-outline-offset-2 focus-visible:after:outline-azure";

/** Ligne cliquable : survol visible (fond léger, curseur main). */
export const classesLigneCliquable = "relative cursor-pointer hover:bg-fond";

/** Élément d'action d'une ligne cliquable : au-dessus du lien étiré. */
export const classesAuDessusDuLien = "relative z-10";

/** Textes du tri, dans la langue de l'écran (aucun texte français par défaut). */
export type LibellesTri = { croissant: string; decroissant: string; trier: string };

/**
 * Tri : dès qu'une adresse de tri est fournie, les libellés traduits sont obligatoires (ils
 * nomment le sens du tri aux lecteurs d'écran).
 */
export type TriTableau =
  | {
      tri?: { colonne: string; sens: SensTri };
      /** Adresse de la liste triée par cette colonne (sens suivant calculé par l'appelant). */
      lienTri: (colonne: string) => string;
      libellesTri: LibellesTri;
    }
  | { tri?: undefined; lienTri?: undefined; libellesTri?: undefined };

export type TableauDonneesProps<T> = TriTableau & {
  /** Légende lue par les lecteurs d'écran (titre du tableau). */
  legende: string;
  colonnes: ColonneTableau<T>[];
  lignes: T[];
  cleLigne: (ligne: T) => string | number;
  Lien?: ComposantLien;
  /**
   * Adresse de l'élément d'une ligne : la ligne entière devient cliquable (lien étiré sur la
   * première colonne).
   */
  lienLigne?: (ligne: T) => string;
  /**
   * Colonne Actions par défaut (lot 6-bis, R8) : quand le tableau n'en a pas, ajoute « Actions »
   * avec « Voir le détail » (lien vers l'adresse de la ligne). Libellés dans la langue de l'écran.
   */
  voirDetail?: { entete: string; libelle: string };
  /**
   * Passage aux cartes selon la largeur de l'écran (par défaut) ou du conteneur (`conteneur`) :
   * dans une colonne étroite (fiche à deux colonnes), le tableau devient des cartes sans défilement
   * horizontal ni référence coupée (recette du lot 6-ter).
   */
  adaptation?: "ecran" | "conteneur";
};

/** Classes du tableau selon le mode d'adaptation (noms complets, lus par Tailwind). */
const CLASSES_ADAPTATION = {
  ecran: {
    racine: "",
    entete: "sm:table-header-group",
    ligne: "sm:table-row sm:p-0",
    survol: "sm:hover:bg-fond",
    cellule: "sm:table-cell sm:px-4 sm:py-3",
    droite: "sm:text-right",
    intitule: "sm:hidden",
  },
  conteneur: {
    racine: "@container",
    entete: "@2xl:table-header-group",
    ligne: "@2xl:table-row @2xl:p-0",
    survol: "@2xl:hover:bg-fond",
    cellule: "@2xl:table-cell @2xl:px-4 @2xl:py-3",
    droite: "@2xl:text-right",
    intitule: "@2xl:hidden",
  },
} as const;

/**
 * Tableau de données du socle. Grand écran : tableau classique, en-têtes triables (`aria-sort`).
 * Mobile : chaque ligne devient une carte, chaque cellule précédée de son intitulé. Un seul
 * tableau dans le DOM (pas de doublon pour les lecteurs d'écran). Avec `lienLigne`, la ligne
 * entière ouvre l'élément (lien étiré).
 */
export function TableauDonnees<T>({
  legende,
  colonnes: colonnesDemandees,
  lignes,
  cleLigne,
  tri,
  lienTri,
  libellesTri,
  voirDetail,
  Lien = LienParDefaut,
  lienLigne,
  adaptation = "ecran",
}: TableauDonneesProps<T>) {
  const a = CLASSES_ADAPTATION[adaptation];
  const colonnes: ColonneTableau<T>[] =
    voirDetail && lienLigne && !colonnesDemandees.some((c) => c.cle === "actions")
      ? [
          ...colonnesDemandees,
          {
            cle: "actions",
            entete: voirDetail.entete,
            interactive: true,
            rendu: () => null,
            voirSiVide: voirDetail.libelle,
          },
        ]
      : colonnesDemandees;
  return (
    // Références insécables (US-11.8) : un tableau plus large que sa colonne défile dans sa carte
    // au lieu de déborder sur le contenu voisin.
    <div className={cn("overflow-x-auto rounded-carte border border-bordure bg-white", a.racine)}>
      <table className="w-full border-collapse text-left">
        <caption className="sr-only">{legende}</caption>
        <thead className={cn("hidden border-b border-bordure bg-fond", a.entete)}>
          <tr>
            {colonnes.map((c) => {
              const actif = tri?.colonne === c.cle;
              const sens = actif ? tri?.sens : undefined;
              const Icone = sens === "asc" ? ArrowUp : sens === "desc" ? ArrowDown : ArrowUpDown;
              return (
                <th
                  key={c.cle}
                  scope="col"
                  aria-sort={
                    actif
                      ? sens === "asc"
                        ? "ascending"
                        : "descending"
                      : c.triable
                        ? "none"
                        : undefined
                  }
                  className={cn(
                    "px-4 py-3 text-sm font-semibold text-texte-doux",
                    c.alignement === "droite" && "text-right",
                    c.enteteSurUneLigne && "whitespace-nowrap",
                  )}
                >
                  {c.triable && lienTri && libellesTri ? (
                    <Lien
                      href={lienTri(c.cle)}
                      className="inline-flex min-h-11 items-center gap-1.5 hover:text-royal"
                      aria-label={`${libellesTri.trier} ${c.entete}${
                        actif
                          ? `, ${sens === "asc" ? libellesTri.croissant : libellesTri.decroissant}`
                          : ""
                      }`}
                    >
                      {c.entete}
                      <Icone aria-hidden="true" className={cn("size-4", !actif && "opacity-50")} />
                    </Lien>
                  ) : (
                    c.entete
                  )}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {lignes.map((ligne) => (
            <tr
              key={cleLigne(ligne)}
              className={cn(
                "block border-b border-bordure px-4 py-3 last:border-b-0",
                a.ligne,
                lienLigne ? classesLigneCliquable : a.survol,
              )}
            >
              {colonnes.map((c, i) => (
                <td
                  key={c.cle}
                  className={cn(
                    // `flex-wrap` : dans une carte étroite (320 px), la valeur passe sous son
                    // intitulé au lieu de dépasser (référence insécable coupée).
                    "flex flex-wrap gap-x-3 gap-y-0.5 py-1",
                    a.cellule,
                    c.alignement === "droite" && cn(a.droite, "tabular-nums"),
                    i === 0 && "font-semibold",
                  )}
                >
                  <span
                    aria-hidden="true"
                    className={cn("w-28 shrink-0 text-sm font-normal text-texte-doux", a.intitule)}
                  >
                    {c.entete}
                  </span>
                  <span
                    className={cn("min-w-0 grow basis-36", c.interactive && classesAuDessusDuLien)}
                  >
                    {celluleTableau(c, ligne, i === 0, lienLigne, Lien)}
                  </span>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function celluleTableau<T>(
  c: ColonneTableau<T>,
  ligne: T,
  premiere: boolean,
  lienLigne: ((ligne: T) => string) | undefined,
  Lien: ComposantLien,
): ReactNode {
  const contenu = c.rendu(ligne);
  if (c.voirSiVide && lienLigne && estVide(contenu)) {
    return (
      <Lien href={lienLigne(ligne)} className={classesActionLigne}>
        <Eye aria-hidden="true" className="size-4" />
        {c.voirSiVide}
      </Lien>
    );
  }
  return premiere && lienLigne ? (
    <Lien
      href={lienLigne(ligne)}
      className={cn("text-royal underline-offset-4 hover:underline", classesLienEtire)}
    >
      {contenu}
    </Lien>
  ) : (
    contenu
  );
}

export type OptionFiltre = {
  valeur: string;
  libelle: string;
  href: string;
  actif: boolean;
  /** Nombre d'éléments correspondants, affiché après le libellé. */
  nombre?: number;
};

/** Filtres en pastilles (liens) : la valeur active est annoncée (`aria-current`). */
export function FiltresPastilles({
  libelle,
  options,
  Lien = LienParDefaut,
  fin,
  variante = "pastilles",
  griserSiVide = false,
  compact = false,
}: {
  libelle: string;
  options: OptionFiltre[];
  Lien?: ComposantLien;
  /** Élément ajouté au bout de la rangée (ex. « Plus de filtres »), aligné sur les pastilles. */
  fin?: ReactNode;
  /**
   * « onglets » : choix exclusif et court (période d'un tableau de bord) sur une seule ligne, même
   * à 375 px (lot 6-ter) ; « pastilles » : filtres d'une liste, qui passent à la ligne.
   */
  variante?: "pastilles" | "onglets";
  /** Une pastille sans résultat (nombre 0) et non choisie est grisée et ne mène nulle part. */
  griserSiVide?: boolean;
  /** Pastilles plus basses à l'ordinateur (44 px conservés au tactile) : listes denses. */
  compact?: boolean;
}) {
  if (variante === "onglets") {
    return (
      <nav aria-label={libelle} className="w-full sm:w-auto">
        <ul className="flex w-full rounded-lg border border-bordure bg-white p-1 sm:w-auto">
          {options.map((o) => (
            <li key={o.valeur} className="flex flex-1 sm:flex-none">
              <Lien
                href={o.href}
                aria-current={o.actif ? "true" : undefined}
                className={cn(
                  "flex min-h-11 flex-1 items-center justify-center rounded-md px-2 text-center text-sm leading-tight font-semibold sm:px-3",
                  o.actif ? "bg-navy text-white" : "text-texte hover:bg-ice",
                )}
              >
                {o.libelle}
              </Lien>
            </li>
          ))}
        </ul>
      </nav>
    );
  }
  return (
    <nav aria-label={libelle}>
      <ul className="flex flex-wrap gap-2">
        {options.map((o) => {
          const contenu = (
            <>
              {o.libelle}
              {o.nombre !== undefined ? (
                <span
                  className={cn(
                    "ml-2 rounded-full px-2 text-xs",
                    o.actif ? "bg-white/20 text-white" : "bg-fond text-texte-doux",
                  )}
                >
                  {o.nombre}
                </span>
              ) : null}
            </>
          );
          const forme = cn(
            "inline-flex min-h-11 items-center rounded-full border px-4 text-sm font-semibold",
            compact && "md:min-h-8 md:px-3",
          );
          if (griserSiVide && o.nombre === 0 && !o.actif) {
            return (
              <li key={o.valeur}>
                <span
                  aria-disabled="true"
                  className={cn(
                    forme,
                    "cursor-not-allowed border-bordure bg-fond text-texte-doux/70",
                  )}
                >
                  {contenu}
                </span>
              </li>
            );
          }
          return (
            <li key={o.valeur}>
              <Lien
                href={o.href}
                aria-current={o.actif ? "true" : undefined}
                className={cn(
                  forme,
                  o.actif
                    ? "border-navy bg-navy text-white"
                    : "border-bordure bg-white text-texte hover:border-royal",
                )}
              >
                {contenu}
              </Lien>
            </li>
          );
        })}
        {fin ? <li className="relative">{fin}</li> : null}
      </ul>
    </nav>
  );
}
