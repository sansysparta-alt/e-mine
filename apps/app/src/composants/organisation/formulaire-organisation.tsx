"use client";

import type { DeclarationOrganisationDto, OrganisationDto } from "@emine/api-client";
import { Alerte, Bouton, ChampMontant, classesChamp, formaterSaisieMontant } from "@emine/ui";
import { CirclePlus, Trash2 } from "@emine/ui/icones";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { type ReactNode, useId, useState, useTransition } from "react";
import { actualiser } from "@/composants/actualisation";
import type { ResultatAction } from "@/serveur/erreurs-formulaire";
import { PAYS } from "./statut";
import {
  controlerOrganisation,
  type ErreursOrganisation,
  partGuineenne,
  type SaisieOrganisation,
  totalParts,
  versDeclaration,
} from "./schema";

export type DeclarerOrganisation = (
  d: DeclarationOrganisationDto,
) => Promise<ResultatAction<OrganisationDto>>;

/** Saisie initiale : l'organisation déjà déclarée, ou une page blanche avec un dirigeant. */
export function saisieInitiale(o: OrganisationDto | null): SaisieOrganisation {
  return {
    raisonSociale: o?.raisonSociale ?? "",
    nif: o?.nif ?? "",
    rccm: o?.rccm ?? "",
    adresse: o?.adresse ?? "",
    telephone: o?.telephone ?? "",
    email: o?.email ?? "",
    capital: o?.capitalSocial != null ? formaterSaisieMontant(String(o.capitalSocial)) : "",
    dirigeants: o?.dirigeants.length
      ? o.dirigeants.map((d) => ({ ...d }))
      : [{ nom: "", fonction: "" }],
    actionnaires: (o?.actionnaires ?? []).map((a) => ({
      nom: a.nom,
      nationalite: a.nationalite,
      part: String(a.partPourcent).replace(".", ","),
    })),
  };
}

function Champ({
  id,
  libelle,
  aide,
  erreur,
  obligatoire = true,
  children,
}: {
  id: string;
  libelle: string;
  aide?: string;
  erreur?: string;
  obligatoire?: boolean;
  children: (liaison: {
    id: string;
    "aria-describedby"?: string;
    "aria-invalid"?: boolean;
  }) => ReactNode;
}) {
  const decrit = [aide ? `${id}-aide` : null, erreur ? `${id}-erreur` : null]
    .filter(Boolean)
    .join(" ");
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <label htmlFor={id} className="font-semibold text-navy">
        {obligatoire ? `${libelle} *` : libelle}
      </label>
      {aide ? (
        <p id={`${id}-aide`} className="text-sm text-texte-doux">
          {aide}
        </p>
      ) : null}
      {children({
        id,
        "aria-describedby": decrit || undefined,
        "aria-invalid": erreur ? true : undefined,
      })}
      {erreur ? (
        <p id={`${id}-erreur`} className="text-sm font-semibold text-danger">
          {erreur}
        </p>
      ) : null}
    </div>
  );
}

/**
 * Déclaration de l'organisation par l'investisseur (US-01.9) : identité, capital, dirigeants et
 * actionnaires. Enregistrer la remet à vérifier par la CPDM ; l'indication de la part guinéenne
 * est un repère, la CPDM confirme (preuve du capital guinéen pour le permis semi-industriel).
 */
export function FormulaireOrganisation({
  organisation,
  declarer,
}: {
  organisation: OrganisationDto | null;
  declarer: DeclarerOrganisation;
}) {
  const t = useTranslations("organisation");
  const base = useId();
  const router = useRouter();
  const [saisie, setSaisie] = useState(() => saisieInitiale(organisation));
  const [erreurs, setErreurs] = useState<ErreursOrganisation>({});
  const [erreurApi, setErreurApi] = useState<string | null>(null);
  const [enregistre, setEnregistre] = useState(false);
  const [enCours, demarrer] = useTransition();

  const modifier = (changement: Partial<SaisieOrganisation>) => {
    setSaisie((s) => ({ ...s, ...changement }));
    setEnregistre(false);
  };
  const message = (cle?: string) => (cle ? t(`erreurs.${cle}`) : undefined);

  function envoyer(e: React.FormEvent) {
    e.preventDefault();
    const trouvees = controlerOrganisation(saisie);
    setErreurs(trouvees);
    setErreurApi(null);
    if (Object.keys(trouvees).length > 0) return;
    demarrer(async () => {
      const r = await declarer(versDeclaration(saisie));
      if (!r.ok) {
        const champ = r.erreur.champs[0]?.message;
        setErreurApi(champ ?? (r.erreur.message || t("erreurs.api")));
        return;
      }
      setEnregistre(true);
      actualiser(router);
    });
  }

  const total = totalParts(saisie.actionnaires);
  const guineenne = partGuineenne(saisie.actionnaires);

  return (
    <form onSubmit={envoyer} noValidate className="flex flex-col gap-6">
      <p className="text-sm text-texte-doux">{t("obligatoire")}</p>

      <fieldset className="flex flex-col gap-4">
        <legend className="mb-2 text-lg font-semibold text-navy">{t("identite.titre")}</legend>
        <Champ
          id={`${base}-rs`}
          libelle={t("champs.raisonSociale")}
          erreur={message(erreurs["raisonSociale"])}
        >
          {(l) => (
            <input
              {...l}
              className={classesChamp}
              autoComplete="organization"
              value={saisie.raisonSociale}
              onChange={(e) => modifier({ raisonSociale: e.target.value })}
            />
          )}
        </Champ>
        <div className="grid gap-4 sm:grid-cols-2">
          <Champ
            id={`${base}-nif`}
            libelle={t("champs.nif")}
            aide={t("aides.nif")}
            erreur={message(erreurs["nif"])}
          >
            {(l) => (
              <input
                {...l}
                className={classesChamp}
                autoComplete="off"
                value={saisie.nif}
                onChange={(e) => modifier({ nif: e.target.value })}
              />
            )}
          </Champ>
          <Champ
            id={`${base}-rccm`}
            libelle={t("champs.rccm")}
            aide={t("aides.rccm")}
            erreur={message(erreurs["rccm"])}
          >
            {(l) => (
              <input
                {...l}
                className={classesChamp}
                autoComplete="off"
                value={saisie.rccm}
                onChange={(e) => modifier({ rccm: e.target.value })}
              />
            )}
          </Champ>
        </div>
        <Champ
          id={`${base}-adresse`}
          libelle={t("champs.adresse")}
          aide={t("aides.adresse")}
          erreur={message(erreurs["adresse"])}
        >
          {(l) => (
            <input
              {...l}
              className={classesChamp}
              autoComplete="street-address"
              value={saisie.adresse}
              onChange={(e) => modifier({ adresse: e.target.value })}
            />
          )}
        </Champ>
        <div className="grid gap-4 sm:grid-cols-2">
          <Champ
            id={`${base}-tel`}
            libelle={t("champs.telephone")}
            aide={t("aides.telephone")}
            obligatoire={false}
            erreur={message(erreurs["telephone"])}
          >
            {(l) => (
              <input
                {...l}
                type="tel"
                className={classesChamp}
                autoComplete="tel"
                value={saisie.telephone}
                onChange={(e) => modifier({ telephone: e.target.value })}
              />
            )}
          </Champ>
          <Champ
            id={`${base}-email`}
            libelle={t("champs.email")}
            aide={t("aides.email")}
            obligatoire={false}
            erreur={message(erreurs["email"])}
          >
            {(l) => (
              <input
                {...l}
                type="email"
                className={classesChamp}
                autoComplete="email"
                value={saisie.email}
                onChange={(e) => modifier({ email: e.target.value })}
              />
            )}
          </Champ>
        </div>
        <Champ
          id={`${base}-capital`}
          libelle={t("champs.capital")}
          aide={t("aides.capital")}
          erreur={message(erreurs["capital"])}
        >
          {(l) => (
            <ChampMontant
              {...l}
              value={saisie.capital}
              onChange={(e) => modifier({ capital: e.target.value })}
            />
          )}
        </Champ>
      </fieldset>

      <fieldset className="flex flex-col gap-3">
        <legend className="mb-2 text-lg font-semibold text-navy">{t("dirigeants.titre")}</legend>
        <p className="text-sm text-texte-doux">{t("dirigeants.aide")}</p>
        {saisie.dirigeants.map((d, i) => (
          <div key={i} className="grid items-end gap-3 sm:grid-cols-[1fr_1fr_auto]">
            <Champ
              id={`${base}-dn${i}`}
              libelle={t("dirigeants.nom")}
              erreur={message(erreurs[`dirigeant${i}nom`])}
            >
              {(l) => (
                <input
                  {...l}
                  className={classesChamp}
                  autoComplete="off"
                  value={d.nom}
                  onChange={(e) =>
                    modifier({
                      dirigeants: saisie.dirigeants.map((x, j) =>
                        j === i ? { ...x, nom: e.target.value } : x,
                      ),
                    })
                  }
                />
              )}
            </Champ>
            <Champ
              id={`${base}-df${i}`}
              libelle={t("dirigeants.fonction")}
              erreur={message(erreurs[`dirigeant${i}fonction`])}
            >
              {(l) => (
                <input
                  {...l}
                  className={classesChamp}
                  autoComplete="off"
                  value={d.fonction}
                  onChange={(e) =>
                    modifier({
                      dirigeants: saisie.dirigeants.map((x, j) =>
                        j === i ? { ...x, fonction: e.target.value } : x,
                      ),
                    })
                  }
                />
              )}
            </Champ>
            <Bouton
              type="button"
              variante="secondaire"
              disabled={saisie.dirigeants.length === 1}
              onClick={() => modifier({ dirigeants: saisie.dirigeants.filter((_, j) => j !== i) })}
            >
              <Trash2 aria-hidden="true" className="size-4" />
              {t("retirer")}
              <span className="sr-only">
                {" "}
                {t("dirigeants.nom")} {i + 1}
              </span>
            </Bouton>
          </div>
        ))}
        {erreurs["dirigeants"] ? (
          <p className="text-sm font-semibold text-danger">{message(erreurs["dirigeants"])}</p>
        ) : null}
        <Bouton
          type="button"
          variante="secondaire"
          className="self-start"
          onClick={() =>
            modifier({ dirigeants: [...saisie.dirigeants, { nom: "", fonction: "" }] })
          }
        >
          <CirclePlus aria-hidden="true" className="size-4" />
          {t("dirigeants.ajouter")}
        </Bouton>
      </fieldset>

      <fieldset className="flex flex-col gap-3">
        <legend className="mb-2 text-lg font-semibold text-navy">{t("actionnaires.titre")}</legend>
        <p className="text-sm text-texte-doux">{t("actionnaires.aide")}</p>
        {saisie.actionnaires.map((a, i) => (
          <div key={i} className="grid items-end gap-3 sm:grid-cols-[1fr_12rem_8rem_auto]">
            <Champ
              id={`${base}-an${i}`}
              libelle={t("actionnaires.nom")}
              erreur={message(erreurs[`actionnaire${i}nom`])}
            >
              {(l) => (
                <input
                  {...l}
                  className={classesChamp}
                  autoComplete="off"
                  value={a.nom}
                  onChange={(e) =>
                    modifier({
                      actionnaires: saisie.actionnaires.map((x, j) =>
                        j === i ? { ...x, nom: e.target.value } : x,
                      ),
                    })
                  }
                />
              )}
            </Champ>
            <Champ id={`${base}-ap${i}`} libelle={t("actionnaires.nationalite")}>
              {(l) => (
                <select
                  {...l}
                  className={classesChamp}
                  value={a.nationalite}
                  onChange={(e) =>
                    modifier({
                      actionnaires: saisie.actionnaires.map((x, j) =>
                        j === i ? { ...x, nationalite: e.target.value } : x,
                      ),
                    })
                  }
                >
                  {[...new Set([...PAYS, a.nationalite])].map((p) => (
                    <option key={p} value={p}>
                      {(PAYS as readonly string[]).includes(p) ? t(`pays.${p}`) : p}
                    </option>
                  ))}
                </select>
              )}
            </Champ>
            <Champ
              id={`${base}-at${i}`}
              libelle={t("actionnaires.part")}
              erreur={message(erreurs[`actionnaire${i}part`])}
            >
              {(l) => (
                <input
                  {...l}
                  inputMode="decimal"
                  className={classesChamp}
                  autoComplete="off"
                  value={a.part}
                  onChange={(e) =>
                    modifier({
                      actionnaires: saisie.actionnaires.map((x, j) =>
                        j === i ? { ...x, part: e.target.value } : x,
                      ),
                    })
                  }
                />
              )}
            </Champ>
            <Bouton
              type="button"
              variante="secondaire"
              onClick={() =>
                modifier({ actionnaires: saisie.actionnaires.filter((_, j) => j !== i) })
              }
            >
              <Trash2 aria-hidden="true" className="size-4" />
              {t("retirer")}
              <span className="sr-only">
                {" "}
                {t("actionnaires.nom")} {i + 1}
              </span>
            </Bouton>
          </div>
        ))}
        {saisie.actionnaires.length > 0 ? (
          <p
            className={erreurs["actionnaires"] ? "font-semibold text-danger" : "text-texte-doux"}
            aria-live="polite"
          >
            {erreurs["actionnaires"]
              ? message("total")
              : t("actionnaires.resume", { total, guineenne })}
          </p>
        ) : null}
        <Bouton
          type="button"
          variante="secondaire"
          className="self-start"
          onClick={() =>
            modifier({
              actionnaires: [...saisie.actionnaires, { nom: "", nationalite: "GN", part: "" }],
            })
          }
        >
          <CirclePlus aria-hidden="true" className="size-4" />
          {t("actionnaires.ajouter")}
        </Bouton>
      </fieldset>

      {erreurApi ? (
        <Alerte nature="erreur" titre={t("erreurs.titre")}>
          {erreurApi}
        </Alerte>
      ) : null}
      {Object.keys(erreurs).length > 0 && !erreurApi ? (
        <Alerte nature="erreur" titre={t("erreurs.titre")}>
          {t("erreurs.corriger")}
        </Alerte>
      ) : null}
      {enregistre ? (
        <Alerte nature="succes" titre={t("enregistre.titre")}>
          {t("enregistre.texte")}
        </Alerte>
      ) : null}

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <Bouton type="submit" disabled={enCours}>
          {enCours ? t("enCours") : organisation ? t("enregistrer") : t("declarer")}
        </Bouton>
        {organisation ? <p className="text-sm text-texte-doux">{t("remiseAVerifier")}</p> : null}
      </div>
    </form>
  );
}
