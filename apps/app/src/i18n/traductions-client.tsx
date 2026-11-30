import { NextIntlClientProvider } from "next-intl";
import { getMessages } from "next-intl/server";
import type { ReactNode } from "react";
import type fr from "../../messages/fr.json";

/** Espace de noms de premier niveau des traductions (`tableauDeBord`, `paiement`…). */
export type EspaceTraductions = keyof typeof fr;

/**
 * Traductions envoyées au navigateur (lot 7, Lighthouse mobile ≥ 90) : seulement les espaces de
 * noms des composants client de la page, du gabarit ou de la page d'erreur qui l'entoure, au lieu
 * des 117 Ko de toute l'application à chaque page. Les composants serveur lisent les traductions
 * sur le serveur et n'en ont pas besoin.
 *
 * La liste de chaque fichier est vérifiée par `traductions-client.test.ts` : exactement les espaces
 * utilisés par les composants client qu'il affiche (ni texte manquant, ni texte envoyé pour rien).
 */
export async function TraductionsClient({
  espaces,
  children,
}: {
  espaces: readonly EspaceTraductions[];
  children: ReactNode;
}) {
  const messages = (await getMessages()) as Record<string, unknown>;
  const choisis = Object.fromEntries(espaces.map((e) => [e, messages[e]]));
  return <NextIntlClientProvider messages={choisis}>{children}</NextIntlClientProvider>;
}
