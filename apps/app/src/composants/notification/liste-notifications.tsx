import type { NotificationDto } from "@emine/api-client";
import {
  avecReferences,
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
 * (jamais la couleur seule). Quand une action est encore attendue (payer les droits, compléter),
 * la ligne donne le montant et le bouton de l'action, au-dessus du lien de la ligne.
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
                    n.lue ? "bg-transparent" : "bg-royal",
                  )}
                />
                <div className="flex min-w-0 flex-1 flex-col gap-1 sm:flex-row sm:items-start sm:gap-6">
                  <div className="flex min-w-0 flex-1 flex-col gap-2">
                    <div>
                      <Link
                        href={adresseOuverture(n)}
                        aria-label={n.lue ? undefined : `${t("nonLue")} : ${n.titre}`}
                        className={cn(
                          classesLienEtire,
                          "text-navy",
                          n.lue ? "font-normal" : "font-semibold",
                        )}
                      >
                        {avecReferences(titreInsecable(n.titre))}
                      </Link>
                      {/* US-07.8 : le dossier qui arrive (sigle, document, demandeur). */}
                      {n.dossier ? (
                        <p className="mt-1 text-sm font-semibold text-navy">{n.dossier}</p>
                      ) : null}
                      {/* US-07.8 : « À faire » ressort (marine, demi-gras) ; « Traité » s'efface. */}
                      <p
                        className={cn(
                          "mt-1 line-clamp-3 text-sm",
                          n.etatAction === "a-faire" ? "font-medium text-navy" : "text-texte-doux",
                        )}
                      >
                        {avecReferences(resume(n.texte))}
                      </p>
                    </div>
                    {n.action && n.demandeId != null ? (
                      <div className="flex flex-wrap items-center gap-3">
                        {n.action === "payer-droits" && n.montantGnf != null ? (
                          <span className="font-semibold text-navy tabular-nums">
                            {t("montantDroits", { montant: formaterGnf(n.montantGnf, langue) })}
                          </span>
                        ) : null}
                        <Link
                          href={
                            n.action === "payer-droits"
                              ? `/demandes/${n.demandeId}/paiement`
                              : `/demandes/${n.demandeId}`
                          }
                          className={cn(classesAuDessusDuLien, classesAction)}
                        >
                          {n.action === "payer-droits" ? (
                            <CreditCard aria-hidden="true" className="size-4" />
                          ) : (
                            <FilePlus2 aria-hidden="true" className="size-4" />
                          )}
                          {t(
                            n.action === "payer-droits"
                              ? "actions.payerDroits"
                              : "actions.completer",
                          )}
                          {n.numeroDemande ? (
                            <span className="sr-only"> · {n.numeroDemande}</span>
                          ) : null}
                        </Link>
                      </div>
                    ) : null}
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
