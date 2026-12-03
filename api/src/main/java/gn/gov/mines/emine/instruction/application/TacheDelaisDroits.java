package gn.gov.mines.emine.instruction.application;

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
 * Délai de paiement des droits (US-02.16, L7-Q10), tâche récurrente de db-scheduler comme la
 * relance des compléments : rappel à l'usager le jour prévu (jours ouvrables avant l'échéance),
 * puis, l'échéance passée, le dossier entre dans la file du guichet unique, qui est prévenu
 * (US-07.8). La fonction de la base est idempotente (un rappel par période d'attente des droits).
 */
@Configuration(proxyBeanMethods = false)
@ConditionalOnProperty(
    name = "emine.droits.delais.active",
    havingValue = "true",
    matchIfMissing = true)
class TacheDelaisDroits {

  private static final Logger LOG = LoggerFactory.getLogger(TacheDelaisDroits.class);

  @Bean
  RecurringTask<Void> tacheRecurrenteDelaisDroits(
      ServiceDelaiDroits service,
      @Value("${emine.droits.delais.intervalle:PT1H}") Duration intervalle) {
    return Tasks.recurring("delais-droits", FixedDelay.of(intervalle))
        .execute(
            (instance, contexte) -> {
              int n = service.traiterLesDelais();
              if (n > 0) {
                LOG.info("Droits : {} demandeur(s) rappelé(s) avant l'échéance", n);
              }
            });
  }
}
