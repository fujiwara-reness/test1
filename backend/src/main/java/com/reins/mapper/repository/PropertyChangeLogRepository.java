package com.reins.mapper.repository;

import com.reins.mapper.model.PropertyChangeLog;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;
import java.util.List;

@Repository
public interface PropertyChangeLogRepository extends JpaRepository<PropertyChangeLog, String> {
    List<PropertyChangeLog> findByPropertyIdOrderByDetectedAtDesc(String propertyId);
    List<PropertyChangeLog> findTop200ByOrderByDetectedAtDesc();
}
