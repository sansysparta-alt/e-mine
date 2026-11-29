import { COOKIE_LANGUE, langueDuNavigateur, langueValide } from "@emine/ui/langues";
import { cookies, headers } from "next/headers";
import { getRequestConfig } from "next-intl/server";

/**
 * Langue du site (lot 6-ter, charte I3) : celle choisie par l'usager (en-tête ou pied de page),
 * gardée dans le cookie commun à l'application ; au premier accès, celle du navigateur ; le
 * français par défaut.
 */
export default getRequestConfig(async () => {
  const choisie = (await cookies()).get(COOKIE_LANGUE)?.value;
  const locale = choisie
    ? langueValide(choisie)
    : langueDuNavigateur((await headers()).get("accept-language"));
  return {
    locale,
    timeZone: "Africa/Conakry",
    messages: (await import(`../../messages/${locale}.json`)).default,
  };
});
