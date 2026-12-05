package gn.gov.mines.emine.catalogue.application;

import com.github.kagkarlsson.scheduler.task.helper.RecurringTask;
import com.github.kagkarlsson.scheduler.task.helper.Tasks;
import com.github.kagkarlsson.scheduler.task.schedule.FixedDelay;
import java.time.Duration;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * Tâche récurrente de db-scheduler (comme les délais de droits) : applique chaque heure les fiches
 * du catalogue dont la date d'effet est arrivée. La fonction de la base est idempotente.
 */
@Configuration(proxyBeanMethods = false)
@ConditionalOnProperty(
    name = "emine.catalogue.programmees.active",
    havingValue = "true",
    matchIfMissing = true)
class TacheFichesProgrammees {

  private static final Logger LOG = LoggerFactory.getLogger(TacheFichesProgrammees.class);

  @Bean
  RecurringTask<Void> tacheRecurrenteFichesProgrammees(
      ServiceFichesProgrammees service,
      @Value("${emine.catalogue.programmees.intervalle:PT1H}") Duration intervalle) {
    return Tasks.recurring("fiches-programmees", FixedDelay.of(intervalle))
        .execute(
            (instance, contexte) -> {
              int n = service.appliquer();
              if (n > 0) {
                LOG.info("Catalogue : {} fiche(s) programmée(s) appliquée(s)", n);
              }
            });
  }
}
