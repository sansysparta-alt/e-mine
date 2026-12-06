import {
  ErreurApi,
  examinerRecevabilite,
  lireDecision,
  lireDemande,
  lireDocumentDelivre,
  lireSignalementsDocument,
  lireAvis,
  lireCircuitInstances,
  lireComplements,
  lireSuivi,
  compterATraiter,
  lireEtatDelivrance,
  lireTitrePresidentiel,
  listerDemandes,
  listerPaiementsDemande,
  listerPassages,
  listerPieces,
} from "@emine/api-client";
import { TraductionsClient } from "@/i18n/traductions-client";
import {
  Alerte,
  Bouton,
  Carte,
  EnTetePage,
  formaterDate,
  formaterDateHeure,
  formaterHeure,
  dateDansJours,
  formaterGnf,
  joursCalendairesDepuis,
} from "@emine/ui";
import { CalendarClock, CreditCard, Hourglass, TriangleAlert } from "@emine/ui/icones";
import type { Metadata } from "next";
import { libelleDocument, libelleSignataire } from "@/composants/referentiels";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { ATTENTE_LONGUE_JOURS } from "@/composants/demande/date-attente";
import { FriseSuivi } from "@/composants/demande/frise-suivi";
import { StatutDemande } from "@/composants/demande/statut-demande";
import { ListePieces } from "@/composants/documents/liste-pieces";
import { prochaineEtape } from "@/composants/demande/prochaine-etape";
import { RecepisseDepot } from "@/composants/delivrance/recepisse-depot";
import { DocumentDelivre } from "@/composants/delivrance/document-delivre";
import { ListeSignalements, SignalerDocument } from "@/composants/delivrance/signalements";
import { RevoquerDocument } from "@/composants/delivrance/revoquer-document";
import { SignerDelivrer } from "@/composants/delivrance/signer-delivrer";
import { ListeAvis, RendreAvis } from "@/composants/instruction/avis";
import {
  ComplementSansReponse,
  DemandeComplement,
  HistoriqueComplements,
  ReponseComplement,
  ResumeComplement,
} from "@/composants/instruction/complements";
import {
  EnregistrerAvisInstance,
  ListeAvisInstances,
  ParapheurSecretaireGeneral,
  PresenterAuSecretaireGeneral,
} from "@/composants/instruction/circuit-instances";
import { DecisionRendue } from "@/composants/instruction/decision-rendue";
import {
  ActesPresidentiels,
  EnregistrerActe,
  RejeterTitrePresidentiel,
} from "@/composants/instruction/titre-presidentiel";
import { cleEtapeSignataire } from "@/composants/instruction/etape-signataire";
import { ExamenRecevabilite } from "@/composants/instruction/examen-recevabilite";
import { PriseDecision } from "@/composants/instruction/prise-decision";
import { RejetPaiementDepasse } from "@/composants/instruction/rejet-paiement-depasse";
import { profilPaiement } from "@/composants/paiement/statut";
import { TableauPaiements } from "@/composants/paiement/tableau-paiements";
import { proposerUnRemboursement } from "@/serveur/actions-remboursements";
import { BarreSerie } from "@/composants/travail/barre-serie";
import { HistoriquePassages } from "@/composants/travail/historique-passages";
import {
  type ContexteSerie,
  cleLibelleFile,
  groupesDepuis,
  lireActionFaite,
  parametresListe,
  lireFileJusquAuCourant,
  positionDansFile,
} from "@/composants/travail/file-travail";
import {
  cloreSansReponse,
  declarer,
  demanderUnComplement,
  relancerDemandeur,
  rendreUnAvis,
  rendreDecision,
  rejeterPaiementDepasse,
  repondreAuComplement,
  revoquer,
  signaler,
  deciderUnSignalement,
  presenterLeDossier,
  renvoyerLeDossier,
  signerEtDelivrer,
  transmettreLeDossier,
} from "@/serveur/actions-instruction";
import { FilArianeApp } from "@/composants/fil-ariane-app";
import { MemoriserDossier } from "@/composants/recherche/memoriser-dossier";
import {
  ExplicationPaiementRejete,
  paiementRejeteAExpliquer,
} from "@/composants/paiement/paiement-rejete";
import { complementAPayer, ExplicationComplement } from "@/composants/paiement/complement";
import { appelPage, chargerMoi, chargerReferentiels, optionsApi } from "@/serveur/donnees";

/** Statuts d'une demande en cours : le temps d'attente à l'étape s'affiche. */
const STATUTS_EN_COURS = new Set([
  "deposee",
  "complement_requis",
  "recevable",
  "en_instruction",
  "avis_rendu",
  "decision",
  "droits_payes",
]);

/** Statuts où le document délivré existe (US-06.4). */
const STATUTS_DELIVRES = new Set(["delivree", "archivee"]);

/** Statuts où l'instruction technique n'a pas commencé (aucun avis à montrer). */
const STATUTS_AVANT_INSTRUCTION = new Set(["brouillon", "deposee"]);

/** Statuts où aucune décision ne peut encore exister (avant la recevabilité). */
const STATUTS_SANS_DECISION = new Set(["brouillon", "deposee", "complement_requis"]);

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("detail");
  return { title: t("titreOnglet") };
}

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{
    deposee?: string;
    /** Réponse au complément envoyée (US-05.2) : confirmation au demandeur. */
    complement?: string;
    depuis?: string;
    /** Traitement en série : groupe de la file de travail d'où le dossier est ouvert. */
    file?: string;
    /** Action menée sur le dossier précédent de la série (confirmation). */
    fait?: string;
    resultat?: string;
    document?: string;
  }>;
};

/** Une demande déposée (US-03.4) : numéro, statut, document, pièces et prochaine étape. */
export default async function DetailDemande(props: Props) {
  return (
    <TraductionsClient
      espaces={[
        "delivrance",
        "demande",
        "detail",
        "instruction",
        "paiement",
        "proposerRemboursement",
        "referentiels",
        "travail",
        "visualiseur",
      ]}
    >
      <ContenuDetailDemande {...props} />
    </TraductionsClient>
  );
}

async function ContenuDetailDemande({ params, searchParams }: Props) {
  const [{ id }, recherche] = await Promise.all([params, searchParams]);
  const { deposee, depuis, file, complement: complementEnvoye } = recherche;
  if (!/^\d{1,18}$/.test(id)) notFound();
  const chemin = `/demandes/${id}`;
  let demande;
  try {
    demande = (await appelPage(chemin, async () => lireDemande(Number(id), await optionsApi())))
      .data;
  } catch (e) {
    if (e instanceof ErreurApi && e.code === "DEM-002") notFound();
    throw e;
  }
  if (demande.statut === "brouillon") redirect(`/demandes/${id}/modifier`);
  const t = await getTranslations("detail");
  const langue = await getLocale();
  const tReferentiels = await getTranslations("referentiels");
  const [moi, { documents }, pieces, paiements, suivi] = await Promise.all([
    chargerMoi(),
    chargerReferentiels(),
    appelPage(chemin, async () => listerPieces(Number(id), await optionsApi())),
    appelPage(chemin, async () => listerPaiementsDemande(Number(id), await optionsApi())),
    // US-07.3 : frise de suivi calculée par l'API (une seule définition des étapes).
    appelPage(chemin, async () => lireSuivi(Number(id), await optionsApi())),
  ]);
  // Passages dans le traitement en série : visibles de tous les agents (correctifs ergonomie).
  const passages = moi.interne
    ? (await appelPage(chemin, async () => listerPassages(Number(id), await optionsApi()))).data
    : null;
  const document = documents.find((d) => d.code === demande.typeDocumentCode);
  // Fiche retirée du catalogue : le libellé gardé par la demande, jamais le seul sigle.
  const libelleDuDocument = libelleDocument(
    document ?? { libelleFr: demande.libelleDocument, libelleEn: demande.libelleDocumentEn },
    langue,
  );
  // US-05.2 : compléments demandés (en cours et traités), lus par qui voit la demande.
  const etatComplements = (
    await appelPage(chemin, async () => lireComplements(Number(id), await optionsApi()))
  ).data;
  const complementOuvert = etatComplements.complements.find((c) => c.ouvert) ?? null;
  const complementsTraites = etatComplements.complements.filter((c) => !c.ouvert);
  // Délai dépassé et complément demandé par son service : l'agent relance ou clôt (À traiter).
  const sansReponse =
    complementOuvert !== null && etatComplements.delaiDepasse && demande.aTraiterParMoi;
  // US-05.3 : avis techniques requis par le catalogue (pièces internes, agents seulement), à
  // partir de l'instruction technique.
  const enInstruction =
    demande.statut === "en_instruction" ||
    (demande.statut === "complement_requis" &&
      complementOuvert?.statutOrigine === "en_instruction");
  const etatAvis =
    moi.interne &&
    (document?.avisRequis.length ?? 0) > 0 &&
    !STATUTS_AVANT_INSTRUCTION.has(demande.statut)
      ? (await appelPage(chemin, async () => lireAvis(Number(id), await optionsApi()))).data
      : null;
  const avisAffiches =
    etatAvis && (enInstruction || etatAvis.requis.some((a) => a.rendu)) ? etatAvis : null;
  // US-05.1 : l'agent qui instruit examine la recevabilité d'une demande déposée.
  const examen =
    demande.statut === "deposee" && moi.interne && moi.permissions.includes("INSTRUIRE")
      ? (await appelPage(chemin, async () => examinerRecevabilite(Number(id), await optionsApi())))
          .data
      : null;
  // US-05.4 : décision du signataire (formulaire s'il peut décider, décision rendue pour tous).
  const etatDecision = STATUTS_SANS_DECISION.has(demande.statut)
    ? null
    : (await appelPage(chemin, async () => lireDecision(Number(id), await optionsApi()))).data;
  const decisionRendue = etatDecision?.decisionFavorable != null;
  // US-02.13 : avis des instances consultées (enregistrés par le service instructeur) et parapheur
  // du Secrétaire général, selon la fiche du dépôt ; profils internes, dès la recevabilité.
  const circuit =
    moi.interne && !STATUTS_AVANT_INSTRUCTION.has(demande.statut)
      ? (await appelPage(chemin, async () => lireCircuitInstances(Number(id), await optionsApi())))
          .data
      : null;
  const avecCircuit =
    circuit !== null && (circuit.instances.length > 0 || circuit.visas.length > 0);
  // US-02.12 : titre attribué par décret présidentiel. Le guichet unique (CPDM) enregistre le
  // Conseil des ministres, le décret, le rejet motivé ou l'abrogation, puis délivre la notice.
  const parDecret =
    demande.parDecret ||
    (etatDecision?.parDecret ?? suivi.data.etapes.some((e) => e.cle === "conseil-ministres"));
  const etatTitre =
    moi.interne && etatDecision?.parDecret
      ? (await appelPage(chemin, async () => lireTitrePresidentiel(Number(id), await optionsApi())))
          .data
      : null;
  // US-06.3 : le signataire du catalogue signe et délivre quand les droits sont payés ; pour un
  // titre attribué par décret, le guichet unique délivre la notice (cachet de la plateforme).
  const etatDelivrance =
    demande.statut === "droits_payes" &&
    moi.interne &&
    (moi.permissions.includes("SIGNER") || (parDecret && moi.permissions.includes("INSTRUIRE")))
      ? (await appelPage(chemin, async () => lireEtatDelivrance(Number(id), await optionsApi())))
          .data
      : null;
  // US-06.4 : le document délivré, consultable par qui voit la demande.
  let documentDelivre = null;
  if (STATUTS_DELIVRES.has(demande.statut)) {
    try {
      documentDelivre = (
        await appelPage(chemin, async () => lireDocumentDelivre(Number(id), await optionsApi()))
      ).data;
    } catch (e) {
      if (!(e instanceof ErreurApi && e.code === "DOC-005")) throw e;
    }
  }
  // US-06.8 : droits du profil connecté sur le document (le signataire révoque, la Brigade signale)
  // et ses signalements ; profils internes seulement.
  const signalements =
    documentDelivre && moi.interne
      ? (
          await appelPage(chemin, async () =>
            lireSignalementsDocument(Number(id), await optionsApi()),
          )
        ).data
      : null;
  const aPayer = document?.tarifs.aPayerAuDepotGnf;
  const etapeCalculee = prochaineEtape(
    demande.statut,
    { interne: moi.interne, permissions: moi.permissions },
    { fraisPayes: demande.fraisPayes, paiementEnVerification: demande.paiementEnVerification },
  );
  // Qui attend quoi avant la décision (US-02.13) : avis des instances, renvoi, parapheur du SG.
  const etapeAttenteCircuit = !demande.etapeCircuit
    ? null
    : moi.interne
      ? {
          cle:
            demande.etapeCircuit === "avis-instances"
              ? "agentAttenteAvisInstances"
              : demande.etapeCircuit === "renvoi"
                ? "agentAttenteRenvoi"
                : demande.etapeCircuit === "conseil-ministres"
                  ? "agentAttenteConseil"
                  : demande.etapeCircuit === "decret"
                    ? "agentAttenteDecret"
                    : "agentAttenteVisa",
          pour: "agent" as const,
        }
      : {
          // L'usager n'a rien à faire : il sait qui a la main et ce qui suit (E2).
          cle:
            demande.etapeCircuit === "avis-instances"
              ? "demandeurAvisInstances"
              : demande.etapeCircuit === "renvoi"
                ? "demandeurReprise"
                : demande.etapeCircuit === "conseil-ministres"
                  ? "demandeurConseil"
                  : demande.etapeCircuit === "decret"
                    ? "demandeurDecret"
                    : "demandeurVisa",
          pour: "demandeur" as const,
        };
  // US-02.12 : l'acte à enregistrer par le guichet unique passe avant tout le reste.
  const etapeTitre = etatTitre?.peutRejeter
    ? "cpdmRejet"
    : etatTitre?.peutConseil
      ? "cpdmConseil"
      : etatTitre?.peutDecret
        ? etatTitre.aRegulariser
          ? "cpdmRegulariser"
          : "cpdmDecret"
        : etatDelivrance?.peutDelivrer && etatDelivrance.notice
          ? "cpdmNotice"
          : null;
  const etape = etapeTitre
    ? { cle: etapeTitre, pour: "agent" as const }
    : etatDecision?.peutDecider
      ? {
          cle: cleEtapeSignataire({
            pieces: pieces.data.length,
            favorablePossible: etatDecision.favorablePossible,
          }),
          pour: "agent" as const,
        }
      : etatDelivrance?.peutDelivrer
        ? { cle: "signataireDelivrer", pour: "agent" as const }
        : circuit?.peutViser
          ? { cle: parDecret ? "sgViserDecret" : "sgViser", pour: "agent" as const }
          : circuit?.peutPresenter
            ? { cle: "agentPresenter", pour: "agent" as const }
            : etatAvis?.peutRendre
              ? { cle: "agentRendreAvis", pour: "agent" as const }
              : circuit?.peutEnregistrer
                ? { cle: "agentAvisInstances", pour: "agent" as const }
                : sansReponse
                  ? { cle: "agentSansReponse", pour: "agent" as const }
                  : (etapeAttenteCircuit ?? etapeCalculee);
  const numero = demande.numero ?? "";
  const attenteEtape = joursCalendairesDepuis(demande.etapeDepuis);
  // Traitement en série (correctifs J5) : position dans la file, dossier suivant après l'action.
  const groupesFile = file
    ? groupesDepuis(
        (await appelPage(chemin, async () => compterATraiter(await optionsApi()))).data,
        moi,
      )
    : [];
  const groupeSerie = groupesFile.find((g) => g.cle === file);
  let barre = null;
  let serie: ContexteSerie | null = null;
  if (groupeSerie) {
    // Lecture page par page (100 par appel), arrêtée dès que le dossier et son suivant sont connus.
    const { ids, total } = await lireFileJusquAuCourant(async (numeroPage) => {
      const lot = await appelPage(chemin, async () =>
        listerDemandes(
          { ...parametresListe(groupeSerie), page: numeroPage, taille: 100 },
          await optionsApi(),
        ),
      );
      return { ids: lot.data.elements.map((d) => d.id), total: lot.data.total };
    }, demande.id);
    const position = positionDansFile(ids, demande.id);
    const suivant = position.dansLaFile
      ? position.suivant
      : (ids.find((x) => x !== demande.id) ?? null);
    serie = { groupe: groupeSerie.cle, suivant };
    barre = (
      <BarreSerie
        demandeId={demande.id}
        groupe={groupeSerie.cle}
        cleLibelle={cleLibelleFile(groupeSerie.cle, groupesFile)}
        position={position.dansLaFile ? position.position : null}
        total={total}
        precedent={position.dansLaFile ? position.precedent : null}
        suivant={suivant}
      />
    );
  }
  const faite = lireActionFaite({
    numero: recherche.fait,
    resultat: recherche.resultat,
    document: recherche.document,
  });
  const tTravail = await getTranslations("travail");
  const tDates = await getTranslations("dates");
  const tComplement = await getTranslations("instruction.complement");
  const tAvis = await getTranslations("instruction.avis");
  const tCircuit = await getTranslations("instruction.circuit");
  const tSuivi = await getTranslations("suivi");
  // Fil d'Ariane : la file de travail d'où vient l'agent (correctifs J4 et J5), sinon la liste.
  const rubrique = groupeSerie
    ? { cle: "aTraiter", href: `/a-traiter?groupe=${groupeSerie.cle}` }
    : depuis === "guichet" || depuis === "decisions"
      ? "aTraiter"
      : "mesDemandes";
  /** L'agent a une action à mener ici : mise en page dossier + panneau d'action. */
  const actionAgent =
    examen !== null ||
    sansReponse ||
    etatAvis?.peutRendre === true ||
    etatDecision?.peutDecider === true ||
    etatDelivrance?.peutDelivrer === true ||
    circuit?.peutEnregistrer === true ||
    circuit?.peutViser === true ||
    circuit?.peutPresenter === true ||
    etapeTitre !== null;
  const actionPayer =
    etape?.cle === "demandeurPayerFrais"
      ? "FRAIS"
      : etape?.cle === "demandeurPayerDroits"
        ? "DROITS"
        : null;

  // Blocs de la fiche, disposés selon le profil (dossier + panneau d'action pour l'agent).
  const blocInfos = (
    <Carte>
      <dl className="grid grid-cols-1 gap-x-6 gap-y-2 sm:grid-cols-[auto_1fr]">
        <dt className="font-semibold">{t("statut")}</dt>
        <dd>
          <StatutDemande demande={demande} interne={moi.interne} />
        </dd>
        <dt className="font-semibold">{t("document")}</dt>
        <dd>{`${libelleDuDocument} (${demande.sigle})`}</dd>
        <dt className="font-semibold">{t("deposeLe")}</dt>
        <dd>{demande.deposeLe ? formaterDateHeure(demande.deposeLe, langue) : "—"}</dd>
        {demande.deposeLe ? (
          <>
            <dt className="font-semibold">{t("recepisse.libelle")}</dt>
            <dd className="-my-2">
              <RecepisseDepot demandeId={demande.id} numero={demande.numero} />
            </dd>
          </>
        ) : null}
        {STATUTS_EN_COURS.has(demande.statut) ? (
          <>
            <dt className="font-semibold">{tDates("etapeDepuis")}</dt>
            {/* R2, D3 : date et heure d'entrée à l'étape, jamais « aujourd'hui » seul ; signalée à partir de 5 jours. */}
            <dd
              className={
                attenteEtape >= ATTENTE_LONGUE_JOURS
                  ? "font-semibold text-avertissement"
                  : undefined
              }
            >
              {tDates("depuis", {
                jours: attenteEtape,
                heure: formaterHeure(demande.etapeDepuis, langue),
                date: formaterDate(demande.etapeDepuis, langue),
              })}
            </dd>
          </>
        ) : null}
        {document && moi.interne && STATUTS_EN_COURS.has(demande.statut) ? (
          <>
            <dt className="font-semibold">{t("delai")}</dt>
            <dd>
              {t("delaiValeur", { jours: document.delaiJours })}
              {" · "}
              {demande.enRetard && demande.joursRestants !== null ? (
                <span className="inline-flex items-center gap-1 font-semibold text-danger">
                  <TriangleAlert aria-hidden="true" className="size-4" />
                  {t("delaiDepasseDe", { jours: -demande.joursRestants })}
                </span>
              ) : demande.delaiSuspendu ? (
                <span className="text-texte-doux">
                  {demande.motifSuspension === "droits"
                    ? t("delaiPauseDroits")
                    : t("delaiSuspendu")}
                  {demande.joursRestants !== null
                    ? ` (${t("delaiReste", { jours: demande.joursRestants })})`
                    : ""}
                </span>
              ) : demande.joursRestants !== null ? (
                <span
                  className={
                    demande.procheDepassement
                      ? "inline-flex items-center gap-1 font-semibold text-avertissement"
                      : "text-texte-doux"
                  }
                >
                  {demande.procheDepassement ? (
                    <Hourglass aria-hidden="true" className="size-4" />
                  ) : null}
                  {t("delaiReste", { jours: demande.joursRestants })}
                </span>
              ) : !demande.delaiDemarre ? (
                <span className="text-texte-doux">{t("delaiNonDemarre")}</span>
              ) : null}
            </dd>
          </>
        ) : null}
        {demande.delaiDroits ? (
          // US-02.16 (L7-Q10) : droits à payer sous 15 jours ouvrables, pour l'usager comme pour
          // l'agent ; le guichet unique prononce le rejet motivé une fois le délai dépassé.
          <>
            <dt className="font-semibold">{t("droits")}</dt>
            <dd className="flex flex-col items-start gap-2">
              {demande.delaiDroits.depasse ? (
                <span className="inline-flex items-center gap-1 font-semibold text-danger">
                  <TriangleAlert aria-hidden="true" className="size-4" />
                  {t("droitsDepasse", { date: formaterDate(demande.delaiDroits.echeance, langue) })}
                </span>
              ) : (
                <span
                  className={
                    demande.delaiDroits.joursOuvrablesRestants <= 5
                      ? "inline-flex items-center gap-1 font-semibold text-avertissement"
                      : undefined
                  }
                >
                  {demande.delaiDroits.joursOuvrablesRestants <= 5 ? (
                    <Hourglass aria-hidden="true" className="size-4" />
                  ) : null}
                  {t("droitsAvant", {
                    date: formaterDate(demande.delaiDroits.echeance, langue),
                    jours: Math.max(0, demande.delaiDroits.joursOuvrablesRestants),
                  })}
                </span>
              )}
              {demande.delaiDroits.depasse &&
              demande.aTraiterParMoi &&
              moi.permissions.includes("INSTRUIRE") ? (
                <RejetPaiementDepasse
                  demandeId={demande.id}
                  numero={demande.numero ?? ""}
                  echeance={formaterDate(demande.delaiDroits.echeance, langue)}
                  rejeter={rejeterPaiementDepasse}
                />
              ) : null}
            </dd>
          </>
        ) : null}
        <dt className="font-semibold">{t("demandeur")}</dt>
        <dd>
          {demande.demandeur.prenom} {demande.demandeur.nom}
          {demande.demandeur.organisation ? ` · ${demande.demandeur.organisation}` : ""}
          {moi.interne && demande.demandeur.email ? (
            <>
              {" · "}
              <a
                href={`mailto:${demande.demandeur.email}`}
                className="text-royal underline underline-offset-4"
              >
                {demande.demandeur.email}
              </a>
            </>
          ) : null}
        </dd>
        {demande.motifRejet && !decisionRendue ? (
          <>
            <dt className="font-semibold">{t("motifRejet")}</dt>
            <dd className="whitespace-pre-line">{demande.motifRejet}</dd>
          </>
        ) : null}
      </dl>
    </Carte>
  );
  // Ce qui débloque l'instruction : avis attendus (agents), puis décision du signataire.
  const avisEnAttente =
    demande.statut === "en_instruction" && etatAvis
      ? etatAvis.requis.filter((a) => !a.rendu).map((a) => a.libelle)
      : [];
  const tTitre = await getTranslations("instruction.titre");
  // Titre attribué par décret : le dossier va au Président de la République par le Conseil des
  // ministres (le Secrétaire général le transmet au guichet unique qui en enregistre les actes).
  // Signataire du catalogue (D4) ; repli pour un titre par décret si la fiche n'est pas lue.
  const signataireCatalogue = etatDecision?.signataire ?? (parDecret ? null : document?.signataire);
  const signataire = signataireCatalogue
    ? libelleSignataire(signataireCatalogue, tReferentiels)
    : parDecret
      ? tTitre("signataire")
      : "";
  // Chaque précision va à son étape de la frise : avis techniques à l'instruction, signataire
  // attendu à la décision (US-07.6).
  const precisions: Record<string, string> = {};
  if (demande.statut === "en_instruction") {
    precisions.instruction =
      avisEnAttente.length > 0
        ? tSuivi("precisions.avis", { profils: avisEnAttente.join(", ") })
        : tSuivi("precisions.examenTechnique");
  }
  // US-02.13 : avis des instances attendus, puis visa du Secrétaire général, puis décision.
  if (demande.etapeCircuit === "avis-instances") {
    // Nombre seulement : la liste des instances est dans le bloc des avis (frise lisible).
    const attendues = circuit
      ? circuit.instances.filter((l) => !l.enregistre).length
      : (document?.avisInstances.length ?? 0);
    precisions["avis-instances"] = tSuivi("precisions.avisInstances", { nombre: attendues });
  } else if (demande.etapeCircuit === "visa") {
    precisions.visa = parDecret
      ? tSuivi("precisions.visaDecret")
      : tSuivi("precisions.visa", { signataire });
  } else if (demande.etapeCircuit === "renvoi") {
    precisions.visa = tSuivi("precisions.renvoi");
  } else if (demande.etapeCircuit === "conseil-ministres") {
    precisions["conseil-ministres"] = tSuivi("precisions.conseilMinistres");
  } else if (demande.etapeCircuit === "decret") {
    precisions.decision = tSuivi("precisions.decret", { signataire });
  } else if (demande.statut === "recevable" || demande.statut === "avis_rendu") {
    precisions.decision = tSuivi("precisions.decision", { signataire });
  }
  const blocSuivi = (
    <Carte titre={tSuivi("titre")}>
      <FriseSuivi
        etapes={suivi.data.etapes}
        interne={moi.interne}
        precisions={precisions}
        paiementUnique={
          document?.tarifs.fraisDossierGnf == null && document?.tarifs.attestationGnf != null
        }
      />
    </Carte>
  );
  const blocPassages = passages ? <HistoriquePassages historique={passages} /> : null;
  // Charte S2 : pas de bloc vide ; un dossier sans pièce jointe n'affiche pas « Pièces jointes (0) ».
  const blocPieces =
    pieces.data.length > 0 ? (
      <Carte
        titre={t("pieces", { nombre: pieces.data.filter((p) => p.remplaceeLe == null).length })}
      >
        <ListePieces demandeId={demande.id} pieces={pieces.data} />
      </Carte>
    ) : null;
  const blocDocument = documentDelivre ? (
    <Carte
      titre={documentDelivre.scelleParLaPlateforme ? t("noticeDelivree") : t("documentDelivre")}
    >
      <DocumentDelivre
        demandeId={demande.id}
        document={documentDelivre}
        actions={
          // Un signalement ouvert se décide dans sa carte (révoquer ou classer) : un seul bouton
          // « Révoquer » sur l'écran (lot 6-bis, R6).
          // Titre attribué par décret : seul un décret d'abrogation l'annule (bloc du titre).
          !parDecret &&
          signalements?.peutAnnuler &&
          !signalements.signalements.some((s) => s.aTraiterParMoi) ? (
            <RevoquerDocument
              demandeId={demande.id}
              numero={documentDelivre.numero}
              revoquer={revoquer}
            />
          ) : signalements?.peutSignaler ? (
            <SignalerDocument
              demandeId={demande.id}
              numero={documentDelivre.numero}
              signaler={signaler}
            />
          ) : undefined
        }
      />
      {signalements && signalements.signalements.length > 0 ? (
        <div className="mt-6">
          <ListeSignalements
            signalements={signalements.signalements}
            decider={deciderUnSignalement}
          />
        </div>
      ) : null}
    </Carte>
  ) : null;
  // Titre par décret : pour les agents, la carte des actes dit déjà le décret ; la carte
  // « Décision » reste pour l'investisseur, qui ne voit pas celle des actes.
  const blocDecision =
    etatDecision && decisionRendue && !(moi.interne && etatTitre?.decretNumero != null) ? (
      <Carte titre={t("decision")}>
        <DecisionRendue etat={etatDecision} />
      </Carte>
    ) : null;
  const blocAvis = avisAffiches ? (
    <Carte
      titre={tAvis("titre", {
        rendus: avisAffiches.requis.filter((a) => a.rendu).length,
        requis: avisAffiches.requis.length,
      })}
    >
      <ListeAvis avis={avisAffiches} />
    </Carte>
  ) : null;
  const blocCircuit =
    circuit && avecCircuit ? (
      <Carte
        titre={
          circuit.instances.length > 0
            ? tCircuit("titre", {
                enregistres: circuit.instances.filter((l) => l.enregistre).length,
                requis: circuit.instances.length,
              })
            : tCircuit("parapheur.titre")
        }
      >
        <ListeAvisInstances
          demandeId={demande.id}
          circuit={circuit}
          langue={langue}
          parDecret={parDecret}
        />
      </Carte>
    ) : null;
  // Actes présidentiels (US-02.12) ; le décret d'abrogation s'enregistre ici, après la délivrance.
  const blocTitre =
    etatTitre &&
    (etatTitre.conseilDate != null || etatTitre.decretNumero != null || etatTitre.peutAbroger) ? (
      <Carte titre={t("titrePresidentiel")}>
        <ActesPresidentiels
          demandeId={demande.id}
          etat={etatTitre}
          copieDecretAvecLaNotice={documentDelivre?.copieDecretNom != null}
        />
        {etatTitre.peutAbroger && documentDelivre ? (
          <details className="mt-4 border-t border-bordure pt-4">
            <summary className="flex min-h-11 cursor-pointer items-center font-semibold text-royal">
              {tTitre("boutons.abrogation")}
            </summary>
            <div className="mt-3">
              <EnregistrerActe
                demandeId={demande.id}
                numero={numero}
                nature="abrogation"
                dateMin={etatTitre.decretDate}
                numeroDocument={documentDelivre.numero}
              />
            </div>
          </details>
        ) : null}
      </Carte>
    ) : null;
  const dernierRenvoi = circuit?.visas.findLast((v) => v.action === "renvoyee") ?? null;
  const blocComplements =
    complementsTraites.length > 0 ? (
      <Carte titre={tComplement("historique.titre", { nombre: complementsTraites.length })}>
        <HistoriqueComplements complements={complementsTraites} interne={moi.interne} />
      </Carte>
    ) : null;
  // Paiement rejeté expliqué à l'usager (US-07.5) : motif, somme rendue, ce qu'il reste à faire.
  const rejete = moi.interne ? null : paiementRejeteAExpliquer(paiements.data);
  // Même règle que l'action attendue de la liste : frais (déposée) ou droits (décision) dus.
  const sommeDue =
    !demande.paiementEnVerification &&
    ((demande.statut === "deposee" &&
      !demande.fraisPayes &&
      (rejete?.objet === "FRAIS_DOSSIER" || rejete?.objet === "ATTESTATION")) ||
      (demande.statut === "decision" && rejete?.objet === "DROITS"));
  // US-04.12 : paiement incomplet, le reste est attendu (rien tant qu'un complément est vérifié).
  const complement =
    moi.interne || demande.paiementEnVerification ? null : complementAPayer(paiements.data);
  const blocPaiementRejete = complement ? (
    <ExplicationComplement paiement={complement} demandeId={demande.id} />
  ) : rejete ? (
    <ExplicationPaiementRejete paiement={rejete} demandeId={demande.id} resteAPayer={sommeDue} />
  ) : null;
  const blocPaiements =
    paiements.data.length > 0 ? (
      <Carte titre={t("paiements.titre", { nombre: paiements.data.length })}>
        <TableauPaiements
          paiements={paiements.data}
          adaptation="conteneur"
          profil={profilPaiement(moi)}
          proposerRemboursement={
            moi.interne && moi.permissions.includes("ENCAISSER")
              ? proposerUnRemboursement
              : undefined
          }
        />
      </Carte>
    ) : null;
  // Délai prévu, dit à l'usager dans « Prochaine étape » (retours ergonomie) : durée du catalogue
  // et date de réponse attendue, ou pourquoi elle n'est pas encore connue (frais, pause).
  const delaiPrevu =
    etape?.pour === "demandeur" && document && STATUTS_EN_COURS.has(demande.statut)
      ? demande.enRetard && demande.joursRestants !== null
        ? t("etape.delai.depasse", {
            delai: document.delaiJours,
            jours: -demande.joursRestants,
          })
        : demande.delaiSuspendu
          ? t(
              demande.motifSuspension === "droits"
                ? "etape.delai.pauseDroits"
                : "etape.delai.pauseComplement",
              { delai: document.delaiJours },
            )
          : !demande.delaiDemarre
            ? t("etape.delai.nonDemarre", { delai: document.delaiJours })
            : demande.joursRestants !== null
              ? t("etape.delai.echeance", {
                  delai: document.delaiJours,
                  date: formaterDate(dateDansJours(demande.joursRestants), langue),
                })
              : null
      : null;
  const blocEtape = etape ? (
    <Carte titre={t(`etape.titre.${etape.pour}`)}>
      {delaiPrevu ? (
        <p className="mb-3 flex items-start gap-2 font-semibold text-navy">
          <CalendarClock aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
          <span>{delaiPrevu}</span>
        </p>
      ) : null}
      <p>
        {t(`etape.${etape.cle}`, {
          montant: aPayer != null ? formaterGnf(aPayer, langue) : "—",
          droits:
            document?.tarifs.droitsGnf != null
              ? formaterGnf(document.tarifs.droitsGnf, langue)
              : "—",
          signataire: signataire || "—",
          limite: complementOuvert ? formaterDate(complementOuvert.dateLimite, langue) : "—",
        })}
      </p>
      {complementOuvert ? (
        <div className="mt-4 border-t border-bordure pt-4">
          <ResumeComplement complement={complementOuvert} interne={moi.interne} />
        </div>
      ) : null}
      {complementOuvert && etatComplements.peutRepondre ? (
        <div className="mt-4 border-t border-bordure pt-4">
          <ReponseComplement
            demandeId={demande.id}
            complement={complementOuvert}
            repondre={repondreAuComplement}
          />
        </div>
      ) : null}
      {etatAvis?.peutRendre ? (
        <div className="mt-4 flex flex-col gap-3 border-t border-bordure pt-4">
          <RendreAvis demandeId={demande.id} numero={numero} rendre={rendreUnAvis} serie={serie} />
          <DemandeComplement
            demandeId={demande.id}
            numero={numero}
            piecesProposees={document?.piecesRequises ?? []}
            demander={demanderUnComplement}
            groupe="avis-a-rendre"
            serie={serie}
          />
        </div>
      ) : null}
      {etatTitre?.peutConseil ? (
        <div className="mt-4 border-t border-bordure pt-4">
          <h3 className="mb-3 text-lg font-semibold">{tTitre("titres.conseil")}</h3>
          <EnregistrerActe
            demandeId={demande.id}
            numero={numero}
            nature="conseil-ministres"
            serie={serie}
          />
        </div>
      ) : null}
      {etatTitre?.peutDecret ? (
        <div className="mt-4 border-t border-bordure pt-4">
          <h3 className="mb-3 text-lg font-semibold">{tTitre("titres.decret")}</h3>
          <EnregistrerActe
            demandeId={demande.id}
            numero={numero}
            nature="decret"
            dateMin={etatTitre.conseilDate}
            serie={serie}
          />
        </div>
      ) : null}
      {etatTitre?.peutRejeter ? (
        <div className="mt-4 border-t border-bordure pt-4">
          <h3 className="mb-3 text-lg font-semibold">{tTitre("titres.rejet")}</h3>
          <RejeterTitrePresidentiel
            demandeId={demande.id}
            numero={numero}
            groupe={etatTitre.conseilDate ? "decret" : "conseil-ministres"}
            serie={serie}
          />
        </div>
      ) : null}
      {circuit?.peutEnregistrer ? (
        <div className="mt-4 border-t border-bordure pt-4">
          <h3 className="mb-3 text-lg font-semibold">{tCircuit("enregistrer.titre")}</h3>
          <EnregistrerAvisInstance
            demandeId={demande.id}
            attendues={circuit.instances.filter((l) => !l.enregistre)}
            langue={langue}
          />
        </div>
      ) : null}
      {circuit?.peutViser ? (
        <div className="mt-4 border-t border-bordure pt-4">
          <ParapheurSecretaireGeneral
            demandeId={demande.id}
            numero={numero}
            signataire={signataire}
            parDecret={parDecret}
            transmettre={transmettreLeDossier}
            renvoyer={renvoyerLeDossier}
            serie={serie}
          />
        </div>
      ) : null}
      {circuit?.peutPresenter ? (
        <div className="mt-4 border-t border-bordure pt-4">
          <PresenterAuSecretaireGeneral
            demandeId={demande.id}
            numero={numero}
            motifRenvoi={dernierRenvoi?.motif ?? null}
            presenter={presenterLeDossier}
            serie={serie}
            // La carte dit déjà la consigne du renvoi : le bloc ne la répète pas.
            avecExplication={etape?.cle !== "agentPresenter"}
          />
        </div>
      ) : null}
      {complementOuvert && sansReponse ? (
        <div className="mt-4 border-t border-bordure pt-4">
          <ComplementSansReponse
            demandeId={demande.id}
            numero={numero}
            dateLimite={complementOuvert.dateLimite}
            relancer={relancerDemandeur}
            clore={cloreSansReponse}
            serie={serie}
          />
        </div>
      ) : null}
      {examen ? (
        <div className="mt-4 border-t border-bordure pt-4">
          <ExamenRecevabilite
            demandeId={demande.id}
            numero={numero}
            examen={examen}
            piecesRequises={document?.piecesRequises ?? []}
            declarer={declarer}
            demanderComplement={demanderUnComplement}
            serie={serie}
          />
        </div>
      ) : null}
      {etatDecision?.peutDecider ? (
        <div className="mt-4 border-t border-bordure pt-4">
          <PriseDecision
            demandeId={demande.id}
            numero={numero}
            signataire={libelleSignataire(etatDecision.signataire, tReferentiels)}
            droitsGnf={etatDecision.droitsGnf}
            favorablePossible={etatDecision.favorablePossible}
            decider={rendreDecision}
            serie={serie}
          />
        </div>
      ) : null}
      {etatDelivrance?.peutDelivrer ? (
        <div className="mt-4 border-t border-bordure pt-4">
          <SignerDelivrer
            demandeId={demande.id}
            numero={numero}
            document={libelleDuDocument}
            signataire={libelleSignataire(etatDelivrance.signataire, tReferentiels)}
            signerEtDelivrer={signerEtDelivrer}
            serie={serie}
            notice={etatDelivrance.notice}
          />
        </div>
      ) : null}
      {actionPayer && moi.permissions.includes("PAYER") ? (
        <div className="mt-4">
          <Bouton asChild taille="grande">
            <Link href={`/demandes/${demande.id}/paiement`}>
              <CreditCard aria-hidden="true" className="size-5" />
              {t(`etape.actionPayer.${actionPayer}`)}
            </Link>
          </Bouton>
        </div>
      ) : null}
    </Carte>
  ) : null;

  return (
    <div className="flex flex-col gap-6">
      {faite ? (
        <Alerte
          nature="succes"
          titre={tTravail(`fait.${faite.resultat}`, {
            numero: faite.numero,
            document: faite.document ?? "",
          })}
        >
          {tTravail("suivantOuvert", { numero })}
        </Alerte>
      ) : null}
      {barre}
      {complementEnvoye === "envoye" && !moi.interne ? (
        <Alerte nature="succes" titre={tComplement("reponse.envoyee")}>
          {tComplement("reponse.envoyeeSuite")}
        </Alerte>
      ) : null}
      {deposee === "1" ? (
        <Alerte nature="succes" titre={t("confirmation", { numero })}>
          {t("confirmationSuite")}
        </Alerte>
      ) : null}
      <EnTetePage
        titre={t("titre", { numero })}
        description={
          document ? `${libelleDocument(document, langue)} (${demande.sigle})` : undefined
        }
        retour={<FilArianeApp rubrique={rubrique} courante={numero} />}
      />
      <MemoriserDossier
        compte={moi.id}
        id={demande.id}
        numero={demande.numero}
        document={libelleDuDocument}
      />
      {blocSuivi}
      {actionAgent ? (
        // E2 : à 375 px, l'action attendue suit le statut (et non le bas de la page).
        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_26rem]">
          <div className="flex flex-col gap-6 lg:col-start-1 lg:row-start-1">{blocInfos}</div>
          <aside
            aria-label={t("panneauAction")}
            className="flex flex-col gap-6 lg:sticky lg:top-20 lg:col-start-2 lg:row-span-2 lg:row-start-1"
          >
            {blocEtape}
          </aside>
          <div className="flex flex-col gap-6 lg:col-start-1 lg:row-start-2">
            {blocAvis}
            {blocCircuit}
            {blocTitre}
            {blocPassages}
            {blocDocument}
            {blocPieces}
            {blocComplements}
            {blocDecision}
            {blocPaiements}
          </div>
        </div>
      ) : (
        <>
          {blocInfos}
          {blocPassages}
          {blocDocument}
          {blocPaiementRejete}
          {blocEtape}
          {blocAvis}
          {blocCircuit}
          {blocTitre}
          {blocDecision}
          {blocComplements}
          {blocPaiements}
          {blocPieces}
        </>
      )}
    </div>
  );
}
