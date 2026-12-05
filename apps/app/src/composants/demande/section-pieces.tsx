"use client";

import type { PieceDto } from "@emine/api-client";
import { Alerte, BadgeStatut, cn, type DocumentAffiche, formaterTaille } from "@emine/ui";
import { Eye, FileText, FileUp, Loader2, RefreshCw, Trash2 } from "@emine/ui/icones";
import { useTranslations, useLocale } from "next-intl";
import { type DragEvent, useEffect, useId, useRef, useState } from "react";
import { documentDePiece, useVisualiseurDocument } from "../documents/visualiseur";

import { AUTRE_PIECE, controlerFichier, TAILLE_MAX_OCTETS } from "./controle-fichier";

export { AUTRE_PIECE, controlerFichier, TAILLE_MAX_OCTETS };

/**
 * Où vivent les pièces : par défaut celles d'une demande (`/api/demandes/<id>/pieces`). Les pièces
 * de l'organisation de l'investisseur (US-01.9) réutilisent ce même composant avec leur propre
 * source : liste, ajout (POST) et retrait (DELETE `<url>/<id>`) par le relais BFF.
 */
export type SourcePieces = {
  url: string;
  /** Adresses d'affichage et de téléchargement d'une pièce, pour le visualiseur. */
  adresseContenu: (piece: PieceDto) => DocumentAffiche;
  /** Le serveur remplace lui-même la pièce du même type : rien à retirer après l'ajout. */
  remplaceParLeServeur?: boolean;
};

export type SectionPiecesProps = {
  /** Demande concernée ; absent quand une `source` est donnée. */
  demandeId?: number;
  source?: SourcePieces;
  /** Pièces déjà connues de la page : la liste n'est alors pas relue auprès de l'API. */
  piecesInitiales?: PieceDto[];
  /** Pièces proposées sans être obligatoires (badge « Facultative »), dans l'ordre. */
  piecesFacultatives?: string[];
  /** Étiquette d'une pièce non obligatoire, par type (« Facultative » par défaut). */
  etiquettes?: Record<string, string>;
  /** Consultation seulement (la CPDM lit les pièces d'une organisation) : ni ajout, ni retrait. */
  lectureSeule?: boolean;
  /** Ligne « Autre pièce » en fin de liste (vrai par défaut, comme pour une demande). */
  autrePiece?: boolean;
  /** Consigne affichée au-dessus de la liste ; celle d'une demande par défaut. */
  consigne?: string;
  piecesRequises: string[];
  /** Libellé affiché de chaque pièce, dans la langue de l'interface (US-02.9) ; défaut : le code. */
  libelles?: Record<string, string>;
  /** Prévenu à chaque changement de la liste (récapitulatif, dépôt). */
  surChangement?: (pieces: PieceDto[]) => void;
  /**
   * Réponse à un complément (US-05.2) : seules les pièces ajoutées depuis cet instant (ISO 8601)
   * sont affichées, comptées et modifiables ; le dossier déjà déposé reste intact.
   */
  depuis?: string;
};

type Erreur = { code: string; message?: string };

const CODES_CONNUS = ["DOC-001", "DOC-002", "DOC-003", "DEM-003", "AUTH-001"];

async function lireErreur(r: Response): Promise<Erreur> {
  try {
    const corps = (await r.json()) as { code?: string; message?: string };
    return { code: corps.code ?? `HTTP-${r.status}`, message: corps.message };
  } catch {
    return { code: r.status === 401 ? "AUTH-001" : `HTTP-${r.status}` };
  }
}

/**
 * Pièces jointes d'un brouillon (US-03.2, correctifs J2 C5–C7, correctifs J4) : une liste
 * compacte, une ligne par pièce attendue du catalogue plus « Autre pièce », précédée de
 * l'avancement (pièces obligatoires fournies). Choisir un fichier ou le glisser sur la ligne
 * l'envoie aussitôt ; une pièce obligatoire déjà fournie se remplace en un geste ; chaque fichier
 * s'ouvre dans le visualiseur (consultation, puis téléchargement si besoin) ou se retire.
 */
export function SectionPieces({
  demandeId,
  source,
  piecesInitiales,
  piecesFacultatives = [],
  autrePiece = true,
  lectureSeule = false,
  etiquettes,
  consigne,
  piecesRequises,
  libelles,
  surChangement,
  depuis,
}: SectionPiecesProps) {
  const t = useTranslations("demande.pieces");
  const [pieces, setPieces] = useState<PieceDto[] | null>(piecesInitiales ?? null);
  const [erreurChargement, setErreurChargement] = useState<Erreur | null>(null);
  const { ouvrir, visualiseur } = useVisualiseurDocument();
  const url = source?.url ?? `/api/demandes/${demandeId}/pieces`;
  const adresseContenu =
    source?.adresseContenu ?? ((p: PieceDto) => documentDePiece(demandeId ?? 0, p));
  const remplaceParLeServeur = source?.remplaceParLeServeur ?? false;

  // Rappel gardé dans une référence : le chargement initial ne dépend que de l'adresse.
  const rappel = useRef(surChangement);
  useEffect(() => {
    rappel.current = surChangement;
  }, [surChangement]);

  useEffect(() => {
    if (piecesInitiales) return;
    let actif = true;
    fetch(url)
      .then(async (r) => {
        if (!r.ok) throw await lireErreur(r);
        return (await r.json()) as PieceDto[];
      })
      .then((liste) => {
        if (!actif) return;
        const seuil = depuis ? Date.parse(depuis) : null;
        setPieces(seuil === null ? liste : liste.filter((p) => Date.parse(p.deposeLe) >= seuil));
      })
      .catch((e: Erreur) => {
        if (actif) setErreurChargement(e);
      });
    return () => {
      actif = false;
    };
  }, [url, depuis, piecesInitiales]);

  // Le parent (récapitulatif, dépôt) est prévenu après chaque changement de la liste, dans un
  // effet : jamais pendant le rendu ni dans une fonction de mise à jour d'état (interdit par React).
  useEffect(() => {
    if (pieces !== null) rappel.current?.(pieces);
  }, [pieces]);

  function mettreAJour(modifier: (liste: PieceDto[]) => PieceDto[]) {
    setPieces((avant) => modifier(avant ?? []));
  }

  const types = [...piecesRequises, ...piecesFacultatives, ...(autrePiece ? [AUTRE_PIECE] : [])];
  const fournies = piecesRequises.filter((p) => pieces?.some((x) => x.typePiece === p)).length;
  const total = piecesRequises.length;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-2">
        <p className="text-texte-doux">{consigne ?? t("consigne")}</p>
        {total > 0 ? (
          <div className="flex items-center gap-3">
            <div
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={total}
              aria-valuenow={pieces === null ? undefined : fournies}
              aria-label={t("avancementLibelle")}
              className="h-2 flex-1 overflow-hidden rounded-full bg-fond ring-1 ring-bordure"
            >
              <div
                className={cn(
                  "h-full rounded-full transition-[width]",
                  fournies === total ? "bg-succes" : "bg-royal",
                )}
                style={{ width: `${pieces === null ? 0 : (fournies / total) * 100}%` }}
              />
            </div>
            <p className="shrink-0 text-sm font-semibold">
              {t("avancement", { fournies: pieces === null ? 0 : fournies, total })}
            </p>
          </div>
        ) : null}
      </div>
      {erreurChargement ? (
        <Alerte nature="erreur" titre={t("erreurs.chargement")}>
          {erreurChargement.message || null}
        </Alerte>
      ) : null}
      <ul className="flex flex-col divide-y divide-bordure rounded-carte border border-bordure bg-white">
        {types.map((type) => (
          <li key={type}>
            <LignePiece
              type={type}
              libelle={libelles?.[type]}
              obligatoire={piecesRequises.includes(type)}
              remplaceParLeServeur={remplaceParLeServeur}
              lectureSeule={lectureSeule}
              etiquette={etiquettes?.[type]}
              pieces={pieces === null ? null : pieces.filter((p) => p.typePiece === type)}
              url={url}
              surAjout={(p) => mettreAJour((l) => [...l, p])}
              surRetrait={(p) => mettreAJour((l) => l.filter((x) => x.id !== p.id))}
              surConsultation={(p) => ouvrir(adresseContenu(p))}
            />
          </li>
        ))}
      </ul>
      {visualiseur}
    </div>
  );
}

type LignePieceProps = {
  /** Libellé affiché (traduction de la pièce) ; défaut : le type. */
  libelle?: string;
  type: string;
  obligatoire: boolean;
  remplaceParLeServeur: boolean;
  lectureSeule: boolean;
  etiquette?: string;
  /** `null` pendant le chargement. */
  pieces: PieceDto[] | null;
  url: string;
  surAjout: (p: PieceDto) => void;
  surRetrait: (p: PieceDto) => void;
  surConsultation: (p: PieceDto) => void;
};

/** Une pièce attendue : état, bouton d'ajout (ou de remplacement), fichiers joints, erreurs. */
function LignePiece({
  type,
  libelle,
  obligatoire,
  remplaceParLeServeur,
  lectureSeule,
  etiquette,
  pieces,
  url,
  surAjout,
  surRetrait,
  surConsultation,
}: LignePieceProps) {
  const langue = useLocale();
  const t = useTranslations("demande.pieces");
  const id = useId();
  const champ = useRef<HTMLInputElement>(null);
  const [erreur, setErreur] = useState<Erreur | null>(null);
  const [message, setMessage] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const [retrait, setRetrait] = useState(false);
  const [survol, setSurvol] = useState(false);
  const fichiers = pieces ?? [];
  const fournie = fichiers.length > 0;
  /** Une pièce obligatoire n'a qu'un fichier : en choisir un autre remplace le précédent. */
  const remplacer = (obligatoire || remplaceParLeServeur) && fournie;
  const titre = type === AUTRE_PIECE ? t("autre") : (libelle ?? type);

  async function envoyer(fichier: File | undefined) {
    if (!fichier || envoi) return;
    setErreur(null);
    setMessage("");
    const refus = controlerFichier(fichier);
    if (refus) {
      setErreur({ code: refus });
      return;
    }
    setEnvoi(true);
    try {
      const donnees = new FormData();
      donnees.set("typePiece", type);
      donnees.set("fichier", fichier);
      const r = await fetch(url, { method: "POST", body: donnees });
      if (!r.ok) throw await lireErreur(r);
      const piece = (await r.json()) as PieceDto;
      surAjout(piece);
      if (remplacer) {
        // Le nouveau fichier est enregistré : l'ancien peut être retiré sans risque de perte.
        for (const ancien of fichiers) {
          if (remplaceParLeServeur) {
            surRetrait(ancien);
            continue;
          }
          const s = await fetch(`${url}/${ancien.id}`, { method: "DELETE" });
          if (s.ok) surRetrait(ancien);
        }
        setMessage(t("remplacee", { nom: piece.nomFichier }));
      } else {
        setMessage(t("ajoutee", { nom: piece.nomFichier }));
      }
    } catch (e) {
      setErreur(e as Erreur);
    } finally {
      setEnvoi(false);
      if (champ.current) champ.current.value = "";
    }
  }

  async function retirer(piece: PieceDto) {
    if (retrait) return;
    setRetrait(true);
    setErreur(null);
    setMessage("");
    try {
      const r = await fetch(`${url}/${piece.id}`, { method: "DELETE" });
      if (!r.ok) {
        const e = await lireErreur(r);
        // Retirer est idempotent : une pièce déjà retirée (double clic, renvoi réseau) n'est pas
        // une erreur, le résultat attendu est atteint.
        if (e.code !== "DOC-003") {
          setErreur(e);
          return;
        }
      }
      surRetrait(piece);
      setMessage(t("retiree", { nom: piece.nomFichier }));
    } finally {
      setRetrait(false);
    }
  }

  function deposer(e: DragEvent<HTMLElement>) {
    e.preventDefault();
    setSurvol(false);
    void envoyer(e.dataTransfer.files[0]);
  }

  const action = envoi ? t("envoi") : remplacer ? t("remplacer") : t("ajouter");
  const IconeAction = envoi ? Loader2 : remplacer ? RefreshCw : FileUp;

  return (
    <section
      aria-labelledby={`${id}-titre`}
      aria-busy={envoi || undefined}
      onDragOver={(e) => {
        e.preventDefault();
        setSurvol(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setSurvol(false);
      }}
      onDrop={lectureSeule ? undefined : deposer}
      className={cn(
        "flex flex-col gap-2 px-4 py-3 transition-colors",
        survol && "bg-ice outline-2 -outline-offset-2 outline-royal outline-dashed",
        erreur && !survol && "bg-danger-fond/40",
      )}
    >
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1">
          <h3 id={`${id}-titre`} className="font-texte text-base font-semibold text-navy">
            {titre}
          </h3>
          {obligatoire ? (
            <BadgeStatut ton={fournie ? "succes" : "avertissement"}>
              {fournie ? t("fournie") : t("obligatoire")}
            </BadgeStatut>
          ) : (
            <BadgeStatut ton="neutre">{etiquette ?? t("facultative")}</BadgeStatut>
          )}
          {survol ? (
            <span className="text-sm font-semibold text-royal">{t("deposerIci")}</span>
          ) : null}
        </div>
        {lectureSeule ? null : (
          <label
            htmlFor={`${id}-fichier`}
            className={cn(
              "inline-flex min-h-11 shrink-0 cursor-pointer items-center justify-center gap-2 self-start rounded-lg border-2 px-4 font-semibold sm:self-auto",
              "focus-within:outline-3 focus-within:outline-offset-2 focus-within:outline-azure",
              remplacer
                ? "border-bordure bg-white text-royal hover:border-royal"
                : "border-royal bg-white text-royal hover:bg-ice",
              envoi && "cursor-wait opacity-80",
            )}
          >
            <IconeAction
              aria-hidden="true"
              className={cn("size-5", envoi && "motion-safe:animate-spin")}
            />
            <span aria-hidden="true">{action}</span>
            <input
              id={`${id}-fichier`}
              ref={champ}
              type="file"
              accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
              disabled={envoi}
              aria-label={t("champ", { piece: titre })}
              aria-describedby={erreur ? `${id}-erreur` : undefined}
              onChange={(e) => void envoyer(e.target.files?.[0])}
              className="sr-only"
            />
          </label>
        )}
      </div>

      {fichiers.length > 0 ? (
        <ul className="flex flex-col gap-1">
          {fichiers.map((p) => (
            <li
              key={p.id}
              className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg bg-fond px-3 py-1"
            >
              <FileText aria-hidden="true" className="size-5 shrink-0 text-texte-doux" />
              <span
                className="min-w-0 flex-1 text-sm"
                title={
                  p.empreinteSha256 ? t("empreinte", { valeur: p.empreinteSha256 }) : undefined
                }
              >
                <span className="font-semibold break-all">{p.nomFichier}</span>
                <span className="text-texte-doux"> · {formaterTaille(p.tailleOctets, langue)}</span>
              </span>
              <span className="flex items-center">
                <button
                  type="button"
                  onClick={() => surConsultation(p)}
                  className="inline-flex min-h-11 items-center gap-1 rounded-lg px-3 text-sm font-semibold text-royal hover:bg-ice"
                >
                  <Eye aria-hidden="true" className="size-4" />
                  {t("consulter")}
                  <span className="sr-only">{p.nomFichier}</span>
                </button>
                {lectureSeule ? null : (
                  <button
                    type="button"
                    onClick={() => void retirer(p)}
                    disabled={retrait}
                    className="inline-flex min-h-11 items-center gap-1 rounded-lg px-3 text-sm font-semibold text-danger hover:bg-danger-fond"
                  >
                    <Trash2 aria-hidden="true" className="size-4" />
                    {t("retirer")}
                    <span className="sr-only">{p.nomFichier}</span>
                  </button>
                )}
              </span>
            </li>
          ))}
        </ul>
      ) : null}

      {erreur ? (
        <div id={`${id}-erreur`}>
          <Alerte
            nature="erreur"
            titre={t(`erreurs.${CODES_CONNUS.includes(erreur.code) ? erreur.code : "autre"}`)}
          >
            {erreur.message || null}
          </Alerte>
        </div>
      ) : null}
      <p role="status" className={cn("text-sm text-succes", !message && "sr-only")}>
        {message}
      </p>
    </section>
  );
}
