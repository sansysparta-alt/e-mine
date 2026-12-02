import { listerNotifications } from "@emine/api-client";
import { TraductionsClient } from "@/i18n/traductions-client";
import { Bouton, EnTetePage, EtatVide, FiltresPastilles, tailleAutorisee } from "@emine/ui";
import { BellOff, CheckCheck, Inbox } from "@emine/ui/icones";
import Link from "next/link";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { PaginationListe } from "@/composants/liste/pagination-liste";
import { ListeNotifications } from "@/composants/notification/liste-notifications";
import { ToutMarquerLu } from "@/composants/notification/tout-marquer-lu";
import { cheminAutorise } from "@/navigation/acces";
import { appelPage, chargerMoi, optionsApi } from "@/serveur/donnees";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("notifications");
  return { title: t("titre") };
}

type Props = { searchParams: Promise<{ page?: string; taille?: string; filtre?: string }> };

/**
 * Centre de notifications (US-07.2) : les messages envoyés à chaque étape de ses dossiers, des plus
 * récents aux plus anciens, **groupés par jour**, paginés ; filtres « Toutes » et « Non lues »
 * (le nombre de non lues est celui de la pastille de la cloche, et l'en-tête le dit) ; « Tout
 * marquer comme lu ». Chaque ligne ouvre le dossier et marque la notification comme lue ; une
 * action encore attendue (payer les droits, compléter) a son bouton.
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
  // Un agent ne reçoit pas les étapes « de ses dossiers » : textes propres à son profil.
  const moi = await chargerMoi();
  const agent = moi.interne;
  // S2 : un agent qui a une file « À traiter » y est conduit depuis l'état vide.
  const aUneFile = agent && cheminAutorise("/a-traiter", moi);
  const page = Math.max(1, Number.parseInt(p.page ?? "1", 10) || 1);
  const taille = tailleAutorisee(Number.parseInt(p.taille ?? "", 10));
  const nonLues = p.filtre === "non-lues";
  const resultat = (
    await appelPage("/notifications", async () =>
      listerNotifications({ page, taille, nonLues }, await optionsApi()),
    )
  ).data;

  return (
    <div className="flex flex-col gap-6">
      <EnTetePage
        titre={t("titre")}
        description={
          resultat.nonLues > 0
            ? t("descriptionNonLues", { nombre: resultat.nonLues })
            : t(agent ? "descriptionAgent" : "description")
        }
        actions={resultat.nonLues > 0 ? <ToutMarquerLu /> : null}
      />
      {resultat.toutes === 0 ? (
        <EtatVide
          icone={BellOff}
          titre={t("vide.titre")}
          description={t(agent ? "vide.descriptionAgent" : "vide.description")}
          action={
            aUneFile ? (
              <Bouton asChild>
                <Link href="/a-traiter">
                  <Inbox aria-hidden="true" className="size-4" />
                  {t("vide.actionAgent")}
                </Link>
              </Bouton>
            ) : undefined
          }
        />
      ) : (
        <>
          <FiltresPastilles
            libelle={t("filtres.libelle")}
            options={[
              {
                valeur: "",
                libelle: t("filtres.toutes"),
                href: "/notifications",
                actif: !nonLues,
                nombre: resultat.toutes,
              },
              {
                valeur: "non-lues",
                libelle: t("filtres.nonLues"),
                href: "/notifications?filtre=non-lues",
                actif: nonLues,
                nombre: resultat.nonLues,
              },
            ]}
          />
          {resultat.total === 0 ? (
            <EtatVide
              icone={CheckCheck}
              titre={t("vide.toutLu")}
              description={t("vide.toutLuDescription")}
            />
          ) : (
            <>
              <ListeNotifications notifications={resultat.elements} />
              <PaginationListe
                chemin="/notifications"
                parametres={{ filtre: nonLues ? "non-lues" : undefined }}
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
