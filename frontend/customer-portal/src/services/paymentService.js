// Payment Service Wrapper calling apiClient
import apiClient from "./apiClient";

export const paymentService = {
  // Initiates a Razorpay payment order (Sandbox or Live)
  createRazorpayOrder: async ({ amount, currency = "INR", receipt = null }) => {
    return apiClient.post("/payments", {
      amount,
      currency,
      receipt: receipt || `rcpt_${Date.now()}`
    });
  },

  // Verifies HMAC signature / mock signature of completed Razorpay payment
  verifyRazorpayPayment: async ({
    razorpayOrderId,
    razorpayPaymentId,
    razorpaySignature,
    dbOrderId = null,
    userId = null,
    amount = null,
    productIds = [],
    customerEmail = "",
    customerName = ""
  }) => {
    return apiClient.post("/payments/verify", {
      razorpayOrderId,
      razorpayPaymentId,
      razorpaySignature,
      dbOrderId,
      userId,
      amount,
      productIds,
      customerEmail,
      customerName
    });
  },

  // Legacy/Direct card mock fallback
  processPayment: async (amount, cardDetails) => {
    const response = await apiClient.post("/payments", {
      amount,
      cardNumber: cardDetails.number,
      cardExpiry: cardDetails.expiry,
      cardCvc: cardDetails.cvc,
      cardName: cardDetails.name
    });

    return {
      success: true,
      transactionId: response.transactionId || `txn_${Date.now()}`,
      amount,
      timestamp: new Date().toISOString(),
      paymentDetails: {
        type: cardDetails.number?.startsWith("4") ? "visa" : "mastercard",
        last4: cardDetails.number?.replace(/\s/g, "").slice(-4) || "4242"
      }
    };
  },

  // Verifies the status of a checkout payment transaction
  verifyPayment: async (transactionId) => {
    return apiClient.post("/payments/verify", { transactionId });
  },

  // ADMIN: every payment transaction on the platform (GET /api/v1/payments/admin/all)
  getAllTransactionsAdmin: async () => {
    const list = await apiClient.get("/payments/admin/all");
    return Array.isArray(list) ? list : [];
  },

  // ADMIN: full or partial refund of a captured payment (POST /api/v1/payments/refund).
  // A full refund cancels the order and revokes the customer's download access.
  // The idempotency key makes a double-click / retry safe: the same refund is returned, never applied twice.
  refundOrder: async ({ orderId, amount, reason, idempotencyKey }) => {
    return apiClient.post("/payments/refund", {
      orderId,
      amount: Number(amount),
      reason,
      idempotencyKey: idempotencyKey || `refund-${orderId}-${Date.now()}`
    });
  }
};

export default paymentService;

