// Minimal Storage stand-in: getItem / setItem / removeItem, plus a write counter
// so tests can check how often the Store actually writes.
export function memoryStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    writes: 0,
    getItem(key) {
      return data.has(key) ? data.get(key) : null;
    },
    setItem(key, value) {
      this.writes++;
      data.set(key, String(value));
    },
    removeItem(key) {
      data.delete(key);
    },
  };
}
