package com.bytevault.order.repository;

import com.bytevault.order.entity.Order;
import com.bytevault.order.entity.OrderItem;
import com.bytevault.order.entity.OrderStatus;
import com.bytevault.order.entity.OrderType;
import com.bytevault.order.entity.OutboxEvent;
import com.bytevault.order.entity.OutboxStatus;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.SpringBootConfiguration;
import org.springframework.boot.autoconfigure.domain.EntityScan;
import org.springframework.boot.test.autoconfigure.orm.jpa.DataJpaTest;
import org.springframework.boot.test.autoconfigure.orm.jpa.TestEntityManager;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.jpa.repository.config.EnableJpaRepositories;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * Spring Data JPA slice tests (H2) for the order aggregate and the transactional outbox:
 * one-to-many cascade, orphan removal, derived queries, the expiry query, unique order number,
 * and the outbox claim/ready queries that make event publishing exactly-once.
 */
@DataJpaTest(properties = "spring.jpa.database-platform=org.hibernate.dialect.H2Dialect")
class OrderRepositoryJpaTest {

    @SpringBootConfiguration
    @EntityScan(basePackageClasses = Order.class)
    @EnableJpaRepositories(basePackageClasses = OrderRepository.class)
    static class JpaSliceConfig { }

    @Autowired private OrderRepository orderRepository;
    @Autowired private OutboxEventRepository outboxRepository;
    @Autowired private TestEntityManager em;

    private Order newOrder(UUID userId, OrderStatus status, String number, LocalDateTime createdAt) {
        Order order = Order.builder().orderNumber(number).userId(userId).status(status).orderType(OrderType.DIGITAL)
                .totalAmount(new BigDecimal("248.00")).customerEmail("alice@example.com").build();
        order.setCreatedAt(createdAt);
        order.getItems().add(item(order, "149.00"));
        order.getItems().add(item(order, "99.00"));
        return order;
    }

    private OrderItem item(Order order, String price) {
        return OrderItem.builder().order(order).productId(UUID.randomUUID()).vendorId(UUID.randomUUID())
                .productName("Handbook " + price).productType("DIGITAL").unitPrice(new BigDecimal(price))
                .quantity(1).subtotal(new BigDecimal(price)).isDigital(true).build();
    }

    @Test
    @DisplayName("Saving an order cascades to its items (one-to-many) and reloads them")
    void cascadePersistsItems() {
        Order saved = orderRepository.saveAndFlush(newOrder(UUID.randomUUID(), OrderStatus.PENDING, "ORD-T-1", null));
        em.clear();

        Order reloaded = orderRepository.findById(saved.getId()).orElseThrow();
        assertThat(reloaded.getItems())
                .hasSize(2)
                .extracting(OrderItem::getUnitPrice)
                .usingElementComparator(BigDecimal::compareTo)
                .containsExactlyInAnyOrder(new BigDecimal("149.00"), new BigDecimal("99.00"));
        assertThat(reloaded.getItems()).allSatisfy(i -> assertThat(i.getOrder().getId()).isEqualTo(saved.getId()));
        assertThat(reloaded.getCreatedAt()).isNotNull();
    }

    @Test
    @DisplayName("Removing an item from the collection deletes it (orphanRemoval)")
    void orphanRemovalDeletesItem() {
        Order saved = orderRepository.saveAndFlush(newOrder(UUID.randomUUID(), OrderStatus.PENDING, "ORD-T-2", null));
        saved.getItems().remove(0);
        orderRepository.saveAndFlush(saved);
        em.clear();

        assertThat(orderRepository.findById(saved.getId()).orElseThrow().getItems()).hasSize(1);
    }

    @Test
    @DisplayName("Order number is unique (duplicate -> DataIntegrityViolationException -> HTTP 409)")
    void orderNumberIsUnique() {
        orderRepository.saveAndFlush(newOrder(UUID.randomUUID(), OrderStatus.PENDING, "ORD-DUP", null));

        assertThatThrownBy(() -> orderRepository.saveAndFlush(newOrder(UUID.randomUUID(), OrderStatus.PENDING, "ORD-DUP", null)))
                .isInstanceOf(DataIntegrityViolationException.class);
    }

    @Test
    @DisplayName("'My orders' returns only my orders, newest first")
    void myOrdersNewestFirst() {
        UUID me = UUID.randomUUID();
        orderRepository.save(newOrder(me, OrderStatus.PAID, "ORD-OLD", LocalDateTime.now().minusDays(2)));
        orderRepository.save(newOrder(me, OrderStatus.PENDING, "ORD-NEW", LocalDateTime.now().minusMinutes(1)));
        orderRepository.save(newOrder(UUID.randomUUID(), OrderStatus.PAID, "ORD-OTHER", LocalDateTime.now()));
        orderRepository.flush();

        assertThat(orderRepository.findByUserIdOrderByCreatedAtDesc(me))
                .extracting(Order::getOrderNumber)
                .containsExactly("ORD-NEW", "ORD-OLD");
        assertThat(orderRepository.findByOrderNumber("ORD-OTHER")).isPresent();
        assertThat(orderRepository.findByOrderNumber("ORD-NOPE")).isEmpty();
    }

    @Test
    @DisplayName("Expiry query finds only PENDING orders older than the cutoff")
    void expiryQuery() {
        LocalDateTime now = LocalDateTime.now();
        orderRepository.save(newOrder(UUID.randomUUID(), OrderStatus.PENDING, "ORD-STALE", now.minusHours(2)));
        orderRepository.save(newOrder(UUID.randomUUID(), OrderStatus.PENDING, "ORD-FRESH", now.minusMinutes(5)));
        orderRepository.save(newOrder(UUID.randomUUID(), OrderStatus.PAID, "ORD-PAID-OLD", now.minusHours(3)));
        orderRepository.flush();

        assertThat(orderRepository.findByStatusAndCreatedAtBefore(OrderStatus.PENDING, now.minusMinutes(30)))
                .extracting(Order::getOrderNumber)
                .containsExactly("ORD-STALE");
    }

    private OutboxEvent event(UUID aggregateId, OutboxStatus status, LocalDateTime nextRetryAt, LocalDateTime createdAt) {
        return OutboxEvent.builder().aggregateType("ORDER").aggregateId(aggregateId).eventType("order.paid")
                .payload("{\"orderId\":\"" + aggregateId + "\"}").status(status).nextRetryAt(nextRetryAt).createdAt(createdAt).build();
    }

    @Test
    @DisplayName("Outbox: only PENDING events whose retry time has come are ready, oldest first, page-limited")
    void outboxReadyToPublish() {
        LocalDateTime now = LocalDateTime.now();
        OutboxEvent ready1 = outboxRepository.save(event(UUID.randomUUID(), OutboxStatus.PENDING, null, now.minusMinutes(3)));
        OutboxEvent ready2 = outboxRepository.save(event(UUID.randomUUID(), OutboxStatus.PENDING, now.minusSeconds(1), now.minusMinutes(2)));
        outboxRepository.save(event(UUID.randomUUID(), OutboxStatus.PENDING, now.plusMinutes(5), now.minusMinutes(4))); // backing off
        outboxRepository.save(event(UUID.randomUUID(), OutboxStatus.PUBLISHED, null, now.minusMinutes(10)));          // done
        outboxRepository.flush();

        assertThat(outboxRepository.findReadyToPublish(OutboxStatus.PENDING, now, PageRequest.of(0, 10)))
                .extracting(OutboxEvent::getId)
                .containsExactly(ready1.getId(), ready2.getId());
        assertThat(outboxRepository.findReadyToPublish(OutboxStatus.PENDING, now, PageRequest.of(0, 1))).hasSize(1);
    }

    @Test
    @DisplayName("Outbox claim is atomic: first claim wins, second claim of the same event affects 0 rows")
    void outboxClaimIsExactlyOnce() {
        OutboxEvent e = outboxRepository.saveAndFlush(event(UUID.randomUUID(), OutboxStatus.PENDING, null, null));

        int first = outboxRepository.claimEventForProcessing(e.getId(), OutboxStatus.PENDING, OutboxStatus.PROCESSING);
        int second = outboxRepository.claimEventForProcessing(e.getId(), OutboxStatus.PENDING, OutboxStatus.PROCESSING);
        em.clear();

        assertThat(first).isEqualTo(1);
        assertThat(second).isZero();
        assertThat(outboxRepository.findById(e.getId())).get().extracting(OutboxEvent::getStatus).isEqualTo(OutboxStatus.PROCESSING);
    }

    @Test
    @DisplayName("Outbox defaults: status PENDING and createdAt set on persist; lookup by aggregate + type")
    void outboxDefaultsAndLookup() {
        UUID orderId = UUID.randomUUID();
        OutboxEvent e = OutboxEvent.builder().aggregateType("ORDER").aggregateId(orderId).eventType("order.paid").payload("{}").build();
        outboxRepository.saveAndFlush(e);

        assertThat(outboxRepository.findByAggregateIdAndEventType(orderId, "order.paid"))
                .hasValueSatisfying(found -> {
                    assertThat(found.getStatus()).isEqualTo(OutboxStatus.PENDING);
                    assertThat(found.getCreatedAt()).isNotNull();
                    assertThat(found.getRetryCount()).isZero();
                });
        assertThat(outboxRepository.findByAggregateIdAndEventType(orderId, "order.refunded")).isEmpty();
    }
}
