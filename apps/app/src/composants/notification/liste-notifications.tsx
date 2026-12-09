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

/** Première phrase d'un message « pour information » : le badge « Information » la dit déjà. */
const PHRASE_INFORMATION = /^(Pour information|For information)\s*:/u;

/**
 * Texte de la ligne : l'action attendue sans son « À faire : » (le badge le dit) ; pour une action
 * traitée, rien (le badge « Traité » suffit : le contexte, écrit au présent d'attente, la
 * contredirait) ; pour une information, le message sans sa phrase « Pour information : aucune
 * action n'est attendue de vous » (le badge la dit, l'e-mail la garde).
 */
export function texteLigne(n: Pick<NotificationDto, "texte" | "action" | "etatAction">): string {
  const etat = etatLigne(n);
  if (etat === "traite") return "";
  const paragraphes = n.texte.split(/\n\s*\n/).map((p) => p.trim());
  if (etat === null) return paragraphes.find((p) => !PHRASE_INFORMATION.test(p)) ?? "";
  const premier = paragraphes[0] ?? "";
  const sans = premier.replace(/^(À faire|To do)\s*:\s*/u, "");
  return sans === premier ? premier : sans.charAt(0).toUpperCase() + sans.slice(1);
}

/**
 * Titre affiché : celui de l'API ; une notification sans titre (« e-mine · DEM-… » : modèle inconnu)
 * se lit « Notification · DEM-… ».
 */
export function titreAffiche(
  n: Pick<NotificationDto, "titre">,
  sansTitre: (numero: string) => string,
): string {
  const repli = /^e-mine(?: · (.+))?$/u.exec(n.titre.replace(/\u00a0/g, " "));
  return repli ? sansTitre(repli[1] ?? "") : n.titre;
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
 * Badge « À faire » (orange : action attendue de vous), « Traité » ou « Information » (gris : rien à
 * faire) ; le mot dit l'état, jamais la couleur seule.
 */
export function BadgeEtat({ n }: { n: Pick<NotificationDto, "action" | "etatAction"> }) {
  const t = useTranslations("notifications");
  const etat = etatLigne(n);
  if (!etat) return <BadgeStatut ton="neutre">{t("etats.information")}</BadgeStatut>;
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
 * de la ligne. Les lignes « À faire » viennent en tête, dans un bloc à part (avec leur date), avant
 * l'historique par jour.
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
  const aFaire = notifications.filter((n) => etatLigne(n) === "a-faire");
  const reste = notifications.filter((n) => etatLigne(n) !== "a-faire");
  const separer = aFaire.length > 0 && reste.length > 0;
  const jours = parJour(separer ? reste : notifications, langue, maintenant);
  return (
    <div className="flex flex-col gap-6">
      {separer ? (
        <section aria-labelledby="notifications-a-faire" className="flex flex-col gap-2">
          <h2 id="notifications-a-faire" className="text-base font-semibold text-texte-doux">
            {t("etats.aFaire")} · {aFaire.length}
          </h2>
          <ul className="divide-y divide-bordure overflow-hidden rounded-carte border border-bordure bg-white">
            {aFaire.map((n) => (
              <LigneNotification key={n.id} n={n} avecDate />
            ))}
          </ul>
        </section>
      ) : null}
      {jours.map((jour, index) => (
        <section
          key={`${jour.cle}-${index}`}
          aria-labelledby={`jour-${index}`}
          className="flex flex-col gap-2"
        >
          <h2 id={`jour-${index}`} className="text-base font-semibold text-texte-doux">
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
              <LigneNotification key={n.id} n={n} />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function LigneNotification({ n, avecDate = false }: { n: NotificationDto; avecDate?: boolean }) {
  const langue = useLocale();
  const t = useTranslations("notifications");
  const titre = titreAffiche(n, (numero) =>
    numero ? t("sansTitre", { numero }) : t("sansTitreSeul"),
  );
  const texte = texteLigne(n);
  return (
    <li className={cn(classesLigneCliquable, "flex gap-3 px-4 py-4 sm:px-5")}>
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
                aria-label={nonLueALire(n) ? `${t("nonLue")} : ${titre}` : undefined}
                className={cn(
                  classesLienEtire,
                  "text-navy",
                  nonLueALire(n) ? "font-semibold" : "font-normal",
                )}
              >
                {avecReferences(titreInsecable(titre))}
              </Link>
              <BadgeEtat n={n} />
            </div>
            {/* US-07.8 : le dossier qui arrive (sigle, document, demandeur). */}
            {n.dossier ? <p className="mt-1 text-sm font-semibold text-navy">{n.dossier}</p> : null}
            {texte ? (
              <p
                className={cn(
                  "mt-1 text-sm",
                  etatLigne(n) === "a-faire" ? "font-medium text-navy" : "text-texte-doux",
                )}
              >
                {avecReferences(texte)}
              </p>
            ) : null}
          </div>
          <ActionNotification n={n} />
        </div>
        <p className="shrink-0 text-sm whitespace-nowrap text-texte-doux">
          {avecDate
            ? `${formaterDate(n.creeLe, langue)} · ${formaterHeure(n.creeLe, langue)}`
            : formaterHeure(n.creeLe, langue)}
        </p>
      </div>
    </li>
  );
}
