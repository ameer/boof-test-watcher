# ADR-0008: Store never autosave; app schedule the saves, batch per tick

Status: accepted · Answers task section 6, question 8

## Context
When we should write data to `localStorage`: after every change, or batched?

There is a structural fact that settle half of this: **Store cannot see most changes.** In cafe, a count change happen inside item `Watcher`. Store only see `add`, `delete` and `clear`, and by design (spec say "Store works without knowing the value structure") it dont subscribe to its values. So autosave built into Store would miss exactly the changes that matter.

## Decision
- `Store` expose `save()` and never call it by itself. A test check this.
- App decide when to save. Recommended wiring is microtask batch: every change call `requestSave()`, which schedule one `queueMicrotask(() => store.save())` if none is pending yet.
  - Click "clear cart" set six counts to 0 and change delivery mode, result is one write.
  - Write still happen before browser paint or unload, so nothing lost on refresh.

## Trade-offs we look at
| Option | Cost |
| --- | --- |
| Save on every change, sync | N writes per user action. `JSON.stringify` of whole store each time, and `localStorage` is sync and block main thread. Also write intermediate states. |
| **Microtask batch (we choose this)** | One write per sync burst of changes. If code read storage sync right after a change, it see old value until microtask run, this is rarely relevant. |
| Debounce with `setTimeout` (e.g. 300 ms) | Less writes during fast clicking, but refresh inside the window lose last change. Then you need `pagehide` flush, that bring DOM dependancy into this layer. |
| Save on `pagehide` / `beforeunload` only | Not reliable on mobile, tabs get killed without this events. |

## Consequences
- Batching helper belong to app layer, or small util. It is not in `Store`, so `Store` stay free of scheduling policy and easy to test.
- Inside 1-hour scope, helper exist as `src/save-scheduler.js` with a test, but it is not wired to any UI, section 5 is out of scope.
