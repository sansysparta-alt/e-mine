import type { NotificationDto } from "@emine/api-client";
import {
  avecReferences,
  BadgeStatut,
  classesAuDessusDuLien,
  classesLienEtire,
  classesLigneCliquable,
  cn,
  formaterDate,
  formaterGnf,
  formaterHeure,
  joursCalendairesDepuis,
} from "@emine/ui";
import { CreditCard, FilePlus2 } from "@emine/ui/icones";
import Link from "next/link";
import { useTranslations, useLocale } from "next-intl";
import { cibleNotification } from "./cible";

/**
 * Adresse d'ouverture : marque la notification comme lue puis ouvre l'écran qui la concerne pour
 * le profil (remboursements du Responsable fiscal, demande, ou centre de notifications).
 */
export function adresseOuverture(
  n: Pick<NotificationDto, "id" | "demandeId" | "modele"> &
    Partial<Pick<NotificationDto, "organisationId">>,
): string {
  return `/notifications/${n.id}/ouvrir?vers=${encodeURIComponent(cibleNotification(n))}`;
}

/** Une action est encore attendue du destinataire (usager ou agent) : état calculé par l'API. */
export function estAFaire(n: Pick<NotificationDto, "action" | "etatAction">): boolean {
  return n.action != null || n.etatAction === "a-faire";
}

/** État d'une ligne : action à faire, action traitée (agent), ou simple information. */
export type EtatLigne = "a-faire" | "traite" | null;

export function etatLigne(n: Pick<NotificationDto, "action" | "etatAction">): EtatLigne {
  if (estAFaire(n)) return "a-faire";
  return n.etatAction === "traite" ? "traite" : null;
}

/** Une ligne se lit comme non lue si elle l'est et qu'elle n'est pas traitée (rien à lire). */
export function nonLueALire(n: Pick<NotificationDto, "lue" | "action" | "etatAction">): boolean {
  return !n.lue && etatLigne(n) !== "traite";
}

/**
 * Texte de la ligne : l'action attendue sans son « À faire : » (le badge le dit), ou, pour une
 * action traitée, le contexte du dossier (la phrase « Traité : … » est lue avec le badge).
 */
export function texteLigne(n: Pick<NotificationDto, "texte" | "action" | "etatAction">): string {
  const paragraphes = n.texte.split(/\n\s*\n/).map((p) => p.trim());
  if (etatLigne(n) === "traite") return paragraphes.slice(1).join(" ");
  const premier = paragraphes[0] ?? "";
  const sans = premier.replace(/^(À faire|To do)\s*:\s*/u, "");
  return sans === premier ? premier : sans.charAt(0).toUpperCase() + sans.slice(1);
}

/** Bouton de chaque action de l'usager : libellé, écran ouvert et icône. */
const ACTIONS = {
  "payer-frais": { cle: "payerFrais", icone: CreditCard, ecran: "paiement" },
  "payer-droits": { cle: "payerDroits", icone: CreditCard, ecran: "paiement" },
  completer: { cle: "completer", icone: FilePlus2, ecran: "demande" },
  "corriger-organisation": {
    cle: "corrigerOrganisation",
    icone: FilePlus2,
    ecran: "organisation",
  },
} as const;

function adresseAction(n: NotificationDto, ecran: "paiement" | "demande" | "organisation") {
  if (ecran === "organisation") return "/organisation";
  return ecran === "paiement" ? `/demandes/${n.demandeId}/paiement` : `/demandes/${n.demandeId}`;
}

/**
 * Badge « À faire » (orange : action attendue de vous) ou « Traité » (gris : rien à faire) ; le mot
 * dit l'état, jamais la couleur seule. Aucun badge pour une simple information.
 */
export function BadgeEtat({ n }: { n: Pick<NotificationDto, "action" | "etatAction"> }) {
  const t = useTranslations("notifications");
  const etat = etatLigne(n);
  if (!etat) return null;
  return (
    <BadgeStatut ton={etat === "a-faire" ? "avertissement" : "neutre"}>
      {etat === "a-faire" ? t("etats.aFaire") : t("etats.traite")}
      {etat === "traite" ? <span className="sr-only"> : {t("etats.traiteDetail")}</span> : null}
    </BadgeStatut>
  );
}

function ActionNotification({ n }: { n: NotificationDto }) {
  const langue = useLocale();
  const t = useTranslations("notifications");
  if (!n.action) return null;
  const { cle, icone: Icone, ecran } = ACTIONS[n.action];
  if (ecran !== "organisation" && n.demandeId == null) return null;
  // Le montant annoncé par le message des droits seulement : après un versement partiel ou rejeté,
  // la somme due se lit sur l'écran de paiement.
  const droits = n.modele === "DECISION_DROITS" || n.modele === "RAPPEL_PAIEMENT_DROITS";
  return (
    <div className="flex flex-wrap items-center gap-3">
      {droits && n.action === "payer-droits" && n.montantGnf != null ? (
        <span className="font-semibold text-navy tabular-nums">
          {t("montantDroits", { montant: formaterGnf(n.montantGnf, langue) })}
        </span>
      ) : null}
      <Link href={adresseAction(n, ecran)} className={cn(classesAuDessusDuLien, classesAction)}>
        <Icone aria-hidden="true" className="size-4" />
        {t(`actions.${cle}`)}
        {n.numeroDemande ? <span className="sr-only"> · {n.numeroDemande}</span> : null}
      </Link>
    </div>
  );
}

/**
 * Premier paragraphe du message : la ligne reste courte, le dossier donne le détail. Pour un agent,
 * c'est ce qu'il doit faire (« À faire : … », motif d'un renvoi compris, US-07.8).
 */
export function resume(texte: string): string {
  return texte.split(/\n\s*\n/)[0]?.trim() ?? "";
}

/**
 * Titre affiché : le point médian reste collé aux deux mots qui l'entourent (« attendu · DEM-… ») ;
 * sur un téléphone, la ligne ne commence ni ne finit jamais par « · » (D2, R3).
 */
export function titreInsecable(titre: string): string {
  return titre.replace(/ · /g, " · ");
}

/** Jour d'une notification, à l'heure de Conakry : « aujourd'hui », « hier » ou sa date. */
export type JourNotification = { cle: string; notifications: NotificationDto[] };

/** Regroupe des notifications (déjà triées, des plus récentes aux plus anciennes) par jour. */
export function parJour(
  notifications: NotificationDto[],
  langue: string,
  maintenant = new Date(),
): JourNotification[] {
  const jours: JourNotification[] = [];
  for (const n of notifications) {
    const ecart = joursCalendairesDepuis(n.creeLe, maintenant);
    const cle = ecart === 0 ? "aujourdhui" : ecart === 1 ? "hier" : formaterDate(n.creeLe, langue);
    const dernier = jours.at(-1);
    if (dernier?.cle === cle) dernier.notifications.push(n);
    else jours.push({ cle, notifications: [n] });
  }
  return jours;
}

const classesAction =
  "inline-flex min-h-11 items-center gap-1 rounded-lg border-2 border-royal bg-white px-3 text-sm font-semibold text-royal hover:bg-ice";

/**
 * Liste des notifications (US-07.2), **groupées par jour** (Aujourd'hui, Hier, puis la date) : la
 * ligne entière est un vrai lien vers le dossier (Tab, Entrée, Ctrl+clic). Une notification non lue
 * se repère par un titre en gras, une pastille et le mot « Non lue » lu par les lecteurs d'écran
 * (jamais la couleur seule). Quand une action est encore attendue (payer, compléter, corriger son
 * organisation), la ligne donne le bouton de l'action (et le montant des droits), au-dessus du lien
 * de la ligne.
 */
export function ListeNotifications({
  notifications,
  maintenant,
}: {
  notifications: NotificationDto[];
  /** Date de référence (tests). */
  maintenant?: Date;
}) {
  const langue = useLocale();
  const t = useTranslations("notifications");
  return (
    <div className="flex flex-col gap-6">
      {parJour(notifications, langue, maintenant).map((jour) => (
        <section
          key={jour.cle}
          aria-labelledby={`jour-${jour.cle}`}
          className="flex flex-col gap-2"
        >
          <h2 id={`jour-${jour.cle}`} className="text-base font-semibold text-texte-doux">
            {/* D3 : jamais un « Aujourd'hui » seul, la date suit. */}
            {jour.cle === "aujourdhui" || jour.cle === "hier"
              ? `${jour.cle === "hier" ? t("jours.hier") : t("jours.aujourdhui")} · ${formaterDate(
                  jour.notifications[0]?.creeLe ?? "",
                  langue,
                )}`
              : jour.cle}
          </h2>
          <ul className="divide-y divide-bordure overflow-hidden rounded-carte border border-bordure bg-white">
            {jour.notifications.map((n) => (
              <li key={n.id} className={cn(classesLigneCliquable, "flex gap-3 px-4 py-4 sm:px-5")}>
                <span
                  aria-hidden="true"
                  className={cn(
                    "mt-2 size-2.5 shrink-0 rounded-full",
                    nonLueALire(n) ? "bg-royal" : "bg-transparent",
                  )}
                />
                <div className="flex min-w-0 flex-1 flex-col gap-1 sm:flex-row sm:items-start sm:gap-6">
                  <div className="flex min-w-0 flex-1 flex-col gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        <Link
                          href={adresseOuverture(n)}
                          aria-label={nonLueALire(n) ? `${t("nonLue")} : ${n.titre}` : undefined}
                          className={cn(
                            classesLienEtire,
                            "text-navy",
                            nonLueALire(n) ? "font-semibold" : "font-normal",
                          )}
                        >
                          {avecReferences(titreInsecable(n.titre))}
                        </Link>
                        <BadgeEtat n={n} />
                      </div>
                      {/* US-07.8 : le dossier qui arrive (sigle, document, demandeur). */}
                      {n.dossier ? (
                        <p className="mt-1 text-sm font-semibold text-navy">{n.dossier}</p>
                      ) : null}
                      {texteLigne(n) ? (
                        <p
                          className={cn(
                            "mt-1 text-sm",
                            etatLigne(n) === "a-faire"
                              ? "font-medium text-navy"
                              : "text-texte-doux",
                          )}
                        >
                          {avecReferences(texteLigne(n))}
                        </p>
                      ) : null}
                    </div>
                    <ActionNotification n={n} />
                  </div>
                  <p className="shrink-0 text-sm whitespace-nowrap text-texte-doux">
                    {formaterHeure(n.creeLe, langue)}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
