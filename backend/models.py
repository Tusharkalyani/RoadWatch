from datetime import datetime
from sqlalchemy import Boolean, Column, Integer, String, Float, DateTime, ForeignKey, JSON, Text
from sqlalchemy.orm import relationship
from backend.database import Base

class Road(Base):
    __tablename__ = "roads"

    id = Column(Integer, primary_key=True, index=True)
    region = Column(String(32), default="BLR", index=True) # "BLR" (Bengaluru, default) or "MP" (Kothri Kalan / Sehore)
    osm_way_id = Column(String(64), index=True, nullable=True)
    name = Column(String(255), nullable=False)
    road_type = Column(String(10), nullable=False)  # 'NH', 'SH', 'MDR'
    road_ref = Column(String(32), nullable=True)    # e.g. 'NH48', 'SH35'
    length_km = Column(Float, default=0.0)
    bbmp_division = Column(String(64), nullable=True) # e.g. 'East', 'South', 'Mahadevapura'
    coordinates = Column(JSON, nullable=False)  # [[lat, lng], [lat, lng], ...]
    last_repaired_date = Column(String(32), nullable=True)
    contractor_name = Column(String(255), nullable=False)
    
    # Engineer Directory & Accountability
    executive_engineer = Column(String(128), nullable=True)
    ee_contact = Column(String(32), nullable=True)
    asst_exec_engineer = Column(String(128), nullable=True)
    aee_contact = Column(String(32), nullable=True)
    asst_engineer = Column(String(128), nullable=True)
    ae_contact = Column(String(32), nullable=True)

    # Defect Liability Period (DLP)
    completion_date = Column(String(32), nullable=True)
    dlp_period = Column(String(32), nullable=True)
    dlp_expiry_date = Column(String(32), nullable=True)

    # 3-Level Budget Figures (In Lakhs INR)
    budget_sanctioned = Column(Float, nullable=False, default=0.0)  # In Lakhs INR
    budget_released = Column(Float, nullable=False, default=0.0)    # In Lakhs INR
    budget_spent = Column(Float, nullable=False, default=0.0)       # In Lakhs INR
    budget_unspent = Column(Float, nullable=False, default=0.0)     # In Lakhs INR
    road_health_score = Column(Float, nullable=False, default=100.0) # 0 to 100
    base_rhi = Column(Float, nullable=True)                          # Deterministic baseline health score (0-100)
    active_complaints_count = Column(Integer, nullable=False, default=0)
    dlp_status = Column(String(16), nullable=True)                   # 'Active', 'Breach', 'Expired', 'N/A'
    updated_at = Column(DateTime, nullable=True)

    complaints = relationship("Complaint", back_populates="road", cascade="all, delete-orphan")

    def to_dict(self):
        resolved_set = {"Resolved", "Repaired", "Closed"}
        open_complaints_count = (
            sum(1 for c in self.complaints if (c.status or "Open") not in resolved_set)
            if self.complaints
            else (self.active_complaints_count or 0)
        )
        base_val = self.base_rhi if self.base_rhi is not None else self.road_health_score
        return {
            "id": self.id,
            "region": self.region,
            "osm_way_id": self.osm_way_id,
            "name": self.name,
            "road_type": self.road_type,
            "road_ref": self.road_ref,
            "length_km": round(self.length_km, 2) if self.length_km else None,
            "bbmp_division": self.bbmp_division,
            "coordinates": self.coordinates,
            "last_repaired_date": self.last_repaired_date,
            "contractor_name": self.contractor_name,
            "executive_engineer": self.executive_engineer,
            "ee_contact": self.ee_contact,
            "asst_exec_engineer": self.asst_exec_engineer,
            "aee_contact": self.aee_contact,
            "asst_engineer": self.asst_engineer,
            "ae_contact": self.ae_contact,
            "completion_date": self.completion_date,
            "dlp_period": self.dlp_period,
            "dlp_expiry_date": self.dlp_expiry_date,
            "dlp_status": self.dlp_status or "N/A",
            "budget_sanctioned": round(self.budget_sanctioned, 2),
            "budget_released": round(self.budget_released, 2),
            "budget_spent": round(self.budget_spent, 2),
            "budget_unspent": round(self.budget_unspent, 2),
            "road_health_score": round(self.road_health_score, 1),
            "base_rhi": round(base_val, 1) if base_val is not None else 100.0,
            "open_complaints_count": open_complaints_count,
            "active_complaints_count": open_complaints_count,
            "total_complaints_count": len(self.complaints) if self.complaints else 0,
            "updated_at": self.updated_at.isoformat() if self.updated_at else None,
        }

class Complaint(Base):
    __tablename__ = "complaints"

    id = Column(Integer, primary_key=True, index=True)
    region = Column(String(32), default="BLR", index=True) # "BLR" (default) or "MP"
    tracking_id = Column(String(32), unique=True, index=True, nullable=False)
    road_id = Column(Integer, ForeignKey("roads.id"), nullable=True)
    damage_type = Column(String(64), nullable=False)  # 'Pothole', 'Crack', 'Waterlogging', 'Missing Signage', 'Road Cave-in'
    severity = Column(String(16), nullable=False)     # 'Low', 'Medium', 'High', 'Critical'
    confidence = Column(Float, nullable=False, default=0.85)
    latitude = Column(Float, nullable=False)
    longitude = Column(Float, nullable=False)
    routed_authority = Column(String(255), nullable=False)
    escalation_path = Column(String(255), nullable=False)
    sla_deadline = Column(DateTime, nullable=False)
    status = Column(String(32), nullable=False, default="Open")  # 'Open', 'Acknowledged', 'In Progress', 'Pending Verification', 'Resolved', 'Reopened'
    detection_source = Column(String(48), nullable=False, default="AI-Detected")  # 'AI-Detected' | 'AI-Assisted (User Edited)' | 'User-Reported'
    needs_human_review = Column(Boolean, nullable=False, default=False)
    ai_confidence = Column(Float, nullable=True)  # NULL when purely 'User-Reported'
    is_sample_data = Column(Boolean, nullable=False, default=False)
    evidence_image_url = Column(String(512), nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)
    resolved_at = Column(DateTime, nullable=True)
    resolution_notes = Column(Text, nullable=True)
    resolved_by_role = Column(String(64), nullable=True)
    after_image_url = Column(String(512), nullable=True)
    repair_cost_cr = Column(Float, nullable=True)
    updated_at = Column(DateTime, nullable=True)

    road = relationship("Road", back_populates="complaints")

    def to_dict(self):
        return {
            "id": self.id,
            "region": self.region,
            "tracking_id": self.tracking_id,
            "road_id": self.road_id,
            "road_name": self.road.name if self.road else "Unmapped Local Sector",
            "road_type": self.road.road_type if self.road else "MDR",
            "bbmp_division": self.road.bbmp_division if self.road else None,
            "damage_type": self.damage_type,
            "severity": self.severity,
            "confidence": round(self.confidence, 3) if self.confidence is not None else 0.0,
            "ai_confidence": round(self.ai_confidence, 3) if self.ai_confidence is not None else None,
            "detection_source": self.detection_source or "AI-Detected",
            "needs_human_review": bool(self.needs_human_review),
            "is_sample_data": bool(self.is_sample_data),
            "latitude": self.latitude,
            "longitude": self.longitude,
            "routed_authority": self.routed_authority,
            "escalation_path": self.escalation_path,
            "sla_deadline": self.sla_deadline.isoformat() if self.sla_deadline else None,
            "status": self.status,
            "evidence_image_url": self.evidence_image_url,
            "created_at": self.created_at.isoformat() if self.created_at else None,
            "resolved_at": self.resolved_at.isoformat() if self.resolved_at else None,
            "resolution_notes": self.resolution_notes,
            "resolved_by_role": self.resolved_by_role,
            "after_image_url": self.after_image_url,
            "repair_cost_cr": round(self.repair_cost_cr, 4) if self.repair_cost_cr is not None else None,
            "updated_at": self.updated_at.isoformat() if self.updated_at else None,
        }
