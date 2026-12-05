import type { TonBadge } from "@emine/ui";

/**
 * Libellé et ton du statut d'une demande **selon le profil qui consulte** (correctifs ergonomie) :
 * le statut technique ne change pas, le libellé dit à chacun ce qui le concerne. Table unique,
 * utilisée partout (listes, fiches, tableaux de bord) ; libellés FR/EN dans
 * `statutsAffiches.demandeur.*` et `statutsAffiches.agent.*`.
 *
 * Code couleur commun : gris = rien à faire pour vous (ou en attente de l'autre partie), bleu = en
 * cours, orange = **action attendue de vous** (donnée par l'API : `aTraiterParMoi`), vert = abouti,
 * rouge = rejeté ou document révoqué. Un seul badge par ligne.
 */
export type PresentationStatut = { profil: "demandeur" | "agent"; cle: string; ton: TonBadge };

export type DemandeAffichee = {
  statut: string;
  fraisPayes: boolean;
  /** La somme attendue (frais ou droits) est en cours de vérification (US-04.7, calculé par l'API). */
  paiementEnVerification?: boolean;
  aTraiterParMoi: boolean;
  /** Document délivré puis révoqué : rouge partout, comme dans « Documents délivrés ». */
  documentRevoque?: boolean;
  /**
   * Demande qui attend la décision (US-02.13, calculé par l'API) : avis des instances consultées
   * à enregistrer, dossier renvoyé au service instructeur, ou au parapheur du Secrétaire général.
   */
  etapeCircuit?: string | null;
  /** Avis conforme défavorable (US-02.13, API) : seul le rejet motivé reste possible. */
  avisConformeDefavorable?: boolean;
  /**
   * Titre attribué par décret présidentiel (US-02.12, API) : le décret fait la décision et la
   * notice est scellée par la plateforme, aucun libellé ne parle de signature.
   */
  parDecret?: boolean;
  /**
   * L'avis technique du profil connecté est attendu (API) ; faux quand l'action attendue est
   * d'enregistrer l'avis des instances (guichet unique, US-02.13).
   */
  avisARendreParMoi?: boolean;
};

const INSTRUCTION = new Set(["recevable", "en_instruction", "avis_rendu"]);

function demandeur({
  statut,
  fraisPayes,
  paiementEnVerification: enVerification,
  documentRevoque,
  etapeCircuit,
  parDecret,
}: DemandeAffichee): [string, TonBadge] {
  if (statut === "brouillon") return ["aCompleter", "neutre"];
  // US-02.12 : titre attribué par décret, l'usager voit où en est le circuit du décret.
  if (INSTRUCTION.has(statut) && etapeCircuit === "conseil-ministres")
    return ["auConseilMinistres", "info"];
  if (INSTRUCTION.has(statut) && etapeCircuit === "decret") return ["decretAttendu", "info"];
  if (statut === "deposee") {
    if (fraisPayes) return ["verification", "info"];
    return enVerification ? ["paiementEnVerification", "neutre"] : ["fraisAPayer", "avertissement"];
  }
  if (statut === "complement_requis") return ["complementAFournir", "avertissement"];
  if (INSTRUCTION.has(statut)) return ["instruction", "info"];
  if (statut === "decision")
    return enVerification
      ? ["paiementEnVerification", "neutre"]
      : ["droitsAPayer", "avertissement"];
  if (statut === "droits_payes") return [parDecret ? "noticeEnPreparation" : "preparation", "info"];
  if (statut === "delivree")
    return documentRevoque ? ["documentRevoque", "danger"] : ["delivre", "succes"];
  if (statut === "rejetee") return ["rejetee", "danger"];
  return ["archivee", "neutre"];
}

function agent({
  statut,
  fraisPayes,
  paiementEnVerification: enVerification,
  aTraiterParMoi: moi,
  documentRevoque,
  etapeCircuit,
  avisConformeDefavorable,
  parDecret,
  avisARendreParMoi,
}: DemandeAffichee): [string, TonBadge] {
  if (statut === "deposee") {
    if (!fraisPayes)
      return enVerification ? ["paiementEnVerification", "neutre"] : ["fraisAttendus", "neutre"];
    return moi ? ["aExaminer", "avertissement"] : ["auGuichet", "info"];
  }
  // US-05.2 : sans réponse dans le délai, l'agent qui l'a demandé relance ou clôt (orange).
  if (statut === "complement_requis")
    return moi ? ["sansReponse", "avertissement"] : ["complementAttendu", "neutre"];
  // Porteur (30/11/2026) : pour tout signataire, la décision est une signature : « À signer »,
  // le rejet restant possible sur le même écran.
  if (statut === "recevable" || statut === "avis_rendu") {
    // US-02.13 : avis des instances, puis parapheur du Secrétaire général, avant la décision.
    if (etapeCircuit === "avis-instances")
      return moi
        ? ["avisInstancesAEnregistrer", "avertissement"]
        : ["avisInstancesAttendus", "info"];
    if (etapeCircuit === "renvoi")
      return moi ? ["aPresenter", "avertissement"] : ["renvoye", "info"];
    if (etapeCircuit === "visa") return moi ? ["aViser", "avertissement"] : ["auParapheur", "info"];
    // US-02.12 : titre attribué par décret, actes enregistrés par le guichet unique (CPDM).
    if (etapeCircuit === "conseil-ministres")
      return moi ? ["deliberationAEnregistrer", "avertissement"] : ["auConseilMinistres", "info"];
    if (etapeCircuit === "decret")
      return moi ? ["decretAEnregistrer", "avertissement"] : ["decretAttendu", "info"];
    // Seul un rejet motivé est possible : c'est une décision à prendre, pas un document à signer.
    if (avisConformeDefavorable)
      return moi ? ["aDecider", "avertissement"] : ["attenteDecision", "info"];
    return moi ? ["aSigner", "avertissement"] : ["attenteDecision", "info"];
  }
  // US-05.3 : l'avis du profil connecté est attendu (orange), sinon l'instruction suit son cours.
  // Le guichet unique, lui, enregistre les avis des instances consultées (« Avis à enregistrer »).
  if (statut === "en_instruction") {
    if (!moi) return ["instruction", "info"];
    return avisARendreParMoi === false
      ? ["avisInstancesAEnregistrer", "avertissement"]
      : ["avisARendre", "avertissement"];
  }
  // US-02.12 : titre décidé avant le décret (avant V55) : le guichet enregistre le décret.
  if ((statut === "decision" || statut === "droits_payes") && etapeCircuit === "decret")
    return moi ? ["decretAEnregistrer", "avertissement"] : ["decretAttendu", "info"];
  if (statut === "decision")
    return enVerification ? ["paiementEnVerification", "neutre"] : ["droitsAttendus", "neutre"];
  if (statut === "droits_payes") {
    if (parDecret) return moi ? ["noticeADelivrer", "avertissement"] : ["attenteNotice", "info"];
    return moi ? ["aSigner", "avertissement"] : ["attenteSignature", "info"];
  }
  if (statut === "delivree")
    return documentRevoque ? ["documentRevoque", "danger"] : ["delivree", "succes"];
  if (statut === "rejetee") return ["rejetee", "danger"];
  return ["archivee", "neutre"];
}

/** Présentation du statut pour un profil externe (demandeur) ou interne (agent, décideur). */
export function presentationStatut(d: DemandeAffichee, interne: boolean): PresentationStatut {
  const [cle, ton] = interne ? agent(d) : demandeur(d);
  return { profil: interne ? "agent" : "demandeur", cle, ton };
}

/**
 * Statuts où la main est au demandeur : payer les frais ou les droits, compléter. Un paiement
 * déclaré en cours de vérification (virement) rend la main au Ministère.
 */
function chezLeDemandeur({ statut, fraisPayes, paiementEnVerification }: DemandeAffichee): boolean {
  if (paiementEnVerification && (statut === "deposee" || statut === "decision")) return false;
  return (
    statut === "brouillon" ||
    (statut === "deposee" && !fraisPayes) ||
    statut === "complement_requis" ||
    statut === "decision"
  );
}

/**
 * Libellé du temps d'attente à l'étape, qui dit **qui attend** (retours ergonomie) : pour
 * l'usager, « Au ministère depuis… » ou « À vous d'agir depuis… » ; pour un agent, « Chez le
 * demandeur depuis… » ou « En attente depuis… ». Clés de `dates.*`.
 */
export function cleAttente(
  d: DemandeAffichee,
  interne: boolean,
): "attenteMinistere" | "attenteVous" | "attenteDemandeur" | "attente" {
  const usager = chezLeDemandeur(d);
  if (!interne) return usager ? "attenteVous" : "attenteMinistere";
  return usager ? "attenteDemandeur" : "attente";
}
