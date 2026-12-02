import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { Watcher } from '../src/watcher.js';

describe('Watcher: required behaviour (spec section 3)', () => {
    test('target is the original object, get reads through it', () => {
        const obj = { count: 1 };
        const w = new Watcher(obj);
        assert.equal(w.target, obj);
        assert.equal(w.get('count'), 1);
    });

    test('set returns true and emits event with name, watcher, target, then, now', () => {
        const w = new Watcher({ count: 0 });
        const events = [];
        w.watch('count', (e) => events.push(e));

        assert.equal(w.set('count', 2), true);
        assert.equal(events.length, 1);

        const [e] = events;
        assert.equal(e.name, 'count');
        assert.equal(e.watcher, w);
        assert.equal(e.target, w.target);
        assert.equal(e.then, 0);
        assert.equal(e.now, 2);
    });

    test('same value → returns false and no event', () => {
        const w = new Watcher({ count: 2 });
        let calls = 0;
        w.watch('count', () => calls++);
        assert.equal(w.set('count', 2), false);
        assert.equal(calls, 0);
    });

    test('value is already written when listeners run', () => {
        const w = new Watcher({ count: 0 });
        let seen;
        w.watch('count', () => {
            seen = w.get('count');
        });
        w.set('count', 5);
        assert.equal(seen, 5);
    });

    test('listeners run in the order they were registered', () => {
        const w = new Watcher({ a: 0 });
        const order = [];
        w.watch('a', () => order.push(1));
        w.watch('a', () => order.push(2));
        w.watch('a', () => order.push(3));
        w.set('a', 1);
        assert.deepEqual(order, [1, 2, 3]);
    });

    test('this inside normal function listener is the target', () => {
        const w = new Watcher({ a: 0 });
        let self;
        w.watch('a', function () {
            self = this;
        });
        w.set('a', 1);
        assert.equal(self, w.target);
    });

    test('unwatch removes the listener and can be called twice safely', () => {
        const w = new Watcher({ a: 0 });
        let calls = 0;
        const off = w.watch('a', () => calls++);
        off();
        off(); // second call should do nothing
        w.set('a', 1);
        assert.equal(calls, 0);
    });

    test('unwatch only removes its own registration, even if same function was added twice', () => {
        const w = new Watcher({ a: 0 });
        let calls = 0;
        const fn = () => calls++;
        const off1 = w.watch('a', fn);
        w.watch('a', fn); // second registration
        off1();
        w.set('a', 1);
        assert.equal(calls, 1);
    });

    test('listeners passed to constructor work the same as watch()', () => {
        const seen = [];
        const w = new Watcher(
            { a: 0, b: 0 },
            {
                a: (e) => seen.push(['a', e.now]),
                b: (e) => seen.push(['b', e.now]),
            }
        );
        w.set('a', 1);
        w.set('b', 2);
        assert.deepEqual(seen, [
            ['a', 1],
            ['b', 2],
        ]);
    });

    test('raise with no listeners just returns, no error', () => {
        const w = new Watcher({});
        assert.doesNotThrow(() => w.raise('nothing-here'));
    });

    test('raise spreads payload fields, but name/watcher/target cannot be overwritten', () => {
        const w = new Watcher({});
        let got;
        w.watch('saved', (e) => {
            got = e;
        });
        w.raise('saved', { at: 123, name: 'spoofed' });
        assert.equal(got.at, 123);
        assert.equal(got.name, 'saved'); // still the real name
        assert.equal(got.watcher, w);
    });

    test('non-object payload is put under event.payload', () => {
        const w = new Watcher({});
        let got;
        w.watch('tick', (e) => {
            got = e;
        });
        w.raise('tick', 42);
        assert.equal(got.payload, 42);
    });

    test('rejects non-object targets and non-function listeners', () => {
        assert.throws(() => new Watcher(null), TypeError);
        assert.throws(() => new Watcher(5), TypeError);
        assert.throws(() => new Watcher({}).watch('a', 'nope'), TypeError);
    });
});

describe('Watcher: section 6 decisions', () => {
    test('one throwing listener does not stop the others; error still reaches caller', () => {
        const w = new Watcher({ a: 0 });
        const ran = [];
        w.watch('a', () => ran.push(1));
        w.watch('a', () => {
            throw new Error('boom');
        });
        w.watch('a', () => ran.push(3));

        assert.throws(() => w.set('a', 1), /boom/);
        assert.deepEqual(ran, [1, 3]);
        assert.equal(w.get('a'), 1); // value was still written
    });

    test('several failing listeners produce AggregateError', () => {
        const w = new Watcher({ a: 0 });
        w.watch('a', () => {
            throw new Error('one');
        });
        w.watch('a', () => {
            throw new Error('two');
        });
        assert.throws(
            () => w.set('a', 1),
            (err) => err instanceof AggregateError && err.errors.length === 2
        );
    });

    test('listener added during dispatch waits for next event', () => {
        const w = new Watcher({ a: 0 });
        let lateCalls = 0;
        w.watch('a', () => {
            w.watch('a', () => lateCalls++);
        });
        w.set('a', 1);
        assert.equal(lateCalls, 0);
        w.set('a', 2);
        assert.equal(lateCalls, 1);
    });

    test('listener removed during dispatch is not called later in same round', () => {
        const w = new Watcher({ a: 0 });
        let secondCalls = 0;
        let offSecond;
        w.watch('a', () => offSecond());
        offSecond = w.watch('a', () => secondCalls++);
        w.set('a', 1);
        assert.equal(secondCalls, 0);
    });

    test('listener can fix its own property; later listeners only see the final value', () => {
        const w = new Watcher({ count: 0 });
        const rendered = [];

        // clamp negative values to 0
        w.watch('count', (e) => {
            if (e.now < 0) w.set('count', 0);
        });
        w.watch('count', (e) => rendered.push(e.now));

        w.set('count', -1);
        assert.equal(w.get('count'), 0);
        // nested set(0) rendered 0, the outer stale -1 round was aborted
        assert.deepEqual(rendered, [0]);
    });

    test('nested correction is rendered only once with the corrected value', () => {
        const w = new Watcher({ count: 5 });
        const rendered = [];
        w.watch('count', (e) => {
            if (e.now > 10) w.set('count', 10);
        });
        w.watch('count', (e) => rendered.push(e.now));

        w.set('count', 99);
        assert.deepEqual(rendered, [10]);
    });

    test('endless self-trigger throws RangeError instead of hanging forever', () => {
        const w = new Watcher({ n: 0 });
        w.watch('n', () => w.set('n', w.get('n') + 1));
        assert.throws(() => w.set('n', 1), RangeError);
    });

    test('ping-pong between two watchers is also caught', () => {
        const a = new Watcher({ v: 0 });
        const b = new Watcher({ v: 0 });
        a.watch('v', (e) => b.set('v', e.now + 1));
        b.watch('v', (e) => a.set('v', e.now + 1));
        assert.throws(() => a.set('v', 1), RangeError);
    });

    test('NaN → NaN is not considered a change', () => {
        const w = new Watcher({ price: NaN });
        assert.equal(w.set('price', NaN), false);
    });

    test('objects are compared by reference (mutating in place is not detected)', () => {
        const list = [1];
        const w = new Watcher({ list });
        list.push(2);
        assert.equal(w.set('list', list), false);
        assert.equal(w.set('list', [...list]), true);
    });

    test('+0 and -0 are treated as different values', () => {
        const w = new Watcher({ z: 0 });
        assert.equal(w.set('z', -0), true);
    });
});