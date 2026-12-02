# ADR-0007: `load()` merge thru `deserialize`, emit `load` one time, `save()` wait

Status: accepted · Answers task section 6, question 6, and covers rule R10

## Context
`load()` maybe run on a store that already have data. In cafe case, store is first filled with menu (six items with count 0), and `load` only restore counts.
R10 also say half-finished restore must never overwrite the saved data.

## Decision
1. **Merge, caller decide.** `load()` dont clear the store. It pass each record, in order, to `deserialize(record, store)`, and user code decide add, update or ignore. Task give this choice to `deserialize` explicit. If caller want full replace, they call `store.clear()` before `load()`.
2. **Events.** What `deserialize` do fire normal events (`add`, or item Watcher own events). After every record applied success, one `load` event fire with `{ count }`, so UI know restore is done.
3. **Bad data.** Missing data, broken JSON, or JSON that is not array: no throw, no events, store not touched. A storage that *throws* (for exemple `SecurityError`) we rethrow, because that is broken environment, not "no data".
4. **R10 inside the core.** While `load()` run, calls to `save()` are not executed; only a flag is set. When load end success, store save once.
   If some `deserialize` throw, remaining records still applied (same idea like ADR-0001), error we rethrow, and deferred save is **droped**. Storage is now the only intact copy, so we keep it.

## Alternatives we dont take
- **Replace (clear, then apply).** For cafe, menu would disappear, and `deserialize` would have to rebuild items from records, record dont have enough data for that.
- **Mute events during load.** Totals and DOM rows would need seperate "full refresh" path, task forbid this.
- **Leave R10 to the app** (for exemple `isLoading` flag in cart code). Work until someone add second autosave listener and forget the flag. Solve it inside `save()` protect every caller.
- **Stop at first bad record.** One corrupt record would lose everything after it.

## Consequences
- If loading fail partway, in-memory store is partly restored, but storage is not changed. Next success `save()` overwrite storage, this is expected because then user already did something new.
- `save()` called during load return without writing. Documented in JSDoc.
