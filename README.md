# Watcher & Store (plain javascript)

Small event-driven core: `Watcher` wrap a plain object and announce property changes, `Store` is keyed collection that announce structure changes and persist itself.
No dependencies, no build step, and core dont touch DOM.

**Scope (agreed with interviewer):** task sections 3 (Watcher) and 4 (Store), the section 6 decisions, tests, and docs, in 60 min budget.
Section 5 (cafe cart UI) is **not** built. `index.html` is only smoke page to show core running in browser with real `localStorage`.
See [time-log.md](time-log.md) for time spend on each step, and git history for one commit per step.

## Run

```bash
# tests: Node 20+, nothing to install
node --test          # or: npm test

# browser smoke page (ES modules dont load from file://)
npx serve .          # then open the printed URL
```

## Layout

```
src/emitter.js         internal dispatcher, shared by Watcher and Store (not public API)
src/watcher.js         export class Watcher
src/store.js           export class Store
src/save-scheduler.js  optional: one save per tick (ADR-0008)
tests/                 node:test suites + in-memory storage fake
docs/                  one ADR per section 6 question
index.html             browser smoke page
```

## API notes beyond the spec

| | |
| --- | --- |
| Watcher event | `{ name, watcher, target, then, now }`. `this` in a `function` listener is `target`. |
| `raise(name, payload)` | Plain-object payload is spread into the event. Any other payload go to `event.payload`. `name`, `watcher` and `target` cant be overriden. |
| Store events | `add` / `delete`: `{ name, store, key, value }`. `clear`: `{ name, store, removed: Map }`. `load`: `{ name, store, count }`. `this` is the store. `name` is the **event name**, same like in Watcher events. |
| `sum(fn)` | Throw `TypeError` if `fn` return something that is not a number, or `NaN`. Forgotten `return` should fail loud, not show `NaN` on screen. |
| `save()` / `load()` | Both return `this`. If no `storage` option given, `localStorage` is looked up lazy, so a Store without persist also work in Node. |
| `watch('*', fn)` | Optional part: receive every event, after the specific listeners. |
| `set()` may throw | When a listener throw, the value **is already written** (ADR-0001). |

## Section 6 decisions

Each decision have a full ADR with context, alternatives I rejected, and consequences.

| # | Question | Decision | Rejected | ADR |
| --- | --- | --- | --- | --- |
| 1 | Listener throws | Rest still run. After, one error is rethrow as is, several become `AggregateError`. Value stay written. | Stop at first error (one broken listener stop unrelated ones), swallow + log (hide bugs) | [0001](docs/0001-listener-throw-error.md) |
| 2 | Add or remove during dispatch | Additions wait for next event (we copy the list). Removals take effect immediately (`active` flag). | Live iteration (splice skip listeners), `Set` (same fn cant be register twice) | [0003](docs/0003-copy-listener-on-dispatch.md) |
| 3 | Listener re-set its own prop | Allowed. Nested dispatch run at once, rest of stale outer round is **skipped**, so later listeners never see the dead value. Nesting deeper than 100 levels throw `RangeError`. | Forbid (clamping is legit), queue until the end (break "write first") | [0004](docs/0004-set-inside-set.md) |
| 4 | `===`, `NaN`, objects | `Object.is`: `NaN` equals `NaN`. **`+0` and `-0` count as different** (documented). Objects compare by reference, so treat values as immutable. | Deep equal (cost, cycles, hide mutation bugs) | [0005](docs/0005-equal-by-object-is.md) |
| 5 | `add` with a key that already exist | Same value: no-op. Else `delete` + `add` events, and key move to the end. | Throw, silent replace, a new `replace` event | [0006](docs/0006-add-when-key-exist.md) |
| 6 | `load()` on a store that is not empty | Merge: `deserialize` decide. Normal events fire, then one `load` event. `save()` during load wait (R10 is handled in the core). | Replace (cafe menu would vanish), mute events | [0007](docs/0007-load-merge-save-later.md) |
| 7 | Store events: Watcher or own? | Shared internal `Emitter`. Store is not a Watcher. | `extends Watcher` (API clash), private Watcher (leak `watcher`/`target`), `EventTarget` (swallow errors) | [0002](docs/0002-store-share-emitter.md) |
| 8 | When to save | Store never autosave; it cant even see changes inside its values. App batch saves per microtask (`createSaveScheduler`). | Sync save per change (N blocking writes), debounce (lose data on refresh) | [0008](docs/0008-save-not-auto.md) |

## Tests: what and why

- **Spec contract** (`describe('…required behaviour')`): every numbered rule in sections 3 and 4, written so a hidden test suite checking same contract should agree with it.
- **Section 6 decisions:** each ADR have tests named after it, so a decision cant drift from the code without a test fail.
- **Persistence** use in-memory storage fake that count writes. That let tests check how *often* storage is written (R10 deferral and the batching), not only *what* is written.
- **Cart-shaped fixtures** (Watcher items with `count`/`price`, and a `deserialize` that update existing items) cover the R10 round trip at core level. R3, R6 and R7 belong to cart logic in section 5, which is out of scope.

## With more time

1. Section 5: a `cart-model.js` with no DOM (items Store, `delivery` Watcher, `totals` Watcher, rules R1 to R10 as listeners) with Node tests, then a thin `cart-view.js` that only touch the DOM inside listeners.
2. A `batch(fn)` helper that pause derived recompute (totals) during multi-item operations like "clear cart". Currently each item change recompute totals. Saves are already batched.
3. Optional `equals` option for Watcher, if some use case for structural equal show up.
4. JSDoc types plus a `// @ts-check` pass. TypeScript is not allowed, but the checker can still read JS.

## Known limitations

- `+0` and `-0` are different values for `set()` (ADR-0005).
- Mutate an object in place and then call `set` with same reference fire nothing (ADR-0005).
- A property literally named `'*'` collide with the wildcard: its listeners also receive every event.
- The depth limit (100) apply per emitter, so a legit cascade deeper than that would be cut off.
- If `deserialize` fail partway thru `load()`, memory hold a partly restored store. Storage is left intact (ADR-0007).
- `index.html` is a manual smoke page, no automated browser test.
