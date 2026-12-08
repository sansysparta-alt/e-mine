package gn.gov.mines.emine.catalogue.api;

import gn.gov.mines.emine.catalogue.Catalogue;
import gn.gov.mines.emine.catalogue.TypeDocumentDto;
import gn.gov.mines.emine.shared.erreur.CodeErreur;
import gn.gov.mines.emine.shared.erreur.ErreurMetier;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.util.List;
import java.util.Map;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Catalogue public des 15 documents (US-02.1) : délais, pièces requises, signataire et tarifs.
 * Accessible sans connexion (site public et formulaire de demande).
 */
@RestController
@RequestMapping("/api/v1/types-documents")
@Tag(name = "Catalogue")
class CatalogueController {

  private final Catalogue catalogue;

  CatalogueController(Catalogue catalogue) {
    this.catalogue = catalogue;
  }

  @GetMapping
  @Operation(operationId = "listerTypesDocuments", summary = "Documents du catalogue (public)")
  List<TypeDocumentDto> lister() {
    return catalogue.lister().stream().map(TypeDocumentDto::depuis).toList();
  }

  @GetMapping("/{code}")
  @Operation(operationId = "lireTypeDocument", summary = "Un document du catalogue (public)")
  TypeDocumentDto lire(@PathVariable String code) {
    return catalogue
        .trouverActif(code)
        .map(TypeDocumentDto::depuis)
        .orElseThrow(() -> new ErreurMetier(CodeErreur.SYS_002, Map.of("code", code)));
  }
}
