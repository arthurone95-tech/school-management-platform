# Offline-First Design

**Status:** Design only. No offline capability is implemented. The current
application requires a connection for every workflow except what the browser
keeps in memory while a page stays open.

**Related requirements:** `docs/PRD.md` 9.2, `docs/FEATURE_SPECIFICATIONS.md` 8
and 13.2, `docs/AGENTS.md` 10.

## 1. Why

Schools in the target environment can have slow, unstable or interrupted
connections. Losing an attendance register or a set of marks because the
connection dropped is a real risk. Offline support is a per-feature capability
that needs explicit scope, approval and tests - never an assumption.

## 2. Principles

1. **Authorization does not weaken offline.** Data cached on a device is
   limited to what the signed-in user was allowed to see, and is cleared on
   sign-out or when access changes.
2. **Small, purposeful caches.** Cache the minimum needed for an approved
   workflow (for example one class's attendance register), never all school
   records.
3. **Server is the source of truth.** Offline writes are queued and replayed
   against the same server checks and Row Level Security as online writes.
4. **Visible state.** The user always knows whether they are online, what is
   waiting to sync, and what failed.
5. **No silent loss.** Unsaved input is protected before it is sent.

## 3. Candidate first workflow: attendance

Attendance is the best first candidate: it is periodic, structured, and
usually entered for one class at a time by one teacher.

Out of scope for a first version: learner registration, erasure/export,
account management, and any administrative action.

## 4. Proposed architecture

```
Browser
  UI (existing React components)
    |
  Offline store (IndexedDB): cached reads + queued writes ("outbox")
    |
  Service worker: app shell caching + background sync trigger
    |
  Sync client: replays outbox entries in order, one at a time
    |
Server (Next.js route handlers -> Supabase Postgres with RLS)
  Idempotent write endpoints keyed by a client-generated operation id
```

- **Cache scope:** keyed by `schoolId + userId + feature` (for example one
  class's register for a date). A version/etag from the server lets the client
  detect stale data.
- **Outbox:** each queued operation stores a client-generated `operationId`
  (UUID), the endpoint, the payload, and the time. The server records applied
  operation ids so a retry after a lost response is not applied twice.
- **Sync order:** FIFO per learner/session; a failed operation blocks later
  operations that depend on it and is surfaced to the user rather than dropped.
- **Conflicts:** attendance is last-writer-wins per record with a server
  timestamp, and the server response replaces the cached copy. Anything that is
  not safe to merge (marks, report cards) stays online-only until a conflict
  policy is designed and approved.
- **Expiry:** cached data expires after a short window (for example 7 days) and
  is removed on sign-out.

## 5. Security on the device

- IndexedDB is not encrypted by the browser. The mitigation is to cache the
  least data possible, expire it, and clear it on sign-out. Device encryption
  and screen locks remain the school's responsibility, and should be documented
  in the school agreement.
- Never cache secrets, service keys, or other learners' records.
- Cached data inherits the user's permissions at the time it was cached. On
  next connection the client re-validates the session before replaying writes.
- A shared device must be signed out after use; the UI should make this
  prominent.

## 6. Phased plan

| Phase | Work | Exit criteria |
|---|---|---|
| 0 | Approve scope for one workflow | Written approval, threat notes |
| 1 | Read cache for attendance | Register opens offline, clearly marked stale |
| 2 | Outbox for attendance writes | Queued marks sync exactly once after reconnect |
| 3 | Tests and failure handling | Slow, interrupted, duplicate and rejected writes covered |
| 4 | Review | School feedback, security review, go/no-go |

## 7. Open questions

- Which workflows does the school actually need offline (attendance, marks,
  notices)?
- How long may cached data live on a device?
- What happens if a teacher is deactivated while their device holds queued
  writes? (Proposal: queued writes are rejected on replay; the user is told.)
- Who supports a device with unsynced data?
- What device storage and browser versions must be supported?

## 8. Non-goals

- Making the whole application offline.
- Caching all school records on a device.
- Offline erasure, export, account or administrative actions.
