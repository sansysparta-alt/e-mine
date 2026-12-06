import { EtatChargement } from "@emine/ui";
import { getTranslations } from "next-intl/server";

/** Chargement d'une page du site public (état standard du socle, squelette de page). */
export default async function Chargement() {
  const t = await getTranslations("etats");
  return (
    <main id="contenu" className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <EtatChargement libelle={t("chargement")} lignes={4} forme="page" />
    </main>
  );
}
