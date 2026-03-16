package com.reins.mapper.controller;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.reins.mapper.model.PendingImport;
import com.reins.mapper.repository.PendingImportRepository;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.web.bind.annotation.*;

import java.time.LocalDateTime;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@RestController
@RequestMapping("/api/pending-import")
@CrossOrigin(origins = "*")
public class PendingImportController {

    @Autowired
    private PendingImportRepository repository;

    @Autowired
    private ObjectMapper objectMapper;

    /**
     * Chrome extension POSTs scraped data here instead of downloading JSON.
     */
    @PostMapping
    public Map<String, Object> receivePendingImport(@RequestBody List<Object> items) {
        Map<String, Object> result = new HashMap<>();
        try {
            PendingImport pending = new PendingImport();
            pending.setId(UUID.randomUUID().toString());
            pending.setItemsJson(objectMapper.writeValueAsString(items));
            pending.setReceivedAt(LocalDateTime.now());
            pending.setItemCount(items.size());
            pending.setProcessed(false);
            repository.save(pending);
            result.put("status", "ok");
            result.put("count", items.size());
        } catch (Exception e) {
            result.put("status", "error");
            result.put("message", e.getMessage());
        }
        return result;
    }

    /**
     * App polls here. Returns the oldest unprocessed import and marks it as processed.
     */
    @GetMapping("/consume")
    public Map<String, Object> consumePendingImport() {
        Map<String, Object> result = new HashMap<>();
        List<PendingImport> pending = repository.findByProcessedFalseOrderByReceivedAtAsc();
        if (pending.isEmpty()) {
            result.put("status", "empty");
            return result;
        }
        PendingImport first = pending.get(0);
        first.setProcessed(true);
        repository.save(first);
        try {
            List<Object> items = objectMapper.readValue(
                first.getItemsJson(),
                objectMapper.getTypeFactory().constructCollectionType(List.class, Object.class)
            );
            result.put("status", "ok");
            result.put("items", items);
            result.put("count", first.getItemCount());
        } catch (Exception e) {
            result.put("status", "error");
            result.put("message", e.getMessage());
        }
        return result;
    }

    /**
     * Delete all processed imports (cleanup).
     */
    @DeleteMapping("/processed")
    public Map<String, Object> deleteProcessed() {
        List<PendingImport> processed = repository.findAll().stream()
            .filter(PendingImport::isProcessed)
            .toList();
        repository.deleteAll(processed);
        Map<String, Object> result = new HashMap<>();
        result.put("deleted", processed.size());
        return result;
    }
}
