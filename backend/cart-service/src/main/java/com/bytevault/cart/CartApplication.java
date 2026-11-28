package com.bytevault.cart;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.autoconfigure.domain.EntityScan;
import org.springframework.cloud.client.discovery.EnableDiscoveryClient;
import org.springframework.cloud.openfeign.EnableFeignClients;
import org.springframework.context.annotation.ComponentScan;
import org.springframework.data.jpa.repository.config.EnableJpaRepositories;

@SpringBootApplication
@ComponentScan(basePackages = {"com.bytevault.cart", "com.bytevault.common"})
@EntityScan(basePackages = {"com.bytevault.cart.entity"})
@EnableJpaRepositories(basePackages = {"com.bytevault.cart.repository"})
@EnableDiscoveryClient
@EnableFeignClients
public class CartApplication {
    public static void main(String[] args) {
        // JDK 21 on Windows: NIO needs a usable directory for its internal AF_UNIX socket. The default temp dir
        // fails on some machines ("Unable to establish loopback connection"), so use the working directory
        // unless a launcher already set it. Works the same from STS Boot Dashboard, Maven and java -jar.
        if (System.getProperty("jdk.net.unixdomain.tmpdir") == null) {
            System.setProperty("jdk.net.unixdomain.tmpdir", System.getProperty("user.dir"));
        }
        SpringApplication.run(CartApplication.class, args);
    }
}
