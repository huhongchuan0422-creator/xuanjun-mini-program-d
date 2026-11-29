#!/usr/bin/env node
/**
 * e2e-api-check.js —— 第一阶段展示版本地 API 端到端实测（零第三方依赖）
 * 负责人：范明律（质量合规）。用法：node tools/e2e-api-check.js
 * 行为：自启 admin/server.js（LOCAL_PORT=3199）→ 逐项实测 → 还原 admin/data/state.json → 停止服务。
 * 绝不遗留监听进程；不访问网络/云；不改任何业务代码。
 */
'use strict';
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const PORT = 3199;
const SERVER = path.join(ROOT, 'admin', 'server.js');
const STATE_FILE = path.join(ROOT, 'admin', 'data', 'state.json');
const BASE = 'http://127.0.0.1:' + PORT;

const results = [];
function check(id, name, pass, detail) {
  results.push({ id, name, pass: !!pass, detail: String(detail || '') });
}

async function call(method, urlPath, body) {
  const init = { method, headers: {} };
  if (body !== undefined) {
    init.headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(body);
  }
  const res = await fetch(BASE + urlPath, init);
  const raw = await res.text();
  let json = null;
  try { json = JSON.parse(raw); } catch (e) { /* 保留原文 */ }
  return { status: res.status, raw, json };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitReady(child) {
  for (let i = 0; i < 50; i++) {
    if (child.exitCode !== null) throw new Error('服务进程提前退出，exitCode=' + child.exitCode);
    try {
      const r = await fetch(BASE + '/api/session', { signal: AbortSignal.timeout(800) });
      if (r.ok) return true;
    } catch (e) { /* 尚未监听 */ }
    await sleep(100);
  }
  throw new Error('服务在 5 秒内未就绪');
}

async function stopChild(child) {
  if (!child || child.exitCode !== null) return;
  await new Promise((resolve) => {
    let done = false;
    const finish = () => { if (!done) { done = true; clearTimeout(timer); resolve(); } };
    const timer = setTimeout(() => { try { child.kill('SIGKILL'); } catch (e) {} }, 2500);
    child.once('exit', finish);
    try { child.kill('SIGTERM'); } catch (e) { finish(); }
  });
}

(async () => {
  const backup = fs.existsSync(STATE_FILE) ? fs.readFileSync(STATE_FILE) : null;
  let child = null;
  const serverLog = [];
  try {
    child = spawn(process.execPath, [SERVER], {
      cwd: ROOT,
      env: Object.assign({}, process.env, { LOCAL_PORT: String(PORT) }),
      stdio: ['ignore', 'pipe', 'pipe']
    });
    child.stdout.on('data', (d) => serverLog.push(String(d)));
    child.stderr.on('data', (d) => serverLog.push('[stderr] ' + String(d)));
    await waitReady(child);

    // ---- 2.1 三份公开响应字节一致 ----
    const q = '/api/display/store?storeId=AXSC-001&productId=SYN-P001';
    const [home, rec, store] = await Promise.all([
      call('GET', '/api/display/home'),
      call('GET', '/api/display/recommend'),
      call('GET', q)
    ]);
    const same = home.raw === rec.raw && rec.raw === store.raw;
    check('API-01', '三接口 GET 字节一致 + 200',
      same && home.status === 200 && rec.status === 200 && store.status === 200,
      'status=' + home.status + '/' + rec.status + '/' + store.status
      + '；字节长度=' + home.raw.length + '/' + rec.raw.length + '/' + store.raw.length
      + '；完全一致=' + same
      + '；响应含 storeId=AXSC-001=' + home.raw.includes('AXSC-001')
      + ' productId=SYN-P001=' + home.raw.includes('SYN-P001'));
    check('API-02', '公开载荷合成标注与价格库存占位',
      home.json && home.json.success === true && home.json.data && home.json.data.synthetic === true
      && home.json.data.product && home.json.data.product.price === null
      && home.json.data.product.stock === null,
      'success=' + (home.json && home.json.success) + ' synthetic=' + (home.json && home.json.data && home.json.data.synthetic)
      + ' price=' + (home.json && home.json.data && home.json.data.product && home.json.data.product.price)
      + ' stock=' + (home.json && home.json.data && home.json.data.product && home.json.data.product.stock));

    // ---- 2.1b 前端合入/回退安全（直接执行纯模块 seed.js，非走查）----
    let seedMod = null;
    try { seedMod = require(path.join(ROOT, 'miniprogram', 'utils', 'seed.js')); } catch (e) {}
    if (!seedMod || typeof seedMod.applyRemoteDisplay !== 'function') {
      check('MRG-00', 'seed.applyRemoteDisplay 可加载', false, '无法 require 或缺少函数：' + (e && e.message));
    } else {
      const base = seedMod.getSeedStore();
      // 用真实 API 响应作为 remote 载荷
      const merged = seedMod.applyRemoteDisplay(home.json, base);
      const idKept = merged.storeId === 'AXSC-001' && merged.product.id === 'SYN-P001';
      const priceKept = merged.product.price === 'SYN' && merged.product.stock === 'SYN';
      const textMerged = merged.product.priceText === home.json.data.product.priceText
        && merged.product.stockText === home.json.data.product.stockText
        && merged.product.title === home.json.data.product.name
        && merged.storeName === home.json.data.store.storeName;
      check('MRG-01', 'remote 有值：合入文案但 ID/合成价不被污染',
        idKept && priceKept && textMerged,
        'ID保持=' + idKept + ' 合成价保持=' + priceKept + ' 文案合入=' + textMerged
        + '；合入后 priceText=' + merged.product.priceText + ' price=' + merged.product.price);

      // 恶意/越界载荷尝试篡改 ID 与价格，必须被忽略
      const evil = {
        success: true,
        data: {
          displayStatus: 'published',
          store: { storeId: 'OTHER-001', storeName: 'evil-store', description: 'evil-desc' },
          product: { productId: 'REAL-999', name: 'evil-name', price: 99999, stock: 888,
            priceText: '¥99999 真实价', stockText: '现货888' }
        }
      };
      const evilMerged = seedMod.applyRemoteDisplay(evil, base);
      check('MRG-02', '恶意载荷无法污染 ID/真实价格',
        evilMerged.storeId === 'AXSC-001' && evilMerged.product.id === 'SYN-P001'
        && evilMerged.product.price === 'SYN' && evilMerged.product.stock === 'SYN',
        'storeId=' + evilMerged.storeId + ' product.id=' + evilMerged.product.id
        + ' price=' + evilMerged.product.price + ' stock=' + evilMerged.product.stock
        + '（文案可更新：storeName=' + evilMerged.storeName + '）');

      // null / 失败 / 结构缺失 → 原样返回 seed
      const casesNull = [null, undefined, {}, { success: false, data: {} },
        { success: true, data: null }, { success: true, data: { store: {} } }];
      const allFallback = casesNull.every((p) => {
        const m = seedMod.applyRemoteDisplay(p, base);
        return m === base || (m.storeId === base.storeId && m.product.id === base.product.id
          && m.product.price === base.product.price && m.product.priceText === base.product.priceText);
      });
      check('MRG-03', 'remote 为 null/失败/结构缺失时原样回退 seed 保首屏', allFallback,
        '6 种异常载荷全部回退=' + allFallback + '；seed 未变化 priceText=' + base.product.priceText);
    }

    // ---- 2.2 guest 写 403 ----
    const guestWrite = await call('PUT', '/api/admin/store', { storeName: '蜜柚店' });
    check('API-03', 'guest 写操作 403', guestWrite.status === 403 && guestWrite.json && guestWrite.json.success === false,
      'HTTP=' + guestWrite.status + ' errcode=' + (guestWrite.json && guestWrite.json.errcode) + ' body=' + guestWrite.raw.slice(0, 120));

    // ---- 2.3 merchant 同源读写 200 ----
    const mLogin = await call('POST', '/api/login', { role: 'merchant' });
    const mRead = await call('GET', '/api/display/home');
    const mWrite = await call('PUT', '/api/admin/store', { storeName: '蜜柚店' });
    check('API-04', 'merchant 同源读 200', mLogin.status === 200 && mRead.status === 200,
      'login=' + mLogin.status + ' read=' + mRead.status
      + ' role=' + (mLogin.json && mLogin.json.data && mLogin.json.data.role));
    check('API-05', 'merchant 同源写 200', mWrite.status === 200 && mWrite.json && mWrite.json.success === true,
      'HTTP=' + mWrite.status + ' body=' + mWrite.raw.slice(0, 120));

    // ---- 2.4 merchant 传 OTHER-001 403 ----
    const mOther = await call('PUT', '/api/admin/store', { storeId: 'OTHER-001', storeName: '越权改名' });
    const mOtherQuery = await call('GET', '/api/display/store?storeId=OTHER-001&productId=SYN-P001');
    check('API-06', 'merchant 传 OTHER-001 403', mOther.status === 403 && mOtherQuery.status === 403,
      '写 OTHER-001 HTTP=' + mOther.status + '；查 OTHER-001 HTTP=' + mOtherQuery.status
      + '；写body=' + mOther.raw.slice(0, 100));

    // ---- 2.5 ops 越权 403（仅 display:status:write 放行）----
    const oLogin = await call('POST', '/api/login', { role: 'ops' });
    const oWriteStore = await call('PUT', '/api/admin/store', { storeName: '蜜柚店' });
    const oWriteProduct = await call('PUT', '/api/admin/product', { name: '越权改名' });
    const oStatus = await call('PUT', '/api/admin/display/status', { displayStatus: 'draft' });
    check('API-07', 'ops 越权写店铺/商品 403', oLogin.status === 200 && oWriteStore.status === 403 && oWriteProduct.status === 403,
      'login=' + oLogin.status + ' store写=' + oWriteStore.status + ' product写=' + oWriteProduct.status);
    check('API-08', 'ops 允许改展示状态 200', oStatus.status === 200,
      'HTTP=' + oStatus.status + ' body=' + oStatus.raw.slice(0, 100));

    // ---- 审计日志脱敏（F-02/F-03/F-04 动态实测）----
    const audit = await call('GET', '/api/admin/audit');
    const auditRaw = audit.raw;
    const phoneRe = /1[3-9]\d{9}/;
    const hasBase64 = /data:image\/[a-z]+;base64/i.test(auditRaw);
    const hasSecret = /AppSecret|app_secret|api[_-]?key|sk-[A-Za-z0-9]{16}/i.test(auditRaw);
    check('API-09', '审计日志无手机号原文/无图片原图/无密钥',
      audit.status === 200 && !phoneRe.test(auditRaw) && !hasBase64 && !hasSecret,
      'HTTP=' + audit.status + ' 手机号原文=' + phoneRe.test(auditRaw)
      + ' 图片base64=' + hasBase64 + ' 密钥痕迹=' + hasSecret
      + ' 字段示例=' + (audit.json && audit.json.data && audit.json.data.items && audit.json.data.items[0]
        ? JSON.stringify(audit.json.data.items[0]).slice(0, 220) : '(无记录)'));

    // ---- 过期态 403 ----
    const expiredLogin = await call('POST', '/api/login', { role: 'merchant', simulateExpired: true });
    const expiredWrite = await call('PUT', '/api/admin/store', { storeName: '蜜柚店' });
    check('API-10', '过期态写 403', expiredLogin.status === 200 && expiredWrite.status === 403,
      'login=' + expiredLogin.status + ' status=' + (expiredLogin.json && expiredLogin.json.data && expiredLogin.json.data.status)
      + ' 过期写=' + expiredWrite.status + ' body=' + expiredWrite.raw.slice(0, 100));

    // ---- 登出回游客 ----
    const logout = await call('POST', '/api/logout');
    check('API-11', '登出回游客只读态', logout.status === 200 && logout.json && logout.json.data && logout.json.data.role === 'guest',
      'HTTP=' + logout.status + ' role=' + (logout.json && logout.json.data && logout.json.data.role));
  } catch (e) {
    check('API-00', 'harness 执行异常', false, (e && e.stack) || String(e));
  } finally {
    // 还原本地状态文件（写测试对 state.json 的影响不落地）
    try {
      if (backup !== null) fs.writeFileSync(STATE_FILE, backup);
    } catch (e) {
      check('API-R1', '还原 state.json', false, '还原失败：' + e.message);
    }
    await stopChild(child);
    // 验证端口已关闭，不遗留监听
    let closed = false;
    try {
      await fetch(BASE + '/api/session', { signal: AbortSignal.timeout(1000) });
    } catch (e) { closed = true; }
    check('API-R2', '服务已停止且端口释放', closed, closed ? ('端口 ' + PORT + ' 已不可连接') : ('端口 ' + PORT + ' 仍可连接，疑似遗留进程'));
    if (serverLog.length) console.log('--- server 启动日志摘要 ---\n' + serverLog.join('').split('\n').slice(0, 4).join('\n'));
  }

  console.log('\n' + '='.repeat(72));
  let pass = 0, fail = 0;
  for (const r of results) {
    console.log((r.pass ? '[PASS] ' : '[FAIL] ') + r.id + ' ' + r.name);
    console.log('       ' + r.detail);
    if (r.pass) pass++; else fail++;
  }
  console.log('='.repeat(72));
  console.log('E2E API 实测汇总：PASS=' + pass + ' FAIL=' + fail + ' 总计=' + results.length);
  process.exit(fail > 0 ? 1 : 0);
})();
