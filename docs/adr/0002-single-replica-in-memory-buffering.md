# ADR-0002: Single API Replica — In-Memory Conversation Buffering

## Status
Accepted

## Context
The message pipeline buffers per-phone state in process memory at two points: the Janela de Espera (DebounceService holds a `Map` of pending message buffers per phone) and, with Fase 8, the pending-media gate (a per-phone counter that holds the debounce flush open while audio/image processing completes). If two API replicas run simultaneously, UAZAPI webhooks for the same phone can land on different replicas, splitting the buffer: the AI would answer fragmented bursts twice, and media could detach from the text it arrived with. Moving this state to Redis would allow horizontal scaling but adds distributed coordination (locks or Lua scripts for atomic buffer-append-and-reschedule, timer ownership across replicas) that is not justified by current load.

## Decision

1. **The API deploys as exactly one replica.** Horizontal scaling of the NestJS process is not supported while conversation buffering lives in process memory. Vertical scaling (bigger node) is the approved growth path for the target scale of 5,000+ conversations/day, which fits comfortably in a single node.

2. **In-memory buffering is the deliberate choice, not an oversight.** Debounce buffers and the pending-media counter stay in process memory for simplicity, latency, and testability. Redis-backed buffering is the designated migration when (and only when) a second replica becomes necessary.

3. **What survives a restart and what does not.** Messages inside an unflushed Janela de Espera are lost on process restart (the customer's next message reopens the flow; WhatsApp history is intact on the customer side). Everything already flushed is durable: BullMQ jobs, Postgres state, dedup keys in Redis.

4. **Deployment configs must enforce replica count = 1** for the API service. Workers attached to BullMQ queues run in the same process; this ADR does not block extracting queue workers later, since BullMQ state is already in Redis.

## Consequences
- Railway/EasyPanel service definition pins the API at 1 replica; autoscaling stays off.
- A future "scale out" task starts by porting DebounceService (and the pending-media gate) to Redis with atomic operations, then lifting the replica cap.
- Webhook dedup (Redis SETNX) and rate limiting are already replica-safe; they are not affected by this constraint.
- Load growth is absorbed vertically first; the single-replica ceiling is monitored via the Fase 8 health/alerting work.
