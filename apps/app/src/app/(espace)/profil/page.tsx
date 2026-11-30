import { Bouton, Carte, EnTetePage } from "@emine/ui";
import { KeyRound, UserPen } from "@emine/ui/icones";
import type { Metadata } from "next";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { ChoixLangue } from "@/composants/session/choix-langue";
import { chargerMoi } from "@/serveur/donnees";
import { profilAffiche } from "@/serveur/profil";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("profil");
  return { title: t("titre") };
}

/**
 * Mon profil (menu sous l'avatar) : identité (gérée par l'administrateur pour un agent, modifiable
 * par l'investisseur sur la page Keycloak, sauf l'e-mail), langue de
 * l'interface, modification du mot de passe (page Keycloak à l'identité e-mine).
 */
export default async function Profil() {
  const moi = await chargerMoi();
  const t = await getTranslations("profil");
  const langue = await getLocale();
  const ligne = (libelle: string, valeur: string) => (
    <div className="flex flex-col gap-1 border-b border-bordure py-3 last:border-0 sm:flex-row sm:gap-6">
      <dt className="font-semibold text-navy sm:w-48 sm:shrink-0">{libelle}</dt>
      <dd className="min-w-0 break-words">{valeur}</dd>
    </div>
  );

  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <EnTetePage titre={t("titre")} description={t("description")} />

      <Carte titre={t("identite.titre")}>
        <dl>
          {/* Prénom et nom séparés : ce sont les champs que l'investisseur modifie (lot 7). */}
          {ligne(t("identite.prenom"), moi.prenom)}
          {ligne(t("identite.nom"), moi.nom)}
          {ligne(t("identite.email"), moi.email)}
          {ligne(t("identite.profil"), await profilAffiche(moi))}
          {moi.organisation ? ligne(t("identite.organisation"), moi.organisation) : null}
        </dl>
        {moi.interne ? (
          <p className="mt-3 text-sm text-texte-doux">{t("identite.aide")}</p>
        ) : (
          // Lot 7 (recette du lot 6-ter) : l'investisseur modifie lui-même nom, prénom et téléphone
          // sur la page sécurisée Keycloak ; l'e-mail, son identifiant, n'y est pas modifiable.
          <div className="mt-4 flex flex-col gap-3">
            <p className="text-texte-doux">{t("identite.aideInvestisseur")}</p>
            <Bouton asChild variante="secondaire" className="self-start">
              <a href="/api/auth/login?action=profil&retour=%2Fprofil">
                <UserPen aria-hidden="true" className="size-5" />
                {t("identite.modifier")}
              </a>
            </Bouton>
            <p className="text-texte-doux">
              {t("identite.emailAide")}
              {" "}
              <Link
                href="/aide"
                className="inline-flex min-h-11 items-center font-semibold text-royal underline"
              >
                {t("identite.assistance")}
              </Link>
            </p>
          </div>
        )}
      </Carte>

      <Carte titre={t("langue.titre")}>
        <ChoixLangue langue={langue} legende={t("langue.legende")} />
      </Carte>

      <Carte titre={t("securite.titre")}>
        <p className="mb-4 text-texte-doux">{t("securite.texte")}</p>
        <Bouton asChild variante="secondaire">
          <a href="/api/auth/login?action=mot-de-passe&retour=%2Fprofil">
            <KeyRound aria-hidden="true" className="size-5" />
            {t("securite.motDePasse")}
          </a>
        </Bouton>
      </Carte>
    </div>
  );
}
