import { Bouton, EtatVide } from "@emine/ui";
import { SearchX } from "@emine/ui/icones";
import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("introuvable");
  return { title: t("titreOnglet") };
}

/**
 * Adresse inconnue du site public (lot 7) : dans le gabarit commun (en-tête, menu, pied), avec la
 * solution (retour à l'accueil) et les deux pages les plus demandées.
 */
export default async function Introuvable() {
  const t = await getTranslations("introuvable");
  return (
    <main id="contenu" className="mx-auto flex max-w-5xl flex-col gap-6 px-4 py-10 sm:px-6">
      <EtatVide
        icone={SearchX}
        titre={t("titre")}
        description={t("description")}
        action={
          <div className="flex flex-col items-center gap-2">
            <Bouton asChild>
              <Link href="/">{t("accueil")}</Link>
            </Bouton>
            <p className="text-sm text-texte-doux">
              <Link href="/catalogue" className="text-royal underline">
                {t("catalogue")}
              </Link>
              {" · "}
              <Link href="/verifier" className="text-royal underline">
                {t("verifier")}
              </Link>
            </p>
          </div>
        }
      />
    </main>
  );
}
