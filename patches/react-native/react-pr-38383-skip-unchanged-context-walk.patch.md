## ReactFabric-{prod,profiling,dev}.js Patch - Skip the context propagation walk when no provider changed

React 19's lazy context propagation calls `propagateParentContextChanges`
every time a fiber bails out with no work in its subtree. The function walks
`.return` up to the root, comparing every context provider's new value with
its committed one. Ancestors on the path to an update never get the
`DidPropagateContext` flag that would stop the walk early, and any ancestor
that read a context carries `NeedsPropagation`, which disables that stop. So
in practice every bailout walks to the root.

In social-app's feed each VirtualizedList commit (~15 per second while
scrolling) bails out ~17 cells plus ~29 siblings of the fibers on the path to
the list. A cell sits 336 fibers deep, 202 of them context providers. On the
feed bench that is ~14,300 walks and ~3.9 M fiber visits per 20 s scroll, and
none of them finds a changed provider.

Port of https://github.com/react/react/pull/38383 (open). It keeps a stack
cursor with the number of `ContextProvider` fibers on the provider stack whose
value differs from their committed value. `pushProvider` pushes it and
`popProvider` pops it, so it follows every path that already balances
`valueCursor`: begin, early bailout, complete, unwind on throw and interrupted
work. Every ancestor provider of a fiber in its begin phase is on that stack,
so when the count is 0 and no host transition provider is on the stack, the
walk can't collect anything. `propagateParentContextChanges` then sets
`DidPropagateContext` and returns early. Otherwise the walk runs unchanged.
React Native never pushes a host transition provider (that is `<form>` state
in react-dom), so for us the check is the count alone.

The port is line-for-line the upstream change, in the compiled renderer's
shape: the count is pushed before `valueCursor` and popped after it (and after
`renderer2CursorDEV` in DEV, which also passes the fiber for DEV's pop checks).

Measured on an iPhone 14 (Release, feed bench `constant-2000-long`: 40,000 pt
at 2,000 pt/s for 20 s; medians of 5 interleaved cold launches, [min–max]):

| per 20 s scroll | stock | this patch |
|---|---:|---:|
| `propagateParentContextChanges` self (ms, Hermes profiler) | 509 [489–557] | 1 [0–3] |
| `pushProvider` + `popProvider` self (ms) | 18 [16–30] | 37 [24–44] |
| render phase, `performUnitOfWork` inclusive (ms) | 2,649 [2,580–2,732] | 2,300 [2,272–2,334] |
| JS thread instructions (M, CPU Counters) | 15,071 [14,974–15,123] | 13,075 [13,022–13,235] |
| JS thread cycles (M) | 6,788 [6,774–6,822] | 6,224 [6,164–6,238] |
| process instructions (M) | 35,061 [34,794–35,125] | 32,996 [32,933–33,344] |
| main thread instructions (M) | 7,419 [7,380–7,450] | 7,414 [7,404–7,498] |
| dropped frames | 1 [0–2] | 0 [0–2] |

That is 13% fewer JS instructions and 8% fewer JS cycles. The main thread and
frame rate don't change: the feed already holds 60 fps on this phone, so here
the saving shows up as JS thread CPU, not frames.

A bench build with an alternative fix (marking fibers after a walk finds
nothing, so later walks stop early) measured the same within noise (JS
instructions 13,144 [13,128–13,234] M). We ship this one because it is smaller
and tracks an open upstream PR. In counting mode, all
~14,300 walks per scroll were skipped. Over a whole run, startup included, the
cursor matched the actual number of changed providers on the fiber's
`.return` path for all ~16,500 calls, including the 59–69 where a provider
above had changed.

Related upstream: https://github.com/react/react/issues/38696,
https://github.com/react/react/pull/37300,
https://github.com/react/react/pull/38695.

**TODO: Remove this once the React renderer synced into React Native includes
https://github.com/react/react/pull/38383 (or another fix for the walk). The
renderer files are regenerated on every React Native release, so re-port this
on each bump until then.**
