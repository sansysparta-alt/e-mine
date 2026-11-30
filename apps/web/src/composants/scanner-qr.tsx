"use client";

import { Alerte, Bouton } from "@emine/ui";
import { ScanLine, X } from "@emine/ui/icones";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { destinationQr } from "./verification";

/** Détecteur de codes du navigateur (API Shape Detection, Chrome et Edge, Android compris). */
type Detecteur = { detect(source: HTMLVideoElement): Promise<{ rawValue: string }[]> };
type ConstructeurDetecteur = {
  new (options: { formats: string[] }): Detecteur;
  getSupportedFormats(): Promise<string[]>;
};

function constructeur(): ConstructeurDetecteur | null {
  const c = (globalThis as { BarcodeDetector?: ConstructeurDetecteur }).BarcodeDetector;
  const camera = typeof navigator !== "undefined" && "mediaDevices" in navigator;
  return c && camera ? c : null;
}

/** Intervalle entre deux lectures de l'image de la caméra (ms). */
const INTERVALLE_MS = 250;

type Etat = "inactif" | "lecture" | "refus" | "etranger" | "erreur";

/**
 * « Scanner le QR » (lot 7) : la caméra du téléphone ou de l'ordinateur lit le QR et ouvre la
 * vérification du document ou du reçu, sans nouvelle dépendance (détecteur du navigateur). Le
 * bouton n'apparaît que si le navigateur sait lire un QR ; sinon la saisie du code reste seule,
 * avec l'appareil photo du téléphone qui ouvre directement la page. L'image n'est pas envoyée.
 */
export function ScannerQr() {
  const t = useTranslations("verification.scanner");
  const router = useRouter();
  const [disponible, setDisponible] = useState(false);
  const [etat, setEtat] = useState<Etat>("inactif");
  const video = useRef<HTMLVideoElement>(null);
  const flux = useRef<MediaStream | null>(null);
  const minuterie = useRef<ReturnType<typeof setInterval> | undefined>(undefined);

  useEffect(() => {
    const c = constructeur();
    if (!c) return;
    c.getSupportedFormats()
      .then((formats) => setDisponible(formats.includes("qr_code")))
      .catch(() => setDisponible(false));
  }, []);

  function arreter() {
    clearInterval(minuterie.current);
    flux.current?.getTracks().forEach((piste) => piste.stop());
    flux.current = null;
  }

  useEffect(() => arreter, []);

  async function demarrer() {
    const c = constructeur();
    if (!c) return;
    setEtat("lecture");
    try {
      flux.current = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment" },
        audio: false,
      });
    } catch (e) {
      setEtat(e instanceof DOMException && e.name === "NotAllowedError" ? "refus" : "erreur");
      return;
    }
    const v = video.current;
    if (!v) return;
    v.srcObject = flux.current;
    await v.play().catch(() => undefined);
    const detecteur = new c({ formats: ["qr_code"] });
    minuterie.current = setInterval(async () => {
      if (v.readyState < 2) return;
      try {
        const lus = await detecteur.detect(v);
        if (lus.length === 0) return;
        const destination = destinationQr(lus[0]?.rawValue);
        if (!destination) {
          setEtat("etranger");
          return;
        }
        arreter();
        router.push(destination);
      } catch {
        // Image momentanément illisible : on continue à viser.
      }
    }, INTERVALLE_MS);
  }

  function fermer() {
    arreter();
    setEtat("inactif");
  }

  if (!disponible) return null;

  const enCours = etat === "lecture" || etat === "etranger";
  return (
    <div className="flex flex-col gap-3">
      {enCours ? (
        <section aria-labelledby="scanner-titre" className="flex flex-col gap-3">
          <h2 id="scanner-titre" className="text-xl">
            {t("titre")}
          </h2>
          <p role="status" className="text-texte-doux">
            {etat === "etranger" ? t("etranger") : t("viser")}
          </p>
          <video
            ref={video}
            muted
            playsInline
            aria-label={t("apercu")}
            className="aspect-square w-full max-w-sm rounded-xl border-2 border-bordure bg-navy object-cover"
          />
          <Bouton variante="secondaire" onClick={fermer} className="self-start">
            <X aria-hidden="true" className="size-5" />
            {t("arreter")}
          </Bouton>
        </section>
      ) : (
        <Bouton variante="secondaire" onClick={demarrer} className="self-start">
          <ScanLine aria-hidden="true" className="size-5" />
          {t("bouton")}
        </Bouton>
      )}
      {etat === "refus" ? (
        <Alerte nature="erreur" titre={t("refus.titre")}>
          {t("refus.texte")}
        </Alerte>
      ) : null}
      {etat === "erreur" ? (
        <Alerte nature="erreur" titre={t("erreur.titre")}>
          {t("erreur.texte")}
        </Alerte>
      ) : null}
    </div>
  );
}
