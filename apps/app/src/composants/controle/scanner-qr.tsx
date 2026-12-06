"use client";

import { Alerte, Bouton, Dialogue } from "@emine/ui";
import { ScanLine } from "@emine/ui/icones";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

/** Détecteur de codes-barres natif du navigateur (API « Shape Detection », sans dépendance). */
type Detecteur = { detect: (source: HTMLVideoElement) => Promise<{ rawValue: string }[]> };
type ConstructeurDetecteur = new (options: { formats: string[] }) => Detecteur;

function constructeurDetecteur(): ConstructeurDetecteur | null {
  if (typeof window === "undefined") return null;
  const c = (window as unknown as { BarcodeDetector?: ConstructeurDetecteur }).BarcodeDetector;
  return c && typeof navigator.mediaDevices?.getUserMedia === "function" ? c : null;
}

const abonnementVide = () => () => {};

/**
 * Scanner le QR d'un document avec la caméra (Brigade, lot 6-bis). Le bouton n'apparaît que si le
 * navigateur sait lire un QR nativement ; sinon, on colle le lien du QR dans la recherche. Le
 * texte lu ouvre la recherche de « Contrôle des documents ».
 */
export function ScannerQr() {
  const t = useTranslations("controleDocuments.scanner");
  const router = useRouter();
  // Lu après l'hydratation (faux côté serveur) : aucun bouton inutilisable n'est affiché.
  const disponible = useSyncExternalStore(
    abonnementVide,
    () => constructeurDetecteur() !== null,
    () => false,
  );
  const [ouvert, setOuvert] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const video = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    if (!ouvert) return;
    const Constructeur = constructeurDetecteur();
    if (!Constructeur) return;
    let flux: MediaStream | null = null;
    let actif = true;
    let minuterie: ReturnType<typeof setTimeout> | undefined;
    const detecteur = new Constructeur({ formats: ["qr_code"] });
    const lire = async () => {
      if (!actif || !video.current) return;
      try {
        const [code] = await detecteur.detect(video.current);
        if (code?.rawValue) {
          setOuvert(false);
          router.push(`/controle-documents?q=${encodeURIComponent(code.rawValue.slice(0, 100))}`);
          return;
        }
      } catch {
        // Image pas encore prête : on réessaie.
      }
      minuterie = setTimeout(lire, 300);
    };
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: "environment" } })
      .then(async (f) => {
        flux = f;
        if (!actif || !video.current) return;
        video.current.srcObject = f;
        await video.current.play();
        void lire();
      })
      .catch(() => setErreur(t("cameraRefusee")));
    return () => {
      actif = false;
      clearTimeout(minuterie);
      flux?.getTracks().forEach((piste) => piste.stop());
    };
  }, [ouvert, router, t]);

  if (!disponible) return null;
  return (
    <>
      <Bouton
        variante="secondaire"
        onClick={() => {
          setErreur(null);
          setOuvert(true);
        }}
      >
        <ScanLine aria-hidden="true" className="size-4" />
        {t("action")}
      </Bouton>
      <Dialogue
        ouvert={ouvert}
        titre={t("titre")}
        surFermeture={() => setOuvert(false)}
        actions={
          <Bouton variante="secondaire" onClick={() => setOuvert(false)}>
            {t("fermer")}
          </Bouton>
        }
      >
        <div className="flex flex-col gap-3">
          <p>{t("consigne")}</p>
          {erreur ? (
            <Alerte nature="erreur" titre={erreur} />
          ) : (
            <video
              ref={video}
              muted
              playsInline
              aria-label={t("apercu")}
              className="aspect-square w-full rounded-md bg-navy"
            />
          )}
        </div>
      </Dialogue>
    </>
  );
}
