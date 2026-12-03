# Role question coverage

## Current state

The checked-in question catalog contains 14 questions. Most cover arrays, strings, hashing, stacks, heaps, graphs, dynamic programming, operating systems, databases, and networks. It does not yet contain enough domain questions to provide a distinct interview bank for all 18 role profiles.

Role roadmaps must match questions by the reviewed role skill map and question topics. A question tagged for a different role must not be used as a phase-wide fallback. Empty phases are shown as catalog gaps so the site does not imply that a generic algorithm problem prepares someone for a specialized role requirement.

## Question bundles to add

| Role | Keep from current bank | Add role-specific question coverage |
| --- | --- | --- |
| Backend and distributed systems | Hashing, heaps, graphs, databases, OS, networks | Idempotent API requests; bounded worker queues; cache consistency and failure recovery |
| Full stack product engineering | Core algorithms, trees, databases, networks | Browser state and API integration; pagination and optimistic updates; end-to-end debugging |
| Frontend and UI engineering | Core algorithms and graph-shaped state | Async autocomplete race conditions; virtualized lists; keyboard-accessible component behavior |
| AI/ML and data science | Arrays, matrices, graphs, dynamic programming | Confusion-matrix metrics and thresholds; top-k retrieval; feature leakage and model-serving limits |
| Data and platform engineering | Hashing, heaps, graphs, database indexing | Idempotent ingestion; event-time window aggregation; schema evolution and backfills |
| Cloud, DevOps and SRE | Graphs, OS, networks, database basics | Token bucket and retry design; circuit breakers; incident diagnosis from service signals |
| Systems and low-level engineering | Linked lists, graphs, OS, networks | Memory ownership and allocation; concurrency correctness; latency and throughput trade-offs |
| Mobile application development | Core algorithms, databases, networks | Offline mutation queues; process-death state restoration; paginated feed caching |
| Cybersecurity engineering | Graphs, OS, networks, databases | Authorization boundary checks; replay-safe credentials; log-based attack detection |
| QA and automation engineering | Core algorithms and database/network basics | Boundary-value test design; property-based tests; flaky UI and retry-safe API tests |
| Game development | Arrays, graphs, OS basics | Grid collision detection; entity update loops; constrained pathfinding and frame budgets |
| Product and UX engineering | Core algorithms and graph-shaped state | Accessible interaction states; analytics event quality; resilient form and navigation flows |
| Machine learning engineering | Arrays, matrices, graphs, dynamic programming | Feature leakage; model-serving latency; drift and evaluation metrics |
| Data analysis and BI | SQL, databases, matrices, sorting | Cohort aggregation; metric definition; data-quality investigation and visualization choices |
| Database administration | SQL, database indexing, OS, networks | Index and query-plan diagnosis; deadlocks; backup and recovery decisions |
| Site reliability engineering | Graphs, OS, networks, distributed systems | SLOs and error budgets; incident triage; retry and circuit-breaker design |
| Cloud architecture | Networking, databases, system design, security | High availability; least-privilege design; cost and resilience trade-offs |
| IT support | OS, networks, security, troubleshooting | Connectivity diagnosis; account-access recovery; ticket prioritization and escalation |

## Data model and publishing workflow

Each added question should have one or more normalized skill links, a reviewed role association when it is role-specific, a difficulty, and a phase. Coding questions also need starter code and verified expected outputs. Scenario questions should use a rubric or structured answer criteria instead of invented executable test cases.

The existing `QuestionSkill` and `RoleSkill` relations support this association. New role-specific questions should enter through the existing question review flow, receive skill mappings, and become visible in the role roadmap only after approval. Shared foundational questions may appear in several roles when their skill tags genuinely match.

## Coverage rule

1. Match questions to active skills in the role's reviewed phase map.
2. Keep explicitly curated role questions when their topics match the role phase.
3. Never fill an empty role phase with every question from the same numbered phase.
4. Show the phase's mapped skills when the catalog has no matching questions.
