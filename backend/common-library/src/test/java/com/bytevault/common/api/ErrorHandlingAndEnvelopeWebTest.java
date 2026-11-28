package com.bytevault.common.api;

import com.bytevault.common.exception.BadRequestException;
import com.bytevault.common.exception.DuplicateResourceException;
import com.bytevault.common.exception.GlobalExceptionHandler;
import com.bytevault.common.exception.ResourceNotFoundException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import feign.FeignException;
import feign.Request;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.core.io.Resource;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.bind.annotation.*;

import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;

/**
 * Web-layer test (MockMvc, AssertJ) for the platform-wide error contract shared by every microservice:
 * GlobalExceptionHandler status mapping + ApiResponseAdvice envelope.
 */
class ErrorHandlingAndEnvelopeWebTest {

    record SignupBody(@NotBlank @Email String email, @NotBlank String password) { }

    @RestController
    @RequestMapping("/t")
    static class ProbeController {
        @GetMapping("/ok") Map<String, String> ok() { return Map.of("hello", "world"); }
        @PostMapping("/created") ResponseEntity<Map<String, String>> created() { return ResponseEntity.status(HttpStatus.CREATED).body(Map.of("id", "1")); }
        @GetMapping("/forbidden-empty") ResponseEntity<Void> forbiddenEmpty() { return ResponseEntity.status(HttpStatus.FORBIDDEN).build(); }
        @GetMapping("/file") ResponseEntity<Resource> file() { return ResponseEntity.ok().contentType(MediaType.APPLICATION_OCTET_STREAM).body(new ByteArrayResource("BYTES".getBytes())); }
        @GetMapping("/file-denied") ResponseEntity<Resource> fileDenied() { return ResponseEntity.status(HttpStatus.FORBIDDEN).build(); }
        @PostMapping("/signup") String signup(@Valid @RequestBody SignupBody body) { return "ok"; }
        @GetMapping("/item/{id}") String item(@PathVariable UUID id) { return id.toString(); }
        @GetMapping("/search") String search(@RequestParam String q) { return q; }
        @GetMapping("/not-found") String notFound() { throw new ResourceNotFoundException("Product not found with ID: 42"); }
        @GetMapping("/bad") String bad() { throw new BadRequestException("Digital products cannot have a quantity greater than 1."); }
        @GetMapping("/dup") String dup() { throw new DuplicateResourceException("Email already registered"); }
        @GetMapping("/denied") String denied() { throw new AccessDeniedException("not yours"); }
        @GetMapping("/constraint") String constraint() { throw new DataIntegrityViolationException("duplicate key value violates unique constraint \"uk_sku\""); }
        @GetMapping("/downstream-down") String downstreamDown() {
            Request req = Request.create(Request.HttpMethod.GET, "http://product-service/api/v1/products/1", Map.of(), null, StandardCharsets.UTF_8, null);
            throw new FeignException.ServiceUnavailable("Connection refused", req, null, null);
        }
        @GetMapping("/boom") String boom() { throw new IllegalStateException("org.postgresql.util.PSQLException: password=SECRET"); }
    }

    private MockMvc mvc;
    private final ObjectMapper mapper = new ObjectMapper().findAndRegisterModules();

    @BeforeEach
    void setUp() {
        mvc = MockMvcBuilders.standaloneSetup(new ProbeController())
                .setControllerAdvice(new GlobalExceptionHandler(), new ApiResponseAdvice(mapper))
                .build();
    }

    private record Result(int status, JsonNode body, String raw) { }

    private Result perform(org.springframework.test.web.servlet.RequestBuilder rb) throws Exception {
        MvcResult r = mvc.perform(rb).andReturn();
        String raw = r.getResponse().getContentAsString(StandardCharsets.UTF_8);
        JsonNode node = null;
        try { node = raw.isEmpty() ? null : mapper.readTree(raw); } catch (Exception ignored) { }
        return new Result(r.getResponse().getStatus(), node, raw);
    }

    @Test
    @DisplayName("Success bodies are wrapped in the standard envelope with the real status")
    void successEnvelope() throws Exception {
        Result ok = perform(get("/t/ok"));
        assertThat(ok.status()).isEqualTo(200);
        assertThat(ok.body().get("success").asBoolean()).isTrue();
        assertThat(ok.body().get("data").get("hello").asText()).isEqualTo("world");
        assertThat(ok.body().get("status").asInt()).isEqualTo(200);

        Result created = perform(post("/t/created"));
        assertThat(created.status()).isEqualTo(201);
        assertThat(created.body().get("status").asInt()).as("envelope must report 201, not 200").isEqualTo(201);
    }

    @Test
    @DisplayName("Bodiless error ResponseEntity is reported as an error, not 'success: true, status 200'")
    void bodilessErrorIsNotReportedAsSuccess() throws Exception {
        Result r = perform(get("/t/forbidden-empty"));
        assertThat(r.status()).isEqualTo(403);
        assertThat(r.body().get("success").asBoolean()).isFalse();
        assertThat(r.body().get("status").asInt()).isEqualTo(403);
    }

    @Test
    @DisplayName("Binary ResponseEntity<Resource> is streamed untouched; its 403 is not turned into a 500")
    void binaryResponsesAreNotWrapped() throws Exception {
        Result file = perform(get("/t/file"));
        assertThat(file.status()).isEqualTo(200);
        assertThat(file.raw()).isEqualTo("BYTES");

        assertThat(perform(get("/t/file-denied")).status()).isEqualTo(403);
    }

    @Test
    @DisplayName("Bean Validation -> 400 with one message per invalid field")
    void validationErrors() throws Exception {
        Result r = perform(post("/t/signup").contentType(MediaType.APPLICATION_JSON).content("{\"email\":\"not-an-email\"}"));
        assertThat(r.status()).isEqualTo(400);
        assertThat(r.body().get("message").asText()).isEqualTo("Validation failed");
        assertThat(r.body().get("errors").fieldNames()).toIterable().containsExactlyInAnyOrder("email", "password");
    }

    @Test
    @DisplayName("Client input errors map to 400 (malformed JSON, bad UUID, missing param)")
    void clientInputErrors() throws Exception {
        assertThat(perform(post("/t/signup").contentType(MediaType.APPLICATION_JSON).content("{\"email\":")).status()).isEqualTo(400);
        Result badUuid = perform(get("/t/item/not-a-uuid"));
        assertThat(badUuid.status()).isEqualTo(400);
        assertThat(badUuid.body().get("message").asText()).contains("'id'");
        assertThat(perform(get("/t/search")).status()).isEqualTo(400);
    }

    @Test
    @DisplayName("HTTP protocol errors: 405 wrong method, 415 wrong content type")
    void protocolErrors() throws Exception {
        assertThat(perform(delete("/t/ok")).status()).isEqualTo(405);
        assertThat(perform(post("/t/signup").contentType(MediaType.TEXT_PLAIN).content("x")).status()).isEqualTo(415);
    }

    @Test
    @DisplayName("Domain exceptions: 404 not found, 400 business rule, 409 duplicate, 403 access denied")
    void domainExceptions() throws Exception {
        Result nf = perform(get("/t/not-found"));
        assertThat(nf.status()).isEqualTo(404);
        assertThat(nf.body().get("message").asText()).contains("Product not found");
        assertThat(perform(get("/t/bad")).status()).isEqualTo(400);
        assertThat(perform(get("/t/dup")).status()).isEqualTo(409);
        assertThat(perform(get("/t/denied")).status()).isEqualTo(403);
    }

    @Test
    @DisplayName("Unique-constraint violation -> 409 without leaking SQL details")
    void dataIntegrityIs409() throws Exception {
        Result r = perform(get("/t/constraint"));
        assertThat(r.status()).isEqualTo(409);
        assertThat(r.raw()).doesNotContain("uk_sku").doesNotContain("duplicate key");
    }

    @Test
    @DisplayName("Downstream service unavailable (Feign) -> 502/503, not a generic 500")
    void downstreamFailure() throws Exception {
        Result r = perform(get("/t/downstream-down"));
        assertThat(r.status()).isIn(502, 503);
        assertThat(r.body().get("message").asText()).contains("dependent service");
    }

    @Test
    @DisplayName("Unexpected exception -> 500 with a generic message: no internals or secrets leaked")
    void unexpectedErrorDoesNotLeak() throws Exception {
        Result r = perform(get("/t/boom"));
        assertThat(r.status()).isEqualTo(500);
        assertThat(r.raw()).doesNotContain("PSQLException").doesNotContain("SECRET");
        assertThat(r.body().get("success").asBoolean()).isFalse();
    }
}
