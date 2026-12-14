package com.acme.orders;

import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v2/orders")
public class OrderController {
    @GetMapping("/list")
    public String listOrders() {
        return "[]";
    }

    @PostMapping("/create")
    public String createOrder() {
        return "{\"created\":true}";
    }
}
