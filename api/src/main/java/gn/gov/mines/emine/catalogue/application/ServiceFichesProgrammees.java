package gn.gov.mines.emine.catalogue.application;

import gn.gov.mines.emine.catalogue.infrastructure.VersionDocumentRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Application des fiches du catalogue approuvées par le Ministre dont la date d'effet est arrivée
 * (US-02.15) : la fiche en vigueur ne change qu'à ce jour-là.
 */
@Service
public class ServiceFichesProgrammees {

  private final VersionDocumentRepository versions;

  ServiceFichesProgrammees(VersionDocumentRepository versions) {
    this.versions = versions;
  }

  /** Applique les fiches dont le jour d'effet est arrivé ; rend leur nombre. */
  @Transactional
  public int appliquer() {
    return versions.appliquerLesFichesProgrammees();
  }
}
