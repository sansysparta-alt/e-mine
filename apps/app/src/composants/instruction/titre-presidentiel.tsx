"use client";

import type { EtatTitrePresidentielDto } from "@emine/api-client";
import { Alerte, Bouton, classesChamp, cn, Dialogue, formaterDate } from "@emine/ui";
import { CircleCheck, CircleX, Eye, FileUp, Landmark, Send } from "@emine/ui/icones";
import { useRouter } from "next/navigation";
import { useTranslations, useLocale } from "next-intl";
import { useId, useRef, useState, useTransition } from "react";
import { actualiser } from "@/composants/actualisation";
import { useVisualiseurDocument } from "../documents/visualiseur";
import { adresseApresAction, type ContexteSerie } from "../travail/file-travail";
import { ChampMotif, erreurMotif } from "./champ-motif";
import { aujourdhuiConakry, controlerCopie } from "./circuit-instances";

/** Acte présidentiel dont la copie est jointe (US-02.12). */
export type NatureActe = "conseil-ministres" | "decret" | "abrogation";

/** Bornes du numéro d'un décret, identiques à celles de la base (V55). */
export const NUMERO_MIN = 3;
export const NUMERO_MAX = 60;

/** Adresses de la copie d'un acte par le relais BFF : affichage en ligne et téléchargement. */
export function documentDeCopieActe(demandeId: number, nature: NatureActe, nom: string | null) {
  const base = `/api/demandes/${demandeId}/titre-presidentiel/${nature}/copie`;
  return {
    nomFichier: nom ?? nature,
    typeMime: /\.pdf$/i.test(nom ?? "") ? "application/pdf" : "image/*",
    urlAffichage: `${base}?inline=1`,
    urlTelechargement: base,
  };
}

/**
 * Actes d'un titre attribué par décret présidentiel (US-02.12), enregistrés par le guichet unique
 * (CPDM) : délibération du Conseil des ministres, décret, décret d'abrogation, chacun avec sa date,
 * son auteur et sa copie (visualiseur). Profils internes seulement.
 */
export function ActesPresidentiels({
  demandeId,
  etat,
  copieDecretAvecLaNotice = false,
}: {
  demandeId: number;
  etat: EtatTitrePresidentielDto;
  /** Notice délivrée : la copie du décret se consulte avec elle, un seul bouton sur l'écran. */
  copieDecretAvecLaNotice?: boolean;
}) {
  const langue = useLocale();
  const t = useTranslations("instruction.titre");
  const { ouvrir, visualiseur } = useVisualiseurDocument();
  const lignes: {
    nature: NatureActe;
    titre: string;
    sens: string;
    favorable: boolean;
    motif: string | null;
    copie: string | null;
    par: string | null;
    le: string | null;
  }[] = [];
  if (etat.conseilDate) {
    lignes.push({
      nature: "conseil-ministres",
      titre: t("conseil"),
      sens: `${t("acteDu", { date: formaterDate(etat.conseilDate, langue) })} · ${
        etat.conseilAdopte ? t("adopte") : t("nonAdopte")
      }`,
      favorable: etat.conseilAdopte === true,
      motif: etat.conseilMotif,
      copie: etat.conseilCopieNom,
      par: etat.conseilEnregistrePar,
      le: etat.conseilEnregistreLe,
    });
  }
  if (etat.decretNumero && etat.decretDate) {
    lignes.push({
      nature: "decret",
      titre: t("decret"),
      sens: t("decretNumero", {
        numero: etat.decretNumero,
        date: formaterDate(etat.decretDate, langue),
      }),
      favorable: true,
      motif: null,
      copie: etat.decretCopieNom,
      par: etat.decretEnregistrePar,
      le: etat.decretEnregistreLe,
    });
  }
  if (etat.abrogationNumero && etat.abrogationDate) {
    lignes.push({
      nature: "abrogation",
      titre: t("abrogation"),
      sens: t("abrogationNumero", {
        numero: etat.abrogationNumero,
        date: formaterDate(etat.abrogationDate, langue),
      }),
      favorable: false,
      motif: etat.abrogationMotif,
      copie: etat.abrogationCopieNom,
      par: etat.abrogationEnregistrePar,
      le: etat.abrogationEnregistreLe,
    });
  }
  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-texte-doux">{t("explication")}</p>
      {lignes.length === 0 ? <p>{t("aucunActe")}</p> : null}
      <ul className="flex flex-col divide-y divide-bordure">
        {lignes.map((l) => {
          const Icone = l.favorable ? CircleCheck : CircleX;
          return (
            <li key={l.nature} className="flex flex-col gap-1 py-3 first:pt-0 last:pb-0">
              <p className="flex items-start gap-2">
                <Icone
                  aria-hidden="true"
                  className={cn(
                    "mt-0.5 size-5 shrink-0",
                    l.favorable ? "text-succes" : "text-danger",
                  )}
                />
                <span>
                  <span className="font-semibold">{l.titre}</span>
                  {" · "}
                  {l.sens}
                </span>
              </p>
              <p className="pl-7 text-sm text-texte-doux">
                {t("enregistre", {
                  agent: l.par ?? "",
                  le: l.le ? formaterDate(l.le, langue) : "",
                })}
              </p>
              {l.motif ? <p className="pl-7 whitespace-pre-line">{l.motif}</p> : null}
              {l.nature === "decret" && copieDecretAvecLaNotice ? null : (
                <div className="pl-7">
                  <Bouton
                    type="button"
                    variante="secondaire"
                    taille="ligne"
                    onClick={() => ouvrir(documentDeCopieActe(demandeId, l.nature, l.copie))}
                  >
                    <Eye aria-hidden="true" className="size-4" />
                    {t(`voirCopieActe.${l.nature}`)}
                  </Bouton>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {visualiseur}
    </div>
  );
}

type Champ = "adopte" | "numero" | "date" | "motif" | "fichier";
type Erreurs = Partial<Record<Champ, string>>;

/** Nom de champ de l'API vers celui du formulaire (`dateActe` → `date`). */
function champDuFormulaire(champ: string): Champ | null {
  if (champ === "dateActe") return "date";
  return (["adopte", "numero", "motif", "fichier"] as const).find((c) => c === champ) ?? null;
}

/** Erreurs de champs renvoyées par l'API (VAL-001), ou message d'ensemble. */
async function lireErreur(r: Response): Promise<{ champs: Erreurs; message?: string }> {
  const corps = (await r.json().catch(() => ({}))) as {
    message?: string;
    details?: { champs?: { champ: string; message: string }[] };
  };
  const champs: Erreurs = {};
  for (const c of corps.details?.champs ?? []) {
    const nom = champDuFormulaire(c.champ);
    if (nom) champs[nom] = c.message;
  }
  return Object.keys(champs).length > 0 ? { champs } : { champs, message: corps.message };
}

export type EnregistrerActeProps = {
  demandeId: number;
  /** Numéro de la demande (confirmation, traitement en série). */
  numero: string;
  nature: NatureActe;
  /** Date la plus ancienne permise (délibération pour le décret, décret pour l'abrogation). */
  dateMin?: string | null;
  /** Numéro du document délivré, rappelé dans la confirmation de l'abrogation. */
  numeroDocument?: string;
  serie?: ContexteSerie | null;
};

/**
 * Enregistrement d'un acte présidentiel par le guichet unique (US-02.12), tous les champs
 * obligatoires : délibération du Conseil des ministres (adoptée ou non, date, résumé, copie du
 * relevé) ; décret (numéro, date, copie), qui vaut décision favorable ; décret d'abrogation
 * (numéro, date, motif, copie), qui rend le document non valide. Le décret et l'abrogation sont
 * confirmés dans une boîte de dialogue (actes définitifs). L'acte enregistré ne se modifie plus.
 */
export function EnregistrerActe({
  demandeId,
  numero,
  nature,
  dateMin,
  numeroDocument,
  serie,
}: EnregistrerActeProps) {
  const langue = useLocale();
  const t = useTranslations("instruction.titre");
  const tMotif = useTranslations("instruction.motif");
  const id = useId();
  const router = useRouter();
  const champFichier = useRef<HTMLInputElement>(null);
  const [adopte, setAdopte] = useState<boolean | null>(null);
  const [numeroActe, setNumeroActe] = useState("");
  const [date, setDate] = useState("");
  const [motif, setMotif] = useState("");
  const [fichier, setFichier] = useState<File | null>(null);
  const [erreurs, setErreurs] = useState<Erreurs>({});
  const [erreurApi, setErreurApi] = useState<string | null>(null);
  const [succes, setSucces] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState(false);
  const [enCours, demarrer] = useTransition();
  const maxDate = aujourdhuiConakry();
  const conseil = nature === "conseil-ministres";
  const avecNumero = !conseil;
  const avecMotif = nature !== "decret";
  const cle = conseil ? "Conseil" : nature === "decret" ? "Decret" : "Abrogation";

  function choisirFichier(f: File | undefined) {
    if (!f) return;
    const probleme = controlerCopie(f);
    setFichier(probleme ? null : f);
    setErreurs((e) => ({ ...e, fichier: probleme ? t(`erreurs.${probleme}`) : undefined }));
    if (probleme && champFichier.current) champFichier.current.value = "";
  }

  function verifier(): boolean {
    const e: Erreurs = {};
    if (conseil && adopte === null) e.adopte = t("erreurs.adopte");
    const n = numeroActe.trim().length;
    if (avecNumero && (n < NUMERO_MIN || n > NUMERO_MAX)) e.numero = t("erreurs.numero");
    if (!date) e.date = t("erreurs.date");
    else if (date > maxDate) e.date = t("erreurs.dateFuture");
    else if (dateMin && date < dateMin) {
      e.date = t("erreurs.dateAvant", { date: formaterDate(dateMin, langue) });
    }
    const probleme = avecMotif ? erreurMotif(motif) : null;
    if (probleme) e.motif = tMotif(`erreurs.${probleme}`);
    if (!fichier) e.fichier = t("erreurs.fichier");
    setErreurs(e);
    return Object.keys(e).length === 0;
  }

  function valider() {
    setErreurApi(null);
    setSucces(null);
    if (!verifier()) return;
    setConfirmation(true);
  }

  function envoyer() {
    if (!fichier) return;
    demarrer(async () => {
      const donnees = new FormData();
      if (conseil) donnees.set("adopte", String(adopte === true));
      if (avecNumero) donnees.set("numero", numeroActe.trim());
      donnees.set("dateActe", date);
      if (avecMotif) donnees.set("motif", motif.trim());
      donnees.set("fichier", fichier);
      try {
        const r = await fetch(`/api/demandes/${demandeId}/titre-presidentiel/${nature}`, {
          method: "POST",
          body: donnees,
        });
        if (!r.ok) {
          setConfirmation(false);
          const { champs, message } = await lireErreur(r);
          if (Object.keys(champs).length > 0) {
            setErreurs(champs);
            return;
          }
          setErreurApi(message ?? t("echec"));
          actualiser(router);
          return;
        }
        if (nature === "decret") {
          router.push(adresseApresAction(serie ?? null, "decret", { numero, resultat: "decret" }));
          return;
        }
        setConfirmation(false);
        setSucces(conseil ? t("succesConseil") : t("succesAbrogation"));
        actualiser(router);
      } catch {
        setConfirmation(false);
        setErreurApi(t("echec"));
      }
    });
  }

  const aideFichier = `${id}-fichier-aide`;
  const erreurFichier = `${id}-fichier-erreur`;
  const aideNumero = `${id}-numero-aide`;
  const erreurNumero = `${id}-numero-erreur`;
  const erreurDate = `${id}-date-erreur`;
  return (
    <div className="flex flex-col gap-4">
      {succes ? <Alerte nature="succes" titre={succes} /> : null}
      <p className="text-sm text-texte-doux">{t("obligatoires")}</p>

      {conseil ? (
        <fieldset aria-describedby={erreurs.adopte ? `${id}-adopte-erreur` : undefined}>
          <legend className="font-semibold">
            {t("champs.adopte")}{" "}
            <span aria-hidden="true" className="text-danger">
              *
            </span>
          </legend>
          <div className="mt-2 grid grid-cols-1 gap-2">
            {([true, false] as const).map((valeur) => (
              <label
                key={String(valeur)}
                className={cn(
                  "flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border px-3 py-2",
                  adopte === valeur ? "border-royal bg-ice" : "border-bordure bg-white",
                )}
              >
                <input
                  type="radio"
                  name={`${id}-adopte`}
                  checked={adopte === valeur}
                  onChange={() => {
                    setAdopte(valeur);
                    setErreurs((e) => ({ ...e, adopte: undefined }));
                  }}
                  className="size-5 accent-royal"
                />
                <span className="flex flex-col">
                  <span>{valeur ? t("champs.adopteOui") : t("champs.adopteNon")}</span>
                  {valeur ? null : (
                    <span className="text-sm text-texte-doux">{t("champs.adopteNonAide")}</span>
                  )}
                </span>
              </label>
            ))}
          </div>
          {erreurs.adopte ? (
            <p id={`${id}-adopte-erreur`} className="mt-1 text-sm font-semibold text-danger">
              {erreurs.adopte}
            </p>
          ) : null}
        </fieldset>
      ) : null}

      {avecNumero ? (
        <div className="flex flex-col gap-2">
          <label htmlFor={`${id}-numero`} className="font-semibold">
            {nature === "abrogation" ? t("champs.numeroAbrogation") : t("champs.numero")}{" "}
            <span aria-hidden="true" className="text-danger">
              *
            </span>
          </label>
          <p id={aideNumero} className="text-sm text-texte-doux">
            {t("champs.numeroAide")}
          </p>
          <input
            id={`${id}-numero`}
            type="text"
            maxLength={NUMERO_MAX}
            autoComplete="off"
            value={numeroActe}
            aria-invalid={erreurs.numero ? true : undefined}
            aria-describedby={erreurs.numero ? `${aideNumero} ${erreurNumero}` : aideNumero}
            onChange={(e) => {
              setNumeroActe(e.target.value);
              setErreurs((x) => ({ ...x, numero: undefined }));
            }}
            className={cn(classesChamp, "max-w-md")}
          />
          {erreurs.numero ? (
            <p id={erreurNumero} className="text-sm font-semibold text-danger">
              {erreurs.numero}
            </p>
          ) : null}
        </div>
      ) : null}

      <div className="flex flex-col gap-2">
        <label htmlFor={`${id}-date`} className="font-semibold">
          {t(`champs.date${cle}`)}{" "}
          <span aria-hidden="true" className="text-danger">
            *
          </span>
        </label>
        <input
          id={`${id}-date`}
          type="date"
          min={dateMin ?? undefined}
          max={maxDate}
          value={date}
          aria-invalid={erreurs.date ? true : undefined}
          aria-describedby={erreurs.date ? erreurDate : undefined}
          onChange={(e) => {
            setDate(e.target.value);
            setErreurs((x) => ({ ...x, date: undefined }));
          }}
          className="min-h-11 w-full max-w-xs rounded-lg border border-bordure bg-white px-3"
        />
        {erreurs.date ? (
          <p id={erreurDate} className="text-sm font-semibold text-danger">
            {erreurs.date}
          </p>
        ) : null}
      </div>

      {avecMotif ? (
        <ChampMotif
          id={`${id}-motif`}
          libelle={t(`champs.motif${cle}`)}
          aide={t(`champs.motif${cle}Aide`)}
          valeur={motif}
          surChangement={(v) => {
            setMotif(v);
            if (erreurs.motif && !erreurMotif(v)) setErreurs((e) => ({ ...e, motif: undefined }));
          }}
          erreur={erreurs.motif}
          mentionObligatoire={false}
        />
      ) : null}

      <div className="flex flex-col gap-2">
        <label htmlFor={`${id}-fichier`} className="font-semibold">
          {t(`champs.fichier${cle}`)}{" "}
          <span aria-hidden="true" className="text-danger">
            *
          </span>
        </label>
        <p id={aideFichier} className="text-sm text-texte-doux">
          {t(`champs.fichierAide${cle}`)}
        </p>
        <input
          ref={champFichier}
          id={`${id}-fichier`}
          type="file"
          accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
          aria-describedby={erreurs.fichier ? `${aideFichier} ${erreurFichier}` : aideFichier}
          aria-invalid={erreurs.fichier ? true : undefined}
          disabled={enCours}
          onChange={(e) => choisirFichier(e.target.files?.[0])}
          className="block min-h-11 w-full max-w-md cursor-pointer rounded-lg border border-bordure bg-white p-2 text-sm file:mr-3 file:min-h-9 file:cursor-pointer file:rounded-md file:border-0 file:bg-ice file:px-3 file:font-semibold file:text-royal"
        />
        {fichier ? (
          <p className="flex items-center gap-2 text-sm">
            <FileUp aria-hidden="true" className="size-4 text-succes" />
            {t("champs.choisi", { nom: fichier.name })}
          </p>
        ) : null}
        {erreurs.fichier ? (
          <p id={erreurFichier} className="text-sm font-semibold text-danger">
            {erreurs.fichier}
          </p>
        ) : null}
      </div>

      {erreurApi ? (
        <Alerte nature="erreur" titre={t("echec")}>
          {erreurApi}
        </Alerte>
      ) : null}
      <div>
        <Bouton
          type="button"
          taille="grande"
          variante={nature === "abrogation" ? "secondaire" : "primaire"}
          className={
            nature === "abrogation" ? "border-danger text-danger hover:bg-danger-fond" : undefined
          }
          onClick={valider}
          disabled={enCours}
        >
          {conseil ? (
            <Send aria-hidden="true" className="size-5" />
          ) : (
            <Landmark aria-hidden="true" className="size-5" />
          )}
          {enCours
            ? t("boutons.enCours")
            : conseil
              ? t("boutons.conseil")
              : nature === "decret"
                ? t("boutons.decret")
                : t("boutons.abrogation")}
        </Bouton>
      </div>

      <Dialogue
        ouvert={confirmation}
        titre={
          conseil
            ? t("confirmation.conseilTitre", { numero })
            : nature === "decret"
              ? t("confirmation.decretTitre", { numero })
              : t("titres.abrogation", { numero: numeroDocument ?? numero })
        }
        surFermeture={enCours ? undefined : () => setConfirmation(false)}
        actions={
          <>
            <Bouton
              type="button"
              variante="secondaire"
              onClick={() => setConfirmation(false)}
              disabled={enCours}
            >
              {t("boutons.annuler")}
            </Bouton>
            <Bouton type="button" onClick={envoyer} disabled={enCours}>
              {enCours ? t("boutons.enCours") : t("boutons.confirmer")}
            </Bouton>
          </>
        }
      >
        {conseil ? (
          <div className="flex flex-col gap-3">
            <dl className="grid grid-cols-1 gap-x-4 gap-y-1 sm:grid-cols-[auto_1fr]">
              <dt className="font-semibold">{t("champs.adopte")}</dt>
              <dd>{adopte ? t("champs.adopteOui") : t("champs.adopteNon")}</dd>
              <dt className="font-semibold">{t("champs.dateConseil")}</dt>
              <dd>{date ? formaterDate(date, langue) : "—"}</dd>
              <dt className="font-semibold">{t("champs.motifConseil")}</dt>
              <dd className="whitespace-pre-line">{motif.trim()}</dd>
              <dt className="font-semibold">{t("champs.fichierConseil")}</dt>
              <dd className="break-all">{fichier?.name ?? "—"}</dd>
            </dl>
            <p>{adopte ? t("confirmation.conseilAdopte") : t("confirmation.conseilNonAdopte")}</p>
          </div>
        ) : (
          <p>
            {nature === "decret"
              ? t("confirmation.decret", { decret: numeroActe.trim() })
              : t("confirmation.abrogation")}
          </p>
        )}
      </Dialogue>
    </div>
  );
}

/**
 * Rejet motivé d'un titre présidentiel (US-02.12) : projet de décret non adopté par le Conseil des
 * ministres, ou avis conforme défavorable. Motif lu par le demandeur (aperçu), puis confirmation.
 */
export function RejeterTitrePresidentiel({
  demandeId,
  numero,
  groupe,
  serie,
}: {
  demandeId: number;
  numero: string;
  /** File où revenir après le rejet, hors traitement en série. */
  groupe: "conseil-ministres" | "decret";
  serie?: ContexteSerie | null;
}) {
  const t = useTranslations("instruction.titre");
  const tMotif = useTranslations("instruction.motif");
  const id = useId();
  const router = useRouter();
  const [motif, setMotif] = useState("");
  const [erreurChamp, setErreurChamp] = useState<string | undefined>();
  const [confirmation, setConfirmation] = useState(false);
  const [erreurApi, setErreurApi] = useState<string | null>(null);
  const [enCours, demarrer] = useTransition();

  function valider() {
    setErreurApi(null);
    const probleme = erreurMotif(motif);
    if (probleme) {
      setErreurChamp(tMotif(`erreurs.${probleme}`));
      return;
    }
    setConfirmation(true);
  }

  function envoyer() {
    demarrer(async () => {
      try {
        const r = await fetch(`/api/demandes/${demandeId}/titre-presidentiel/rejet`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ motif: motif.trim() }),
        });
        if (r.ok) {
          router.push(adresseApresAction(serie ?? null, groupe, { numero, resultat: "rejetee" }));
          return;
        }
        setConfirmation(false);
        const { champs, message } = await lireErreur(r);
        if (champs.motif) {
          setErreurChamp(champs.motif);
          return;
        }
        setErreurApi(message ?? t("echec"));
        actualiser(router);
      } catch {
        setConfirmation(false);
        setErreurApi(t("echec"));
      }
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <ChampMotif
        id={`${id}-motif`}
        libelle={t("rejetMotif")}
        aide={t("rejetMotifAide")}
        valeur={motif}
        surChangement={(v) => {
          setMotif(v);
          if (erreurChamp) setErreurChamp(undefined);
        }}
        erreur={erreurChamp}
        apercu={t("apercuRejet")}
      />
      {erreurApi ? (
        <Alerte nature="erreur" titre={t("echec")}>
          {erreurApi}
        </Alerte>
      ) : null}
      <div>
        <Bouton
          type="button"
          taille="grande"
          variante="secondaire"
          className="border-danger text-danger hover:bg-danger-fond"
          onClick={valider}
          disabled={enCours}
        >
          {t("boutons.rejet")}
        </Bouton>
      </div>
      <Dialogue
        ouvert={confirmation}
        titre={t("confirmation.rejetTitre", { numero })}
        surFermeture={enCours ? undefined : () => setConfirmation(false)}
        actions={
          <>
            <Bouton
              type="button"
              variante="secondaire"
              onClick={() => setConfirmation(false)}
              disabled={enCours}
            >
              {t("boutons.annuler")}
            </Bouton>
            <Bouton type="button" onClick={envoyer} disabled={enCours}>
              {enCours ? t("boutons.enCours") : t("boutons.confirmer")}
            </Bouton>
          </>
        }
      >
        <p>{t("confirmation.rejet")}</p>
      </Dialogue>
    </div>
  );
}
