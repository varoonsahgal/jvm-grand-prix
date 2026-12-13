package dev.pitwall.api;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;

/** Live timing for the fans. Lap 9 makes it start faster; Lap 10 squeezes it into a container. */
@SpringBootApplication
public class PitwallApiApplication {

    public static void main(String[] args) {
        SpringApplication.run(PitwallApiApplication.class, args);
    }
}
