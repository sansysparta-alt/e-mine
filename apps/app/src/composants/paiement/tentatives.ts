/**
 * Nombre de paiements en ligne (TrésorPay) autorisés par jour et par objet (US-04.3, règle
 * `RegleTentatives.MAX_PAR_JOUR` de l'API). L'API n'expose que les tentatives **restantes** : cette
 * constante partagée n'alimente que le texte « {max} tentatives », jamais un calcul.
 */
export const TENTATIVES_PAR_JOUR = 3;
