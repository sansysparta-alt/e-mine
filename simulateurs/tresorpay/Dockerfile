# Image du simulateur TrésorPay (D5). Contexte : racine du dépôt ; JAR construit avant
# (./mvnw -pl simulateurs/tresorpay package -DskipTests).
FROM eclipse-temurin:25-jre
RUN groupadd --system emine && useradd --system --gid emine --home-dir /app emine
WORKDIR /app
COPY simulateurs/tresorpay/target/*-SNAPSHOT.jar /app/tresorpay.jar
USER emine
EXPOSE 8090
ENV JAVA_TOOL_OPTIONS="-XX:MaxRAMPercentage=70 -XX:+ExitOnOutOfMemoryError"
ENTRYPOINT ["java", "-jar", "/app/tresorpay.jar"]
