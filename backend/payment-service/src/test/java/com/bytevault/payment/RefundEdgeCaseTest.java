package com.bytevault.payment;

import com.bytevault.common.exception.BadRequestException;
import com.bytevault.common.exception.ResourceNotFoundException;
import com.bytevault.payment.client.OrderClient;
import com.bytevault.payment.dto.RefundRequest;
import com.bytevault.payment.dto.RefundResponse;
import com.bytevault.payment.entity.PaymentTransaction;
import com.bytevault.payment.entity.Refund;
import com.bytevault.payment.repository.PaymentTransactionRepository;
import com.bytevault.payment.repository.RefundRepository;
import com.bytevault.payment.service.RefundService;
import com.bytevault.payment.service.VendorLedgerService;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.math.BigDecimal;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

/** Refund boundary cases found by the live edge-case suite (tools/edge-case-tests.js). AssertJ style. */
@ExtendWith(MockitoExtension.class)
class RefundEdgeCaseTest {

    @Mock private RefundRepository refundRepository;
    @Mock private PaymentTransactionRepository transactionRepository;
    @Mock private OrderClient orderClient;
    @Mock private VendorLedgerService vendorLedgerService;
    @InjectMocks private RefundService refundService;

    private RefundRequest request(UUID orderId, String amount) {
        return RefundRequest.builder().orderId(orderId).amount(new BigDecimal(amount)).reason("test").build();
    }

    private PaymentTransaction captured(UUID orderId, String amount, String status) {
        return PaymentTransaction.builder().id(UUID.randomUUID()).orderId(orderId)
                .amount(new BigDecimal(amount)).status(status).build();
    }

    @Test
    @DisplayName("Refund for an order with no captured payment -> 404, nothing persisted, order untouched")
    void refundWithoutCapturedPaymentIsRejected() {
        UUID orderId = UUID.randomUUID();
        when(transactionRepository.findFirstByOrderIdAndStatusInOrderByCreatedAtDesc(eq(orderId), any()))
                .thenReturn(Optional.empty());

        assertThatThrownBy(() -> refundService.processRefund(request(orderId, "10.00")))
                .isInstanceOf(ResourceNotFoundException.class)
                .hasMessageContaining("No captured payment");

        verify(refundRepository, never()).save(any());
        verifyNoInteractions(orderClient, vendorLedgerService);
    }

    @Test
    @DisplayName("Lookup asks only for captured statuses (SUCCESS / PARTIALLY_REFUNDED / REFUNDED)")
    void lookupUsesCapturedStatusesOnly() {
        UUID orderId = UUID.randomUUID();
        when(transactionRepository.findFirstByOrderIdAndStatusInOrderByCreatedAtDesc(eq(orderId), any()))
                .thenReturn(Optional.of(captured(orderId, "100.00", "SUCCESS")));
        when(refundRepository.findByOrderId(orderId)).thenReturn(List.of());
        when(refundRepository.save(any(Refund.class))).thenAnswer(i -> i.getArgument(0));

        refundService.processRefund(request(orderId, "100.00"));

        verify(transactionRepository).findFirstByOrderIdAndStatusInOrderByCreatedAtDesc(eq(orderId),
                argThat(statuses -> statuses.containsAll(List.of("SUCCESS", "PARTIALLY_REFUNDED", "REFUNDED"))
                        && !statuses.contains("PENDING") && !statuses.contains("FAILED")));
    }

    @Test
    @DisplayName("Second refund on a fully refunded transaction -> 400")
    void doubleRefundIsRejected() {
        UUID orderId = UUID.randomUUID();
        when(transactionRepository.findFirstByOrderIdAndStatusInOrderByCreatedAtDesc(eq(orderId), any()))
                .thenReturn(Optional.of(captured(orderId, "100.00", "REFUNDED")));

        assertThatThrownBy(() -> refundService.processRefund(request(orderId, "100.00")))
                .isInstanceOf(BadRequestException.class)
                .hasMessageContaining("already been fully refunded");
        verify(refundRepository, never()).save(any());
    }

    @Test
    @DisplayName("Partial refunds accumulate; exceeding the captured amount -> 400")
    void cumulativeRefundCannotExceedCapturedAmount() {
        UUID orderId = UUID.randomUUID();
        when(transactionRepository.findFirstByOrderIdAndStatusInOrderByCreatedAtDesc(eq(orderId), any()))
                .thenReturn(Optional.of(captured(orderId, "100.00", "PARTIALLY_REFUNDED")));
        Refund earlier = Refund.builder().orderId(orderId).amount(new BigDecimal("70.00")).status("SUCCESS").build();
        when(refundRepository.findByOrderId(orderId)).thenReturn(List.of(earlier));

        assertThatThrownBy(() -> refundService.processRefund(request(orderId, "40.00")))
                .isInstanceOf(BadRequestException.class)
                .hasMessageContaining("cannot exceed");
    }

    @Test
    @DisplayName("Partial refund keeps the order active (no refund-cancel), full refund cancels it")
    void partialVersusFullRefund() {
        UUID orderId = UUID.randomUUID();
        PaymentTransaction tx = captured(orderId, "100.00", "SUCCESS");
        when(transactionRepository.findFirstByOrderIdAndStatusInOrderByCreatedAtDesc(eq(orderId), any())).thenReturn(Optional.of(tx));
        when(refundRepository.findByOrderId(orderId)).thenReturn(List.of());
        when(refundRepository.save(any(Refund.class))).thenAnswer(i -> i.getArgument(0));

        RefundResponse partial = refundService.processRefund(request(orderId, "30.00"));

        assertThat(partial.getStatus()).isEqualTo("SUCCESS");
        assertThat(tx.getStatus()).isEqualTo("PARTIALLY_REFUNDED");
        verify(vendorLedgerService).reverseTransactionForRefund(eq(orderId), eq(new BigDecimal("30.00")), eq(false));
        verify(orderClient, never()).refundCancel(any(), any(), any());

        // remaining 70.00 -> full refund
        Refund first = Refund.builder().orderId(orderId).amount(new BigDecimal("30.00")).status("SUCCESS").build();
        when(refundRepository.findByOrderId(orderId)).thenReturn(List.of(first));
        refundService.processRefund(request(orderId, "70.00"));

        assertThat(tx.getStatus()).isEqualTo("REFUNDED");
        verify(vendorLedgerService).reverseTransactionForRefund(eq(orderId), eq(new BigDecimal("70.00")), eq(true));
        verify(orderClient).refundCancel(eq(orderId), any(), eq("ROLE_INTERNAL_SERVICE"));
    }

    @Test
    @DisplayName("Zero or negative amount -> 400 before touching the database")
    void nonPositiveAmountRejected() {
        UUID orderId = UUID.randomUUID();
        assertThatThrownBy(() -> refundService.processRefund(request(orderId, "0")))
                .isInstanceOf(BadRequestException.class);
        assertThatThrownBy(() -> refundService.processRefund(request(orderId, "-5")))
                .isInstanceOf(BadRequestException.class);
        verifyNoInteractions(transactionRepository, vendorLedgerService, orderClient);
        verify(vendorLedgerService, never()).reverseTransactionForRefund(any(), any(), anyBoolean());
    }
}
