import { Alerte } from "@emine/ui";
import { getTranslations } from "next-intl/server";

/**
 * Page de texte du site (mentions légales, conditions d'utilisation, confidentialité) : titre,
 * avertissement « texte provisoire », rubriques numérotées par leur titre. Un seul gabarit pour
 * les pages juridiques (charte Q4).
 */
export async function PageTexte({
  espace,
  rubriques,
}: {
  espace: "conditions" | "confidentialite";
  rubriques: readonly string[];
}) {
  const t = await getTranslations(espace);
  return (
    <main
      id="contenu"
      className="mx-auto flex max-w-5xl flex-col gap-6 px-4 py-10 *:max-w-3xl sm:px-6"
    >
      <h1 className="text-3xl sm:text-4xl">{t("titre")}</h1>
      <Alerte titre={t("provisoire.titre")}>{t("provisoire.texte")}</Alerte>
      {rubriques.map((r) => (
        <section key={r} aria-labelledby={`rubrique-${r}`} className="flex flex-col gap-2">
          <h2 id={`rubrique-${r}`} className="text-xl">
            {t(`rubriques.${r}.titre`)}
          </h2>
          <p className="text-texte-doux">{t(`rubriques.${r}.texte`)}</p>
        </section>
      ))}
    </main>
  );
}
