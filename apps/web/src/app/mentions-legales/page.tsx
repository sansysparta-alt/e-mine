import { Alerte } from "@emine/ui";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("mentionsLegales");
  return { title: t("titre") };
}

const RUBRIQUES = ["editeur", "hebergement", "donnees", "cookies", "accessibilite"] as const;

/** Mentions légales du site public (texte provisoire, arrêté par le Ministère avant la mise en service). */
export default async function MentionsLegales() {
  const t = await getTranslations("mentionsLegales");
  return (
    <main
      id="contenu"
      className="mx-auto flex max-w-5xl flex-col gap-6 px-4 py-10 *:max-w-3xl sm:px-6"
    >
      <h1 className="text-3xl sm:text-4xl">{t("titre")}</h1>
      <Alerte titre={t("demonstration.titre")}>{t("demonstration.texte")}</Alerte>
      {RUBRIQUES.map((r) => (
        <section key={r} aria-labelledby={`rubrique-${r}`} className="flex flex-col gap-2">
          <h2 id={`rubrique-${r}`} className="text-xl">
            {t(`${r}.titre`)}
          </h2>
          <p className="text-texte-doux">{t(`${r}.texte`)}</p>
        </section>
      ))}
    </main>
  );
}
