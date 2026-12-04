"use server";

import {
  type DeclarationOrganisationDto,
  declarerMonOrganisation,
  listerManquesDepotOrganisation,
  type OrganisationDto,
  verifierOrganisation,
} from "@emine/api-client";
import { enTetesApi, lireSession } from "./api";
import { type ResultatAction, versErreurFormulaire } from "./erreurs-formulaire";

/**
 * L'investisseur déclare son organisation, ou met à jour la sienne (US-01.9) : toute modification
 * la remet à vérifier par la CPDM. L'API contrôle les droits et les bornes.
 */
export async function declarerOrganisation(
  declaration: DeclarationOrganisationDto,
): Promise<ResultatAction<OrganisationDto>> {
  try {
    const r = await declarerMonOrganisation(declaration, {
      headers: await enTetesApi(await lireSession()),
    });
    return { ok: true, valeur: r.data.organisation as OrganisationDto };
  } catch (e) {
    return { ok: false, erreur: versErreurFormulaire(e) };
  }
}

/** Décision de la CPDM : vérifier l'organisation, ou la refuser avec un motif (US-01.9). */
export async function deciderOrganisation(
  id: number,
  verifiee: boolean,
  motif: string,
): Promise<ResultatAction<null>> {
  try {
    await verifierOrganisation(
      id,
      { verifiee, motif: verifiee ? null : motif.trim() },
      { headers: await enTetesApi(await lireSession()) },
    );
    return { ok: true, valeur: null };
  } catch (e) {
    return { ok: false, erreur: versErreurFormulaire(e) };
  }
}

/** Ce qui manque à l'organisation du demandeur pour déposer ce document (US-01.9). */
export async function lireManquesOrganisation(typeDocument: string): Promise<string[]> {
  try {
    const r = await listerManquesDepotOrganisation(
      { typeDocument },
      { headers: await enTetesApi(await lireSession()) },
    );
    return r.data;
  } catch {
    return [];
  }
}
