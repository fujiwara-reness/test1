package com.reins.mapper.controller;

import com.reins.mapper.model.PropertyChangeLog;
import com.reins.mapper.repository.PropertyChangeLogRepository;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.web.bind.annotation.*;
import java.time.LocalDateTime;
import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/changes")
@CrossOrigin(origins = "http://localhost:5173")
public class PropertyChangeLogController {
    @Autowired
    private PropertyChangeLogRepository repository;

    @GetMapping
    public List<PropertyChangeLog> getRecentChanges() {
        return repository.findTop200ByOrderByDetectedAtDesc();
    }

    @GetMapping("/{propertyId}")
    public List<PropertyChangeLog> getChangesByProperty(@PathVariable String propertyId) {
        return repository.findByPropertyIdOrderByDetectedAtDesc(propertyId);
    }

    @PostMapping("/batch")
    public List<PropertyChangeLog> saveChanges(@RequestBody List<PropertyChangeLog> logs) {
        logs.forEach(log -> {
            if (log.getId() == null || log.getId().isEmpty()) {
                log.setId(UUID.randomUUID().toString());
            }
            if (log.getDetectedAt() == null) {
                log.setDetectedAt(LocalDateTime.now());
            }
        });
        return repository.saveAll(logs);
    }

    @DeleteMapping("/{propertyId}")
    public void deleteByProperty(@PathVariable String propertyId) {
        repository.deleteAll(
            repository.findByPropertyIdOrderByDetectedAtDesc(propertyId)
        );
    }
}
