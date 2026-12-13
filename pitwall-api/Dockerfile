# Lap 10 · Parc Fermé. A production image for PitWall API, with a Leyden AOT cache trained at build time.
#
#   docker build -t pitwall-api .
#   docker run --rm -p 8080:8080 --cpus=1 --memory=512m pitwall-api

# --- Build: compile, package, and extract the jar (the AOT cache needs a plain classpath, not a fat jar) ---
FROM eclipse-temurin:25-jdk AS build
WORKDIR /src
COPY .mvn .mvn
COPY mvnw pom.xml ./
RUN ./mvnw -q dependency:go-offline
COPY src src
RUN ./mvnw -q -DskipTests package \
 && java -Djarmode=tools -jar target/pitwall-api.jar extract --destination /app

# --- Run: a JRE and the extracted app. Train the AOT cache HERE, in the image that will use it ---
FROM eclipse-temurin:25-jre
WORKDIR /app
COPY --from=build /app /app
# Training run: start the app, record what it loads and links, write the cache, exit
RUN java -XX:AOTCacheOutput=app.aot -Dspring.context.exit=onRefresh -jar pitwall-api.jar
ENV JAVA_TOOL_OPTIONS="-XX:MaxRAMPercentage=75 -XX:+ExitOnOutOfMemoryError"
EXPOSE 8080
ENTRYPOINT ["java", "-XX:AOTCache=app.aot", "-jar", "pitwall-api.jar"]
