package com.bytevault.order.client;

import com.bytevault.common.exception.ServiceUnavailableException;
import com.bytevault.order.dto.ProductSummaryResponse;
import feign.FeignException;
import feign.Request;
import feign.RetryableException;
import io.github.resilience4j.circuitbreaker.CircuitBreaker;
import io.github.resilience4j.circuitbreaker.CircuitBreakerConfig;
import io.github.resilience4j.circuitbreaker.CircuitBreakerRegistry;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.*;

/** Resilience4j circuit breaker around order-service -> product-service, with a real breaker (no Spring context). */
class ProductCatalogClientCircuitBreakerTest {

    private ProductClient productClient;
    private ProductCatalogClient catalog;
    private final UUID productId = UUID.randomUUID();

    @BeforeEach
    void setUp() {
        productClient = mock(ProductClient.class);
        CircuitBreakerConfig config = CircuitBreakerConfig.custom()
                .slidingWindowType(CircuitBreakerConfig.SlidingWindowType.COUNT_BASED)
                .slidingWindowSize(4).minimumNumberOfCalls(4).failureRateThreshold(50)
                .waitDurationInOpenState(Duration.ofMillis(200)).permittedNumberOfCallsInHalfOpenState(1)
                .build();
        catalog = new ProductCatalogClient(productClient, CircuitBreakerRegistry.of(config));
    }

    private static RetryableException connectionRefused() {
        Request req = Request.create(Request.HttpMethod.GET, "http://product-service/api/v1/products/x", Map.of(), null, StandardCharsets.UTF_8, null);
        return new RetryableException(-1, "Connection refused", Request.HttpMethod.GET, (Long) null, req);
    }

    private static FeignException.NotFound notFound() {
        Request req = Request.create(Request.HttpMethod.GET, "http://product-service/api/v1/products/x", Map.of(), null, StandardCharsets.UTF_8, null);
        return new FeignException.NotFound("Not Found", req, null, null);
    }

    @Test
    @DisplayName("Healthy service: product returned, circuit stays CLOSED")
    void healthy() {
        ProductSummaryResponse p = new ProductSummaryResponse();
        p.setName("Handbook");
        when(productClient.getProductById(productId)).thenReturn(p);

        assertThat(catalog.getProduct(productId)).extracting(ProductSummaryResponse::getName).isEqualTo("Handbook");
        assertThat(catalog.state()).isEqualTo(CircuitBreaker.State.CLOSED);
    }

    @Test
    @DisplayName("404 from product-service = unknown product (null), never opens the circuit")
    void notFoundIsNotAFailure() {
        when(productClient.getProductById(productId)).thenThrow(notFound());

        for (int i = 0; i < 10; i++) {
            assertThat(catalog.getProduct(productId)).isNull();
        }
        assertThat(catalog.state()).isEqualTo(CircuitBreaker.State.CLOSED);
    }

    @Test
    @DisplayName("Outage -> 503; after enough failures the circuit OPENS and fails fast without calling product-service")
    void opensAndFailsFast() {
        when(productClient.getProductById(productId)).thenThrow(connectionRefused());

        for (int i = 0; i < 4; i++) {
            assertThatThrownBy(() -> catalog.getProduct(productId))
                    .isInstanceOf(ServiceUnavailableException.class)
                    .hasMessageContaining("temporarily unavailable");
        }
        assertThat(catalog.state()).isEqualTo(CircuitBreaker.State.OPEN);

        clearInvocations(productClient);
        assertThatThrownBy(() -> catalog.getProduct(productId))
                .isInstanceOf(ServiceUnavailableException.class)
                .hasMessageContaining("circuit breaker open");
        verifyNoInteractions(productClient); // fail fast: the dead service is not called at all
    }

    @Test
    @DisplayName("After the wait time the circuit goes HALF_OPEN, a successful probe CLOSES it again")
    void recoversAutomatically() throws InterruptedException {
        when(productClient.getProductById(productId)).thenThrow(connectionRefused());
        for (int i = 0; i < 4; i++) {
            try { catalog.getProduct(productId); } catch (ServiceUnavailableException ignored) { }
        }
        assertThat(catalog.state()).isEqualTo(CircuitBreaker.State.OPEN);

        Thread.sleep(300); // > waitDurationInOpenState
        reset(productClient);
        when(productClient.getProductById(productId)).thenReturn(new ProductSummaryResponse());

        assertThat(catalog.getProduct(productId)).isNotNull();
        assertThat(catalog.state()).isEqualTo(CircuitBreaker.State.CLOSED);
    }
}
