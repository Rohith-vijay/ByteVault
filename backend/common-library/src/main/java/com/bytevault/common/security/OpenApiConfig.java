package com.bytevault.common.security;

import io.swagger.v3.oas.models.Components;
import io.swagger.v3.oas.models.OpenAPI;
import io.swagger.v3.oas.models.info.Info;
import io.swagger.v3.oas.models.info.License;
import io.swagger.v3.oas.models.security.SecurityRequirement;
import io.swagger.v3.oas.models.security.SecurityScheme;
import io.swagger.v3.oas.models.servers.Server;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import java.util.List;

@Configuration
public class OpenApiConfig {

    @Bean
    public OpenAPI customOpenAPI() {
        return new OpenAPI()
                .servers(List.of(
                        // Relative first: "Try it out" calls whatever host served Swagger UI (localhost:8080 locally,
                        // the public URL in the cloud deployment), so it works in both without configuration.
                        new Server().url("/").description("Current host (API Gateway)"),
                        new Server().url("http://localhost:8080").description("Local API Gateway (Port 8080)")
                ))
                .info(new Info()
                        .title("ByteVault Media API Documentation")
                        .version("1.0.0")
                        .description("Interactive OpenAPI Documentation with JWT Bearer Authentication support.")
                        .license(new License().name("Apache 2.0")))
                .addSecurityItem(new SecurityRequirement().addList("BearerAuth"))
                .components(new Components()
                        .addSecuritySchemes("BearerAuth",
                                new SecurityScheme()
                                        .name("BearerAuth")
                                        .type(SecurityScheme.Type.HTTP)
                                        .scheme("bearer")
                                        .bearerFormat("JWT")
                                        .description("Enter your JWT token obtained from /api/v1/auth/login")));
    }
}
