package com.bytevault.order;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.cloud.client.discovery.EnableDiscoveryClient;
import org.springframework.cloud.openfeign.EnableFeignClients;

import org.springframework.scheduling.annotation.EnableScheduling;

@SpringBootApplication(scanBasePackages = "com.bytevault")
@EnableDiscoveryClient
// Feign only scans the annotated class's package by default; the shared NotificationClient lives in common-library,
// so without listing it order-service never had a notification client and no order-confirmation email was sent.
@EnableFeignClients(basePackages = {"com.bytevault.order.client", "com.bytevault.common.client"})
@EnableScheduling
public class OrderApplication {
    public static void main(String[] args) {
        // JDK 21 on Windows: NIO needs a usable directory for its internal AF_UNIX socket. The default temp dir
        // fails on some machines ("Unable to establish loopback connection"), so use the working directory
        // unless a launcher already set it. Works the same from STS Boot Dashboard, Maven and java -jar.
        if (System.getProperty("jdk.net.unixdomain.tmpdir") == null) {
            System.setProperty("jdk.net.unixdomain.tmpdir", System.getProperty("user.dir"));
        }
        SpringApplication.run(OrderApplication.class, args);
    }
}
