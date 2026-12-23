# Phase 03: Room server

**Goal:** real matches between real connections, with the server in full control.

**Read:** PRD 5.5, 5.6, 5.8, and the Clocks and Pause rules in section 3. **Delivers:** AC-3.9 (server side), AC-10.2 to AC-10.5.

## Build

1. **`packages/protocol`**: zod schemas for every message in PRD 5.6, with inferred types used on both ends.
2. **Room life cycle** as a typed state machine: `lobby`, `playing`, `paused`, `results`, `closed`. Reject impossible transitions.
3. **Seats and sessions**: join, reconnect by token, host transfer when the host leaves, bots added and removed by the host, spectators after bankruptcy.
4. **Action handling**: validate shape, check seat and revision, roll if needed, call the engine, store the snapshot, then broadcast. In that order.
5. **Deadlines** for turn, auction, trade, debt, disconnect grace, pause and idle cleanup. Keep them in state and point the single alarm at the earliest one. When it fires, process every deadline that has passed, then set the next.
6. **Bot turns**: think for 0.8 to 1.6 s, scheduled through the same deadline list.
7. **Limits**: message size, message rate, origin check, four seats, nickname rules. Close abusive sockets with a clear code.
8. **`tools/loadtest.ts`**: opens N rooms of four bot clients over real sockets and reports latency and errors.

## Watch out

- A Durable Object has one alarm. Setting a second replaces the first.
- Anything held only in memory is gone after hibernation. Rebuild from storage and socket attachments, and test it.
- A code update can drop sockets, so reconnect must work without help from the player.
- Error messages must not reveal deck order or other players' tokens.

## Done when

- Tests in the Workers runtime cover: full match with two sockets, reconnect mid-turn, seat taken over by a bot and returned, every deadline type, host leaving, eviction and restore mid-match
- A tampering test sends forged dice, cash, another player's action, an old revision, a duplicate ID, oversized and malformed messages. All are rejected and state is unchanged.
- `loadtest` with 25 rooms: 95% of actions answered within 150 ms locally, no errors
- Rows written per action measured and at most 2 on average; the number is in `docs/STATUS.md`
- Security review run on `apps/server` and `functions/`, findings fixed
