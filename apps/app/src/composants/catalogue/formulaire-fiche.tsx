"use client";

import type {
  PropositionCreeeDto,
  PropositionDto,
  TarifAVenirDto,
  VersionDto,
} from "@emine/api-client";
import {
  Alerte,
  Bouton,
  CaseACocher,
  Carte,
  ChampMontant,
  classesChamp,
  formaterSaisieMontant,
} from "@emine/ui";
import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { useForm, useWatch } from "react-hook-form";
import { z } from "zod";
import type { ResultatAction } from "@/serveur/erreurs-formulaire";
import { actualiser } from "@/composants/actualisation";

/** Bornes communes avec l'API (FicheDocumentController, V18). */
export const BORNES_FICHE = {
  libelleMin: 3,
  libelleMax: 150,
  delaiMax: 365,
  piecesMax: 20,
  pieceMax: 200,
  motifMin: 10,
  motifMax: 2000,
  montantMax: 1_000_000_000_000,
} as const;

/** Pièces saisies une par ligne, sans ligne vide ni doublon (comme l'API). */
export function lignesPieces(texte: string): string[] {
  const vues = new Set<string>();
  const pieces: string[] = [];
  for (const brute of texte.split(/\r?\n/)) {
    const p = brute.trim().replace(/\s+/g, " ");
    if (!p || vues.has(p.toLowerCase())) continue;
    vues.add(p.toLowerCase());
    pieces.push(p);
  }
  return pieces;
}

/**
 * Pièces en anglais (US-02.9) : une ligne par pièce française, dans le même ordre, ou aucune (repli
 * sur le français). Les lignes vides comptent : la traduction suit la liste française ligne à ligne.
 */
export function lignesPiecesEn(texte: string): string[] {
  const lignes = texte.split(/\r?\n/).map((l) => l.trim().replace(/\s+/g, " "));
  while (lignes.length && lignes[lignes.length - 1] === "") lignes.pop();
  return lignes.every((l) => l === "") ? [] : lignes;
}

/** Montant du barème en GNF entiers (vide si le document n'a pas cet objet de paiement). */
// Saisi avec des espaces (« 4 500 000 », R4) : comparé sans eux.
const montant = z
  .string()
  .transform((v) => v.replace(/\s/g, ""))
  .refine(
    (v) =>
      v === "" || (/^\d{1,13}$/.test(v) && Number(v) > 0 && Number(v) <= BORNES_FICHE.montantMax),
  );

/** Objets du barème (US-02.3), dans l'ordre d'affichage. */
export const OBJETS_BAREME = [
  { champ: "fraisDossierGnf", objet: "FRAIS_DOSSIER" },
  { champ: "droitsGnf", objet: "DROITS" },
  { champ: "attestationGnf", objet: "ATTESTATION" },
] as const;

/**
 * Barème de référence du formulaire : le dernier montant approuvé de chaque objet, y compris un
 * montant à venir (une nouvelle proposition ne doit pas l'annuler par mégarde).
 */
export function baremeApprouve(
  enVigueur: VersionDto,
  aVenir: TarifAVenirDto[],
): Record<(typeof OBJETS_BAREME)[number]["champ"], number | null> {
  const dernier = (objet: string) =>
    aVenir
      .filter((x) => x.objet === objet)
      .sort((a, b) => b.dateEffet.localeCompare(a.dateEffet))[0]?.montantGnf;
  return {
    fraisDossierGnf: dernier("FRAIS_DOSSIER") ?? enVigueur.fraisDossierGnf ?? null,
    droitsGnf: dernier("DROITS") ?? enVigueur.droitsGnf ?? null,
    attestationGnf: dernier("ATTESTATION") ?? enVigueur.attestationGnf ?? null,
  };
}

/** Catégories du catalogue selon le décret D/2014/012 (V44), dans l'ordre d'affichage. */
export const CATEGORIES_FICHE = [
  "TITRES_CPDM",
  "AUTORISATIONS_DNM",
  "EXPLOSIFS",
  "AUTRES",
] as const;
/** Services qui tiennent un registre. */
export const REGISTRES_FICHE = ["CPDM", "DNM"] as const;

export const schemaFiche = z
  .object({
    sigle: z
      .string()
      .trim()
      .regex(/^[A-Z]{2,5}(-[A-Z]{1,4})?$/)
      // Préfixes des numéros de demande et de paiement (V49).
      .refine((v) => !["DEM", "PAY", "REC", "RMB"].includes(v)),
    categorie: z.enum(CATEGORIES_FICHE),
    serviceRegistre: z.enum(REGISTRES_FICHE),
    valeursProvisoires: z.boolean(),
    // Vide : durée à confirmer par le Ministère (US-02.14).
    dureeValiditeMois: z
      .string()
      .trim()
      .refine((v) => v === "" || (/^\d+$/.test(v) && Number(v) >= 1 && Number(v) <= 600)),
    libelleFr: z.string().trim().min(BORNES_FICHE.libelleMin).max(BORNES_FICHE.libelleMax),
    libelleEn: z
      .string()
      .trim()
      .max(BORNES_FICHE.libelleMax)
      .refine((v) => v === "" || v.length >= BORNES_FICHE.libelleMin),
    pieces: z.string().refine((v) => {
      const p = lignesPieces(v);
      return (
        p.length >= 1 &&
        p.length <= BORNES_FICHE.piecesMax &&
        p.every((x) => !x.includes(",") && x.length >= 2 && x.length <= BORNES_FICHE.pieceMax)
      );
    }),
    delaiJours: z.coerce.number().int().min(1).max(BORNES_FICHE.delaiMax),
    instruitPar: z.string().trim().min(2).max(BORNES_FICHE.libelleMax),
    piecesEn: z.string(),
    instruitParEn: z
      .string()
      .trim()
      .max(BORNES_FICHE.libelleMax)
      .refine((v) => v === "" || v.length >= 2),
    signataire: z.string().min(1),
    avis: z.array(z.string()),
    instances: z.array(z.string()),
    actif: z.boolean(),
    motif: z.string().trim().min(BORNES_FICHE.motifMin).max(BORNES_FICHE.motifMax),
    fraisDossierGnf: montant,
    droitsGnf: montant,
    attestationGnf: montant,
    tarifsDateEffet: z.string(),
  })
  .superRefine((v, ctx) => {
    const en = lignesPiecesEn(v.piecesEn);
    const fr = lignesPieces(v.pieces);
    if (
      en.length > 0 &&
      (en.length !== fr.length ||
        en.some((x) => x.includes(",") || x.length < 2 || x.length > BORNES_FICHE.pieceMax))
    ) {
      ctx.addIssue({ code: "custom", path: ["piecesEn"], message: "piecesEn" });
    }
  });

type Saisie = z.input<typeof schemaFiche>;
type Valeurs = z.output<typeof schemaFiche>;

export type FormulaireFicheProps = {
  code: string;
  enVigueur: VersionDto;
  /** Tarifs approuvés pas encore en vigueur (US-02.3). */
  tarifsAVenir?: TarifAVenirDto[];
  /** Date du jour à Conakry (AAAA-MM-JJ), borne de la date d'effet. */
  aujourdhui: string;
  signataires: string[];
  profilsAvis: { code: string; libelle: string }[];
  /** Instances consultées sans compte (US-02.13), dans l'ordre du référentiel. */
  instances?: { code: string; libelle: string; libelleEn: string; conforme: boolean }[];
  /** Signataires dont les documents passent par le parapheur du Secrétaire général. */
  signatairesAvecVisa?: string[];
  proposer: (
    code: string,
    proposition: PropositionDto,
  ) => Promise<ResultatAction<PropositionCreeeDto>>;
};

/**
 * Proposition d'une nouvelle version de la fiche (US-02.2) : pré-remplie avec la fiche en vigueur ;
 * rien ne s'applique avant l'approbation du Ministre. Le motif est obligatoire (motif de la
 * désactivation si le document est retiré du catalogue).
 */
export function FormulaireFiche({
  code,
  enVigueur,
  tarifsAVenir = [],
  aujourdhui,
  signataires,
  profilsAvis,
  instances = [],
  signatairesAvecVisa = [],
  proposer,
}: FormulaireFicheProps) {
  const langue = useLocale();
  const t = useTranslations("catalogue.formulaire");
  const tChamps = useTranslations("catalogue.fiche.champs");
  const tFiche = useTranslations("catalogue.fiche");
  const tCategories = useTranslations("catalogue.categories");
  const tRegistres = useTranslations("catalogue.registres");
  const router = useRouter();
  const [erreurApi, setErreurApi] = useState<string | null>(null);
  const [enCours, demarrer] = useTransition();
  const bareme = baremeApprouve(enVigueur, tarifsAVenir);
  const {
    register,
    handleSubmit,
    control,
    setError,
    formState: { errors },
  } = useForm<Saisie, unknown, Valeurs>({
    resolver: zodResolver(schemaFiche),
    defaultValues: {
      sigle: enVigueur.sigle,
      categorie: enVigueur.categorie as (typeof CATEGORIES_FICHE)[number],
      serviceRegistre: enVigueur.serviceRegistre as (typeof REGISTRES_FICHE)[number],
      valeursProvisoires: enVigueur.valeursProvisoires,
      dureeValiditeMois:
        enVigueur.dureeValiditeMois == null ? "" : String(enVigueur.dureeValiditeMois),
      libelleFr: enVigueur.libelleFr,
      libelleEn: enVigueur.libelleEn ?? "",
      pieces: enVigueur.pieces.join("\n"),
      piecesEn: (enVigueur.piecesEn ?? []).join("\n"),
      instruitParEn: enVigueur.instruitParEn ?? "",
      delaiJours: enVigueur.delaiJours,
      instruitPar: enVigueur.instruitPar,
      signataire: enVigueur.signataire,
      avis: enVigueur.avis.map((a) => a.code),
      instances: enVigueur.instances.map((i) => i.code),
      actif: enVigueur.actif,
      fraisDossierGnf: texteMontant(bareme.fraisDossierGnf),
      droitsGnf: texteMontant(bareme.droitsGnf),
      attestationGnf: texteMontant(bareme.attestationGnf),
      tarifsDateEffet: "",
      motif: "",
    },
  });
  const actif = useWatch({ control, name: "actif" });
  const saisieBareme = useWatch({
    control,
    name: ["fraisDossierGnf", "droitsGnf", "attestationGnf"],
  });
  const baremeChange = OBJETS_BAREME.some(
    (o, i) => texteMontant(bareme[o.champ]) !== (saisieBareme[i] ?? "").trim(),
  );
  const signataire = useWatch({ control, name: "signataire" });

  function envoyer(v: Valeurs) {
    if (baremeChange && (!v.tarifsDateEffet || v.tarifsDateEffet < aujourdhui)) {
      setError("tarifsDateEffet", { type: "validation" });
      return;
    }
    setErreurApi(null);
    demarrer(async () => {
      const r = await proposer(code, {
        sigle: v.sigle,
        categorie: v.categorie,
        serviceRegistre: v.serviceRegistre,
        valeursProvisoires: v.valeursProvisoires,
        dureeValiditeMois: v.dureeValiditeMois === "" ? null : Number(v.dureeValiditeMois),
        libelleFr: v.libelleFr,
        libelleEn: v.libelleEn || null,
        pieces: lignesPieces(v.pieces),
        delaiJours: v.delaiJours,
        instruitPar: v.instruitPar,
        piecesEn: lignesPiecesEn(v.piecesEn),
        instruitParEn: v.instruitParEn || null,
        signataire: v.signataire,
        avis: profilsAvis.map((p) => p.code).filter((c) => v.avis.includes(c)),
        instances: instances.map((i) => i.code).filter((c) => v.instances.includes(c)),
        actif: v.actif,
        fraisDossierGnf: v.fraisDossierGnf ? Number(v.fraisDossierGnf) : null,
        droitsGnf: v.droitsGnf ? Number(v.droitsGnf) : null,
        attestationGnf: v.attestationGnf ? Number(v.attestationGnf) : null,
        tarifsDateEffet: baremeChange ? v.tarifsDateEffet : null,
        motif: v.motif,
      } as PropositionDto);
      if (r.ok) {
        router.push(`/catalogue/${code}?proposee=${r.valeur.numero}`);
        actualiser(router);
        return;
      }
      let surChamp = false;
      for (const c of r.erreur.champs) {
        if (c.champ in schemaFiche.shape) {
          setError(c.champ as keyof Saisie, { type: "api", message: c.message });
          surChamp = true;
        }
      }
      if (!surChamp) {
        setErreurApi(r.erreur.code === "INDISPONIBLE" ? t("indisponible") : r.erreur.message);
      }
    });
  }

  const erreur = (champ: keyof Saisie) =>
    errors[champ] ? (
      <p id={`${champ}-erreur`} className="text-sm font-semibold text-danger">
        {errors[champ]?.type === "api" ? errors[champ]?.message : t(`erreurs.${champ}`)}
      </p>
    ) : null;
  const decrit = (champ: keyof Saisie, aide = false) =>
    [aide ? `${champ}-aide` : null, errors[champ] ? `${champ}-erreur` : null]
      .filter(Boolean)
      .join(" ") || undefined;
  const libelle = (champ: string, obligatoire = true) => (
    <label htmlFor={champ} className="font-semibold">
      {tChamps(champ)}
      {obligatoire ? (
        <>
          {" "}
          <span aria-hidden="true" className="text-danger">
            *
          </span>
          <span className="sr-only">({t("obligatoire")})</span>
        </>
      ) : (
        <span className="font-normal text-texte-doux"> ({t("facultatif")})</span>
      )}
    </label>
  );

  return (
    <form onSubmit={handleSubmit(envoyer)} noValidate className="flex flex-col gap-6">
      <p className="text-sm text-texte-doux">
        <span aria-hidden="true" className="text-danger">
          *
        </span>{" "}
        {t("champObligatoire")}
      </p>
      <Alerte nature="info" titre={t("circuit.titre")}>
        {t("circuit.texte")}
      </Alerte>

      <Carte titre={t("sections.document")}>
        <div className="flex flex-col gap-5">
          <div className="flex flex-col gap-1">
            {libelle("sigle")}
            <p id="sigle-aide" className="text-sm text-texte-doux">
              {t("aide.sigle")}
            </p>
            <input
              id="sigle"
              autoCapitalize="characters"
              spellCheck={false}
              {...register("sigle")}
              aria-invalid={errors.sigle ? true : undefined}
              aria-describedby={decrit("sigle", true)}
              className={`${classesChamp} sm:max-w-40`}
            />
            {erreur("sigle")}
          </div>
          {/* Catégorie et registre côte à côte à l'ordinateur (charte F4). */}
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2 md:gap-4">
            <div className="flex flex-col gap-1">
              {libelle("categorie")}
              <select
                id="categorie"
                {...register("categorie")}
                aria-invalid={errors.categorie ? true : undefined}
                aria-describedby={decrit("categorie")}
                className={classesChamp}
              >
                {CATEGORIES_FICHE.map((c) => (
                  <option key={c} value={c}>
                    {tCategories(c)}
                  </option>
                ))}
              </select>
              {erreur("categorie")}
            </div>
            <div className="flex flex-col gap-1">
              {libelle("serviceRegistre")}
              <select
                id="serviceRegistre"
                {...register("serviceRegistre")}
                aria-invalid={errors.serviceRegistre ? true : undefined}
                aria-describedby={decrit("serviceRegistre")}
                className={classesChamp}
              >
                {REGISTRES_FICHE.map((r) => (
                  <option key={r} value={r}>
                    {tRegistres(r)}
                  </option>
                ))}
              </select>
              {erreur("serviceRegistre")}
            </div>
          </div>
          <div className="flex flex-col gap-1">
            {libelle("libelleFr")}
            <input
              id="libelleFr"
              {...register("libelleFr")}
              aria-invalid={errors.libelleFr ? true : undefined}
              aria-describedby={decrit("libelleFr")}
              className={classesChamp}
            />
            {erreur("libelleFr")}
          </div>
          <div className="flex flex-col gap-1">
            {libelle("libelleEn", false)}
            <input
              id="libelleEn"
              lang="en"
              {...register("libelleEn")}
              aria-invalid={errors.libelleEn ? true : undefined}
              aria-describedby={decrit("libelleEn")}
              className={classesChamp}
            />
            {erreur("libelleEn")}
          </div>
          {/* Français et anglais côte à côte (empilés sur mobile) : même ordre, ligne à ligne. */}
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2 md:gap-4">
            <div className="flex flex-col gap-1">
              {libelle("pieces")}
              <p id="pieces-aide" className="text-sm text-texte-doux">
                {t("aide.pieces")}
              </p>
              <textarea
                id="pieces"
                rows={5}
                {...register("pieces")}
                aria-invalid={errors.pieces ? true : undefined}
                aria-describedby={decrit("pieces", true)}
                className={classesChamp}
              />
              {erreur("pieces")}
            </div>
            <div className="flex flex-col gap-1">
              {libelle("piecesEn", false)}
              <p id="piecesEn-aide" className="text-sm text-texte-doux">
                {t("aide.piecesEn")}
              </p>
              <textarea
                id="piecesEn"
                lang="en"
                rows={5}
                {...register("piecesEn")}
                aria-invalid={errors.piecesEn ? true : undefined}
                aria-describedby={decrit("piecesEn", true)}
                className={classesChamp}
              />
              {erreur("piecesEn")}
            </div>
          </div>
          <div className="flex flex-col gap-1">
            {libelle("delaiJours")}
            <p id="delaiJours-aide" className="text-sm text-texte-doux">
              {t("aide.delai")}
            </p>
            <div className="flex items-center gap-2">
              <input
                id="delaiJours"
                type="number"
                inputMode="numeric"
                min={1}
                max={BORNES_FICHE.delaiMax}
                {...register("delaiJours")}
                aria-invalid={errors.delaiJours ? true : undefined}
                aria-describedby={decrit("delaiJours", true)}
                className={`${classesChamp} sm:max-w-32`}
              />
              <span aria-hidden="true" className="text-texte-doux">
                {t("unites.jours")}
              </span>
            </div>
            {erreur("delaiJours")}
          </div>
          <div className="flex flex-col gap-1">
            {libelle("dureeValiditeMois", false)}
            <p id="dureeValiditeMois-aide" className="text-sm text-texte-doux">
              {t("aide.dureeValiditeMois")}
            </p>
            <div className="flex items-center gap-2">
              <input
                id="dureeValiditeMois"
                type="number"
                inputMode="numeric"
                min={1}
                max={600}
                {...register("dureeValiditeMois")}
                aria-invalid={errors.dureeValiditeMois ? true : undefined}
                aria-describedby={decrit("dureeValiditeMois", true)}
                className={`${classesChamp} sm:max-w-32`}
              />
              <span aria-hidden="true" className="text-texte-doux">
                {t("unites.mois")}
              </span>
            </div>
            {erreur("dureeValiditeMois")}
          </div>
          <CaseACocher {...register("valeursProvisoires")}>{t("valeursProvisoires")}</CaseACocher>
        </div>
      </Carte>

      <Carte titre={t("sections.circuit")}>
        <div className="flex flex-col gap-5">
          <div className="flex flex-col gap-1">
            {libelle("instruitPar")}
            <p id="instruitPar-aide" className="text-sm text-texte-doux">
              {t("aide.instruitPar")}
            </p>
            <input
              id="instruitPar"
              {...register("instruitPar")}
              aria-invalid={errors.instruitPar ? true : undefined}
              aria-describedby={decrit("instruitPar", true)}
              className={classesChamp}
            />
            {erreur("instruitPar")}
          </div>
          <div className="flex flex-col gap-1">
            {libelle("instruitParEn", false)}
            <input
              id="instruitParEn"
              lang="en"
              {...register("instruitParEn")}
              aria-invalid={errors.instruitParEn ? true : undefined}
              aria-describedby={decrit("instruitParEn")}
              className={classesChamp}
            />
            {erreur("instruitParEn")}
          </div>
          <div className="flex flex-col gap-1">
            {libelle("signataire")}
            <p id="signataire-aide" className="text-sm text-texte-doux">
              {t("aide.signataire")}
            </p>
            <select
              id="signataire"
              {...register("signataire")}
              aria-describedby={decrit("signataire", true)}
              className={`${classesChamp} sm:max-w-sm`}
            >
              {signataires.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
            {erreur("signataire")}
            <p className="text-sm text-texte-doux">
              {signatairesAvecVisa.includes(signataire) ? t("visa.avec") : t("visa.sans")}
            </p>
            {signataire !== enVigueur.signataire ? (
              <Alerte nature="avertissement" titre={t("signataireChange.titre")}>
                {t("signataireChange.texte")}
              </Alerte>
            ) : null}
          </div>
          <fieldset className="flex flex-col gap-1" aria-describedby="avis-aide">
            <legend className="font-semibold">{tChamps("avis")}</legend>
            <p id="avis-aide" className="text-sm text-texte-doux">
              {t("aide.avis")}
            </p>
            {profilsAvis.map((p) => (
              <CaseACocher key={p.code} value={p.code} {...register("avis")}>
                {p.libelle}
              </CaseACocher>
            ))}
          </fieldset>
          {instances.length > 0 ? (
            <fieldset className="flex flex-col gap-1" aria-describedby="instances-aide">
              <legend className="font-semibold">{tChamps("instances")}</legend>
              <p id="instances-aide" className="text-sm text-texte-doux">
                {t("aide.instances")}
              </p>
              {instances.map((i) => (
                <CaseACocher key={i.code} value={i.code} {...register("instances")}>
                  {langue === "en" && i.libelleEn ? i.libelleEn : i.libelle}
                  {i.conforme ? ` (${tFiche("conforme")})` : ""}
                </CaseACocher>
              ))}
            </fieldset>
          ) : null}
        </div>
      </Carte>

      <Carte titre={t("sections.tarifs")}>
        <div className="flex flex-col gap-5">
          <p className="text-sm text-texte-doux">{t("aide.tarifs")}</p>
          {OBJETS_BAREME.filter((o) => bareme[o.champ] != null).map((o) => (
            <div key={o.champ} className="flex flex-col gap-1">
              {libelle(o.champ)}
              <ChampMontant
                id={o.champ}
                {...register(o.champ)}
                aria-invalid={errors[o.champ] ? true : undefined}
                aria-describedby={decrit(o.champ)}
                className="sm:max-w-56"
              />
              {erreur(o.champ)}
            </div>
          ))}
          {baremeChange ? (
            <div className="flex flex-col gap-1">
              {libelle("tarifsDateEffet")}
              <p id="tarifsDateEffet-aide" className="text-sm text-texte-doux">
                {t("aide.tarifsDateEffet")}
              </p>
              <input
                id="tarifsDateEffet"
                type="date"
                min={aujourdhui}
                {...register("tarifsDateEffet")}
                aria-invalid={errors.tarifsDateEffet ? true : undefined}
                aria-describedby={decrit("tarifsDateEffet", true)}
                className={`${classesChamp} sm:max-w-56`}
              />
              {erreur("tarifsDateEffet")}
            </div>
          ) : null}
        </div>
      </Carte>

      <Carte titre={t("sections.publication")}>
        <div className="flex flex-col gap-5">
          <CaseACocher {...register("actif")}>{t("actif")}</CaseACocher>
          {!actif ? (
            <Alerte nature="avertissement" titre={t("desactivation.titre")}>
              {t("desactivation.texte")}
            </Alerte>
          ) : null}
          <div className="flex flex-col gap-1">
            {libelle("motif")}
            <p id="motif-aide" className="text-sm text-texte-doux">
              {actif ? t("aide.motif") : t("aide.motifDesactivation")}
            </p>
            <textarea
              id="motif"
              rows={4}
              {...register("motif")}
              aria-invalid={errors.motif ? true : undefined}
              aria-describedby={decrit("motif", true)}
              className={classesChamp}
            />
            {erreur("motif")}
          </div>
        </div>
      </Carte>

      {erreurApi ? (
        <Alerte nature="erreur" titre={t("echec")}>
          {erreurApi}
        </Alerte>
      ) : null}

      <div className="flex flex-col items-start gap-3 sm:items-end">
        <Bouton type="submit" taille="grande" disabled={enCours}>
          {t("envoyer")}
        </Bouton>
        <Link
          href={`/catalogue/${code}`}
          className="inline-flex min-h-11 items-center font-semibold text-royal underline"
        >
          {t("annuler")}
        </Link>
      </div>
    </form>
  );
}

/** Montant affiché dans un champ : chiffres seuls, vide s'il n'existe pas. */
function texteMontant(m: number | null | undefined): string {
  return m == null ? "" : formaterSaisieMontant(String(m));
}
