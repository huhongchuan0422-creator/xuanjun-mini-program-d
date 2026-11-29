/**
 * 离线优先缓存层（L1 内存 + L2 本地存储，TTL + 三种策略）
 * 适用：列表/详情/配置等可缓存接口，弱网秒开、断网可用。
 * 用法：
 *   const { withCache, cacheFirst, networkFirst, staleWhileRevalidate } = require('../../modules/cache')
 *   // 缓存优先（命中即返，过期再后台刷新）
 *   withCache('goods:123', () => request({ url: '/goods/123' }), { ttl: 60000, strategy: cacheFirst })
 *   // 网络优先（失败回退缓存）
 *   withCache('profile', fetchProfile, { strategy: networkFirst })
 */
const MEM = new Map(); // L1 内存

function readL2(key) {
  try {
    const raw = wx.getStorageSync(key);
    if (!raw) return null;
    const obj = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!obj || !('v' in obj)) return null;
    if (obj.e && Date.now() > obj.e) return { expired: true, v: obj.v };
    return { expired: false, v: obj.v };
  } catch (e) {
    return null;
  }
}

function writeL2(key, val, ttl) {
  try {
    wx.setStorageSync(key, JSON.stringify({ v: val, e: ttl ? Date.now() + ttl : 0 }));
  } catch (e) {
    /* 存储满/隐私限制时静默降级 */
  }
}

function getMemory(key) {
  const hit = MEM.get(key);
  if (hit && (!hit.e || Date.now() <= hit.e)) return hit.v;
  if (hit) MEM.delete(key);
  return undefined;
}

function setMemory(key, val, ttl) {
  MEM.set(key, { v: val, e: ttl ? Date.now() + ttl : 0 });
}

// 三种缓存策略
function cacheFirst(key, fetcher, ttl, onStale) {
  const mem = getMemory(key);
  if (mem !== undefined) return Promise.resolve(mem);
  const l2 = readL2(key);
  if (l2 && !l2.expired) {
    setMemory(key, l2.v, ttl);
    return Promise.resolve(l2.v);
  }
  return fetcher().then((data) => {
    setMemory(key, data, ttl);
    writeL2(key, data, ttl);
    return data;
  });
}

function networkFirst(key, fetcher, ttl, onStale) {
  return fetcher()
    .then((data) => {
      setMemory(key, data, ttl);
      writeL2(key, data, ttl);
      return data;
    })
    .catch((err) => {
      const mem = getMemory(key);
      if (mem !== undefined) return mem;
      const l2 = readL2(key);
      if (l2) return l2.v;
      throw err;
    });
}

function staleWhileRevalidate(key, fetcher, ttl) {
  const mem = getMemory(key);
  const l2 = readL2(key);
  const cached = mem !== undefined ? mem : l2 ? l2.v : undefined;
  if (cached !== undefined) {
    setMemory(key, cached, ttl);
    // 后台静默刷新
    fetcher()
      .then((data) => {
        setMemory(key, data, ttl);
        writeL2(key, data, ttl);
      })
      .catch(() => {});
    return Promise.resolve(cached);
  }
  return fetcher().then((data) => {
    setMemory(key, data, ttl);
    writeL2(key, data, ttl);
    return data;
  });
}

const STRATEGY = { cacheFirst, networkFirst, staleWhileRevalidate };

/**
 * 统一入口
 * @param {string} key 缓存键
 * @param {Function} fetcher 返回 Promise 的取数函数
 * @param {Object} opt { ttl:number(ms), strategy:Function }
 */
function withCache(key, fetcher, opt) {
  const o = opt || {};
  const ttl = o.ttl || 0;
  const strategy = o.strategy || cacheFirst;
  return strategy(key, fetcher, ttl);
}

function invalidate(key) {
  MEM.delete(key);
  try {
    wx.removeStorageSync(key);
  } catch (e) {}
}

function clearAll() {
  MEM.clear();
  // 仅清本仓库前缀的键，避免误删其它存储
  try {
    const info = wx.getStorageInfoSync();
    info.keys.forEach((k) => {
      if (k.indexOf('cache:') === 0) wx.removeStorageSync(k);
    });
  } catch (e) {}
}

module.exports = {
  withCache,
  cacheFirst,
  networkFirst,
  staleWhileRevalidate,
  invalidate,
  clearAll,
  STRATEGY
};
