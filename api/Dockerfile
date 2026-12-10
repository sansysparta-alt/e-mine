# Image de l'API e-mine. Contexte : racine du dépôt.
# Le JAR est construit AVANT (la génération jOOQ passe par Testcontainers, indisponible dans un
# docker build) : pnpm api:package, puis docker build -f api/Dockerfile .
FROM eclipse-temurin:25-jre
RUN groupadd --system emine && useradd --system --gid emine --home-dir /app emine
WORKDIR /app
COPY api/target/emine-api-*-SNAPSHOT.jar /app/emine-api.jar
USER emine
EXPOSE 8080
# Fuseau de Conakry pour les journaux ; l'API fixe elle-même UTC/Conakry côté base.
ENV JAVA_TOOL_OPTIONS="-XX:MaxRAMPercentage=70 -XX:+ExitOnOutOfMemoryError"
ENTRYPOINT ["java", "-jar", "/app/emine-api.jar"]
