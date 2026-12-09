import { listerNotifications } from "@emine/api-client";
import { TraductionsClient } from "@/i18n/traductions-client";
import { Bouton, EnTetePage, EtatVide, FiltresPastilles, tailleAutorisee } from "@emine/ui";
import { BellOff, CheckCheck, Inbox, SearchCheck } from "@emine/ui/icones";
import Link from "next/link";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { PaginationListe } from "@/composants/liste/pagination-liste";
import { accueilNotifications } from "@/composants/notification/accueil";
import { ListeNotifications } from "@/composants/notification/liste-notifications";
import { ToutMarquerLu } from "@/composants/notification/tout-marquer-lu";
import { appelPage, chargerMoi, optionsApi } from "@/serveur/donnees";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("notifications");
  return { title: t("titre") };
}

type Props = { searchParams: Promise<{ page?: string; taille?: string; filtre?: string }> };

/**
 * Centre de notifications (US-07.2) : les messages envoyés à chaque étape de ses dossiers, des plus
 * récents aux plus anciens, **groupés par jour**, paginés ; filtres « Toutes », « À faire » et
 * « Pour information » (US-07.8) : les deux derniers se partagent toutes les notifications, et le
 * nombre « À faire » est celui de la pastille de la cloche, redit par l'en-tête ; « Tout marquer
 * comme lu » (lire ne retire rien de ce qui reste à faire). Chaque ligne ouvre le dossier et marque
 * la notification comme lue ; une action encore attendue de l'usager a son bouton.
 */
export default async function Notifications(props: Props) {
  return (
    <TraductionsClient espaces={["notifications", "pagination"]}>
      <ContenuNotifications {...props} />
    </TraductionsClient>
  );
}

async function ContenuNotifications({ searchParams }: Props) {
  const p = await searchParams;
  const t = await getTranslations("notifications");
  // Un agent ne reçoit pas les étapes « de ses dossiers » : textes propres à son profil (le
  // Responsable fiscal est prévenu de paiements) ; S2 : l'état vide conduit à sa file.
  const moi = await chargerMoi();
  const accueil = accueilNotifications(moi);
  const suffixe = { demandeur: "", agent: "Agent", fiscal: "Fiscal" }[accueil.textes];
  const page = Math.max(1, Number.parseInt(p.page ?? "1", 10) || 1);
  const taille = tailleAutorisee(Number.parseInt(p.taille ?? "", 10));
  const vue = p.filtre === "a-faire" || p.filtre === "information" ? p.filtre : undefined;
  const resultat = (
    await appelPage("/notifications", async () =>
      listerNotifications({ page, taille, vue }, await optionsApi()),
    )
  ).data;

  // En-tête : les deux nombres de la cloche (actions à faire, informations non lues).
  const resume = [
    t("resume", { aFaire: resultat.aFaire }),
    ...(resultat.informationsNonLues > 0
      ? [t("informationsNonLues", { nombre: resultat.informationsNonLues })]
      : []),
  ].join(" ");
  const filtres = [
    { valeur: "", cle: "toutes", nombre: resultat.toutes },
    { valeur: "a-faire", cle: "aFaire", nombre: resultat.aFaire },
    { valeur: "information", cle: "information", nombre: resultat.toutes - resultat.aFaire },
  ] as const;

  return (
    <div className="flex flex-col gap-6">
      <EnTetePage
        titre={t("titre")}
        description={
          resultat.aFaire > 0 || resultat.informationsNonLues > 0
            ? resume
            : t(`description${suffixe}`)
        }
        actions={resultat.nonLues > 0 ? <ToutMarquerLu /> : null}
      />
      {resultat.toutes === 0 ? (
        <EtatVide
          icone={BellOff}
          titre={t("vide.titre")}
          description={t(`vide.description${suffixe}`)}
          action={
            accueil.action ? (
              <Bouton asChild>
                <Link href={accueil.action.href}>
                  {accueil.action.href === "/a-verifier" ? (
                    <SearchCheck aria-hidden="true" className="size-4" />
                  ) : (
                    <Inbox aria-hidden="true" className="size-4" />
                  )}
                  {t(`vide.${accueil.action.cle}`)}
                </Link>
              </Bouton>
            ) : undefined
          }
        />
      ) : (
        <>
          <FiltresPastilles
            libelle={t("filtres.libelle")}
            options={filtres.map((f) => ({
              valeur: f.valeur,
              libelle: t(`filtres.${f.cle}`),
              href: f.valeur ? `/notifications?filtre=${f.valeur}` : "/notifications",
              actif: (vue ?? "") === f.valeur,
              nombre: f.nombre,
            }))}
          />
          {resultat.total === 0 ? (
            <EtatVide
              icone={CheckCheck}
              titre={t(vue === "information" ? "vide.sansInformation" : "vide.rienAFaire")}
              description={t(
                vue === "information"
                  ? "vide.sansInformationDescription"
                  : "vide.rienAFaireDescription",
              )}
              action={
                <Bouton asChild variante="secondaire">
                  <Link href="/notifications">{t("vide.voirToutes")}</Link>
                </Bouton>
              }
            />
          ) : (
            <>
              <ListeNotifications notifications={resultat.elements} />
              <PaginationListe
                chemin="/notifications"
                parametres={{ filtre: vue }}
                page={resultat.page}
                taille={resultat.taille}
                total={resultat.total}
                elements={{ un: t("element"), plusieurs: t("elements") }}
              />
            </>
          )}
        </>
      )}
    </div>
  );
}
