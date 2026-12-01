import { LienEvitement } from "@emine/ui";
import type { Metadata, Viewport } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { MarqueHydratation } from "@/composants/marque-hydratation";
import { TraductionsClient } from "@/i18n/traductions-client";
import "./globals.css";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("application");
  return {
    // Titre d'onglet officiel : « Catalogue et tarifs · e-mine » ; page sans titre : nom complet.
    title: { default: t("titreComplet"), template: `%s · ${t("titre")}` },
    description: t("description"),
  };
}

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#0a1f44" };

export default async function Disposition({ children }: { children: ReactNode }) {
  const langue = await getLocale();
  const t = await getTranslations("accessibilite");
  return (
    <html lang={langue}>
      <body className="min-h-dvh antialiased">
        <LienEvitement>{t("allerAuContenu")}</LienEvitement>
        {/* Lot 7 : plus toutes les traductions à chaque page ; celles de la page d'erreur ici,
            celles du gabarit et de chaque page là où elles servent (TraductionsClient). */}
        <TraductionsClient espaces={["etats"]}>{children}</TraductionsClient>
        <MarqueHydratation />
      </body>
    </html>
  );
}
