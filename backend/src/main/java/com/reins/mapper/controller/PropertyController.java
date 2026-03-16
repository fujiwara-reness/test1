package com.reins.mapper.controller;

import com.reins.mapper.model.Property;
import com.reins.mapper.repository.PropertyRepository;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.web.bind.annotation.*;
import java.time.LocalDateTime;
import java.util.List;
import java.util.stream.Collectors;

import org.springframework.lang.NonNull;

@RestController
@RequestMapping("/api/properties")
@CrossOrigin(origins = "http://localhost:5173")
public class PropertyController {
    @Autowired
    private PropertyRepository repository;

    @GetMapping
    public List<Property> getAllProperties() {
        return repository.findAll();
    }

    @PostMapping
    public List<Property> saveProperties(@RequestBody List<Property> properties) {
        properties.forEach(p -> {
            if (p.getImportedAt() == null) {
                p.setImportedAt(LocalDateTime.now());
            }
            p.setLastSeenAt(LocalDateTime.now());
            if (p.getStatus() == null || p.getStatus().isEmpty()) {
                p.setStatus("active");
            }
        });
        return repository.saveAll(properties);
    }

    @GetMapping("/search")
    public List<Property> searchProperties(
            @RequestParam(required = false) String buildingName,
            @RequestParam(required = false) String address,
            @RequestParam(required = false) String type,
            @RequestParam(required = false) String status,
            @RequestParam(required = false) String source) {
        return repository.findAll().stream()
                .filter(p -> buildingName == null || buildingName.isEmpty()
                        || (p.getBuildingName() != null && p.getBuildingName().contains(buildingName)))
                .filter(p -> address == null || address.isEmpty()
                        || (p.getAddress() != null && p.getAddress().contains(address)))
                .filter(p -> type == null || type.isEmpty() || type.equals(p.getType()))
                .filter(p -> status == null || status.isEmpty() || status.equals(p.getStatus()))
                .filter(p -> source == null || source.isEmpty() || source.equals(p.getSource()))
                .limit(200)
                .collect(Collectors.toList());
    }

    @PatchMapping("/{id}/status")
    public Property updateStatus(@PathVariable @NonNull String id, @RequestBody String status) {
        return repository.findById(id).map(p -> {
            p.setStatus(status);
            return repository.save(p);
        }).orElse(null);
    }

    @PatchMapping("/{id}/favorite")
    public Property toggleFavorite(@PathVariable @NonNull String id, @RequestBody boolean favorite) {
        return repository.findById(id).map(p -> {
            p.setFavorite(favorite);
            return repository.save(p);
        }).orElse(null);
    }

    @DeleteMapping
    public void deleteAllProperties() {
        repository.deleteAll();
    }
}
