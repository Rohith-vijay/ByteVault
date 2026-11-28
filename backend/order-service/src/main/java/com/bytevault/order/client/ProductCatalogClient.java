package com.bytevault.order.client;

import com.bytevault.common.exception.ServiceUnavailableException;
import com.bytevault.order.dto.ProductSummaryResponse;
import feign.FeignException;
import io.github.resilience4j.circuitbreaker.CallNotPermittedException;
import io.github.resilience4j.circuitbreaker.CircuitBreaker;
import io.github.resilience4j.circuitbreaker.CircuitBreakerRegistry;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

import java.util.UUID;

/**
 * Resilient access to product-service for order placement.
 *
 * <p>Wraps the Feign {@link ProductClient} in a Resilience4j circuit breaker named {@value #BREAKER}
 * (configured in application.properties). Behaviour:
 * <ul>
 *   <li>Product exists → returned normally.</li>
 *   <li>Product does not exist (HTTP 404) → {@code null}; a business outcome, NOT counted as a failure.</li>
 *   <li>product-service down / erroring → {@link ServiceUnavailableException} (HTTP 503) and the failure is recorded.</li>
 *   <li>After too many failures the circuit OPENS: calls fail fast with 503 without touching the network,
 *       then after the wait duration it goes HALF_OPEN, probes, and closes again once product-service is healthy.</li>
 * </ul>
 */
@Slf4j
@Component
public class ProductCatalogClient {

    public static final String BREAKER = "productService";

    private final ProductClient productClient;
    private final CircuitBreaker circuitBreaker;

    public ProductCatalogClient(ProductClient productClient, CircuitBreakerRegistry registry) {
        this.productClient = productClient;
        this.circuitBreaker = registry.circuitBreaker(BREAKER);
        this.circuitBreaker.getEventPublisher().onStateTransition(e ->
                log.warn("[ProductCatalogClient] Circuit breaker '{}' {}", BREAKER, e.getStateTransition()));
    }

    public ProductSummaryResponse getProduct(UUID productId) {
        try {
            return circuitBreaker.executeSupplier(() -> {
                try {
                    return productClient.getProductById(productId);
                } catch (FeignException.NotFound | FeignException.BadRequest notFound) {
                    return null; // unknown / malformed product id: a valid answer from a HEALTHY service, not a failure
                }
            });
        } catch (CallNotPermittedException open) {
            log.warn("[ProductCatalogClient] Circuit OPEN - failing fast for productId={}", productId);
            throw new ServiceUnavailableException(
                    "Product service is temporarily unavailable (circuit breaker open). Please retry in a few seconds.", open);
        } catch (RuntimeException e) {
            log.error("[ProductCatalogClient] product-service call failed for productId={}: {}", productId, e.getMessage());
            throw new ServiceUnavailableException("Product service is temporarily unavailable. Please retry shortly.", e);
        }
    }

    public CircuitBreaker.State state() {
        return circuitBreaker.getState();
    }
}
