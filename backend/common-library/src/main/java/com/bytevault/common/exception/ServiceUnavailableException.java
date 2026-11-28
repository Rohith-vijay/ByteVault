package com.bytevault.common.exception;

/**
 * A dependency this request needs (another microservice) is down or its circuit breaker is open.
 * Mapped to HTTP 503 by {@link GlobalExceptionHandler}: a server-side condition, never the client's fault.
 */
public class ServiceUnavailableException extends RuntimeException {
    public ServiceUnavailableException(String message) {
        super(message);
    }

    public ServiceUnavailableException(String message, Throwable cause) {
        super(message, cause);
    }
}
