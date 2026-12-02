# ADR-0006: `add` with key that already exist = `delete` then `add`

Status: accepted · Answers task section 6, question 5

## Context
Spec only define events `add`, `delete` and `clear`. Call `add(k, v)` when `k` already exist need a rule.

## Decision
- If value is same (`Object.is`), it is **no-op**: no events, return `this`. Same like `Watcher.set`.
- Else we handle it as `delete(k)` then `add(k, v)`, fire **both** events. Key move to end of insert order, same as explicit delete then add.

## Why
Any listener that only understand `add` and `delete` stay correct, no special case. DOM binding remove old row and build new one. Counter go down then up. With silent replace, or a new `replace` event that nobody listen, those listeners would go out of sync quiet.

## Alternatives we dont take
- **Throw.** Ok maybe for a cart, add same product two times is a bug. But for general collection it is hostile, and `Map.set` already teach everyone to expect upsert.
- **Replace silent and fire `add` with `previous`.** An `add` listener that append a row would make duplicate.
- **New `replace` / `update` event.** It add to spec API, and existing listeners would miss it.
- **Replace but keep original position (like `Map.set`).** Events would say "deleted then added" but order say "never moved", so iteration and events disagree.

## Consequences
- Between the two events, `has(k)` is `false`. A `delete` listener see the store without the key, consistent with real delete.
- Two events instead of one. Fine, this operation is rare.
