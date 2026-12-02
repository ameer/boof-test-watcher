import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { Store } from '../src/store.js';
import { Watcher } from '../src/watcher.js';
import { memoryStorage } from './helpers/memory-storage.js';

const collect = (store, name) => {
  const events = [];
  store.watch(name, (e) => events.push(e));
  return events;
};

describe('Store: collection API (spec section 4)', () => {
  test('add returns this, emits add { name, key, value }', () => {
    const s = new Store('t', { storage: memoryStorage() });
    const events = collect(s, 'add');
    assert.equal(s.add(1, 'a'), s);
    assert.equal(events.length, 1);
    assert.equal(events[0].name, 'add');
    assert.equal(events[0].key, 1);
    assert.equal(events[0].value, 'a');
    assert.equal(events[0].store, s);
  });

  test('get / has / size', () => {
    const s = new Store('t').add('x', 1).add('y', 2);
    assert.equal(s.get('x'), 1);
    assert.equal(s.has('y'), true);
    assert.equal(s.has('z'), false);
    assert.equal(s.size, 2);
  });

  test('delete emits the removed value; unknown key emits nothing', () => {
    const s = new Store('t').add('x', 10);
    const events = collect(s, 'delete');
    assert.equal(s.delete('nope'), s);
    assert.equal(events.length, 0);
    s.delete('x');
    assert.equal(events.length, 1);
    assert.equal(events[0].key, 'x');
    assert.equal(events[0].value, 10);
    assert.equal(s.has('x'), false);
  });

  test('clear emits once, not per item; empty clear emits nothing', () => {
    const s = new Store('t').add(1, 'a').add(2, 'b').add(3, 'c');
    const cleared = collect(s, 'clear');
    const deleted = collect(s, 'delete');
    s.clear();
    assert.equal(cleared.length, 1);
    assert.equal(deleted.length, 0);
    assert.equal(cleared[0].removed.size, 3);
    assert.equal(s.size, 0);
    s.clear();
    assert.equal(cleared.length, 1);
  });

  test('forEach iterates in insertion order with (value, key)', () => {
    const s = new Store('t').add('b', 2).add('a', 1).add('c', 3);
    const seen = [];
    s.forEach((v, k) => seen.push([k, v]));
    assert.deepEqual(seen, [['b', 2], ['a', 1], ['c', 3]]);
  });

  test('sum and any', () => {
    const s = new Store('t')
      .add(1, { count: 2, price: 85_000 })
      .add(2, { count: 1, price: 120_000 });
    assert.equal(s.sum((v) => v.count * v.price), 290_000);
    assert.equal(new Store('t').sum(() => 1), 0);
    assert.equal(s.any((v) => v.price > 100_000), true);
    assert.equal(s.any((v, k) => k === 99), false);
  });

  test('sum throws on non-number callback results (e.g. a forgotten return)', () => {
    const s = new Store('t').add(1, { count: 1 });
    assert.throws(() => s.sum((v) => { v.count; }), TypeError);
    assert.throws(() => s.sum(() => NaN), TypeError);
  });

  test('multiple listeners and unwatch', () => {
    const s = new Store('t');
    let a = 0;
    let b = 0;
    const offA = s.watch('add', () => a++);
    s.watch('add', () => b++);
    s.add(1, 1);
    offA();
    offA();
    s.add(2, 2);
    assert.deepEqual([a, b], [1, 2]);
  });

  test('works with Watcher values without knowing their shape', () => {
    const s = new Store('t')
      .add(1, new Watcher({ count: 2, price: 10 }))
      .add(2, new Watcher({ count: 0, price: 99 }));
    assert.equal(s.sum((w) => w.get('count') * w.get('price')), 20);
    assert.equal(s.any((w) => w.get('count') > 0), true);
  });
});

describe('Store: section 6 decisions', () => {
  test('add on an existing key = delete(old) + add(new), key moves to the end', () => {
    const s = new Store('t').add('a', 1).add('b', 2);
    const log = [];
    s.watch('delete', (e) => log.push(['delete', e.key, e.value]));
    s.watch('add', (e) => log.push(['add', e.key, e.value]));
    s.add('a', 100);
    assert.deepEqual(log, [['delete', 'a', 1], ['add', 'a', 100]]);
    assert.equal(s.get('a'), 100);
    const keys = [];
    s.forEach((_, k) => keys.push(k));
    assert.deepEqual(keys, ['b', 'a']);
  });

  test('re-adding the same value is a no-op', () => {
    const v = { x: 1 };
    const s = new Store('t').add('a', v);
    const events = [...collect(s, 'add'), ...collect(s, 'delete')];
    s.add('a', v);
    assert.equal(events.length, 0);
  });

  test('applies to Store too: failing listener does not stop the rest', () => {
    const s = new Store('t');
    let ran = false;
    s.watch('add', () => { throw new Error('ui broke'); });
    s.watch('add', () => { ran = true; });
    assert.throws(() => s.add(1, 1), /ui broke/);
    assert.equal(ran, true);
    assert.equal(s.has(1), true);
  });
});

describe('Store: persistence', () => {
  const cartOptions = (storage) => ({
    storage,
    serialize: (item, key) => (item.get('count') > 0 ? { id: key, count: item.get('count') } : null),
    deserialize: (record, store) => {
      const item = store.get(record.id);
      if (item) item.set('count', record.count); // unknown ids are ignored
    },
  });
  const menu = (store) => store
    .add(1, new Watcher({ count: 0, price: 85_000 }))
    .add(2, new Watcher({ count: 0, price: 120_000 }))
    .add(3, new Watcher({ count: 0, price: 95_000 }));

  test('save writes a JSON array, skipping null/undefined/false records', () => {
    const storage = memoryStorage();
    const s = new Store('mixed', {
      storage,
      serialize: (v, k) => (k === 'a' ? null : k === 'b' ? undefined : k === 'c' ? false : { k, v }),
    });
    s.add('a', 1).add('b', 2).add('c', 3).add('d', 4).save();
    assert.deepEqual(JSON.parse(storage.getItem('mixed')), [{ k: 'd', v: 4 }]);
  });

  test('save on an empty store (or all skipped) writes []', () => {
    const storage = memoryStorage();
    new Store('empty', { storage }).save();
    assert.equal(storage.getItem('empty'), '[]');
  });

  test('round trip: counts are restored onto existing items, totals are derived', () => {
    const storage = memoryStorage();
    const first = menu(new Store('cart', cartOptions(storage)));
    first.get(1).set('count', 2);
    first.get(3).set('count', 1);
    first.save();
    assert.deepEqual(JSON.parse(storage.getItem('cart')), [{ id: 1, count: 2 }, { id: 3, count: 1 }]);

    // "refresh": a fresh store built from the menu, then load
    const second = menu(new Store('cart', cartOptions(storage)));
    second.load();
    assert.equal(second.get(1).get('count'), 2);
    assert.equal(second.get(2).get('count'), 0);
    assert.equal(second.sum((w) => w.get('count') * w.get('price')), 2 * 85_000 + 95_000);
  });

  test('load passes records to deserialize in order and emits load once', () => {
    const storage = memoryStorage({ k: JSON.stringify([{ n: 1 }, { n: 2 }, { n: 3 }]) });
    const seen = [];
    const s = new Store('k', { storage, deserialize: (r, store) => { seen.push(r.n); assert.equal(store, s); } });
    const loads = collect(s, 'load');
    s.load();
    assert.deepEqual(seen, [1, 2, 3]);
    assert.equal(loads.length, 1);
    assert.equal(loads[0].count, 3);
  });

  for (const [label, raw] of [
    ['no data', undefined],
    ['broken JSON', '{not json'],
    ['JSON that is not an array', '{"id":1}'],
  ]) {
    test(`load with ${label}: no throw, store untouched`, () => {
      const storage = memoryStorage(raw === undefined ? {} : { cart: raw });
      const s = menu(new Store('cart', cartOptions(storage)));
      const events = [...collect(s, 'add'), ...collect(s, 'load')];
      assert.doesNotThrow(() => s.load());
      assert.equal(s.size, 3);
      assert.equal(s.sum((w) => w.get('count')), 0);
      assert.equal(events.length, 0);
    });
  }

  test('save() triggered by listeners during load is deferred to one write at the end', () => {
    const storage = memoryStorage({ cart: JSON.stringify([{ id: 1, count: 2 }, { id: 2, count: 5 }]) });
    const s = menu(new Store('cart', cartOptions(storage)));
    const before = storage.writes;
    // naive "autosave on every change" wiring
    s.forEach((item) => item.watch('count', () => {
      // at this moment the store is half restored
      s.save();
    }));
    s.load();
    assert.equal(storage.writes - before, 1, 'one write, after load finished');
    assert.deepEqual(JSON.parse(storage.getItem('cart')), [{ id: 1, count: 2 }, { id: 2, count: 5 }]);
  });

  test('if deserialize fails midway, stored data is not overwritten and the error surfaces', () => {
    const original = JSON.stringify([{ id: 1, count: 2 }, { id: 'bad' }, { id: 3, count: 4 }]);
    const storage = memoryStorage({ cart: original });
    const s = menu(new Store('cart', {
      ...cartOptions(storage),
      deserialize: (r, store) => {
        if (r.id === 'bad') throw new Error('bad record');
        store.get(r.id).set('count', r.count);
        store.save();
      },
    }));
    assert.throws(() => s.load(), /bad record/);
    assert.equal(storage.getItem('cart'), original);
    assert.equal(s.get(3).get('count'), 4, 'good records after the bad one are still applied');
  });

  test('Store has no autosave; nothing is written until save()', () => {
    const storage = memoryStorage();
    const s = new Store('x', { storage }).add(1, 1).add(2, 2).delete(1);
    assert.equal(storage.writes, 0);
  });

  test('a failing storage is not mistaken for "no data": the error surfaces', () => {
    const s = new Store('x', { storage: { getItem() { throw new Error('disk gone'); }, setItem() {}, removeItem() {} } });
    assert.throws(() => s.load(), /disk gone/);
  });

  test('constructor validates name and callbacks', () => {
    assert.throws(() => new Store(''), TypeError);
    assert.throws(() => new Store('x', { serialize: 'no' }), TypeError);
  });
});
