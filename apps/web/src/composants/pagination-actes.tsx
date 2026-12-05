"use client";

import { accorder, type ComposantLien, Pagination } from "@emine/ui";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";

const LienNext: ComposantLien = ({ href, children, ...props }) => (
  <Link href={href} {...props}>
    {children}
  </Link>
);

/** Pagination du socle (`@emine/ui`) avec les libellés du site public et la navigation Next. */
export function PaginationActes(props: {
  chemin: string;
  page: number;
  taille: number;
  total: number;
}) {
  const t = useTranslations("actesPublies");
  const langue = useLocale();
  return (
    <Pagination
      {...props}
      langue={langue}
      Lien={LienNext}
      libelles={{
        zone: t("pagination.zone"),
        afficher: t("pagination.afficher"),
        parPage: t("pagination.parPage"),
        resume: (debut, fin, total) =>
          t("pagination.resume", {
            debut,
            fin,
            total,
            elements: accorder(props.total, { un: t("element"), plusieurs: t("elements") }, langue),
          }),
        precedente: t("pagination.precedente"),
        suivante: t("pagination.suivante"),
        page: (numero) => t("pagination.page", { numero }),
        pageSur: (numero, total) => t("pagination.pageSur", { numero, total }),
      }}
    />
  );
}
