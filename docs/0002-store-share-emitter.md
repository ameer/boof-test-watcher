# ADR-0002: Store and Watcher use same Emitter inside; Store is not a Watcher

Status: accepted · Answers task section 6, question 7

## Context
Both class need `watch()` with same rules (order, safe unwatch, error handling, re-entrancy).
Options is: build `Store` on top of `Watcher`, or share something smaller under both.

## Decision
Small internal `Emitter` (`src/emitter.js`) hold all dispatch rules. `Watcher` and `Store` each own one, composition.
`Emitter` is not public API.

## Alternatives we dont take
- **`Store extends Watcher`.** APIs clash: `get(key)` vs `get(prop)`, and `set` mean nothing for a collection. Store is not "a watched plain object".
- **Store hold private `Watcher` and call `raise()` on it.** It works, but every Store event would carry `watcher` and `target` pointing to internal object, and listener `this` would be that hidden target. Internals leak to public event shape.
- **Copy dispatch logic again in Store.** Two copy of error and re-entrancy rules will drift, and section 6 is mostly about this rules.
- **`EventTarget`.** Task allow it, but it swallow listener errors (they go to `reportError`), this conflict with ADR-0001. Also `Event` objects is heavier than the plain `{ name, then, now }` that spec want.

## Consequences
- One place to test dispatch rules. Watcher and Store tests check them thru public API.
- Store events have own shape: `{ name, store, key, value }`, and listener `this` is the store.
