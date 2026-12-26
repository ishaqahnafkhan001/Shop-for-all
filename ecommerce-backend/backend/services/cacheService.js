let redisClient = null;
const memoryCache = new Map();

if (process.env.REDIS_URL) {
    try {
        const Redis = require('ioredis');
        redisClient = new Redis(process.env.REDIS_URL, {
            maxRetriesPerRequest: 1,
            enableOfflineQueue: false
        });

        redisClient.on('error', () => {
            console.error('redis_cache_error');
        });
    } catch {
        console.error('redis_cache_initialization_failed');
    }
}

const get = async (key) => {
    if (process.env.REDIS_URL && !redisClient) return null;
    if (redisClient) {
        try {
            const value = await redisClient.get(key);
            return value ? JSON.parse(value) : null;
        } catch {
            console.error('redis_cache_read_failed');
            return null;
        }
    }

    const cached = memoryCache.get(key);
    if (!cached || cached.expiresAt <= Date.now()) {
        memoryCache.delete(key);
        return null;
    }

    return cached.value;
};

const set = async (key, value, ttlSeconds = 60) => {
    if (process.env.REDIS_URL && !redisClient) return;
    if (redisClient) {
        try {
            await redisClient.set(key, JSON.stringify(value), 'EX', ttlSeconds);
            return;
        } catch {
            console.error('redis_cache_write_failed');
            return;
        }
    }

    memoryCache.set(key, {
        value,
        expiresAt: Date.now() + ttlSeconds * 1000
    });
};

const del = async (key) => {
    memoryCache.delete(key);
    if (redisClient) {
        try {
            await redisClient.del(key);
            return;
        } catch {
            console.error('redis_cache_delete_failed');
        }
    }

    memoryCache.delete(key);
};

const delPattern = async (pattern) => {
    const regex = new RegExp(`^${pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')}$`);
    for (const key of memoryCache.keys()) {
        if (regex.test(key)) memoryCache.delete(key);
    }
    if (redisClient) {
        try {
            const stream = redisClient.scanStream({ match: pattern, count: 100 });
            const pipeline = redisClient.pipeline();
            let count = 0;

            for await (const keys of stream) {
                keys.forEach((key) => {
                    pipeline.del(key);
                    count += 1;
                });
            }

            if (count > 0) await pipeline.exec();
            return;
        } catch {
            console.error('redis_cache_pattern_delete_failed');
        }
    }

};

const resetMemoryCacheForTests = () => {
    if (process.env.NODE_ENV !== 'test') {
        throw new Error('Memory cache reset is only available in tests.');
    }
    memoryCache.clear();
};

module.exports = {
    get,
    set,
    del,
    delPattern,
    resetMemoryCacheForTests
};
