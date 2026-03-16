package com.reins.mapper.repository;

import com.reins.mapper.model.PendingImport;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;

public interface PendingImportRepository extends JpaRepository<PendingImport, String> {
    List<PendingImport> findByProcessedFalseOrderByReceivedAtAsc();
}
