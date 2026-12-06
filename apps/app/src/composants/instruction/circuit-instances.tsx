"use client";

import type { EtatCircuitDto, LigneInstanceDto, VisaParapheurDto } from "@emine/api-client";
import {
  Alerte,
  Bouton,
  cn,
  Dialogue,
  dateDuJour,
  type DocumentAffiche,
  formaterDate,
} from "@emine/ui";
import { CircleCheck, CircleX, Clock, Eye, FileUp, Send } from "@emine/ui/icones";
import { useRouter } from "next/navigation";
import { useTranslations, useLocale } from "next-intl";
import { useId, useRef, useState, useTransition } from "react";
import { actualiser } from "@/composants/actualisation";
import type { ResultatAction } from "@/serveur/erreurs-formulaire";
import { useVisualiseurDocument } from "../documents/visualiseur";
import { adresseApresAction, type ContexteSerie } from "../travail/file-travail";
import { ChampMotif, erreurMotif } from "./champ-motif";

/** Libellé d'une instance dans la langue de l'écran (repli sur le français). */
function libelleInstance(i: { libelleFr: string; libelleEn: string }, langue: string): string {
  return langue === "en" && i.libelleEn ? i.libelleEn : i.libelleFr;
}

/** Adresses de la copie d'un avis par le relais BFF : affichage en ligne et téléchargement. */
export function documentDeCopie(demandeId: number, ligne: LigneInstanceDto): DocumentAffiche {
  const base = `/api/demandes/${demandeId}/avis-instances/${ligne.code}/copie`;
  return {
    nomFichier: ligne.copieNom ?? ligne.code,
    typeMime: /\.pdf$/i.test(ligne.copieNom ?? "") ? "application/pdf" : "image/*",
    urlAffichage: `${base}?inline=1`,
    urlTelechargement: base,
  };
}

/**
 * Avis des instances consultées sans compte (US-02.13) : Comité technique des titres, Commission
 * nationale des Mines, Service juridique, selon la fiche du dépôt. Chaque avis enregistré par le
 * service instructeur montre son sens, sa date, son motif et sa copie (visualiseur) ; puis les
 * actions du parapheur du Secrétaire général. Profils internes seulement.
 */
export function ListeAvisInstances({
  demandeId,
  circuit,
  langue,
  parDecret = false,
}: {
  demandeId: number;
  circuit: EtatCircuitDto;
  langue: string;
  /** Titre attribué par décret (US-02.12) : transmis pour le Conseil des ministres. */
  parDecret?: boolean;
}) {
  const t = useTranslations("instruction.circuit");
  const { ouvrir, visualiseur } = useVisualiseurDocument();
  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-texte-doux">
        {t(`enregistresPar.${circuit.serviceInstructeur === "DNM" ? "DNM" : "CPDM"}`)}
      </p>
      <ul className="flex flex-col divide-y divide-bordure">
        {circuit.instances.map((l) => {
          const Icone = !l.enregistre ? Clock : l.favorable ? CircleCheck : CircleX;
          return (
            <li key={l.code} className="flex flex-col gap-1 py-3 first:pt-0 last:pb-0">
              <p className="flex items-start gap-2">
                <Icone
                  aria-hidden="true"
                  className={cn(
                    "mt-0.5 size-5 shrink-0",
                    !l.enregistre ? "text-texte-doux" : l.favorable ? "text-succes" : "text-danger",
                  )}
                />
                <span>
                  <span className="font-semibold">{libelleInstance(l, langue)}</span>
                  {l.conforme ? ` (${t("conforme")})` : ""}
                  {" · "}
                  {!l.enregistre ? t("attendu") : l.favorable ? t("favorable") : t("defavorable")}
                </span>
              </p>
              {l.enregistre ? (
                <>
                  <p className="pl-7 text-sm text-texte-doux">
                    {t("enregistre", {
                      date: l.dateAvis ? formaterDate(l.dateAvis, langue) : "",
                      agent: l.enregistrePar ?? "",
                      le: l.enregistreLe ? formaterDate(l.enregistreLe, langue) : "",
                    })}
                  </p>
                  <p className="pl-7 whitespace-pre-line">{l.motif}</p>
                  <div className="pl-7">
                    <Bouton
                      type="button"
                      variante="secondaire"
                      taille="ligne"
                      onClick={() => ouvrir(documentDeCopie(demandeId, l))}
                    >
                      <Eye aria-hidden="true" className="size-4" />
                      {t("voirCopie")}
                    </Bouton>
                  </div>
                </>
              ) : null}
            </li>
          );
        })}
      </ul>
      {circuit.visas.length > 0 ? (
        <HistoriqueParapheur visas={circuit.visas} parDecret={parDecret} />
      ) : null}
      {visualiseur}
    </div>
  );
}

/**
 * Actions du parapheur, de la plus ancienne à la plus récente (transmis, renvoyé, présenté). Titre
 * attribué par décret : « Transmis pour le Conseil des ministres », jamais « au signataire ».
 */
function HistoriqueParapheur({
  visas,
  parDecret,
}: {
  visas: VisaParapheurDto[];
  parDecret: boolean;
}) {
  const langue = useLocale();
  const t = useTranslations("instruction.circuit.parapheur");
  return (
    <div className="border-t border-bordure pt-4">
      <h3 className="font-semibold">{t("historique")}</h3>
      <ol className="mt-2 flex flex-col gap-2">
        {visas.map((v, i) => (
          <li key={`${v.action}-${i}`} className="flex flex-col gap-1">
            <p>
              {t(
                v.action === "transmise" && parDecret
                  ? "decret.transmise"
                  : `actions.${v.action === "transmise" || v.action === "renvoyee" ? v.action : "presentee"}`,
                {
                  auteur: v.auteur,
                  date: formaterDate(v.le, langue),
                },
              )}
            </p>
            {v.motif ? (
              <blockquote className="border-l-2 border-bordure pl-3 whitespace-pre-line text-texte-doux">
                {v.motif}
              </blockquote>
            ) : null}
          </li>
        ))}
      </ol>
    </div>
  );
}

/** Copie jointe : PDF, JPG ou PNG de 10 Mo au plus (l'API refait le contrôle par la signature). */
export const TAILLE_MAX_COPIE = 10 * 1024 * 1024;
const TYPES = ["application/pdf", "image/jpeg", "image/png"];
const EXTENSIONS = /\.(pdf|jpe?g|png)$/i;

/** Refus côté navigateur, avant tout envoi : clé de message, ou `null` si le fichier convient. */
export function controlerCopie(f: {
  name: string;
  size: number;
  type: string;
}): "format" | "taille" | null {
  if (f.size > TAILLE_MAX_COPIE) return "taille";
  if (f.size === 0 || !(TYPES.includes(f.type) || EXTENSIONS.test(f.name))) return "format";
  return null;
}

/** Date du jour à Conakry (UTC+0, sans heure d'été), au format du champ date. */
export function aujourdhuiConakry(maintenant: Date = new Date()): string {
  return dateDuJour(maintenant);
}

type ErreursAvis = Partial<Record<"instance" | "sens" | "dateAvis" | "motif" | "fichier", string>>;

/**
 * Enregistrement de l'avis d'une instance consultée par un agent du service instructeur (US-02.13) :
 * instance (parmi celles qui manquent), sens, date de l'avis, motif et copie, tous obligatoires.
 * L'avis enregistré ne se modifie plus ; l'écran se met à jour sans recharger.
 */
export function EnregistrerAvisInstance({
  demandeId,
  attendues,
  langue,
}: {
  demandeId: number;
  attendues: LigneInstanceDto[];
  langue: string;
}) {
  const t = useTranslations("instruction.circuit.enregistrer");
  const tMotif = useTranslations("instruction.motif");
  const id = useId();
  const router = useRouter();
  const champFichier = useRef<HTMLInputElement>(null);
  const [instance, setInstance] = useState<string | null>(
    attendues.length === 1 ? (attendues[0]?.code ?? null) : null,
  );
  const [sens, setSens] = useState<"favorable" | "defavorable" | null>(null);
  const [dateAvis, setDateAvis] = useState("");
  const [motif, setMotif] = useState("");
  const [fichier, setFichier] = useState<File | null>(null);
  const [erreurs, setErreurs] = useState<ErreursAvis>({});
  const [erreurApi, setErreurApi] = useState<string | null>(null);
  const [succes, setSucces] = useState<string | null>(null);
  const [enCours, demarrer] = useTransition();
  const maxDate = aujourdhuiConakry();

  function choisirFichier(f: File | undefined) {
    if (!f) return;
    const probleme = controlerCopie(f);
    setFichier(probleme ? null : f);
    setErreurs((e) => ({ ...e, fichier: probleme ? t(`erreurs.${probleme}`) : undefined }));
    if (probleme && champFichier.current) champFichier.current.value = "";
  }

  function verifier(): boolean {
    const e: ErreursAvis = {};
    if (!instance) e.instance = t("erreurs.instance");
    if (!sens) e.sens = t("erreurs.sens");
    if (!dateAvis) e.dateAvis = t("erreurs.date");
    else if (dateAvis > maxDate) e.dateAvis = t("erreurs.dateFuture");
    const probleme = erreurMotif(motif);
    if (probleme) e.motif = tMotif(`erreurs.${probleme}`);
    if (!fichier) e.fichier = t("erreurs.fichier");
    setErreurs(e);
    return Object.keys(e).length === 0;
  }

  function enregistrer() {
    setErreurApi(null);
    setSucces(null);
    if (!verifier() || !instance || !sens || !fichier) return;
    const libelle = attendues.find((a) => a.code === instance);
    demarrer(async () => {
      const donnees = new FormData();
      donnees.set("instance", instance);
      donnees.set("favorable", String(sens === "favorable"));
      donnees.set("dateAvis", dateAvis);
      donnees.set("motif", motif.trim());
      donnees.set("fichier", fichier);
      try {
        const r = await fetch(`/api/demandes/${demandeId}/avis-instances`, {
          method: "POST",
          body: donnees,
        });
        if (!r.ok) {
          const corps = (await r.json().catch(() => ({}))) as {
            message?: string;
            details?: { champs?: { champ: string; message: string }[] };
          };
          const champs = corps.details?.champs ?? [];
          if (champs.length > 0) {
            setErreurs(Object.fromEntries(champs.map((c) => [c.champ, c.message])) as ErreursAvis);
            return;
          }
          setErreurApi(corps.message ?? t("echec"));
          actualiser(router);
          return;
        }
        setSucces(t("succes", { instance: libelle ? libelleInstance(libelle, langue) : "" }));
        setInstance(null);
        setSens(null);
        setDateAvis("");
        setMotif("");
        setFichier(null);
        if (champFichier.current) champFichier.current.value = "";
        actualiser(router);
      } catch {
        setErreurApi(t("echec"));
      }
    });
  }

  const aideFichier = `${id}-fichier-aide`;
  const erreurFichier = `${id}-fichier-erreur`;
  const erreurDate = `${id}-date-erreur`;
  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-texte-doux">{t("obligatoires")}</p>
      {succes ? (
        <Alerte nature="succes" titre={succes}>
          {t("succesSuite")}
        </Alerte>
      ) : null}
      <fieldset aria-describedby={erreurs.instance ? `${id}-instance-erreur` : undefined}>
        <legend className="font-semibold">
          {t("instance")}{" "}
          <span aria-hidden="true" className="text-danger">
            *
          </span>
        </legend>
        <div className="mt-2 grid grid-cols-1 gap-2">
          {attendues.map((a) => (
            <label
              key={a.code}
              className={cn(
                "flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border px-3 py-2",
                instance === a.code ? "border-royal bg-ice" : "border-bordure bg-white",
              )}
            >
              <input
                type="radio"
                name={`${id}-instance`}
                value={a.code}
                checked={instance === a.code}
                onChange={() => {
                  setInstance(a.code);
                  setErreurs((e) => ({ ...e, instance: undefined }));
                }}
                className="size-5 accent-royal"
              />
              {libelleInstance(a, langue)}
            </label>
          ))}
        </div>
        {erreurs.instance ? (
          <p id={`${id}-instance-erreur`} className="mt-1 text-sm font-semibold text-danger">
            {erreurs.instance}
          </p>
        ) : null}
      </fieldset>

      <fieldset aria-describedby={erreurs.sens ? `${id}-sens-erreur` : undefined}>
        <legend className="font-semibold">
          {t("sens")}{" "}
          <span aria-hidden="true" className="text-danger">
            *
          </span>
        </legend>
        <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
          {(["favorable", "defavorable"] as const).map((valeur) => (
            <label
              key={valeur}
              className={cn(
                "flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border px-3 py-2",
                sens === valeur ? "border-royal bg-ice" : "border-bordure bg-white",
              )}
            >
              <input
                type="radio"
                name={`${id}-sens`}
                value={valeur}
                checked={sens === valeur}
                onChange={() => {
                  setSens(valeur);
                  setErreurs((e) => ({ ...e, sens: undefined }));
                }}
                className="size-5 accent-royal"
              />
              {t(valeur)}
            </label>
          ))}
        </div>
        {erreurs.sens ? (
          <p id={`${id}-sens-erreur`} className="mt-1 text-sm font-semibold text-danger">
            {erreurs.sens}
          </p>
        ) : null}
      </fieldset>

      <div className="flex flex-col gap-2">
        <label htmlFor={`${id}-date`} className="font-semibold">
          {t("date")}{" "}
          <span aria-hidden="true" className="text-danger">
            *
          </span>
        </label>
        <input
          id={`${id}-date`}
          type="date"
          max={maxDate}
          value={dateAvis}
          aria-invalid={erreurs.dateAvis ? true : undefined}
          aria-describedby={erreurs.dateAvis ? erreurDate : undefined}
          onChange={(e) => {
            setDateAvis(e.target.value);
            setErreurs((x) => ({ ...x, dateAvis: undefined }));
          }}
          className="min-h-11 w-full max-w-xs rounded-lg border border-bordure bg-white px-3"
        />
        {erreurs.dateAvis ? (
          <p id={erreurDate} className="text-sm font-semibold text-danger">
            {erreurs.dateAvis}
          </p>
        ) : null}
      </div>

      <ChampMotif
        id={`${id}-motif`}
        libelle={t("motif")}
        aide={t("motifAide")}
        valeur={motif}
        surChangement={(v) => {
          setMotif(v);
          if (erreurs.motif && !erreurMotif(v)) setErreurs((e) => ({ ...e, motif: undefined }));
        }}
        erreur={erreurs.motif}
        mentionObligatoire={false}
      />

      <div className="flex flex-col gap-2">
        <label htmlFor={`${id}-fichier`} className="font-semibold">
          {t("fichier")}{" "}
          <span aria-hidden="true" className="text-danger">
            *
          </span>
        </label>
        <p id={aideFichier} className="text-sm text-texte-doux">
          {t("fichierAide")}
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
            {t("choisi", { nom: fichier.name })}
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
        <Bouton type="button" taille="grande" onClick={enregistrer} disabled={enCours}>
          <Send aria-hidden="true" className="size-5" />
          {enCours ? t("enCours") : t("bouton")}
        </Bouton>
      </div>
    </div>
  );
}

type ActionParapheur = "transmettre" | "renvoyer";

export type ParapheurProps = {
  demandeId: number;
  numero: string;
  /** Libellé du signataire du catalogue (D4), à qui le dossier est transmis. */
  signataire: string;
  /**
   * Titre attribué par décret (US-02.12) : le dossier est transmis pour le Conseil des ministres ;
   * le Président de la République ne décide pas dans la plateforme, le guichet unique enregistre
   * la délibération puis le décret.
   */
  parDecret?: boolean;
  transmettre: (id: number) => Promise<ResultatAction<null>>;
  renvoyer: (id: number, motif: string) => Promise<ResultatAction<null>>;
  serie?: ContexteSerie | null;
};

/**
 * Parapheur du Secrétaire général (US-02.13) : il ne signe rien ; il transmet le dossier au
 * signataire, ou le renvoie au service instructeur avec un motif (aperçu avant confirmation). Titre
 * par décret (US-02.12) : il le transmet pour le Conseil des ministres.
 * Après l'action, le dossier suivant de la file s'ouvre.
 */
export function ParapheurSecretaireGeneral({
  demandeId,
  numero,
  signataire,
  transmettre,
  renvoyer,
  serie,
  parDecret = false,
}: ParapheurProps) {
  const t = useTranslations("instruction.circuit.parapheur");
  // Titre par décret : libellés de la transmission pour le Conseil des ministres.
  const cle = (k: string) => (parDecret && t.has(`decret.${k}`) ? `decret.${k}` : k);
  const tMotif = useTranslations("instruction.motif");
  const id = useId();
  const router = useRouter();
  const [action, setAction] = useState<ActionParapheur | null>(null);
  const [erreurAction, setErreurAction] = useState(false);
  const [motif, setMotif] = useState("");
  const [erreurChamp, setErreurChamp] = useState<string | undefined>();
  const [confirmation, setConfirmation] = useState(false);
  const [erreurApi, setErreurApi] = useState<string | null>(null);
  const [enCours, demarrer] = useTransition();

  function verifier(): boolean {
    if (!action) {
      setErreurAction(true);
      return false;
    }
    const probleme = erreurMotif(motif);
    if (action === "renvoyer" && probleme) {
      setErreurChamp(tMotif(`erreurs.${probleme}`));
      return false;
    }
    return true;
  }

  function envoyer() {
    if (!action) return;
    setErreurApi(null);
    demarrer(async () => {
      const r =
        action === "transmettre"
          ? await transmettre(demandeId)
          : await renvoyer(demandeId, motif.trim());
      if (r.ok) {
        router.push(
          adresseApresAction(serie ?? null, "au-parapheur", {
            numero,
            resultat: action === "transmettre" ? "transmise" : "renvoyee",
          }),
        );
        return;
      }
      setConfirmation(false);
      const champ = r.erreur.champs.find((c) => c.champ === "motif");
      if (champ) {
        setErreurChamp(champ.message);
        return;
      }
      setErreurApi(r.erreur.message);
      actualiser(router);
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <fieldset
        className="flex flex-col gap-3"
        aria-describedby={erreurAction ? `${id}-erreur-action` : undefined}
      >
        <legend className="mb-2 font-semibold">{t("choix")}</legend>
        {(["transmettre", "renvoyer"] as const).map((a) => {
          const choisi = action === a;
          return (
            <label
              key={a}
              className={cn(
                "flex min-h-11 cursor-pointer items-start gap-3 rounded-lg border-2 bg-white p-4",
                choisi ? "border-royal bg-ice" : "border-bordure hover:border-royal",
              )}
            >
              <input
                type="radio"
                name={`${id}-action`}
                value={a}
                checked={choisi}
                onChange={() => {
                  setAction(a);
                  setErreurAction(false);
                  setErreurChamp(undefined);
                }}
                className="mt-1 size-5 shrink-0 accent-royal"
              />
              <span className="flex flex-col gap-1">
                <span className="font-semibold">{t(cle(`options.${a}`))}</span>
                <span className="text-sm text-texte-doux">
                  {t(cle(`options.${a}Aide`), { signataire })}
                </span>
              </span>
            </label>
          );
        })}
        {erreurAction ? (
          <p id={`${id}-erreur-action`} className="font-semibold text-danger">
            {t("choixRequis")}
          </p>
        ) : null}
      </fieldset>

      {action === "renvoyer" ? (
        <ChampMotif
          id={`${id}-motif`}
          libelle={t("motif")}
          aide={t("motifAide")}
          valeur={motif}
          surChangement={(v) => {
            setMotif(v);
            if (erreurChamp) setErreurChamp(undefined);
          }}
          erreur={erreurChamp}
          apercu={t("apercu")}
        />
      ) : null}

      {erreurApi ? (
        <Alerte nature="erreur" titre={t("echec")}>
          {erreurApi}
        </Alerte>
      ) : null}

      <div>
        <Bouton
          type="button"
          taille="grande"
          disabled={enCours || action === null}
          onClick={() => {
            if (verifier()) setConfirmation(true);
          }}
        >
          {action === "renvoyer"
            ? t("boutonRenvoyer")
            : action === "transmettre"
              ? t(cle("boutonTransmettre"))
              : t("boutonChoisir")}
        </Bouton>
      </div>

      <Dialogue
        ouvert={confirmation}
        titre={
          action === "renvoyer"
            ? t("confirmation.titreRenvoi", { numero })
            : t(cle("confirmation.titreTransmission"), { numero, signataire })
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
              {t("confirmation.annuler")}
            </Bouton>
            <Bouton type="button" onClick={envoyer} disabled={enCours}>
              {enCours ? t("enCours") : t("confirmation.confirmer")}
            </Bouton>
          </>
        }
      >
        <div className="flex flex-col gap-2">
          <p>
            {action === "renvoyer"
              ? t("confirmation.renvoi")
              : t(cle("confirmation.transmission"), { signataire })}
          </p>
          {action === "renvoyer" && motif.trim() ? (
            <blockquote className="border-l-2 border-bordure pl-3 whitespace-pre-line text-texte-doux">
              {motif.trim()}
            </blockquote>
          ) : null}
        </div>
      </Dialogue>
    </div>
  );
}

/**
 * Dossier renvoyé par le Secrétaire général (US-02.13) : l'agent du service instructeur lit le
 * motif du renvoi, fait le nécessaire, puis présente de nouveau le dossier. Quand la carte « Action
 * attendue » dit déjà la consigne (`etape.agentPresenter`), le bloc ne la répète pas
 * (`avecExplication={false}`) ; seul, il la donne.
 */
export function PresenterAuSecretaireGeneral({
  demandeId,
  numero,
  motifRenvoi,
  presenter,
  serie,
  avecExplication = true,
}: {
  demandeId: number;
  numero: string;
  motifRenvoi: string | null;
  presenter: (id: number) => Promise<ResultatAction<null>>;
  serie?: ContexteSerie | null;
  /** Faux quand la carte qui l'accueille dit déjà la consigne : une seule phrase. */
  avecExplication?: boolean;
}) {
  const t = useTranslations("instruction.circuit.presenter");
  const router = useRouter();
  const [erreurApi, setErreurApi] = useState<string | null>(null);
  const [enCours, demarrer] = useTransition();

  function envoyer() {
    setErreurApi(null);
    demarrer(async () => {
      const r = await presenter(demandeId);
      if (r.ok) {
        router.push(
          adresseApresAction(serie ?? null, "avis-instances", { numero, resultat: "presentee" }),
        );
        return;
      }
      setErreurApi(r.erreur.message);
      actualiser(router);
    });
  }

  return (
    <div className="flex flex-col gap-4">
      {avecExplication ? <p>{t("explication")}</p> : null}
      {motifRenvoi ? (
        <div className="flex flex-col gap-1">
          <p className="text-sm font-semibold">{t("motif")}</p>
          <blockquote className="rounded-lg border border-bordure bg-fond px-3 py-2 break-words whitespace-pre-line">
            {motifRenvoi}
          </blockquote>
        </div>
      ) : null}
      {erreurApi ? (
        <Alerte nature="erreur" titre={t("echec")}>
          {erreurApi}
        </Alerte>
      ) : null}
      <div>
        <Bouton type="button" taille="grande" onClick={envoyer} disabled={enCours}>
          <Send aria-hidden="true" className="size-5" />
          {enCours ? t("enCours") : t("bouton")}
        </Bouton>
      </div>
    </div>
  );
}
