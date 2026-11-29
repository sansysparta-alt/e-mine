import { Bouton } from "@emine/ui";
import { ChevronDown } from "@emine/ui/icones";
import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { ADRESSE_ASSISTANCE } from "@/composants/gabarit-public";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("aide"))("titre") };
}

const QUESTIONS = [
  "qui",
  "compte",
  "documents",
  "payer",
  "suivre",
  "verifier",
  "motDePasse",
] as const;

/** Aide du site public : questions fréquentes (dépliables au clavier) ; l'assistance est au pied. */
export default async function Aide() {
  const t = await getTranslations("aide");
  return (
    <main
      id="contenu"
      className="mx-auto flex max-w-5xl flex-col gap-6 px-4 py-10 *:max-w-3xl sm:px-6"
    >
      <div className="flex flex-col gap-3">
        <h1 className="text-3xl sm:text-4xl">{t("titre")}</h1>
        <p className="text-lg text-texte-doux">
          {t("introduction")}{" "}
          <a href={`mailto:${ADRESSE_ASSISTANCE}`} className="font-semibold text-royal underline">
            {t("ecrire")}
          </a>
          .
        </p>
      </div>
      <ul className="flex flex-col divide-y divide-bordure rounded-carte border border-bordure bg-white">
        {QUESTIONS.map((q) => (
          <li key={q}>
            <details className="group">
              <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 font-semibold text-navy [&::-webkit-details-marker]:hidden">
                {t(`questions.${q}.question`)}
                <ChevronDown
                  aria-hidden="true"
                  className="size-5 shrink-0 transition-transform group-open:rotate-180"
                />
              </summary>
              <p className="px-4 pb-4 text-texte-doux">{t(`questions.${q}.reponse`)}</p>
            </details>
          </li>
        ))}
      </ul>
      <div className="flex flex-col gap-3 sm:flex-row">
        <Bouton asChild>
          <Link href="/catalogue">{t("lienCatalogue")}</Link>
        </Bouton>
        <Bouton asChild variante="secondaire">
          <Link href="/verifier">{t("lienVerifier")}</Link>
        </Bouton>
      </div>
    </main>
  );
}
