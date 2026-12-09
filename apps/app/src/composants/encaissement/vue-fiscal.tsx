import type {
  EncaissementsVirementsARapprocherDto,
  IndicateursEncaissementsDto,
} from "@emine/api-client";
import {
  Bouton,
  CarteChiffre,
  formaterDate,
  formaterGnf,
  GrilleChiffres,
  joursCalendairesDepuis,
} from "@emine/ui";
import {
  Banknote,
  FileSpreadsheet,
  Hourglass,
  ReceiptText,
  SearchCheck,
  Undo2,
} from "@emine/ui/icones";
import Link from "next/link";
import { useTranslations, useLocale } from "next-intl";

/**
 * Tableau de bord du Responsable fiscal (US-04.11) : ce qu'il doit faire à ce jour (à vérifier,
 * remboursements à valider, ordres à enregistrer) et les recettes du mois. Chaque carte ouvre la
 * liste qui donne le même nombre ; chiffres calculés par l'API. La carte « Virements à rapprocher »
 * (US-07.9) dit combien de virements déclarés attendent un relevé et depuis quand le plus ancien
 * attend ; elle ouvre l'import du relevé.
 */
export function VueFiscal({
  indicateurs: i,
  virements,
}: {
  indicateurs: IndicateursEncaissementsDto;
  /** `null` : lecture impossible, la carte est omise. */
  virements: EncaissementsVirementsARapprocherDto | null;
}) {
  const langue = useLocale();
  const t = useTranslations("tableauDeBord.fiscal");
  const tPeriodes = useTranslations("tableauDeBord.periodes");
  const aCeJour = tPeriodes("aCeJour");
  return (
    <div className="flex flex-col gap-6">
      <section aria-labelledby="fiscal-a-faire" className="flex flex-col gap-4">
        <h2 id="fiscal-a-faire" className="text-xl font-semibold">
          {t("aFaire")}
        </h2>
        <GrilleChiffres colonnes={4} periode={aCeJour}>
          <CarteChiffre
            libelle={t("aVerifier")}
            periode={aCeJour}
            valeur={i.aVerifier}
            precision={t("aVerifierPrecision")}
            icone={SearchCheck}
            href="/a-verifier"
          />
          {virements ? (
            <CarteChiffre
              libelle={t("virementsARapprocher")}
              periode={aCeJour}
              valeur={virements.nombre}
              precision={
                virements.nombre > 0 && virements.plusAncienDeclareLe
                  ? t("virementsARapprocherAnciennete", {
                      jours: joursCalendairesDepuis(virements.plusAncienDeclareLe, new Date()),
                      date: formaterDate(virements.plusAncienDeclareLe, langue),
                    })
                  : t("virementsARapprocherAucun")
              }
              icone={Hourglass}
              href="/releves"
            />
          ) : null}
          <CarteChiffre
            libelle={t("remboursementsAValider")}
            periode={aCeJour}
            valeur={i.remboursementsAValider}
            precision={t("remboursementsAValiderPrecision")}
            icone={Undo2}
            href="/remboursements?statut=demande"
          />
          <CarteChiffre
            libelle={t("ordresAEnregistrer")}
            periode={aCeJour}
            valeur={i.ordresAEnregistrer}
            precision={t("ordresAEnregistrerPrecision")}
            icone={ReceiptText}
            href="/remboursements?statut=valide"
          />
        </GrilleChiffres>
      </section>
      <section aria-labelledby="fiscal-recettes" className="flex flex-col gap-4">
        <h2 id="fiscal-recettes" className="text-xl font-semibold">
          {t("recettes")}
        </h2>
        <GrilleChiffres colonnes={4}>
          <CarteChiffre
            libelle={t("recettesMois")}
            periode={t("ceMois", {
              du: formaterDate(i.debutMois, langue),
              au: formaterDate(i.finMois, langue),
            })}
            valeur={formaterGnf(i.mois.soldeGnf, langue)}
            precision={t("recettesMoisPrecision", { nombre: i.mois.nombre })}
            icone={Banknote}
            href={`/journal-encaissements?du=${i.debutMois}&au=${i.finMois}`}
          />
        </GrilleChiffres>
      </section>
      <div className="flex flex-wrap gap-3">
        <Bouton asChild variante="secondaire">
          <Link href="/releves">
            <FileSpreadsheet aria-hidden="true" className="size-5" />
            {t("importer")}
          </Link>
        </Bouton>
      </div>
    </div>
  );
}
