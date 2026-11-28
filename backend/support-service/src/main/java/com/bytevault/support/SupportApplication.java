package com.bytevault.support;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.cloud.client.discovery.EnableDiscoveryClient;
import org.springframework.data.jpa.repository.config.EnableJpaAuditing;

@SpringBootApplication(scanBasePackages = {"com.bytevault.support", "com.bytevault.common"})
@EnableDiscoveryClient
@EnableJpaAuditing
public class SupportApplication {

    public static void main(String[] args) {
        // JDK 21 on Windows: NIO needs a usable directory for its internal AF_UNIX socket. The default temp dir
        // fails on some machines ("Unable to establish loopback connection"), so use the working directory
        // unless a launcher already set it. Works the same from STS Boot Dashboard, Maven and java -jar.
        if (System.getProperty("jdk.net.unixdomain.tmpdir") == null) {
            System.setProperty("jdk.net.unixdomain.tmpdir", System.getProperty("user.dir"));
        }
        SpringApplication.run(SupportApplication.class, args);
    }
}
