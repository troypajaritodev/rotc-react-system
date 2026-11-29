# MinSU-ROTC OPMS — Database Design Summary

Relational schema specification derived from **Chapter 7** of `MinSU_ROTC_OPMS_System_Blueprint-v3.docx` (compatible with **MySQL** or **PostgreSQL**).

---

## Entity Groups & Tables

### A. User & Access Management
| Table | Key Fields | Purpose |
| --- | --- | --- |
| `campuses` | `campus_id (PK)`, `campus_code`, `campus_name`, `address`, `status` | Multi-campus support (Main/Victoria, Calapan, Bongabong) |
| `users` | `user_id (PK)`, `campus_id (FK)`, `student_id`, `serial_number`, `full_name`, `cadet_rank`, `designated_position`, `course_year_section`, `email`, `password_hash`, `contact_number`, `account_status`, `created_at`, `updated_at` | Registered accounts & cadet military profiles |
| `roles` | `role_id (PK)`, `role_name`, `description` | System roles |
| `user_roles` | `user_role_id (PK)`, `user_id (FK)`, `role_id (FK)` | User-to-role mapping |
| `permissions` | `permission_id (PK)`, `permission_name`, `description` | Granular permissions |
| `role_permissions` | `role_permission_id (PK)`, `role_id (FK)`, `permission_id (FK)` | Role-to-permission mapping |

### B. Office Assignment & Scheduling
| Table | Key Fields | Purpose |
| --- | --- | --- |
| `offices` | `office_id (PK)`, `office_code`, `office_name`, `description`, `status` | ROTC offices (Commandant, S1, S2, S3, S4, S7) |
| `office_assignments` | `assignment_id (PK)`, `user_id (FK)`, `office_id (FK)`, `supervisor_id (FK)`, `start_date`, `end_date`, `assignment_status` | Student OP office deployments |
| `duty_schedules` | `schedule_id (PK)`, `assignment_id (FK)`, `duty_date`, `scheduled_start`, `scheduled_end`, `schedule_status` | Assigned duty schedules |

### C. Attendance Management
| Table | Key Fields | Purpose |
| --- | --- | --- |
| `attendance_sessions` | `session_id (PK)`, `office_id (FK)`, `created_by (FK)`, `session_token_hash`, `session_start`, `session_expiry`, `session_status` | Rotating/session-specific QR attendance sessions |
| `duty_logs` | `duty_log_id (PK)`, `user_id (FK)`, `assignment_id (FK)`, `schedule_id (FK)`, `session_id (nullable FK)`, `duty_date`, `time_in`, `time_out`, `attendance_method`, `approval_status`, `created_at` | Daily attendance records |
| `correction_requests` | `correction_id (PK)`, `duty_log_id (FK)`, `requested_by (FK)`, `original_time_in`, `original_time_out`, `requested_time_in`, `requested_time_out`, `reason`, `reviewed_by`, `review_status`, `reviewed_at` | Attendance adjustments preserving original timestamps |

### D. Task & Approval Management
| Table | Key Fields | Purpose |
| --- | --- | --- |
| `task_presets` | `task_preset_id (PK)`, `office_id (FK)`, `task_name`, `task_description`, `status` | Predefined office tasks |
| `duty_tasks` | `task_id (PK)`, `duty_log_id (FK)`, `task_preset_id (nullable FK)`, `task_description`, `completion_status`, `submitted_at` | Daily accomplishments |
| `task_verifications` | `verification_id (PK)`, `task_id (FK)`, `verified_by (FK)`, `verification_status`, `remarks`, `verified_at` | Supervisor task review |
| `duty_approvals` | `approval_id (PK)`, `duty_log_id (FK)`, `approved_by (FK)`, `approval_type`, `approval_status`, `remarks`, `approved_at` | Per-record individual & batch approval trail |
| `approval_batches` | `batch_id (PK)`, `created_by (FK)`, `batch_status`, `created_at`, `completed_at` | Batch approval headers |
| `approval_batch_items` | `batch_item_id (PK)`, `batch_id (FK)`, `duty_log_id (FK)`, `item_status` | Duty logs included in a batch |
| `merit_demerit_logs` | `log_id (PK)`, `duty_log_id (FK)`, `cadet_student_id`, `record_type`, `points`, `reason`, `encoded_by (FK)`, `verified_by (FK)`, `status`, `recorded_at` | Structured cadet merit/demerit records |

### E. Academic, Evaluation & Clearance Management
| Table | Key Fields | Purpose |
| --- | --- | --- |
| `academic_periods` | `period_id (PK)`, `academic_year`, `semester`, `period_name`, `required_hours`, `start_date`, `end_date`, `period_status` | Academic periods & hour targets |
| `evaluation_criteria` | `criteria_id (PK)`, `criteria_name`, `weight_percentage`, `description`, `rating_scale`, `status` | Standardized weighted criteria |
| `op_evaluations` | `evaluation_id (PK)`, `student_op_id (FK)`, `period_id (FK)`, `evaluator_id (FK)`, `total_score`, `confidential_remarks`, `evaluation_status`, `submitted_at`, `released_at` | Independent evaluator submissions |
| `evaluation_scores` | `score_id (PK)`, `evaluation_id (FK)`, `criteria_id (FK)`, `rating`, `weighted_score` | Per-criterion scores |
| `evaluation_releases` | `release_id (PK)`, `evaluation_id (FK)`, `released_by (FK)`, `release_status`, `released_at` | Commandant result release records |
| `office_clearances` | `clearance_id (PK)`, `student_op_id (FK)`, `period_id (FK)`, `verified_hours`, `required_hours`, `evaluation_completed`, `clearance_status`, `approved_by (FK)`, `verification_hash`, `issued_at` | End-of-semester clearance & QR verification |

### F. Notifications, Settings & Audit
| Table | Key Fields | Purpose |
| --- | --- | --- |
| `notifications` | `notification_id (PK)`, `user_id (FK)`, `notification_title`, `notification_message`, `notification_type`, `is_read`, `created_at` | In-app notifications |
| `audit_logs` | `audit_id (PK)`, `user_id (FK)`, `action`, `module`, `record_reference`, `ip_address`, `created_at` | Immutable security & activity log |
| `system_settings` | `setting_id (PK)`, `setting_key`, `setting_value`, `updated_by`, `updated_at` | Configurable institutional settings |

---

## Core Integrity Rules
- Every table has a primary key and enforced foreign key relationships.
- Student OP attendance requires a valid `office_assignments` record.
- Overlapping `duty_logs` must never credit duplicate duty hours; only approved logs count toward verified totals.
- Original attendance timestamps are preserved in `correction_requests` and never silently overwritten.
- Multiple evaluators create separate `op_evaluations` rows; `evaluation_scores` are stored separately from `confidential_remarks`.
- Student OP and System Admin accounts have **no** direct read access to confidential evaluation records or evaluator identities.
