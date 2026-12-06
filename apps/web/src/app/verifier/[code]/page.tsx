import { ErreurApi, verifierDocument, verifierRecu, type VerificationDto } from "@emine/api-client";
import { Alerte, Bouton, Carte, FilAriane, formaterDate, formaterDateHeure } from "@emine/ui";
import { ShieldCheck, ShieldX } from "@emine/ui/icones";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getTranslations, getLocale } from "next-intl/server";
import { libelleSignataire } from "@/composants/signataires";
import { extraireCode } from "@/composants/verification";
import { VerifierFichier } from "@/composants/verifier-fichier";

// Toujours lu au moment de la requête : une révocation doit se voir aussitôt.
export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("verification");
  return { title: t("titre"), robots: { index: false, follow: false } };
}

type Props = { params: Promise<{ code: string }> };

type Issue =
  { cas: "trouve"; verification: VerificationDto } | { cas: "inconnu" } | { cas: "indisponible" };

async function verifier(code: string | null): Promise<Issue> {
  if (!code) return { cas: "inconnu" };
  try {
    return { cas: "trouve", verification: (await verifierDocument(code)).data };
  } catch (e) {
    if (e instanceof ErreurApi && e.code === "DOC-007") return { cas: "inconnu" };
    console.error("Vérification : API injoignable", e);
    return { cas: "indisponible" };
  }
}

/** Le code est-il celui d'un reçu ? Une erreur laisse le message « aucun document ». */
async function estUnRecu(code: string): Promise<boolean> {
  try {
    await verifierRecu(code);
    return true;
  } catch {
    return false;
  }
}

/**
 * Vérification publique d'un document délivré (US-06.5) : ouverte par le QR, sans connexion,
 * sans donnée personnelle ; « Document authentique » ou « NON VALIDE » (révoqué), puis
 * comparaison facultative du fichier présenté. Une notice d'enregistrement cite son décret
 * présidentiel, et le décret d'abrogation qui l'a rendue non valide (US-02.12).
 */
export default async function PageVerification({ params }: Props) {
  const { code } = await params;
  const t = await getTranslations("verification");
  const lu = extraireCode(code);
  const issue = await verifier(lu);
  // Code saisi ou scanné ici mais qui est celui d'un reçu (US-04.14) : page de vérification du reçu.
  if (issue.cas === "inconnu" && lu && (await estUnRecu(lu))) redirect(`/verifier/recu/${lu}`);
  const autre = (
    <Bouton asChild variante="secondaire">
      <Link href="/verifier">{t("autre")}</Link>
    </Bouton>
  );

  return (
    <main
      id="contenu"
      className="mx-auto flex max-w-5xl flex-col gap-6 px-4 py-10 *:max-w-3xl sm:px-6"
    >
      <FilAriane
        libelle={t("filAriane")}
        etapes={[{ libelle: t("titre"), href: "/verifier" }, { libelle: t("resultat") }]}
        Lien={({ href, children, ...props }) => (
          <Link href={href} {...props}>
            {children}
          </Link>
        )}
      />
      <h1 className="text-3xl sm:text-4xl">{t("titre")}</h1>
      {issue.cas === "trouve" ? (
        <Resultat verification={issue.verification} />
      ) : issue.cas === "inconnu" ? (
        <Alerte nature="erreur" titre={t("inconnu.titre")}>
          {t("inconnu.texte")}
        </Alerte>
      ) : (
        <Alerte nature="erreur" titre={t("indisponible.titre")}>
          {t("indisponible.texte")}
        </Alerte>
      )}
      <div>{autre}</div>
      <p className="text-sm text-texte-doux">{t("confidentialite")}</p>
    </main>
  );
}

/** Présentation de chaque statut : authentique (vert), expiré (orange, US-02.14), non valide (rouge). */
const STATUTS = {
  AUTHENTIQUE: {
    cle: "authentique",
    cadre: "border-succes bg-succes-fond",
    icone: "text-succes",
  },
  EXPIRE: {
    cle: "expire",
    cadre: "border-avertissement bg-avertissement-fond",
    icone: "text-avertissement",
  },
  NON_VALIDE: { cle: "nonValide", cadre: "border-danger bg-danger-fond", icone: "text-danger" },
} as const;

async function Resultat({ verification: v }: { verification: VerificationDto }) {
  const langue = await getLocale();
  const t = await getTranslations("verification");
  const statut = STATUTS[v.statut as keyof typeof STATUTS] ?? STATUTS.NON_VALIDE;
  const authentique = v.statut === "AUTHENTIQUE";
  const Icone = authentique ? ShieldCheck : ShieldX;
  // US-02.12 : notice d'enregistrement d'un titre attribué par décret, scellée par la plateforme ;
  // seul un décret d'abrogation la rend non valide.
  const notice = v.decretNumero != null && v.decretDate != null;
  const abroge = v.statut === "NON_VALIDE" && v.abrogationNumero && v.abrogationDate;
  return (
    <>
      <section
        aria-labelledby="statut-document"
        className={`flex items-start gap-4 rounded-carte border-2 p-5 ${statut.cadre}`}
      >
        <Icone aria-hidden="true" className={`size-10 shrink-0 ${statut.icone}`} />
        <div>
          <h2 id="statut-document" className="text-2xl">
            {t(`${statut.cle}.titre`)}
          </h2>
          <p className="mt-1">
            {v.statut === "EXPIRE" && v.valableJusquAu
              ? t("expire.texte", { date: formaterDate(v.valableJusquAu, langue) })
              : authentique && v.valableJusquAu
                ? t("authentique.texteDate", { date: formaterDate(v.valableJusquAu, langue) })
                : abroge
                  ? t("nonValide.texteAbrogation", {
                      numero: v.abrogationNumero ?? "",
                      date: formaterDate(v.abrogationDate ?? "", langue),
                    })
                  : t(`${statut.cle}.texte`)}
          </p>
        </div>
      </section>
      <Carte titre={t("details.titre")}>
        {notice ? <p className="mb-4 text-texte-doux">{t("details.notice")}</p> : null}
        <dl className="grid grid-cols-1 gap-x-6 gap-y-2 sm:grid-cols-[auto_1fr]">
          <dt className="font-semibold">{t("details.document")}</dt>
          <dd>
            {v.document} ({v.sigle})
          </dd>
          <dt className="font-semibold">{t("details.numero")}</dt>
          <dd className="font-semibold">{v.numero}</dd>
          <dt className="font-semibold">{t("details.delivreLe")}</dt>
          <dd>{formaterDateHeure(v.delivreLe, langue)}</dd>
          <dt className="font-semibold">{t("details.valableJusquAu")}</dt>
          <dd>
            {v.valableJusquAu
              ? formaterDate(v.valableJusquAu, langue)
              : t("details.dureeAConfirmer")}
          </dd>
          {notice ? (
            <>
              <dt className="font-semibold">{t("details.decret")}</dt>
              <dd>
                {t("details.decretValeur", {
                  numero: v.decretNumero ?? "",
                  date: formaterDate(v.decretDate ?? "", langue),
                })}
              </dd>
            </>
          ) : null}
          {abroge ? (
            <>
              <dt className="font-semibold">{t("details.abrogation")}</dt>
              <dd>
                {t("details.decretValeur", {
                  numero: v.abrogationNumero ?? "",
                  date: formaterDate(v.abrogationDate ?? "", langue),
                })}
              </dd>
            </>
          ) : null}
          {v.signataire ? (
            <>
              <dt className="font-semibold">
                {notice ? t("details.scellePar") : t("details.signataire")}
              </dt>
              <dd>
                {notice
                  ? t("details.cachet")
                  : libelleSignataire(v.signataire, await getTranslations("referentiels"))}
              </dd>
            </>
          ) : null}
          <dt className="font-semibold">{t("details.empreinte")}</dt>
          <dd className="text-sm break-all text-texte-doux">{v.empreinteSha256}</dd>
        </dl>
      </Carte>
      {/* Un document expiré reste authentique : son fichier se compare aussi (US-02.14). */}
      {authentique || v.statut === "EXPIRE" ? (
        <Carte titre={t("fichier.titre")}>
          <VerifierFichier empreinteAttendue={v.empreinteSha256} />
        </Carte>
      ) : null}
    </>
  );
}
