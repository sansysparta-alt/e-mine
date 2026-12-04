package gn.gov.mines.emine.support;

import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.List;
import java.util.Map;
import java.util.stream.Stream;
import org.springframework.test.web.servlet.request.RequestPostProcessor;

/**
 * Personas de démo du seed ({@code db/seed}) et jetons OIDC simulés pour MockMvc. Identifiants
 * Keycloak identiques à ceux du realm versionné.
 */
public final class Personas {

  public static final String INVESTISSEUR = "00000000-0000-4000-8000-000000000009";
  public static final String INVESTISSEUR_2 = "00000000-0000-4000-8000-000000000109";
  public static final String GUICHET = "00000000-0000-4000-8000-000000000002";
  public static final String DNM = "00000000-0000-4000-8000-000000000003";
  public static final String INSPECTEUR = "00000000-0000-4000-8000-000000000004";
  public static final String GEOLOGUE = "00000000-0000-4000-8000-000000000005";
  public static final String DIRECTEUR = "00000000-0000-4000-8000-000000000007";
  public static final String MINISTRE = "00000000-0000-4000-8000-000000000008";
  public static final String SECRETAIRE_GENERAL = "00000000-0000-4000-8000-000000000017";
  public static final String FISCAL = "00000000-0000-4000-8000-000000000006";
  public static final String ADMIN_TECH = "00000000-0000-4000-8000-000000000001";

  private Personas() {}

  /** Joue tous les fichiers du seed (idempotents) en propriétaire du schéma. */
  public static void charger() throws IOException, SQLException {
    List<Path> fichiers;
    try (Stream<Path> s = Files.list(Path.of("..", "db", "seed"))) {
      fichiers = s.filter(f -> f.toString().endsWith(".sql")).sorted().toList();
    }
    try (Connection c = BaseDeDonneesDeTest.connexionOwner();
        Statement st = c.createStatement()) {
      for (Path f : fichiers) {
        st.execute(Files.readString(f));
      }
      // Statuts et extrait du RCCM, obligatoires au dépôt d'une personne morale (décision du
      // porteur, 04/12/2026) : les organisations de démonstration en ont, comme un investisseur
      // qui les a jointes. Le contenu n'est pas lu par les tests de dépôt.
      st.execute(
          "INSERT INTO emine.organisation_piece (organisation_id, type_piece, nom_fichier,"
              + " mime_type, taille_octets, empreinte_sha256, stockage_cle, depose_par)"
              + " SELECT o.id, t.type, t.type || '.pdf', 'application/pdf', 10, repeat('a', 64),"
              + " 'tests/organisations/' || o.id || '/' || t.type,"
              + " (SELECT min(u.id) FROM emine.utilisateur u WHERE u.organisation_id = o.id)"
              + " FROM emine.organisation o CROSS JOIN (VALUES ('statuts'), ('extrait_rccm'))"
              + " AS t(type) WHERE o.declaree_par IS NULL AND EXISTS (SELECT 1 FROM"
              + " emine.utilisateur u WHERE u.organisation_id = o.id) AND NOT EXISTS (SELECT 1"
              + " FROM emine.organisation_piece p WHERE p.organisation_id = o.id AND p.type_piece"
              + " = t.type AND p.deleted_at IS NULL)");
    }
  }

  /** Jeton OIDC simulé : {@code sub} = identifiant Keycloak, rôle = code du profil. */
  public static RequestPostProcessor jeton(String sub, String role) {
    return jwt().jwt(j -> j.subject(sub).claim("realm_access", Map.of("roles", List.of(role))));
  }
}
