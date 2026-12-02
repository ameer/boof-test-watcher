# ADR-0004: Set inside set is allowed; old round we cut; depth limit catch loops

Status: accepted · Answers task section 6, question 3

## Context
A listener of `count` maybe `set('count', …)` again, for exemple to clamp value to `>= 0`.
Sync dispatch mean nested `set` notify everyone while outer dispatch is only half done.
If we do nothing, listeners after the clamping one run two times, and second call have the **stale** value:

```
set(-1) → [clamp] → set(0) → [clamp, render(0)] → back in outer round → render(-1)   ✗
```

## Decision
1. Re-entrant `set` is allowed. Nested dispatch run immediately, sync.
2. Each property have a version counter. After each listener, outer dispatch check if property change again. If yes, rest of outer round we **skip**, because those listeners already got notified with newer value.
   Result: `render` run once, with `0`.
3. Nested dispatch deeper than 100 levels on one emitter throw `RangeError` that name the event. Real loop (`n → n+1`, or ping-pong between two watchers) fail loud instead of freeze the tab.
4. Cases that converge already safe because equal check (`set` to same value return `false` and stop the chain).

## Alternatives we dont take
- **Forbid re-entrant set (throw).** Clamping or normalise inside listener is legit pattern, and spec expect cascades.
- **Queue nested sets until outer dispatch end.** Listeners would see event order change, and `get()` right after `set()` inside listener would not show new value. That break "write first" from reader side.
- **No depth limit.** Infinite loop become stack overflow in best case, or hung UI.

## Consequences
- Listeners registered after the one that re-set never see the in-between value. This is intended: it was never stable state.
- Limit is per emitter, so a long but legit chain of more than 100 nested levels would trip it. Unrealistic for UI state, and limit is one constant.
- `raise()` custom events dont use the stale check, they have no value to compare.
