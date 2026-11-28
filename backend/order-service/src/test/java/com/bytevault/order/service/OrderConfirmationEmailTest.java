package com.bytevault.order.service;

import com.bytevault.common.client.NotificationClient;
import com.bytevault.order.client.FulfillmentClient;
import com.bytevault.order.dto.OrderPaymentConfirmationRequest;
import com.bytevault.order.entity.*;
import com.bytevault.order.repository.OrderItemRepository;
import com.bytevault.order.repository.OrderRepository;
import com.bytevault.order.repository.OutboxEventRepository;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

/**
 * The order-confirmation email must go out exactly once per paid order:
 * from markOrderPaid when fulfillment succeeds immediately, otherwise from the outbox retry that completes it.
 */
@ExtendWith(MockitoExtension.class)
class OrderConfirmationEmailTest {

    @Mock private OrderRepository orderRepository;
    @Mock private OrderItemRepository orderItemRepository;
    @Mock private OutboxEventRepository outboxEventRepository;
    @Mock private FulfillmentClient fulfillmentClient;
    @Mock private NotificationClient notificationClient;

    private OrderService orderService;
    private Order order;
    private final BigDecimal total = new BigDecimal("199.00");

    @BeforeEach
    void setUp() {
        orderService = new OrderService(orderRepository, orderItemRepository, outboxEventRepository,
                new ObjectMapper(), null, null);
        orderService.setFulfillmentClient(fulfillmentClient);
        orderService.setNotificationClient(notificationClient);

        UUID orderId = UUID.randomUUID();
        order = Order.builder().id(orderId).orderNumber("ORD-EMAIL-1").userId(UUID.randomUUID())
                .status(OrderStatus.PENDING).orderType(OrderType.DIGITAL).totalAmount(total)
                .customerEmail("alice@example.com").customerName("Alice").items(new ArrayList<>()).build();
        order.getItems().add(OrderItem.builder().productId(UUID.randomUUID()).productType("DIGITAL")
                .isDigital(true).quantity(1).unitPrice(total).subtotal(total).build());

        when(orderRepository.findById(orderId)).thenReturn(Optional.of(order));
        when(orderRepository.save(any(Order.class))).thenAnswer(inv -> inv.getArgument(0));
        when(outboxEventRepository.findByAggregateIdAndEventType(orderId, "order.paid")).thenReturn(Optional.empty());
        when(outboxEventRepository.save(any(OutboxEvent.class))).thenAnswer(inv -> inv.getArgument(0));
    }

    private OrderPaymentConfirmationRequest paid() {
        return OrderPaymentConfirmationRequest.builder().paymentId("pay_1").amount(total).build();
    }

    @Test
    @DisplayName("Fulfillment succeeds immediately -> one confirmation email is sent now")
    void emailSentWhenFulfilledImmediately() {
        orderService.markOrderPaid(order.getId(), paid());

        verify(notificationClient, times(1)).sendOrderConfirmationEmail(argThat(r ->
                "alice@example.com".equals(r.getToEmail()) && "ORD-EMAIL-1".equals(r.getOrderNumber())));
    }

    @Test
    @DisplayName("Fulfillment fails -> no email now (the outbox retry sends it), order still PAID")
    void noEmailWhenLeftToOutboxRetry() {
        doThrow(new RuntimeException("fulfillment down"))
                .when(fulfillmentClient).fulfillOrderInternal(any(), any(), any(), any(), any());

        orderService.markOrderPaid(order.getId(), paid());

        verify(notificationClient, never()).sendOrderConfirmationEmail(any());
        assertThat(order.getStatus()).isEqualTo(OrderStatus.PAID);
    }

    @Test
    @DisplayName("Notification service failure never breaks payment confirmation")
    void notificationFailureIsSwallowed() {
        doThrow(new RuntimeException("notification timeout")).when(notificationClient).sendOrderConfirmationEmail(any());

        orderService.markOrderPaid(order.getId(), paid());

        assertThat(order.getStatus()).isEqualTo(OrderStatus.PAID);
    }
}
