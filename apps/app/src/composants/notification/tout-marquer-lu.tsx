"use client";

import { Bouton } from "@emine/ui";
import { CheckCheck } from "@emine/ui/icones";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useTransition } from "react";
import { marquerToutesLues } from "@/serveur/actions-notification";
import { actualiser } from "@/composants/actualisation";

/**
 * « Marquer les informations comme lues » : action serveur (BFF) ; les actions à faire restent mises
 * en avant. Ensuite la liste et la cloche se mettent à jour.
 */
export function ToutMarquerLu() {
  const t = useTranslations("notifications");
  const router = useRouter();
  const [enCours, demarrer] = useTransition();
  return (
    <Bouton
      variante="secondaire"
      disabled={enCours}
      onClick={() =>
        demarrer(async () => {
          await marquerToutesLues();
          actualiser(router);
        })
      }
    >
      <CheckCheck aria-hidden="true" className="size-5" />
      {t("marquerInformationsLues")}
    </Bouton>
  );
}
