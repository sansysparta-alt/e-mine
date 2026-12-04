"use client";

import type { DemandeDto, PieceDto } from "@emine/api-client";
import { Alerte, Bouton, CaseACocher } from "@emine/ui";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useId, useState, useTransition } from "react";
import type { ResultatAction } from "@/serveur/erreurs-formulaire";

/** Manques du dépôt qui se règlent dans « Mon organisation » (US-01.9, L7-Q11). */
const MANQUES_ORGANISATION = [
  "organisation",
  "organisationNonVerifiee",
  "statutsOrganisation",
  "extraitRccmOrganisation",
  "capitalGuineen",
];
const MANQUES_CONNUS = ["declarationHonneur", "pieces", ...MANQUES_ORGANISATION];

export type DepotDemandeProps = {
  demande: DemandeDto;
  piecesRequises: string[];
  pieces: PieceDto[];
  /** Ce qui manque à l'organisation pour ce document (lu par l'API, mêmes codes que DEM-004). */
  manquesOrganisation?: string[];
  deposer: (id: number, declaration: boolean) => Promise<ResultatAction<DemandeDto>>;
};

/**
 * Fin du récapitulatif (US-03.4, correctif J2 B3) : pièces jointes, déclaration sur l'honneur,
 * dépôt. Le dépôt est bloqué tant qu'une pièce obligatoire du catalogue manque ; l'agent du
 * guichet juge ensuite la qualité des pièces.
 */
export function DepotDemande({
  demande,
  piecesRequises,
  pieces,
  manquesOrganisation = [],
  deposer,
}: DepotDemandeProps) {
  const t = useTranslations("demande.depot");
  const id = useId();
  const router = useRouter();
  const [declaration, setDeclaration] = useState(false);
  const [erreurs, setErreurs] = useState<string[]>([]);
  const [messageApi, setMessageApi] = useState("");
  const [manquantesApi, setManquantesApi] = useState<string[] | null>(null);
  const [enCours, demarrer] = useTransition();

  const fournies = new Set(pieces.map((p) => p.typePiece));
  const manquantesLocales = piecesRequises.filter((p) => !fournies.has(p));
  const manquantes = manquantesApi ?? manquantesLocales;

  function soumettre() {
    const locales = [
      ...(declaration ? [] : ["declarationHonneur"]),
      ...(manquantesLocales.length === 0 ? [] : ["pieces"]),
      ...manquesOrganisation,
    ];
    setMessageApi("");
    setManquantesApi(null);
    setErreurs(locales);
    if (locales.length > 0) return;
    demarrer(async () => {
      const resultat = await deposer(demande.id, true);
      if (resultat.ok) {
        router.push(`/demandes/${demande.id}?deposee=1`);
        return;
      }
      setErreurs(resultat.erreur.manques?.length ? resultat.erreur.manques : ["autre"]);
      if (resultat.erreur.piecesManquantes?.length) {
        setManquantesApi(resultat.erreur.piecesManquantes);
      }
      setMessageApi(resultat.erreur.message);
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <div>
        <p className="font-semibold">{t("piecesJointes", { nombre: pieces.length })}</p>
        {pieces.length > 0 ? (
          <ul className="list-disc pl-6">
            {pieces.map((p) => (
              <li key={p.id}>
                {p.typePiece} : {p.nomFichier}
              </li>
            ))}
          </ul>
        ) : null}
      </div>
      {manquantes.length > 0 ? (
        <Alerte nature="avertissement" titre={t("manquantesTitre")}>
          <ul className="list-disc pl-6">
            {manquantes.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
          <p className="mt-1">{t("manquantes")}</p>
        </Alerte>
      ) : null}

      {manquesOrganisation.length > 0 ? (
        <Alerte nature="avertissement" titre={t("organisationTitre")}>
          <ul className="list-disc pl-6">
            {manquesOrganisation.map((m) => (
              <li key={m}>{t(`manques.${MANQUES_CONNUS.includes(m) ? m : "autre"}`)}</li>
            ))}
          </ul>
          <Link
            href="/organisation"
            className="inline-flex min-h-11 items-center font-semibold text-royal underline"
          >
            {t("ouvrirOrganisation")}
          </Link>
        </Alerte>
      ) : null}

      <CaseACocher
        id={`${id}-declaration`}
        checked={declaration}
        onChange={(e) => setDeclaration(e.target.checked)}
        erreur={
          erreurs.includes("declarationHonneur") ? t("manques.declarationHonneur") : undefined
        }
      >
        {t("declaration")}
      </CaseACocher>

      {erreurs.length > 0 ? (
        <Alerte nature="erreur" titre={t("impossible")}>
          <ul className="list-disc pl-6">
            {erreurs.map((e) => (
              <li key={e}>
                {t(`manques.${MANQUES_CONNUS.includes(e) ? e : "autre"}`)}
                {MANQUES_ORGANISATION.includes(e) ? (
                  <>
                    {" "}
                    <Link
                      href="/organisation"
                      className="inline-flex min-h-11 items-center font-semibold text-royal underline"
                    >
                      {t("ouvrirOrganisation")}
                    </Link>
                  </>
                ) : null}
              </li>
            ))}
          </ul>
          {messageApi ? <p className="mt-2">{messageApi}</p> : null}
        </Alerte>
      ) : null}

      <div>
        <Bouton type="button" taille="grande" onClick={soumettre} disabled={enCours}>
          {enCours ? t("enCours") : t("deposer")}
        </Bouton>
      </div>
    </div>
  );
}
