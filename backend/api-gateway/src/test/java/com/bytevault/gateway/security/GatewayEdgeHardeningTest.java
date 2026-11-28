package com.bytevault.gateway.security;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.mock.http.server.reactive.MockServerHttpRequest;
import org.springframework.mock.web.server.MockServerWebExchange;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.web.server.WebFilterChain;
import reactor.core.publisher.Mono;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

/**
 * Regression tests for gateway edge hardening:
 *  - CORS preflight must not reflect arbitrary origins with credentials enabled.
 *  - The service-to-service download-url endpoint must not be reachable through the gateway.
 */
class GatewayEdgeHardeningTest {

    private JwtGatewayFilter filter;
    private WebFilterChain chain;

    @BeforeEach
    void setUp() {
        filter = new JwtGatewayFilter();
        ReflectionTestUtils.setField(filter, "jwtSecret", "test_super_secure_jwt_secret_key_minimum_32_chars_long!");
        ReflectionTestUtils.setField(filter, "gatewaySecret", "test_gateway_secret");
        ReflectionTestUtils.setField(filter, "maxRequestsPerMinute", 100);
        chain = mock(WebFilterChain.class);
        when(chain.filter(any())).thenReturn(Mono.empty());
    }

    @Test
    @DisplayName("Preflight from an allowed local origin is answered with that origin")
    void preflightFromLocalOriginIsAllowed() {
        MockServerWebExchange exchange = MockServerWebExchange.from(
                MockServerHttpRequest.options("/api/v1/cart").header("Origin", "http://localhost:5173").build());

        filter.filter(exchange, chain).block();

        assertThat(exchange.getResponse().getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(exchange.getResponse().getHeaders().getFirst("Access-Control-Allow-Origin")).isEqualTo("http://localhost:5173");
        verify(chain, never()).filter(any());
    }

    @Test
    @DisplayName("Preflight from a foreign origin is rejected and its origin is not reflected")
    void preflightFromForeignOriginIsRejected() {
        MockServerWebExchange exchange = MockServerWebExchange.from(
                MockServerHttpRequest.options("/api/v1/cart").header("Origin", "https://evil.example.com").build());

        filter.filter(exchange, chain).block();

        assertThat(exchange.getResponse().getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
        assertThat(exchange.getResponse().getHeaders().getFirst("Access-Control-Allow-Origin")).isNull();
    }

    @Test
    @DisplayName("Origin matcher accepts only localhost / 127.0.0.1 on any port")
    void originMatcher() {
        assertThat(JwtGatewayFilter.isAllowedOrigin("http://localhost:5173")).isTrue();
        assertThat(JwtGatewayFilter.isAllowedOrigin("https://127.0.0.1:3000")).isTrue();
        assertThat(JwtGatewayFilter.isAllowedOrigin("http://localhost")).isTrue();
        assertThat(JwtGatewayFilter.isAllowedOrigin("http://localhost.evil.com")).isFalse();
        assertThat(JwtGatewayFilter.isAllowedOrigin("https://evil.example.com")).isFalse();
        assertThat(JwtGatewayFilter.isAllowedOrigin("null")).isFalse();
    }

    @Test
    @DisplayName("download-url is blocked at the edge even for authenticated callers")
    void downloadUrlIsBlockedAtGateway() {
        MockServerWebExchange exchange = MockServerWebExchange.from(
                MockServerHttpRequest.get("/api/v1/products/11111111-1111-1111-1111-111111111111/download-url")
                        .header("Authorization", "Bearer anything").build());

        filter.filter(exchange, chain).block();

        assertThat(exchange.getResponse().getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
        verify(chain, never()).filter(any());
    }
}
