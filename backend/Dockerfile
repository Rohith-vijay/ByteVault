# syntax=docker/dockerfile:1
# =============================================================================
# ByteVault Media - one multi-stage Dockerfile for every Spring Boot service.
#   docker build --build-arg SERVICE=order-service -t bytevault/order-service backend
# Stage 1 builds the whole Maven reactor once (BuildKit reuses this stage for all
# services because it does not depend on SERVICE). Stage 2 is a small JRE image
# that runs only the selected service as a non-root user.
# =============================================================================

FROM maven:3.9-eclipse-temurin-21 AS build
WORKDIR /src
COPY . .
RUN --mount=type=cache,target=/root/.m2 \
    mvn -B -q -ntp -Dmaven.test.skip=true package \
      -pl discovery-server,api-gateway,identity-service,product-service,cart-service,order-service,payment-service,fulfillment-service,notification-service \
      -am

FROM eclipse-temurin:21-jre-alpine
ARG SERVICE
RUN addgroup -S bytevault && adduser -S bytevault -G bytevault \
 && mkdir -p /data/assets && chown -R bytevault:bytevault /data
WORKDIR /app
COPY --from=build /src/${SERVICE}/target/${SERVICE}-*.jar /app/app.jar
USER bytevault
# Container-aware heap sizing; compose sets a memory limit per service.
ENV JAVA_TOOL_OPTIONS="-XX:MaxRAMPercentage=70 -XX:+UseSerialGC -XX:TieredStopAtLevel=1 -Xss512k"
ENTRYPOINT ["java", "-jar", "/app/app.jar"]
