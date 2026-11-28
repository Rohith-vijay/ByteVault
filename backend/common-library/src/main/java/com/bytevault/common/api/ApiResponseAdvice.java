package com.bytevault.common.api;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.core.MethodParameter;
import org.springframework.http.MediaType;
import org.springframework.http.converter.HttpMessageConverter;
import org.springframework.http.server.ServerHttpRequest;
import org.springframework.http.server.ServerHttpResponse;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.servlet.mvc.method.annotation.ResponseBodyAdvice;

@RestControllerAdvice(basePackages = "com.bytevault")
@RequiredArgsConstructor
public class ApiResponseAdvice implements ResponseBodyAdvice<Object> {

    private final ObjectMapper objectMapper;

    @Override
    public boolean supports(MethodParameter returnType, Class<? extends HttpMessageConverter<?>> converterType) {
        // Unwrap ResponseEntity<T>/HttpEntity<T> so binary endpoints such as ResponseEntity<Resource> are skipped.
        // Previously only a bare Resource return type was skipped: a ResponseEntity<Resource> error (e.g. 403 for a
        // tampered download signature) got wrapped into ApiResponse and then hit the Resource converter -> 500.
        Class<?> bodyType = returnType.getParameterType();
        if (org.springframework.http.HttpEntity.class.isAssignableFrom(bodyType)) {
            bodyType = org.springframework.core.ResolvableType.forMethodParameter(returnType).getGeneric(0).resolve(Object.class);
        }
        return !(org.springframework.core.io.Resource.class.isAssignableFrom(bodyType) || byte[].class.equals(bodyType));
    }

    private static int currentStatus(ServerHttpResponse response) {
        if (response instanceof org.springframework.http.server.ServletServerHttpResponse servletResponse) {
            return servletResponse.getServletResponse().getStatus();
        }
        return 200;
    }

    @Override
    public Object beforeBodyWrite(
            Object body,
            MethodParameter returnType,
            MediaType selectedContentType,
            Class<? extends HttpMessageConverter<?>> selectedConverterType,
            ServerHttpRequest request,
            ServerHttpResponse response) {

        if (body instanceof ApiResponse) {
            return body;
        }

        if (body instanceof org.springframework.core.io.Resource) {
            return body;
        }

        // Reflect the real HTTP status in the envelope: a bodiless ResponseEntity.status(403).build() used to be
        // reported as {"success":true,"status":200}, and 201 Created was reported as 200.
        int status = currentStatus(response);
        ApiResponse<Object> apiResponse;
        if (body == null) {
            apiResponse = status >= 400
                    ? ApiResponse.error(java.util.Optional.ofNullable(org.springframework.http.HttpStatus.resolve(status))
                            .map(org.springframework.http.HttpStatus::getReasonPhrase).orElse("Request failed"), status)
                    : ApiResponse.success("Operation successful", null, status);
        } else if (status >= 200 && status < 300 && !(body instanceof ApiErrorResponse) && !(body instanceof ApiSuccessResponse)) {
            apiResponse = ApiResponse.success("Operation successful", body, status);
        } else if (body instanceof ApiErrorResponse legacyError) {
            apiResponse = ApiResponse.error(legacyError.getMessage(), legacyError.getValidationErrors(), legacyError.getStatus());
        } else if (body instanceof ApiSuccessResponse legacySuccess) {
            apiResponse = ApiResponse.success(legacySuccess.getMessage(), legacySuccess.getData(), legacySuccess.getStatus());
        } else {
            apiResponse = ApiResponse.success("Operation successful", body);
        }

        if (body instanceof String) {
            try {
                return objectMapper.writeValueAsString(apiResponse);
            } catch (JsonProcessingException e) {
                return "{\"success\":false,\"message\":\"Serialization error\"}";
            }
        }

        return apiResponse;
    }
}
