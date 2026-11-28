package com.bytevault.order.service;

import com.bytevault.common.exception.BadRequestException;
import com.bytevault.common.exception.ResourceNotFoundException;
import com.bytevault.order.client.FulfillmentRevokeClient;
import com.bytevault.order.client.InventoryClient;
import com.bytevault.order.client.ProductClient;
import com.bytevault.order.dto.OrderResponse;
import com.bytevault.order.entity.Order;
import com.bytevault.order.entity.OrderStatus;
import com.bytevault.order.entity.OrderType;
import com.bytevault.order.repository.OrderItemRepository;
import com.bytevault.order.repository.OrderRepository;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.access.AccessDeniedException;

import java.math.BigDecimal;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

/** Order cancellation state rules. Paid orders must go through the refund flow. AssertJ + parameterized tests. */
@ExtendWith(MockitoExtension.class)
class OrderCancellationRulesTest {

    @Mock private OrderRepository orderRepository;
    @Mock private OrderItemRepository orderItemRepository;
    @Mock private ProductClient productClient;
    @Mock private InventoryClient inventoryClient;
    @Mock private FulfillmentRevokeClient fulfillmentRevokeClient;
    @InjectMocks private OrderService orderService;

    private final UUID owner = UUID.randomUUID();

    private Order order(OrderStatus status) {
        Order o = Order.builder().id(UUID.randomUUID()).orderNumber("ORD-" + status).userId(owner).status(status)
                .orderType(OrderType.DIGITAL).totalAmount(new BigDecimal("149.00")).build();
        when(orderRepository.findById(o.getId())).thenReturn(Optional.of(o));
        return o;
    }

    @ParameterizedTest(name = "{0} order can be cancelled by its owner")
    @EnumSource(value = OrderStatus.class, names = {"PENDING", "PAYMENT_PENDING"})
    void unpaidOrdersCanBeCancelled(OrderStatus status) {
        Order o = order(status);
        when(orderRepository.save(any(Order.class))).thenAnswer(i -> i.getArgument(0));

        OrderResponse res = orderService.cancelOrder(o.getId(), owner, false, "changed my mind");

        assertThat(res.getStatus()).isEqualTo("CANCELLED");
        assertThat(o.getStatus()).isEqualTo(OrderStatus.CANCELLED);
    }

    @ParameterizedTest(name = "{0} order cannot be cancelled directly (refund required)")
    @EnumSource(value = OrderStatus.class, names = {"PAID", "PROCESSING", "READY_FOR_FULFILLMENT"})
    void paidOrdersRequireRefund(OrderStatus status) {
        Order o = order(status);

        assertThatThrownBy(() -> orderService.cancelOrder(o.getId(), owner, false, "too late"))
                .isInstanceOf(BadRequestException.class)
                .hasMessageContaining("request a refund");
        assertThat(o.getStatus()).isEqualTo(status);
        verify(orderRepository, never()).save(any());
    }

    @Test
    @DisplayName("Even an admin cannot bypass the refund flow for a PAID order")
    void adminCannotCancelPaidOrder() {
        Order o = order(OrderStatus.PAID);

        assertThatThrownBy(() -> orderService.cancelOrder(o.getId(), UUID.randomUUID(), true, "admin"))
                .isInstanceOf(BadRequestException.class);
    }

    @ParameterizedTest(name = "terminal state {0} cannot be cancelled")
    @EnumSource(value = OrderStatus.class, names = {"FULFILLED", "COMPLETED", "REFUNDED", "FAILED", "SHIPPED", "DELIVERED"})
    void terminalStatesRejected(OrderStatus status) {
        Order o = order(status);
        assertThatThrownBy(() -> orderService.cancelOrder(o.getId(), owner, false, "x"))
                .isInstanceOf(BadRequestException.class);
    }

    @Test
    @DisplayName("Cancelling an already-cancelled order is idempotent (no second save)")
    void cancelIsIdempotent() {
        Order o = order(OrderStatus.CANCELLED);

        assertThat(orderService.cancelOrder(o.getId(), owner, false, "again").getStatus()).isEqualTo("CANCELLED");
        verify(orderRepository, never()).save(any());
    }

    @Test
    @DisplayName("Another customer cannot cancel my order (IDOR) and unknown order -> 404")
    void ownershipAndNotFound() {
        Order o = order(OrderStatus.PENDING);
        assertThatThrownBy(() -> orderService.cancelOrder(o.getId(), UUID.randomUUID(), false, "x"))
                .isInstanceOf(AccessDeniedException.class);

        UUID missing = UUID.randomUUID();
        when(orderRepository.findById(missing)).thenReturn(Optional.empty());
        assertThatThrownBy(() -> orderService.cancelOrder(missing, owner, false, "x"))
                .isInstanceOf(ResourceNotFoundException.class);
    }
}
