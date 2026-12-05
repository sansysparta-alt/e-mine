package gn.gov.mines.emine.delivrance.infrastructure;

import java.time.LocalDate;
import java.util.List;
import org.jooq.DSLContext;
import org.jooq.impl.DSL;
import org.springframework.stereotype.Repository;

/**
 * Lecture publique des notices d'actes (V63, L7-Q9) par {@code fn_actes_publies} : la fonction ne
 * sait renvoyer que les champs de la notice, jamais une donnée personnelle (le test de l'API le
 * prouve).
 */
@Repository
public class ActesPublicsRepository {

  private final DSLContext dsl;

  public ActesPublicsRepository(DSLContext dsl) {
    this.dsl = dsl;
  }

  /** Notice d'un acte publié : les seuls champs rendus publics. */
  public record Notice(
      String numero,
      String sigle,
      String libelleFr,
      String libelleEn,
      String societeTitulaire,
      String substanceFr,
      String substanceEn,
      String prefecture,
      LocalDate dateActe,
      String codeQr) {}

  /** Une page de notices et le nombre total de notices publiées (filtre {@code sigle} éventuel). */
  public record Page(List<Notice> notices, long total) {}

  public Page page(String sigle, int limite, int decalage) {
    var lignes =
        dsl.fetch(
            "SELECT * FROM fn_actes_publies({0}, {1}, {2})",
            DSL.val(sigle, org.jooq.impl.SQLDataType.VARCHAR), DSL.val(limite), DSL.val(decalage));
    List<Notice> notices =
        lignes.stream()
            .map(
                r ->
                    new Notice(
                        r.get("numero", String.class),
                        r.get("sigle", String.class),
                        r.get("libelle_fr", String.class),
                        r.get("libelle_en", String.class),
                        r.get("societe_titulaire", String.class),
                        r.get("substance_fr", String.class),
                        r.get("substance_en", String.class),
                        r.get("prefecture", String.class),
                        r.get("date_acte", LocalDate.class),
                        r.get("code_qr", String.class)))
            .toList();
    long total = lignes.isEmpty() ? 0 : lignes.get(0).get("total", Long.class);
    return new Page(notices, total);
  }
}
