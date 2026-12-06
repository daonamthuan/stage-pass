# Plan NNN — <Feature name>

| Field | Value |
| --- | --- |
| **Spec** | [spec.md](spec.md) |
| **Roadmap phase / architecture stage** | Phase X / Stage Y |
| **Last updated** | YYYY-MM-DD |

## 1. Constitution check

<!-- Every box must be ticked, or the deviation justified with an ADR (link it). -->

- [ ] Fits the current roadmap phase and architecture stage (`specs/roadmap.md`)
- [ ] Uses only technologies in `specs/tech-stack.md`
- [ ] Contract-first: all endpoints/events below are in `packages/contracts/`
- [ ] Every AC has a planned test (section 8)
- [ ] Correctness before performance: consistency strategy defined (section 6)
- [ ] State changes go through the state machine (section 5)
- [ ] Events use outbox + idempotent consumer (if any events)
- [ ] Observability covered (section 7)
- [ ] No service split before Phase 3; UI kept minimal

## 2. Design overview

<!-- Short description + affected modules/services. A Mermaid sequence diagram is welcome for non-trivial flows. -->

- **Affected module(s)/service(s):** …

## 3. Data model delta (Prisma)

<!-- New/changed models, fields, indexes, constraints. Migration notes. -->

```prisma
// model Example { … }
```

## 4. Contract delta

### 4.1 REST — `packages/contracts/openapi.yaml`

| Method | Path | Purpose | Success | Errors | AC |
| --- | --- | --- | --- | --- | --- |
| | | | | | |

### 4.2 Events — `packages/contracts/asyncapi.yaml`

| Event | Channel/topic | Producer | Consumer(s) | AC |
| --- | --- | --- | --- | --- |
| | | | | |

## 5. State machine impact

<!-- Which states/transitions are added or used. Reference specs/mission.md#order-lifecycle. -->

## 6. Concurrency & consistency strategy

<!-- Locks, transactions, idempotency keys, TTLs, race conditions considered. -->

## 7. Observability

- **Logs:** …
- **Traces (spans):** …
- **Metrics:** …

## 8. Test strategy per AC

| AC | Level (unit / integration / e2e / load) | Test file (planned) | Notes |
| --- | --- | --- | --- |
| AC-NN.1 | | | |

## 9. Risks & mitigations

- …

## 10. ADRs

<!-- Created or needed in docs/adr/. -->

- …
