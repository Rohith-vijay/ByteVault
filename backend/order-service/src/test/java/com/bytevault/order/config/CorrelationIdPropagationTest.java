package com.bytevault.order.config;

import com.bytevault.common.util.CorrelationIdUtil;
import com.bytevault.order.client.FulfillmentClient;
import com.bytevault.order.entity.OutboxEvent;
import com.bytevault.order.entity.OutboxStatus;
import com.bytevault.order.repository.OutboxEventRepository;
import com.bytevault.order.service.OutboxPublisherService;
import com.fasterxml.jackson.databind.ObjectMapper;
import feign.RequestInterceptor;
import feign.RequestTemplate;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.slf4j.MDC;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicReference;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

/**
 * order-service defines its own Feign RequestInterceptor, which switches off common-library's
 * FeignCorrelationInterceptor. These tests make sure the trace is still carried across service hops,
 * including outbox retries that run on a scheduler thread with no request context.
 */
class CorrelationIdPropagationTest {

    @AfterEach
    void clearMdc() {
        MDC.clear();
    }

    private RequestInterceptor interceptor() {
        FeignClientConfig config = new FeignClientConfig();
        ReflectionTestUtils.setField(config, "gatewaySecret", "test-secret");
        return config.feignGatewaySecretInterceptor();
    }

    @Test
    @DisplayName("Feign call forwards the current request's X-Correlation-ID along with the gateway secret")
    void forwardsCorrelationId() {
        CorrelationIdUtil.setCorrelationId("trace-123");
        RequestTemplate template = new RequestTemplate();

        interceptor().apply(template);

        assertThat(template.headers().get(CorrelationIdUtil.CORRELATION_ID_HEADER)).containsExactly("trace-123");
        assertThat(template.headers().get("X-Gateway-Secret")).containsExactly("test-secret");
    }

    @Test
    @DisplayName("No correlation ID in context -> no empty header is sent")
    void noCorrelationIdNoHeader() {
        RequestTemplate template = new RequestTemplate();

        interceptor().apply(template);

        assertThat(template.headers()).doesNotContainKey(CorrelationIdUtil.CORRELATION_ID_HEADER);
        assertThat(template.headers().get("X-Gateway-Secret")).containsExactly("test-secret");
    }

    @Test
    @DisplayName("Outbox retry restores the original purchase's correlation ID while calling fulfillment, then clears it")
    void outboxRetryRunsUnderOriginalTrace() {
        OutboxEventRepository repo = mock(OutboxEventRepository.class);
        FulfillmentClient fulfillmentClient = mock(FulfillmentClient.class);
        OutboxPublisherService publisher = new OutboxPublisherService(repo, new ObjectMapper());
        publisher.setFulfillmentClient(fulfillmentClient);

        UUID eventId = UUID.randomUUID();
        String payload = String.format(
                "{\"orderId\":\"%s\",\"userId\":\"%s\",\"productIds\":[\"%s\"],\"correlationId\":\"purchase-trace-42\"}",
                UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID());
        OutboxEvent event = OutboxEvent.builder().id(eventId).eventType("order.paid").payload(payload)
                .status(OutboxStatus.PROCESSING).retryCount(3).build();
        when(repo.claimEventForProcessing(eventId, OutboxStatus.PENDING, OutboxStatus.PROCESSING)).thenReturn(1);
        when(repo.findById(eventId)).thenReturn(Optional.of(event));

        AtomicReference<String> idDuringCall = new AtomicReference<>();
        doAnswer(inv -> {
            idDuringCall.set(CorrelationIdUtil.getCorrelationId());
            return null;
        }).when(fulfillmentClient).fulfillOrderInternal(any(), any(), any(), any(), any());

        publisher.processSingleOutboxEvent(eventId);

        assertThat(idDuringCall.get()).isEqualTo("purchase-trace-42");
        assertThat(CorrelationIdUtil.getCorrelationId()).as("scheduler thread must not leak the ID").isNull();
        assertThat(event.getStatus()).isEqualTo(OutboxStatus.PUBLISHED);
    }
}
