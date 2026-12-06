"use client";

import { Bouton, EtatErreur } from "@emine/ui";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { useEffect } from "react";

/**
 * Erreur inattendue du site public : dans le gabarit commun (en-tête, menu, pied), avec l'action
 * pour réessayer et le retour à l'accueil. Aucun détail technique affiché.
 */
export default function Erreur({ error, reset }: { error: Error; reset: () => void }) {
  const t = useTranslations("etats.erreur");
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <main id="contenu" className="mx-auto flex max-w-5xl flex-col gap-6 px-4 py-10 sm:px-6">
      <EtatErreur
        titre={t("titre")}
        description={t("description")}
        action={
          <div className="flex flex-col items-center gap-2">
            <Bouton type="button" onClick={reset}>
              {t("reessayer")}
            </Bouton>
            <Link href="/" className="inline-flex min-h-11 items-center text-royal underline">
              {t("accueil")}
            </Link>
          </div>
        }
      />
    </main>
  );
}
