"use client";

import { Alerte, Bouton } from "@emine/ui";
import { LoaderCircle } from "@emine/ui/icones";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState, useTransition } from "react";
import { actualiser, relirePage } from "@/composants/actualisation";

/** Intervalle de relecture du statut et durée d'attente affichée (critère : confirmation en 10 s). */
export const INTERVALLE_MS = 2_000;
export const ATTENTE_MAX_MS = 10_000;

/**
 * Attente de la notification TrésorPay après le retour sur e-mine (US-04.3) : relit le statut 2 s
 * après la fin de la relecture précédente, pendant 10 s au plus (la page serveur affiche le
 * résultat dès qu'il change), puis explique que la confirmation est en attente, sans inviter à
 * payer une seconde fois. Une seule relecture à la fois, de la page seulement : sur un réseau ou un
 * serveur lent, les relectures ne s'empilent pas (lot 7, E2E fiables).
 */
export function AttenteConfirmation({ lienDemande }: { lienDemande: string }) {
  const t = useTranslations("paiement.retour.attente");
  const router = useRouter();
  const [depasse, setDepasse] = useState(false);
  const [relecture, demarrer] = useTransition();
  const debut = useRef<number | null>(null);
  // Tour suivant programmé après chaque relecture (une seule à la fois).
  const [tour, setTour] = useState(0);

  useEffect(() => {
    if (depasse || relecture) return;
    debut.current ??= Date.now();
    const minuterie = setTimeout(() => {
      if (Date.now() - (debut.current ?? Date.now()) >= ATTENTE_MAX_MS) {
        setDepasse(true);
        return;
      }
      demarrer(() => relirePage(router));
      setTour((n) => n + 1);
    }, INTERVALLE_MS);
    return () => clearTimeout(minuterie);
  }, [depasse, relecture, router, tour]);

  if (!depasse) {
    return (
      <div role="status" aria-live="polite" className="flex items-center gap-3 text-lg">
        <LoaderCircle aria-hidden="true" className="size-6 animate-spin text-royal" />
        {t("enCours")}
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-4">
      <Alerte nature="info" titre={t("longueTitre")}>
        {t("longueTexte")}
      </Alerte>
      <div className="flex flex-wrap gap-3">
        <Bouton
          type="button"
          onClick={() => {
            debut.current = null;
            setDepasse(false);
            actualiser(router);
          }}
        >
          {t("actualiser")}
        </Bouton>
        <Bouton asChild variante="secondaire">
          <Link href={lienDemande}>{t("retourDemande")}</Link>
        </Bouton>
      </div>
    </div>
  );
}
