"use server";

import {
  consulterJournal,
  listerAVerifier,
  listerDemandes,
  listerMesSignalements,
  listerRemboursements,
  listerSignalementsADecider,
} from "@emine/api-client";
import { formaterDate, formaterDateHeure, formaterGnf } from "@emine/ui";
import { getLocale, getTranslations } from "next-intl/server";
import { presentationStatut } from "@/composants/demande/statut";
import { presentationSignalement } from "@/composants/delivrance/presentation-signalement";
import { libelleDocument } from "@/composants/referentiels";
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
            documents.find((x) => x.code === d.typeDocumentCode),
            langue,
            d.typeDocumentCode,
          ),
          tStatut(`${p.profil}.${p.cle}`),
          [`${d.demandeur.prenom} ${d.demandeur.nom}`, d.demandeur.organisation]
            .filter(Boolean)
            .join(" · "),
          d.deposeLe ? formaterDate(d.deposeLe) : "",
        ];
      }),
    };
  });
}

/** « Remboursements » du Directeur ou du Responsable fiscal, filtre de statut de l'écran. */
export async function exporterRemboursements(
  statut?: string,
): Promise<ResultatAction<DonneesExport>> {
  return exporter(async () => {
    const [t, tR, options, moi] = await Promise.all([
      getTranslations("exports.colonnes"),
      getTranslations("remboursements"),
      optionsApi(),
      chargerMoi(),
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
        formaterGnf(r.montantGnf),
        tR(`statuts.${presentationStatutRemboursement(r.statut, profil, r.aTraiterParMoi).cle}`),
        r.demandePar ?? "",
        formaterDate(r.demandeLe),
        r.referenceOrdre ?? "",
      ]),
    };
  });
}

/** « À vérifier » du Responsable fiscal. */
export async function exporterAVerifier(): Promise<ResultatAction<DonneesExport>> {
  return exporter(async () => {
    const [t, tV, options] = await Promise.all([
      getTranslations("exports.colonnes"),
      getTranslations("aVerifier"),
      optionsApi(),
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
        formaterDate(e.dateOperation),
        formaterGnf(e.montantGnf),
        e.referencePaiement ?? "",
        e.numeroDemande ?? "",
        formaterDate(e.signaleLe),
      ]),
    };
  });
}

/** « Signalements » à décider par le signataire, ou ceux de la Brigade (en cours, traités). */
export async function exporterSignalements(
  source: "a-decider" | "en-cours" | "traites",
): Promise<ResultatAction<DonneesExport>> {
  return exporter(async () => {
    const [t, tS, options] = await Promise.all([
      getTranslations("exports.colonnes"),
      getTranslations("delivrance.signalements.statuts"),
      optionsApi(),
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
        formaterDate(s.signaleLe),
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
        formaterDateHeure(e.date),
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
