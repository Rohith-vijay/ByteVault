package com.bytevault.payment.repository;

import com.bytevault.payment.entity.PaymentTransaction;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.SpringBootConfiguration;
import org.springframework.boot.autoconfigure.domain.EntityScan;
import org.springframework.boot.test.autoconfigure.orm.jpa.DataJpaTest;
import org.springframework.dao.IncorrectResultSizeDataAccessException;
import org.springframework.data.jpa.repository.config.EnableJpaRepositories;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * Spring Data JPA slice test (in-memory H2) for payment transactions.
 * Regression test: an order can have several payment attempts; refunds must pick the captured one.
 */
@DataJpaTest(properties = "spring.jpa.database-platform=org.hibernate.dialect.H2Dialect")
class PaymentTransactionRepositoryJpaTest {

    /** Minimal JPA-only context: avoids the application's Feign/Eureka configuration in a repository slice. */
    @SpringBootConfiguration
    @EntityScan(basePackageClasses = PaymentTransaction.class)
    @EnableJpaRepositories(basePackageClasses = PaymentTransactionRepository.class)
    static class JpaSliceConfig { }

    private static final List<String> CAPTURED = List.of("SUCCESS", "PARTIALLY_REFUNDED", "REFUNDED");

    @Autowired
    private PaymentTransactionRepository repository;

    private PaymentTransaction tx(UUID orderId, String status, BigDecimal amount, LocalDateTime createdAt, String rzpOrderId) {
        PaymentTransaction t = PaymentTransaction.builder()
                .orderId(orderId).userId(UUID.randomUUID()).amount(amount).currency("INR").provider("RAZORPAY")
                .razorpayOrderId(rzpOrderId).status(status).build();
        t.setCreatedAt(createdAt);
        return repository.saveAndFlush(t);
    }

    @Test
    @DisplayName("Retried payment: two rows for one order -> legacy findByOrderId fails, captured lookup returns the SUCCESS row")
    void capturedLookupToleratesRetriedPayments() {
        UUID orderId = UUID.randomUUID();
        LocalDateTime t0 = LocalDateTime.now().minusMinutes(10);
        tx(orderId, "FAILED", new BigDecimal("1.00"), t0, "order_mock_attempt1");
        PaymentTransaction captured = tx(orderId, "SUCCESS", new BigDecimal("149.00"), t0.plusMinutes(2), "order_mock_attempt2");
        tx(orderId, "PENDING", new BigDecimal("149.00"), t0.plusMinutes(5), "order_mock_abandoned");

        // This is exactly what crashed refunds with HTTP 500 before the fix
        assertThatThrownBy(() -> repository.findByOrderId(orderId))
                .isInstanceOf(IncorrectResultSizeDataAccessException.class);

        assertThat(repository.findFirstByOrderIdAndStatusInOrderByCreatedAtDesc(orderId, CAPTURED))
                .isPresent()
                .get()
                .satisfies(t -> {
                    assertThat(t.getId()).isEqualTo(captured.getId());
                    assertThat(t.getStatus()).isEqualTo("SUCCESS");
                    assertThat(t.getAmount()).isEqualByComparingTo("149.00");
                });
    }

    @Test
    @DisplayName("Order that was never paid has no captured payment")
    void unpaidOrderHasNoCapturedPayment() {
        UUID orderId = UUID.randomUUID();
        tx(orderId, "PENDING", new BigDecimal("99.50"), LocalDateTime.now(), "order_mock_pending");
        tx(orderId, "FAILED", new BigDecimal("99.50"), LocalDateTime.now(), "order_mock_failed");

        assertThat(repository.findFirstByOrderIdAndStatusInOrderByCreatedAtDesc(orderId, CAPTURED)).isEmpty();
        assertThat(repository.findFirstByOrderIdAndStatusInOrderByCreatedAtDesc(UUID.randomUUID(), CAPTURED)).isEmpty();
    }

    @Test
    @DisplayName("Already-refunded transaction is still found, so a second refund can be rejected")
    void refundedTransactionIsStillCaptured() {
        UUID orderId = UUID.randomUUID();
        tx(orderId, "REFUNDED", new BigDecimal("50.00"), LocalDateTime.now(), "order_mock_refunded");

        assertThat(repository.findFirstByOrderIdAndStatusInOrderByCreatedAtDesc(orderId, CAPTURED))
                .map(PaymentTransaction::getStatus)
                .contains("REFUNDED");
    }

    @Test
    @DisplayName("Lookup by Razorpay order id and user history are ordered newest first")
    void razorpayLookupAndUserHistory() {
        UUID user = UUID.randomUUID();
        PaymentTransaction older = PaymentTransaction.builder().orderId(UUID.randomUUID()).userId(user)
                .amount(BigDecimal.TEN).currency("INR").provider("RAZORPAY").razorpayOrderId("order_mock_old").status("SUCCESS").build();
        older.setCreatedAt(LocalDateTime.now().minusDays(1));
        PaymentTransaction newer = PaymentTransaction.builder().orderId(UUID.randomUUID()).userId(user)
                .amount(BigDecimal.ONE).currency("INR").provider("RAZORPAY").razorpayOrderId("order_mock_new").status("PENDING").build();
        newer.setCreatedAt(LocalDateTime.now());
        repository.saveAll(List.of(older, newer));

        assertThat(repository.findByRazorpayOrderId("order_mock_new")).isPresent();
        assertThat(repository.findByRazorpayOrderId("order_mock_missing")).isEmpty();
        assertThat(repository.findByUserIdOrderByCreatedAtDesc(user))
                .extracting(PaymentTransaction::getRazorpayOrderId)
                .containsExactly("order_mock_new", "order_mock_old");
    }

    @Test
    @DisplayName("Defaults: new transaction starts with order sync PENDING and 0 attempts, audit fields populated")
    void defaultsAndAuditing() {
        PaymentTransaction saved = tx(UUID.randomUUID(), "PENDING", new BigDecimal("10.00"), null, "order_mock_defaults");

        assertThat(saved.getId()).isNotNull();
        assertThat(saved.getOrderSyncStatus()).isEqualTo("PENDING");
        assertThat(saved.getSyncAttempts()).isZero();
        assertThat(saved.getCreatedAt()).isNotNull().isBeforeOrEqualTo(LocalDateTime.now());
        assertThat(saved.getVersion()).isNotNull();
    }
}
