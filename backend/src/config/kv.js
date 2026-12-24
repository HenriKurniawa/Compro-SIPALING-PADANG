// Penyimpanan sementara: posisi GPS, pembatas percobaan, dan token yang sudah logout.
// Memakai Redis bila REDIS_URL diisi. Tanpa Redis memakai memori proses (cukup untuk development).
const config = require('./index');

function memoryStore() {
  const data = new Map();
  const live = (key) => {
    const entry = data.get(key);
    if (entry && entry.expiresAt <= Date.now()) data.delete(key);
    return data.get(key);
  };
  const sweeper = setInterval(() => [...data.keys()].forEach(live), 60_000);
  sweeper.unref();
  return {
    async get(key) {
      return live(key)?.value ?? null;
    },
    async mget(keys) {
      return keys.map((key) => live(key)?.value ?? null);
    },
    async set(key, value, ttlSeconds) {
      data.set(key, { value, expiresAt: Date.now() + ttlSeconds * 1000 });
    },
    async del(key) {
      data.delete(key);
    },
    async incr(key, ttlSeconds) {
      const entry = live(key) ?? { value: 0, expiresAt: Date.now() + ttlSeconds * 1000 };
      entry.value += 1;
      data.set(key, entry);
      return entry.value;
    },
    async close() {
      clearInterval(sweeper);
    },
  };
}

function redisStore() {
  const { createClient } = require('redis');
  const client = createClient({ url: config.redisUrl });
  client.on('error', (err) => console.error('Redis:', err.message));
  const ready = client.connect();
  return {
    async get(key) {
      await ready;
      return client.get(key);
    },
    async mget(keys) {
      await ready;
      return keys.length ? client.mGet(keys) : [];
    },
    async set(key, value, ttlSeconds) {
      await ready;
      await client.set(key, value, { EX: ttlSeconds });
    },
    async del(key) {
      await ready;
      await client.del(key);
    },
    async incr(key, ttlSeconds) {
      await ready;
      // SET NX + INCR dalam satu transaksi supaya hitungan selalu punya masa berlaku.
      const [, count] = await client.multi().set(key, 0, { EX: ttlSeconds, NX: true }).incr(key).exec();
      return Number(count);
    },
    async close() {
      await ready;
      await client.close();
    },
  };
}

module.exports = config.redisUrl ? redisStore() : memoryStore();
