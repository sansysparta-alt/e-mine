"use client";

import type {
  DemandeDto,
  PieceDto,
  PrefectureDto,
  SubstanceDto,
  TypeDocumentDto,
} from "@emine/api-client";
import {
  Alerte,
  Bouton,
  Carte,
  classesChamp,
  formaterGnf,
  formaterHeure,
  formaterSuperficie,
} from "@emine/ui";
import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { libelleDocument, libellesPieces } from "../referentiels";
import { type ReactNode, useCallback, useEffect, useRef, useState, useTransition } from "react";
import { useForm, useWatch } from "react-hook-form";
import type { ResultatAction } from "@/serveur/erreurs-formulaire";
import {
  CHAMPS_PAR_ETAPE,
  depuisDemande,
  type Etape,
  ETAPES,
  schemaBrouillon,
  type ValeursBrouillon,
} from "./schema";
import { AbandonnerBrouillon } from "./abandonner-brouillon";
import { DepotDemande } from "./depot-demande";
import { IndicateurEtapes } from "./indicateur-etapes";
import {
  cleSaisie,
  ecrireSaisie,
  effacerSaisie,
  lireSaisie,
  memesValeurs,
} from "./sauvegarde-locale";
import { SectionPieces } from "./section-pieces";

/** Délai de l'enregistrement automatique du brouillon (US-03.1). */
export const DELAI_ENREGISTREMENT_MS = 30_000;

export type Demandeur = { prenom: string; nom: string; email: string; organisation: string | null };

export type FormulaireDemandeProps = {
  demande: DemandeDto | null;
  demandeur: Demandeur;
  documents: TypeDocumentDto[];
  prefectures: PrefectureDto[];
  substances: SubstanceDto[];
  typeInitial?: string;
  /** Étape à rouvrir (paramètre `?etape=` de l'adresse) : un remontage ne ramène pas à l'étape 1. */
  etapeInitiale?: Etape;
  enregistrer: (id: number | null, v: ValeursBrouillon) => Promise<ResultatAction<DemandeDto>>;
  deposer: (id: number, declaration: boolean) => Promise<ResultatAction<DemandeDto>>;
  /** Ce qui manque à l'organisation du demandeur pour ce type de document (US-01.9). */
  lireManquesOrganisation?: (typeDocument: string) => Promise<string[]>;
  /** Pièces déjà jointes au brouillon (lues côté serveur). */
  piecesInitiales?: PieceDto[];
};

type Etat =
  | { nature: "repos" }
  | { nature: "enregistrement" }
  | { nature: "enregistre"; a: Date }
  | { nature: "erreur"; code: string; message: string };

/**
 * Formulaire guidé de demande (US-03.1) : Demandeur, Document, Pièces, Récapitulatif. Le brouillon
 * est enregistré à chaque changement de section et automatiquement toutes les 30 s s'il a changé.
 */
export function FormulaireDemande(props: FormulaireDemandeProps) {
  const { demandeur, documents, prefectures, substances, enregistrer } = props;
  const langue = useLocale();
  const t = useTranslations("demande");
  const router = useRouter();
  const [demande, setDemande] = useState<DemandeDto | null>(props.demande);
  const [etape, setEtape] = useState<Etape>(
    props.demande ? (props.etapeInitiale ?? "document") : "document",
  );
  const [etat, setEtat] = useState<Etat>({ nature: "repos" });
  const [pieces, setPieces] = useState<PieceDto[]>(props.piecesInitiales ?? []);
  const [enCours, demarrer] = useTransition();
  const titreEtape = useRef<HTMLHeadingElement>(null);

  const formulaire = useForm<ValeursBrouillon>({
    resolver: zodResolver(schemaBrouillon),
    defaultValues: depuisDemande(props.demande, props.typeInitial ?? ""),
    mode: "onTouched",
  });
  const { control, register, formState, getValues, trigger, reset, setError } = formulaire;
  const codeDocument = useWatch({ control, name: "typeDocumentCode" });
  const document = documents.find((d) => d.code === codeDocument);
  const { lireManquesOrganisation } = props;
  const [manquesOrganisation, setManquesOrganisation] = useState<string[]>([]);
  useEffect(() => {
    if (!lireManquesOrganisation || !codeDocument) return;
    let actif = true;
    void lireManquesOrganisation(codeDocument).then((m) => actif && setManquesOrganisation(m));
    return () => {
      actif = false;
    };
  }, [lireManquesOrganisation, codeDocument]);

  // Saisie en cours gardée dans l'onglet (sessionStorage) : jamais perdue si la session expire ou
  // si la page est rechargée ; restaurée à l'ouverture si elle diffère de la version enregistrée.
  const cleCourante = useRef(cleSaisie(demandeur.email, props.demande?.id ?? null));
  const [restauree, setRestauree] = useState(false);
  useEffect(() => {
    const locale = lireSaisie(cleCourante.current);
    if (locale && !memesValeurs(locale, getValues())) {
      reset(locale, { keepDefaultValues: true });
      setRestauree(true);
    }
    const abonnement = formulaire.subscribe({
      formState: { values: true },
      callback: ({ values }) => ecrireSaisie(cleCourante.current, values as ValeursBrouillon),
    });
    return abonnement;
  }, [formulaire, getValues, reset]);

  // Première sauvegarde depuis « /demandes/nouvelle » : navigation voulue vers l'adresse du brouillon,
  // avec l'étape cible (`?etape=`). La page serveur recharge la demande et ses pièces, puis rouvre
  // cette étape : le remontage est prévu, jamais un retour à l'étape « Document ».
  const sauvegarder = useCallback(
    async (cible: Etape = "document"): Promise<boolean> => {
      const valeurs = getValues();
      setEtat({ nature: "enregistrement" });
      const resultat = await enregistrer(demande?.id ?? null, valeurs);
      if (!resultat.ok) {
        for (const c of resultat.erreur.champs) {
          if (c.champ in valeurs) {
            setError(c.champ as keyof ValeursBrouillon, { message: c.message });
          }
        }
        setEtat({ nature: "erreur", code: resultat.erreur.code, message: resultat.erreur.message });
        return false;
      }
      setDemande(resultat.valeur);
      reset(valeurs, { keepValues: true });
      effacerSaisie(cleCourante.current, cleSaisie(demandeur.email, null));
      cleCourante.current = cleSaisie(demandeur.email, resultat.valeur.id);
      setRestauree(false);
      setEtat({ nature: "enregistre", a: new Date() });
      if (demande === null) {
        router.replace(
          `/demandes/${resultat.valeur.id}/modifier${cible === "document" ? "" : `?etape=${cible}`}`,
        );
      }
      return true;
    },
    [demande, demandeur.email, enregistrer, getValues, reset, router, setError],
  );

  // L'état « modifié » est lu pendant le rendu (abonnement de React Hook Form), puis gardé dans une
  // référence pour la minuterie d'enregistrement automatique.
  const modifie = formState.isDirty;
  const etatMinuterie = useRef({ modifie, enCours });
  useEffect(() => {
    etatMinuterie.current = { modifie, enCours };
  }, [modifie, enCours]);

  // Enregistrement automatique toutes les 30 s, seulement si le brouillon existe et a changé.
  useEffect(() => {
    if (!demande) return;
    const minuterie = setInterval(() => {
      const { modifie: aEnregistrer, enCours: occupe } = etatMinuterie.current;
      if (aEnregistrer && !occupe) {
        void trigger(CHAMPS_PAR_ETAPE.document).then((valide) => {
          if (valide) void sauvegarder();
        });
      }
    }, DELAI_ENREGISTREMENT_MS);
    return () => clearInterval(minuterie);
  }, [demande, sauvegarder, trigger]);

  // Au changement de section (pas au premier affichage), le focus va sur son titre.
  const premierAffichage = useRef(true);
  useEffect(() => {
    if (premierAffichage.current) {
      premierAffichage.current = false;
      return;
    }
    titreEtape.current?.focus();
  }, [etape]);

  function allerA(cible: Etape) {
    demarrer(async () => {
      const avance = ETAPES.indexOf(cible) > ETAPES.indexOf(etape);
      if (etape === "document" && (demande === null ? avance : modifie)) {
        if (!(await trigger(CHAMPS_PAR_ETAPE.document))) return;
        const premiereSauvegarde = demande === null;
        if (!(await sauvegarder(cible))) return;
        // Navigation vers le brouillon en cours : la page rouvre elle-même l'étape cible (`?etape=`) ;
        // changer d'étape ici ferait afficher les pièces avant le remontage, et la saisie serait perdue.
        if (premiereSauvegarde) return;
      }
      setEtape(cible);
    });
  }

  const index = ETAPES.indexOf(etape);
  const precedente = ETAPES[index - 1];
  const suivante = ETAPES[index + 1];
  const accessible = (e: Etape) => e === "document" || demande !== null;
  const piecesCompletes =
    document !== undefined &&
    document.piecesRequises.every((r) => pieces.some((p) => p.typePiece === r));
  /** Une étape est faite quand ce qu'elle demande est enregistré (pas seulement visitée). */
  const faite = (e: Etape) =>
    e === "document" ? demande !== null : e === "pieces" ? piecesCompletes : false;

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (suivante) allerA(suivante);
      }}
      className="flex flex-col gap-6"
    >
      <IndicateurEtapes
        titre={t("etapes.titre")}
        etapes={ETAPES.map((e) => ({
          cle: e,
          libelle: t(`etapes.${e}`),
          etat: e === etape ? "courante" : faite(e) ? "faite" : "a-venir",
          accessible: accessible(e),
        }))}
        libellesEtat={{
          faite: t("etapes.etatFaite"),
          courante: t("etapes.etatCourante"),
          "a-venir": t("etapes.etatAVenir"),
        }}
        surChoix={(e) => allerA(e as Etape)}
        desactive={enCours}
      />

      {restauree ? (
        <Alerte nature="info" titre={t("restauration.titre")}>
          {t("restauration.texte")}
        </Alerte>
      ) : null}
      <EtatEnregistrement etat={etat} />

      <Carte>
        <h2 ref={titreEtape} tabIndex={-1} className="mb-4 text-2xl outline-none">
          {t(`etapes.${etape}`)}
        </h2>

        {etape === "document" ? (
          <div className="flex flex-col gap-5">
            <p className="text-sm text-texte-doux">{t("champObligatoire")}</p>
            <Champ
              id="typeDocumentCode"
              libelle={t("document.type")}
              obligatoire
              erreur={formState.errors.typeDocumentCode?.message}
            >
              <select
                id="typeDocumentCode"
                {...register("typeDocumentCode")}
                className={classesChamp}
                aria-required="true"
                aria-invalid={formState.errors.typeDocumentCode ? true : undefined}
                aria-describedby={
                  formState.errors.typeDocumentCode ? "typeDocumentCode-erreur" : undefined
                }
              >
                <option value="">{t("document.choisir")}</option>
                {documents.map((d) => (
                  <option key={d.code} value={d.code}>
                    {libelleDocument(d, langue)} ({d.sigle})
                  </option>
                ))}
              </select>
            </Champ>
            {document ? <ResumeDocument document={document} /> : null}
            <Champ
              id="prefectureId"
              libelle={t("document.prefecture")}
              facultatif={t("facultatif")}
            >
              <select id="prefectureId" {...register("prefectureId")} className={classesChamp}>
                <option value="">{t("document.nonPrecise")}</option>
                {prefectures.map((p) => (
                  <option key={p.id} value={String(p.id)}>
                    {p.nom} ({p.region})
                  </option>
                ))}
              </select>
            </Champ>
            <Champ
              id="substanceCode"
              libelle={t("document.substance")}
              facultatif={t("facultatif")}
            >
              <select id="substanceCode" {...register("substanceCode")} className={classesChamp}>
                <option value="">{t("document.nonPrecise")}</option>
                {substances.map((s) => (
                  <option key={s.code} value={s.code}>
                    {langue === "en" && s.libelleEn ? s.libelleEn : s.libelleFr}
                  </option>
                ))}
              </select>
            </Champ>
            <Champ
              id="superficieHa"
              libelle={t("document.superficie")}
              facultatif={t("facultatif")}
              aide={t("document.superficieAide")}
              erreur={formState.errors.superficieHa?.message}
            >
              <input
                id="superficieHa"
                inputMode="decimal"
                autoComplete="off"
                {...register("superficieHa")}
                className={`${classesChamp} max-w-xs`}
                aria-invalid={formState.errors.superficieHa ? true : undefined}
                aria-describedby={`superficieHa-aide${formState.errors.superficieHa ? " superficieHa-erreur" : ""}`}
              />
            </Champ>
          </div>
        ) : null}

        {etape === "pieces" && demande && document ? (
          <SectionPieces
            demandeId={demande.id}
            piecesRequises={document.piecesRequises}
            libelles={libellesPieces(document, langue)}
            surChangement={setPieces}
          />
        ) : null}

        {etape === "recapitulatif" && demande && document ? (
          <div className="flex flex-col gap-5">
            <dl className="grid grid-cols-1 gap-x-6 gap-y-2 sm:grid-cols-[auto_1fr]">
              <dt className="font-semibold">{t("demandeur.nom")}</dt>
              <dd>
                {demandeur.prenom} {demandeur.nom}
                {demandeur.organisation ? ` · ${demandeur.organisation}` : ""}
              </dd>
              <dt className="font-semibold">{t("document.type")}</dt>
              <dd>
                {libelleDocument(document, langue)} ({document.sigle})
              </dd>
              <dt className="font-semibold">{t("document.prefecture")}</dt>
              <dd>{demande.prefectureNom ?? t("document.nonPrecise")}</dd>
              <dt className="font-semibold">{t("document.substance")}</dt>
              <dd>{demande.substanceLibelle ?? t("document.nonPrecise")}</dd>
              <dt className="font-semibold">{t("document.superficie")}</dt>
              <dd>
                {demande.superficieHa == null
                  ? t("document.nonPrecise")
                  : formaterSuperficie(demande.superficieHa, langue)}
              </dd>
              <dt className="font-semibold">{t("document.aPayer")}</dt>
              <dd>
                {document.tarifs.aPayerAuDepotGnf == null
                  ? t("document.gratuit")
                  : formaterGnf(document.tarifs.aPayerAuDepotGnf, langue)}
              </dd>
            </dl>
            <DepotDemande
              demande={demande}
              piecesRequises={document.piecesRequises}
              pieces={pieces}
              manquesOrganisation={manquesOrganisation}
              deposer={props.deposer}
            />
          </div>
        ) : null}
      </Carte>

      {/* Ordre du DOM = ordre visuel = ordre de tabulation (WCAG 2.4.3) : aucune inversion CSS. */}
      <div className="flex flex-wrap justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          {precedente ? (
            <Bouton
              type="button"
              variante="secondaire"
              onClick={() => allerA(precedente)}
              disabled={enCours}
            >
              {t("precedent")}
            </Bouton>
          ) : null}
          {demande ? <AbandonnerBrouillon demandeId={demande.id} /> : null}
        </div>
        <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row sm:flex-wrap">
          <Bouton
            type="button"
            variante="discret"
            className="w-full sm:w-auto"
            disabled={enCours}
            onClick={() =>
              demarrer(async () => {
                if (await trigger(CHAMPS_PAR_ETAPE.document)) await sauvegarder();
              })
            }
          >
            {t("enregistrer")}
          </Bouton>
          {suivante ? (
            <Bouton type="submit" className="w-full sm:w-auto" disabled={enCours}>
              {t("continuer")}
            </Bouton>
          ) : null}
        </div>
      </div>
    </form>
  );
}

function EtatEnregistrement({ etat }: { etat: Etat }) {
  const langue = useLocale();
  const t = useTranslations("demande");
  if (etat.nature === "erreur") {
    if (etat.code === "AUTH-001") {
      const retour = typeof window === "undefined" ? "/tableau-de-bord" : window.location.pathname;
      return (
        <Alerte nature="avertissement" titre={t("enregistrement.erreurs.AUTH-001")}>
          <p>{t("enregistrement.sessionExpiree")}</p>
          <a
            href={`/api/auth/login?retour=${encodeURIComponent(retour)}`}
            className="mt-2 inline-flex min-h-11 items-center font-semibold text-royal underline"
          >
            {t("enregistrement.reconnecter")}
          </a>
        </Alerte>
      );
    }
    const cle = ["DEM-003", "DEM-005", "VAL-001", "PERM-001", "DEM-002"].includes(etat.code)
      ? etat.code
      : "autre";
    return (
      <Alerte nature="erreur" titre={t(`enregistrement.erreurs.${cle}`)}>
        {etat.message || t("enregistrement.reessayer")}
      </Alerte>
    );
  }
  return (
    <p role="status" className={etat.nature === "repos" ? "sr-only" : "min-h-6 text-texte-doux"}>
      {etat.nature === "enregistrement" ? t("enregistrement.enCours") : null}
      {etat.nature === "enregistre"
        ? t("enregistrement.fait", {
            heure: formaterHeure(etat.a, langue),
          })
        : null}
    </p>
  );
}

function Champ(props: {
  id: string;
  libelle: string;
  facultatif?: string;
  /** Champ obligatoire : astérisque collé au libellé (F1), expliqué une fois en haut. */
  obligatoire?: boolean;
  aide?: string;
  erreur?: string;
  children: ReactNode;
}) {
  const t = useTranslations("demande.erreurs");
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={props.id} className="font-semibold">
        {props.libelle}
        {props.obligatoire ? (
          <>
            {" "}
            <span aria-hidden="true">*</span>
          </>
        ) : null}
        {props.facultatif ? (
          <span className="font-normal text-texte-doux"> ({props.facultatif})</span>
        ) : null}
      </label>
      {props.aide ? (
        <p id={`${props.id}-aide`} className="text-sm text-texte-doux">
          {props.aide}
        </p>
      ) : null}
      {props.children}
      {props.erreur ? (
        <p id={`${props.id}-erreur`} className="font-semibold text-danger">
          {t.has(props.erreur) ? t(props.erreur) : props.erreur}
        </p>
      ) : null}
    </div>
  );
}

function ResumeDocument({ document }: { document: TypeDocumentDto }) {
  const t = useTranslations("demande.document");
  const langue = useLocale();
  return (
    <div className="rounded-lg bg-ice p-4 text-navy">
      <p>
        {t("delai", { jours: document.delaiJours })} ·{" "}
        {document.tarifs.aPayerAuDepotGnf == null
          ? t("gratuit")
          : t("frais", { montant: formaterGnf(document.tarifs.aPayerAuDepotGnf, langue) })}
      </p>
      <p className="mt-2 font-semibold">{t("piecesRequises")}</p>
      <ul className="list-disc pl-6">
        {document.piecesRequises.map((p) => (
          <li key={p}>{libellesPieces(document, langue)[p]}</li>
        ))}
      </ul>
    </div>
  );
}
