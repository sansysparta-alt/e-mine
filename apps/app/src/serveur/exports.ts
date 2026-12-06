"use server";

import {
  consulterJournal,
  lireEvolutionMensuelle,
  lireIndicateurs,
  listerTypesDocuments,
  listerAVerifier,
  listerDemandes,
  listerFichesDocuments,
  listerMesSignalements,
  listerRemboursements,
  listerSignalementsADecider,
  lireRegistre,
} from "@emine/api-client";
import {
  formaterDate,
  formaterDateHeure,
  formaterGnf,
  formaterGnfAbrege,
  formaterMois,
  formaterNombre,
} from "@emine/ui";
import { fichierRapportPilotage } from "@/composants/tableau-de-bord/fichier-rapport";
import { getLocale, getTranslations } from "next-intl/server";
import { presentationStatut } from "@/composants/demande/statut";
import { presentationSignalement } from "@/composants/delivrance/presentation-signalement";
import { presentationLigne } from "@/composants/catalogue/presentation";
import { libelleDocument, libelleSignataire } from "@/composants/referentiels";
import {
  presentationStatutRemboursement,
  profilRemboursement,
} from "@/composants/remboursement/statut";
import { chargerMoi, chargerReferentiels, optionsApi } from "./donnees";
import { type ResultatAction, versErreurFormulaire } from "./erreurs-formulaire";

/**
 * Export des listes des agents (socle, lot 6-bis R8) : **toute** la liste filtrée (pas la seule
 * page affichée), lue page par page sous les droits de l'agent, avec les libellés, montants et
 * dates de l'écran. L'écran en tire un CSV ou demande le PDF à l'API (`BoutonsExport`).
 */
export type DonneesExport = { colonnes: string[]; lignes: string[][] };

/** Graphique en barres d'une section de rapport (lot 6-ter) : dessiné par l'API, en HTML. */
export type GraphiqueRapport = {
  etiquettes: string[];
  series: { nom: string; valeurs: number[]; libelles: string[] }[];
  /** Barres verticales, une colonne par étiquette (évolution mensuelle, lot 7). */
  vertical: boolean;
};

/** Écran exporté en plusieurs tableaux titrés (tableau de bord). */
export type DonneesRapport = {
  titre: string;
  filtres: string | null;
  /** Langue de l'en-tête officiel et du pied de page du PDF. */
  langue: "fr" | "en";
  /**
   * Sections dans l'ordre de l'écran ; sans colonne : graphique seul ; `annexe` : tableau détaillé
   * placé après les autres sections (lot 7).
   */
  sections: ({ titre: string; graphique?: GraphiqueRapport; annexe: boolean } & DonneesExport)[];
  /** Nom du fichier sans extension (« rapport-pilotage-2026-11 ») ; absent : nom de l'écran. */
  fichier?: string;
};

/** Bornes communes avec l'API (GenerateurTableauPdf) : au-delà, filtrer la liste. */
const LIGNES_MAX = 5000;
const TAILLE = 100;

type Page<T> = { elements: T[]; totalPages: number };

async function toutes<T>(lire: (page: number) => Promise<Page<T>>): Promise<T[]> {
  const elements: T[] = [];
  for (let page = 1; ; page++) {
    const p = await lire(page);
    elements.push(...p.elements);
    if (page >= p.totalPages || elements.length >= LIGNES_MAX) break;
  }
  return elements.slice(0, LIGNES_MAX);
}

async function exporter(
  produire: () => Promise<DonneesExport>,
): Promise<ResultatAction<DonneesExport>> {
  try {
    const moi = await chargerMoi();
    if (!moi.interne) throw new Error("Export réservé aux agents");
    return { ok: true, valeur: await produire() };
  } catch (e) {
    return { ok: false, erreur: versErreurFormulaire(e) };
  }
}

type ParametresDemandes = Omit<
  NonNullable<Parameters<typeof listerDemandes>[0]>,
  "page" | "taille"
>;

/** « Demandes » et « À traiter » de l'agent : mêmes filtres que l'écran. */
export async function exporterDemandes(
  parametres: ParametresDemandes,
): Promise<ResultatAction<DonneesExport>> {
  return exporter(async () => {
    const [t, tStatut, options, { documents }, langue] = await Promise.all([
      getTranslations("exports.colonnes"),
      getTranslations("statutsAffiches"),
      optionsApi(),
      chargerReferentiels(),
      getLocale(),
    ]);
    const demandes = await toutes((page) =>
      listerDemandes({ ...parametres, page, taille: TAILLE }, options).then((r) => r.data),
    );
    return {
      colonnes: [t("demande"), t("document"), t("statut"), t("demandeur"), t("deposeeLe")],
      lignes: demandes.map((d) => {
        const p = presentationStatut(d, true);
        return [
          d.numero ?? "",
          libelleDocument(
            documents.find((x) => x.code === d.typeDocumentCode) ?? {
              libelleFr: d.libelleDocument,
              libelleEn: d.libelleDocumentEn,
            },
            langue,
            d.typeDocumentCode,
          ),
          tStatut(`${p.profil}.${p.cle}`),
          [`${d.demandeur.prenom} ${d.demandeur.nom}`, d.demandeur.organisation]
            .filter(Boolean)
            .join(" · "),
          d.deposeLe ? formaterDate(d.deposeLe, langue) : "",
        ];
      }),
    };
  });
}

/** Catalogue des documents : mêmes filtre et recherche que l'écran, toutes les pages. */
export async function exporterCatalogue(
  filtre: string | undefined,
  q: string | undefined,
): Promise<ResultatAction<DonneesExport>> {
  return exporter(async () => {
    const [t, tCat, tCategories, tStatuts, tReferentiels, options] = await Promise.all([
      getTranslations("catalogue"),
      getTranslations("exports.colonnes"),
      getTranslations("catalogue.categories"),
      getTranslations("catalogue.statuts"),
      getTranslations("referentiels"),
      optionsApi(),
    ]);
    const fiches = await toutes((page) =>
      listerFichesDocuments({ filtre, q, page, taille: TAILLE }, options).then((r) => r.data),
    );
    return {
      colonnes: [
        t("colonnes.document"),
        tCat("categorie"),
        t("colonnes.delai"),
        t("colonnes.signataire"),
        tCat("versionEnVigueur"),
        t("colonnes.statut"),
      ],
      lignes: fiches.map((f) => [
        `${f.sigle} · ${f.libelleFr}`,
        tCategories.has(f.categorie) ? tCategories(f.categorie) : f.categorie,
        t("jours", { n: f.delaiJours }),
        libelleSignataire(f.signataire, tReferentiels),
        String(f.numeroEnVigueur),
        tStatuts(presentationLigne(f).cle),
      ]),
    };
  });
}

/** « Remboursements » du Directeur ou du Responsable fiscal, filtre de statut de l'écran. */
export async function exporterRemboursements(
  statut?: string,
): Promise<ResultatAction<DonneesExport>> {
  return exporter(async () => {
    const [t, tR, options, moi, langue] = await Promise.all([
      getTranslations("exports.colonnes"),
      getTranslations("remboursements"),
      optionsApi(),
      chargerMoi(),
      getLocale(),
    ]);
    const profil = profilRemboursement(moi.permissions);
    const elements = await toutes((page) =>
      listerRemboursements({ statut, page, taille: TAILLE }, options).then((r) => r.data),
    );
    return {
      colonnes: [
        t("remboursement"),
        t("paiement"),
        t("montant"),
        t("statut"),
        t("proposePar"),
        t("proposeLe"),
        t("ordre"),
      ],
      lignes: elements.map((r) => [
        r.numero,
        r.referencePaiement,
        formaterGnf(r.montantGnf, langue),
        tR(`statuts.${presentationStatutRemboursement(r.statut, profil, r.aTraiterParMoi).cle}`),
        r.demandePar ?? "",
        formaterDate(r.demandeLe, langue),
        r.referenceOrdre ?? "",
      ]),
    };
  });
}

/** « À vérifier » du Responsable fiscal. */
export async function exporterAVerifier(): Promise<ResultatAction<DonneesExport>> {
  return exporter(async () => {
    const [t, tV, options, langue] = await Promise.all([
      getTranslations("exports.colonnes"),
      getTranslations("aVerifier"),
      optionsApi(),
      getLocale(),
    ]);
    const elements = await toutes((page) =>
      listerAVerifier({ page, taille: TAILLE }, options).then((r) => r.data),
    );
    return {
      colonnes: [
        t("operation"),
        t("date"),
        t("montant"),
        t("paiement"),
        t("demande"),
        t("signaleLe"),
      ],
      lignes: elements.map((e) => [
        e.type === "ligne" ? e.libelle : tV("paiementEnLigne"),
        formaterDate(e.dateOperation, langue),
        formaterGnf(e.montantGnf, langue),
        e.referencePaiement ?? "",
        e.numeroDemande ?? "",
        formaterDate(e.signaleLe, langue),
      ]),
    };
  });
}

/** Registre de la CPDM ou de la DNM pour une année (US-02.16), avec la recherche de l'écran. */
export async function exporterRegistre(parametres: {
  registre: string;
  annee: number;
  recherche?: string;
}): Promise<ResultatAction<DonneesExport>> {
  return exporter(async () => {
    const [t, tR, options, langue] = await Promise.all([
      getTranslations("exports.colonnes"),
      getTranslations("registres"),
      optionsApi(),
      getLocale(),
    ]);
    const { registre, ...filtres } = parametres;
    const elements = await toutes((page) =>
      lireRegistre(registre, { ...filtres, page, taille: TAILLE }, options).then((r) => r.data),
    );
    return {
      colonnes: [
        t("reference"),
        t("date"),
        t("nature"),
        t("demande"),
        t("document"),
        t("demandeur"),
      ],
      lignes: elements.map((l) => [
        l.reference,
        formaterDateHeure(l.enregistreLe, langue),
        tR.has(`natures.${l.nature}`) ? tR(`natures.${l.nature}`) : l.nature,
        [l.demandeNumero, l.documentNumero].filter(Boolean).join(" · "),
        `${(langue === "en" ? l.libelleEn : null) ?? l.libelleFr} (${l.sigle})`,
        l.demandeur,
      ]),
    };
  });
}

/** « Signalements » à décider par le signataire, ou ceux de la Brigade (en cours, traités). */
export async function exporterSignalements(
  source: "a-decider" | "en-cours" | "traites",
): Promise<ResultatAction<DonneesExport>> {
  return exporter(async () => {
    const [t, tS, options, langue] = await Promise.all([
      getTranslations("exports.colonnes"),
      getTranslations("delivrance.signalements.statuts"),
      optionsApi(),
      getLocale(),
    ]);
    const elements = await toutes((page) =>
      (source === "a-decider"
        ? listerSignalementsADecider({ page, taille: TAILLE }, options)
        : listerMesSignalements({ etat: source, page, taille: TAILLE }, options)
      ).then((r) => r.data),
    );
    return {
      colonnes: [t("document"), t("demande"), t("signaleLe"), t("motif"), t("statut")],
      lignes: elements.map((s) => [
        s.numeroDocument,
        s.numeroDemande ?? "",
        formaterDate(s.signaleLe, langue),
        s.motif,
        tS(presentationSignalement(s).cle),
      ]),
    };
  });
}

type ParametresJournal = Omit<
  NonNullable<Parameters<typeof consulterJournal>[0]>,
  "page" | "taille"
>;

/** « Journal d'audit » de l'administrateur, mêmes filtres que l'écran. */
export async function exporterJournal(
  parametres: ParametresJournal,
): Promise<ResultatAction<DonneesExport>> {
  return exporter(async () => {
    const [t, tA, options, langue] = await Promise.all([
      getTranslations("exports.colonnes"),
      getTranslations("audit"),
      optionsApi(),
      getLocale(),
    ]);
    const elements = await toutes((page) =>
      consulterJournal({ ...parametres, page, taille: TAILLE }, options).then((r) => r.data),
    );
    return {
      colonnes: [t("date"), t("auteur"), t("action"), t("objet")],
      lignes: elements.map((e) => [
        formaterDateHeure(e.date, langue),
        [e.auteur, e.auteurProfil].filter(Boolean).join(" · "),
        [
          tA(`operations.${e.operation}`),
          tA.has(`tables.${e.table}`) ? tA(`tables.${e.table}`) : e.table,
        ].join(" · "),
        (langue === "en" ? e.objetLibelleEn : null) ?? e.objetLibelle ?? e.objetId ?? "",
      ]),
    };
  });
}

/**
 * Tableau de bord de pilotage (Ministre, lot 6 bis) exporté en PDF : chiffres de la période,
 * évolution des 12 derniers mois et répartition par document, lus à l'API et mis en forme comme à
 * l'écran (mêmes libellés et mêmes nombres).
 */
export async function exporterTableauDeBord(
  periode: string,
): Promise<ResultatAction<DonneesRapport>> {
  try {
    const moi = await chargerMoi();
    if (!moi.interne) throw new Error("Export réservé aux agents");
    const options = await optionsApi();
    const langue = await getLocale();
    const t = await getTranslations("tableauDeBord");
    const [indicateurs, evolution, documents] = await Promise.all([
      lireIndicateurs({ periode }, options).then((r) => r.data),
      lireEvolutionMensuelle(options).then((r) => r.data),
      listerTypesDocuments().then((r) => r.data),
    ]);
    const libelles = Object.fromEntries(documents.map((d) => [d.code, libelleDocument(d, langue)]));
    const libellePeriode = t(`periodes.${indicateurs.periode}`);
    const aCeJour = t("periodes.aCeJour");
    const nombre = (n: number) => formaterNombre(n, langue);
    const jours = (j: number | null | undefined) =>
      j == null
        ? t("pilotage.delaiAucun")
        : t("pilotage.delaiValeur", { jours: formaterNombre(j, langue, 1) });
    const taux = (v: number | null | undefined) =>
      v == null ? t("pilotage.delaiAucun") : t("pilotage.dansLeDelaiValeur", { taux: v });
    // Délai moyen par document, le plus long d'abord (comme « Délai moyen par document » à l'écran).
    const avecDelai = indicateurs.parDocument
      .filter((d) => d.delaiMoyenJours != null)
      .sort((a, b) => (b.delaiMoyenJours ?? 0) - (a.delaiMoyenJours ?? 0));
    const dixiemes = (j: number) => Math.round(j * 10);
    return {
      ok: true,
      valeur: {
        // « Rapport de pilotage — Ce mois-ci » : la période est dans le titre, pas redite dessous.
        titre: t("export.titre", { periode: libellePeriode }),
        filtres: null,
        langue: langue === "en" ? "en" : "fr",
        fichier: fichierRapportPilotage(indicateurs.periode, indicateurs.debut, indicateurs.fin),
        // Lot 7 (recette du lot 6-ter, constat 12) : chiffres clés, puis les graphiques (barres
        // verticales pour les 12 mois, encaissements à part : une échelle par graphique), puis les
        // tableaux détaillés en annexe.
        sections: [
          {
            annexe: false,
            titre: t("export.chiffres"),
            colonnes: [t("export.indicateur"), t("export.portee"), t("export.valeur")],
            lignes: [
              [t("guichet.retard"), aCeJour, nombre(indicateurs.enRetard)],
              [t("guichet.proches"), aCeJour, nombre(indicateurs.procheDepassement)],
              [t("pilotage.delivrees"), libellePeriode, nombre(indicateurs.delivrees)],
              [t("pilotage.dansLeDelai"), libellePeriode, taux(indicateurs.tauxDansLeDelai)],
              [t("pilotage.rejetees"), libellePeriode, nombre(indicateurs.rejetees)],
              [t("pilotage.delai"), libellePeriode, jours(indicateurs.delaiMoyenJours)],
              [
                t("pilotage.encaissements"),
                libellePeriode,
                formaterGnf(indicateurs.encaissementsGnf, langue),
              ],
            ],
          },
          {
            annexe: false,
            titre: t("evolution.activite"),
            colonnes: [],
            lignes: [],
            graphique: {
              vertical: true,
              etiquettes: evolution.map((m) => formaterMois(m.mois, langue, true)),
              series: [
                {
                  nom: t("evolution.deposees"),
                  valeurs: evolution.map((m) => m.deposees),
                  libelles: evolution.map((m) => nombre(m.deposees)),
                },
                {
                  nom: t("evolution.delivrees"),
                  valeurs: evolution.map((m) => m.delivrees),
                  libelles: evolution.map((m) => nombre(m.delivrees)),
                },
              ],
            },
          },
          {
            annexe: false,
            titre: t("evolution.encaissements"),
            colonnes: [],
            lignes: [],
            graphique: {
              vertical: true,
              etiquettes: evolution.map((m) => formaterMois(m.mois, langue, true)),
              series: [
                {
                  nom: t("evolution.encaissements"),
                  valeurs: evolution.map((m) => m.encaissementsGnf),
                  libelles: evolution.map((m) => formaterGnfAbrege(m.encaissementsGnf, langue)),
                },
              ],
            },
          },
          ...(avecDelai.length > 0
            ? [
                {
                  annexe: false,
                  titre: t("delais.titre"),
                  colonnes: [],
                  lignes: [],
                  graphique: {
                    vertical: false,
                    etiquettes: avecDelai.map((d) => libelles[d.code] ?? d.code),
                    series: [
                      {
                        nom: t("delais.moyen"),
                        valeurs: avecDelai.map((d) => dixiemes(d.delaiMoyenJours ?? 0)),
                        libelles: avecDelai.map((d) => jours(d.delaiMoyenJours)),
                      },
                      {
                        nom: t("delais.catalogue"),
                        valeurs: avecDelai.map((d) => dixiemes(d.delaiJours)),
                        libelles: avecDelai.map((d) =>
                          t("repartition.jours", { jours: d.delaiJours }),
                        ),
                      },
                    ],
                  },
                },
              ]
            : []),
          {
            annexe: true,
            titre: t("evolution.titre"),
            colonnes: [
              t("evolution.mois"),
              t("evolution.deposees"),
              t("evolution.delivrees"),
              t("evolution.encaissements"),
            ],
            lignes: evolution.map((m) => [
              formaterMois(m.mois, langue),
              nombre(m.deposees),
              nombre(m.delivrees),
              formaterGnf(m.encaissementsGnf, langue),
            ]),
          },
          {
            annexe: true,
            titre: t("repartition.titre"),
            colonnes: [
              t("repartition.colonnes.document"),
              t("export.delaiCatalogue"),
              t("repartition.colonnes.enCours"),
              t("repartition.colonnes.enRetard"),
              t("repartition.colonnes.delivrees"),
              t("repartition.colonnes.dansLeDelai"),
              t("repartition.colonnes.rejetees"),
              t("repartition.colonnes.delai"),
              t("repartition.colonnes.encaissements"),
            ],
            lignes: indicateurs.parDocument.map((d) => [
              libelles[d.code] ?? d.code,
              t("repartition.jours", { jours: d.delaiJours }),
              nombre(d.enCours),
              nombre(d.enRetard),
              nombre(d.delivrees),
              taux(d.tauxDansLeDelai),
              nombre(d.rejetees),
              jours(d.delaiMoyenJours),
              formaterGnf(d.encaissementsGnf, langue),
            ]),
          },
        ],
      },
    };
  } catch (e) {
    return { ok: false, erreur: versErreurFormulaire(e) };
  }
}
