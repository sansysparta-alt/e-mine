import { fileURLToPath } from "node:url";
import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const avecTraductions = createNextIntlPlugin("./src/i18n/request.ts");

// Image Docker (NEXT_STANDALONE=1) : sortie autonome ; la racine du dépôt est tracée car les
// paquets @emine/* sont dans le monorepo. Sans la variable, le build local est inchangé.
const standalone = process.env.NEXT_STANDALONE === "1";

const config: NextConfig = {
  ...(standalone
    ? {
        output: "standalone" as const,
        outputFileTracingRoot: fileURLToPath(new URL("../..", import.meta.url)),
      }
    : {}),
  reactStrictMode: true,
  poweredByHeader: false,
  devIndicators: false,
  transpilePackages: ["@emine/ui", "@emine/api-client"],
};

export default avecTraductions(config);
