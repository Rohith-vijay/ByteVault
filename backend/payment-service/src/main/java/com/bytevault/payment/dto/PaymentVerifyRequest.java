package com.bytevault.payment.dto;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class PaymentVerifyRequest {
    @jakarta.validation.constraints.NotBlank(message = "razorpayOrderId is required")
    private String razorpayOrderId;
    private String razorpayPaymentId;
    private String razorpaySignature;
    private String dbOrderId;
    private String userId;
    private java.util.List<String> productIds;
    private String customerEmail;
    private String customerName;
    private java.math.BigDecimal amount;
}
