package gn.gov.mines.emine.auth.infrastructure;

import gn.gov.mines.emine.auth.UtilisateurConnecte;
import gn.gov.mines.emine.auth.UtilisateurCourant;
import gn.gov.mines.emine.shared.erreur.CodeErreur;
import gn.gov.mines.emine.shared.erreur.FabriqueProblemes;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * Après validation du jeton, rattache la requête au compte e-mine (claim {@code sub} = {@code
 * utilisateur.keycloak_id}). À la première connexion d'un investisseur inscrit en ligne, la fiche
 * est créée si le jeton remplit les conditions de {@link RegleInscription}. Sans compte actif, la
 * requête est refusée (AUTH-003). Le compte est gardé dans un attribut de requête, lu ensuite pour
 * le contexte RLS de chaque transaction.
 *
 * <p>Les autorités sont ensuite celles de la base (D2, US-01.6) : {@code ROLE_<profil>} et une
 * autorité {@code PERM_<CODE>} par droit de {@code profil_permission} ; les rôles portés par le
 * jeton Keycloak ne servent pas aux décisions d'accès.
 */
class RattachementUtilisateurFilter extends OncePerRequestFilter {

  static final String ATTRIBUT = UtilisateurCourant.ATTRIBUT;

  private final UtilisateurRepository utilisateurs;
  private final TransactionTemplate lecture;
  private final TransactionTemplate trace;
  private final FabriqueProblemes problemes;

  /**
   * Dernière connexion déjà notée par compte (moment d'authentification du jeton) : une seule
   * écriture par connexion, pas une par requête.
   */
  private final java.util.Map<Long, java.time.Instant> connexionsNotees =
      new java.util.concurrent.ConcurrentHashMap<>();

  /** Dernière identité recopiée par compte d'investisseur (nom, prénom, téléphone du jeton). */
  private final java.util.Map<Long, RegleInscription.Identite> identitesRecopiees =
      new java.util.concurrent.ConcurrentHashMap<>();

  RattachementUtilisateurFilter(
      UtilisateurRepository utilisateurs,
      TransactionTemplate lecture,
      TransactionTemplate trace,
      FabriqueProblemes problemes) {
    this.utilisateurs = utilisateurs;
    this.lecture = lecture;
    this.trace = trace;
    this.problemes = problemes;
  }

  @Override
  protected void doFilterInternal(
      HttpServletRequest requete, HttpServletResponse reponse, FilterChain suite)
      throws ServletException, IOException {
    Authentication auth = SecurityContextHolder.getContext().getAuthentication();
    if (auth instanceof JwtAuthenticationToken jeton) {
      Optional<UtilisateurConnecte> compte = rechercher(jeton.getToken().getSubject());
      if (compte.isEmpty() && inscrire(jeton.getToken())) {
        compte = rechercher(jeton.getToken().getSubject());
      }
      if (compte.isEmpty()) {
        problemes.ecrire(requete, reponse, CodeErreur.AUTH_003);
        return;
      }
      // Identité modifiée dans Keycloak : la fiche est recopiée puis relue, pour que cette même
      // requête porte déjà le nouveau nom.
      if (synchroniserIdentite(compte.get().id(), jeton.getToken())) {
        compte = rechercher(jeton.getToken().getSubject());
        if (compte.isEmpty()) {
          problemes.ecrire(requete, reponse, CodeErreur.AUTH_003);
          return;
        }
      }
      requete.setAttribute(ATTRIBUT, compte.get());
      noterConnexion(compte.get().id(), jeton.getToken().getClaimAsInstant("auth_time"));
      SecurityContext contexte = SecurityContextHolder.createEmptyContext();
      contexte.setAuthentication(
          new JwtAuthenticationToken(jeton.getToken(), autorites(compte.get()), jeton.getName()));
      SecurityContextHolder.setContext(contexte);
    }
    suite.doFilter(requete, reponse);
  }

  static List<GrantedAuthority> autorites(UtilisateurConnecte compte) {
    List<GrantedAuthority> autorites = new ArrayList<>();
    autorites.add(new SimpleGrantedAuthority("ROLE_" + compte.profilCode()));
    compte.permissions().stream()
        .sorted()
        .forEach(p -> autorites.add(new SimpleGrantedAuthority(p.autorite())));
    return autorites;
  }

  /** Date de connexion du compte (claim {@code auth_time}), notée une fois par connexion. */
  private void noterConnexion(long id, java.time.Instant authentifieLe) {
    if (authentifieLe == null || authentifieLe.equals(connexionsNotees.get(id))) {
      return;
    }
    try {
      trace.executeWithoutResult(statut -> utilisateurs.noterConnexion(id, authentifieLe));
      connexionsNotees.put(id, authentifieLe);
    } catch (RuntimeException e) {
      // Une trace de connexion manquée ne doit jamais empêcher l'utilisateur de travailler.
      org.slf4j.LoggerFactory.getLogger(RattachementUtilisateurFilter.class)
          .warn("Date de connexion non notée pour le compte {}", id, e);
    }
  }

  /**
   * Recopie dans la fiche le nom, le prénom et le téléphone que l'investisseur a modifiés sur la
   * page Keycloak « Mettre à jour mon profil » (lot 7). Comparés à la dernière valeur recopiée, en
   * mémoire : une seule écriture par changement, jamais à chaque requête.
   *
   * @return vrai si la fiche a changé (à relire)
   */
  private boolean synchroniserIdentite(long id, org.springframework.security.oauth2.jwt.Jwt jeton) {
    Optional<RegleInscription.Identite> identite = RegleInscription.identiteModifiable(jeton);
    if (identite.isEmpty() || identite.get().equals(identitesRecopiees.get(id))) {
      return false;
    }
    try {
      Boolean change =
          trace.execute(statut -> utilisateurs.synchroniserIdentite(id, identite.get()));
      identitesRecopiees.put(id, identite.get());
      return Boolean.TRUE.equals(change);
    } catch (RuntimeException e) {
      // Une recopie manquée sera retentée à la requête suivante ; l'usager continue de travailler.
      org.slf4j.LoggerFactory.getLogger(RattachementUtilisateurFilter.class)
          .warn("Identité non recopiée pour le compte {}", id, e);
      return false;
    }
  }

  /**
   * Crée la fiche d'un investisseur inscrit en ligne, s'il est admis (e-mail vérifié, rôle
   * Investisseur, aucun compte existant).
   *
   * @return vrai si la fiche est à relire : créée ici, ou par une requête simultanée
   */
  private boolean inscrire(org.springframework.security.oauth2.jwt.Jwt jeton) {
    Optional<RegleInscription.NouvelInvestisseur> nouveau = RegleInscription.admettre(jeton);
    UUID keycloakId = uuid(jeton.getSubject());
    if (nouveau.isEmpty() || keycloakId == null) {
      return false;
    }
    try {
      trace.executeWithoutResult(
          statut -> utilisateurs.creerInvestisseur(keycloakId, nouveau.get()));
    } catch (org.springframework.dao.DataIntegrityViolationException e) {
      // Course entre deux premières requêtes : l'autre a créé la fiche, elle sera relue.
    }
    return true;
  }

  private static UUID uuid(String sub) {
    try {
      return UUID.fromString(sub);
    } catch (IllegalArgumentException | NullPointerException e) {
      return null;
    }
  }

  private Optional<UtilisateurConnecte> rechercher(String sub) {
    UUID keycloakId = uuid(sub);
    if (keycloakId == null) {
      return Optional.empty();
    }
    return lecture.execute(statut -> utilisateurs.trouverActifParKeycloakId(keycloakId));
  }
}
