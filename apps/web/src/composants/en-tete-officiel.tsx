import { BandeNationale } from "@emine/ui";
import { getTranslations } from "next-intl/server";

/**
 * En-tête officiel de toutes les pages du site public (charte I1, lot 6-ter) : « République de
 * Guinée », la devise et le Ministère sur une ligne (deux à 375 px), puis la bande aux couleurs
 * nationales, comme sur la page de connexion. Texte seul, sans emblème ni logo (règle 3).
 */
export async function EnTeteOfficiel() {
  const t = await getTranslations("enTeteOfficiel");
  return (
    <header className="bg-white">
      <p className="mx-auto flex max-w-5xl flex-wrap items-baseline justify-center gap-x-2 px-4 py-0.5 text-center text-xs sm:px-6 sm:text-sm">
        <span className="font-bold tracking-wide text-navy uppercase">{t("republique")}</span>
        <span aria-hidden="true" className="text-texte-doux">
          ·
        </span>
        <span className="text-texte-doux italic">{t("devise")}</span>
        <span aria-hidden="true" className="hidden text-texte-doux sm:inline">
          ·
        </span>
        <span className="w-full font-semibold text-navy sm:w-auto">{t("ministere")}</span>
      </p>
      <BandeNationale className="h-0.5" />
    </header>
  );
}
