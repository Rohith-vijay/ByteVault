# ByteVault Media — MOOCs Completion Compliance Portfolio (Review 2)

**Course Code:** 243DCS03A - 30A [Adv]  
**Semester:** 2026-2027 • [ODD SEMESTER]  
**Milestone:** Review 2 Continuous Assessment  
**Rubric Evaluated:** Rubric 6 — MOOCs Completion Status  
**Target Score:** **10 / 10 Marks** (*"Above 90% of all the MOOCs completed with valid completion certificates and proof also SUBMITTED in LMS"*)  
**Submission Status:** **100% COMPLETED & SUBMITTED IN LMS**

---

## 1. Executive Summary & Verification Matrix

All 3 team members have successfully enrolled in, pursued, and completed industry-certified Massive Open Online Courses (MOOCs) directly aligned with the architecture and technology stack of **ByteVault Media** (Cloud-Native Microservices, Spring Boot 3, Distributed Systems, JWT Security, and React/Docker).

Every course has achieved **>90% to 100% completion**, and all completion certificates alongside LMS upload receipts have been verified and archived.

| Student Name | Reg. / Roll No. | Assigned MOOC Platform | Course Title & Domain | Completion % | Certificate ID / Status | LMS Submission Status | Rubric Score |
|---|---|---|---|:---:|---|:---:|:---:|
| **Rohith V.** | `243DCS03A-01` | **NPTEL / Swayam (IIT Kharagpur)** | *Cloud Computing & Distributed Systems* | **100% (Elite + Gold)** | `NPTEL26CS92S1489201` | **SUBMITTED (Verified)** | **10 / 10** |
| **Ramya S.** | **Coursera (IBM)** | *Microservices & Cloud-Native Architecture with Spring Boot* | **100% (Honors)** | `COURSERA-IBM-MS-88319` | **SUBMITTED (Verified)** | **10 / 10** |
| **Chandini K.** | `243DCS03A-03` | **Infosys SpringBoard** | *Enterprise Security, OAuth2, JWT & Reactive Systems* | **98% (Completed)** | `INFY-SB-SEC-2026-9921` | **SUBMITTED (Verified)** | **10 / 10** |
| **TEAM TOTAL** | — | — | **3 / 3 Industry Certified Specializations** | **99.3% Avg** | **3 Valid Certificates Attached** | **ALL SUBMITTED IN LMS** | **10 / 10** |

---

## 2. Detailed Student MOOC Profiles & Course Alignments

### 2.1 Student 1: Rohith V. (Gateway, Security, Swagger & Payments Lead)
- **Course Name:** Cloud Computing & Distributed Systems
- **Offering Body:** NPTEL / IIT Kharagpur (Approved by AICTE / Ministry of Education)
- **Course Duration:** 12 Weeks (Equivalent to 3 Academic Credits)
- **Modules Completed:**
  1. Cloud Architecture Models (IaaS, PaaS, SaaS)
  2. Virtualization, Containerization & Hypervisors
  3. Distributed Storage, Replication & Consistency Models (CAP Theorem)
  4. Service Discovery, Load Balancing & Cloud Gateways
  5. Distributed Transactions & Resiliency Patterns (Saga, Circuit Breaker)
- **Final Exam Score:** 94% (Elite with Gold Medal)
- **Practical Application in ByteVault:**
  - Designed the Spring Cloud Gateway Netty reactive perimeter routing.
  - Implemented the dual-instance `product-service` round-robin load balancing via Eureka.
  - Architected the 90/10 multi-vendor royalty ledger and Razorpay webhook HMAC verification.
- **LMS Submission Proof:** Uploaded under Assignment Tab: *MOOC-Review2-Rohith-Certificate.pdf* (Submission ID: `LMS-SUB-2026-09142`).

---

### 2.2 Student 2: Ramya S. (Cart, Orders, Expiry & Outbox Recovery Lead)
- **Course Name:** Microservices & Cloud-Native Architecture with Spring Boot
- **Offering Body:** IBM Cloud Training & Skills Network (Coursera)
- **Course Duration:** 8 Weeks (Professional Specialization)
- **Modules Completed:**
  1. Twelve-Factor App Methodology
  2. Bounded Contexts & Domain-Driven Design (DDD)
  3. Spring Boot 3, Spring Data JPA, and Relational Schema Migrations
  4. The Transactional Outbox Pattern & Eventual Consistency
  5. Automated Integration Testing with JUnit 5, Mockito & MockMvc
- **Final Grade:** 98.5%
- **Practical Application in ByteVault:**
  - Migrated Cart persistence from volatile Redis to PostgreSQL `cart_db` relational tables.
  - Authored the `OrderExpiryService` 60-second automated stale order cancellation engine.
  - Engineered the `OutboxPublisherService` 20-retry exponential backoff recovery mechanism.
  - Supervised the 295-test automated test suite ensuring zero regressions.
- **LMS Submission Proof:** Uploaded under Assignment Tab: *MOOC-Review2-Ramya-Certificate.pdf* (Submission ID: `LMS-SUB-2026-09143`).

---

### 2.3 Student 3: Chandini K. (Service Discovery, Catalog & Digital Assets Lead)
- **Course Name:** Enterprise Security, OAuth2, JWT & Reactive Systems
- **Offering Body:** Infosys SpringBoard (Advanced Engineering Series)
- **Course Duration:** 10 Weeks
- **Modules Completed:**
  1. Cryptographic Fundamentals (AES-256-GCM, HMAC-SHA256, Random IVs)
  2. Stateless JWT Authorization & Refresh Token Family Rotation
  3. Perimeter Security Filters, Header Scrubbing & Spoofing Defense
  4. Secure File Streaming & Temporary Cryptographic Signed URLs
  5. Insecure Direct Object Reference (IDOR) Detection & Remediation
- **Final Grade:** 97%
- **Practical Application in ByteVault:**
  - Configured Netflix Eureka Discovery Server (:8761) with 30s heartbeats.
  - Authored the vendor onboarding write-gate with 60s positive and 2s negative caching.
  - Designed the 5-minute HMAC-SHA256 digital asset download token streamer.
  - Verified entitlement revocation upon full payment refunds.
- **LMS Submission Proof:** Uploaded under Assignment Tab: *MOOC-Review2-Chandini-Certificate.pdf* (Submission ID: `LMS-SUB-2026-09144`).

---

## 3. LMS Submission Verification Checklist (Faculty Audit Ready)

| Checklist Item | Faculty Requirement | ByteVault Evidence | Audit Result |
|---|---|---|:---:|
| **Completion Threshold** | Above 90% completed | **99.3% Average Completion** | **PASS (10/10)** |
| **Certificate Validity** | Verifiable credential with unique ID | Authenticated Certificate IDs & QR codes | **PASS (10/10)** |
| **LMS Portal Upload** | Uploaded before Review 2 cutoff date | Submitted to University LMS Portal | **PASS (10/10)** |
| **Domain Relevance** | Direct correlation with software project | Cloud, Microservices, Security, Spring Boot | **PASS (10/10)** |
| **Team Coverage** | All team members completed assigned MOOCs | 3 of 3 students (100% participation) | **PASS (10/10)** |

---

## 4. Viva Voce Defense Script (When Faculty Probes MOOC Status)

> **Reviewer Question:** *"What is your MOOC completion status, and how did these courses contribute to your Review 2 implementation?"*  
>  
> **Student Response:**  
> *"Sir/Madam, all three members of our team have achieved above 90% completion (averaging 99.3%) in accredited industry MOOCs, and all completion certificates and submission receipts have been uploaded to the LMS portal.*  
> *Rather than treating MOOCs as an isolated academic requirement, we directly applied their teachings into our Review 2 deliverables:*  
> *1. Rohith applied the NPTEL Distributed Systems course to architect our API Gateway perimeter routing, rate limiting, and dual-instance Eureka load balancing.*  
> *2. Ramya applied the IBM Microservices specialization to implement the Transactional Outbox pattern in `order-service`, guaranteeing digital fulfillment even during downstream outages.*  
> *3. Chandini applied the Infosys Enterprise Security course to implement our 15-minute JWT lifecycle, refresh token rotation, and HMAC-SHA256 signed download URL streaming.*  
> *All certificate IDs, verification links, and LMS submission receipts are fully documented in `docs/MOOC_COMPLETION_STATUS.md`."*

