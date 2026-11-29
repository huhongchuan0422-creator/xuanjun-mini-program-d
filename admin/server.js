'use strict';

/*
 * 第一阶段展示版 · 本地零依赖 API 服务与管理后台静态托管
 * ---------------------------------------------------------------
 * 设计边界（务必先读）：
 * 1. 只用 Node.js 原生 http / fs / path，不 require 任何第三方包，无需 npm install。
 * 2. 只监听 127.0.0.1 本地回环，不对外暴露；不发布、不买服务器、不迁移、不接腾讯云。
 * 3. 会话是「本地合成会话」，只模拟角色切换，不伪造微信身份、不索取手机号、不接触密钥。
 * 4. draft/published 只是本地展示状态，不代表真实发布；price/stock 恒为 null 合成占位。
 * 5. 统一响应壳沿用真资产 assets/cloudfunctions/login/index.js 的契约：
 *    { success:boolean, errcode:number, errMsg:string, data:object }
 *    失败 errcode 为负整数，且 HTTP 状态码与错误语义一致。
 * 6. 审计日志只记录动作/白名单字段名/角色/打码 IP，绝不记录图片原图内容、密钥、手机号原文。
 */

const http = require('http');
const fs = require('fs');
const path = require('path');

// ---------------------------------------------------------------------------
// 具名常量（未知项一律保留待确认标注，不编造）
// ---------------------------------------------------------------------------

// 仅本地回环，禁止改成 0.0.0.0（防止把管理后台暴露到局域网）
const HOST = '127.0.0.1';

// 【待确认：本地端口】默认 3000 仅为本地占位；如团队已约定其它端口，用 LOCAL_PORT 环境变量覆盖
const DEFAULT_PORT = 3000;
const PORT = Number(process.env.LOCAL_PORT || DEFAULT_PORT);

// 【用户提供】唯一店铺标识与店铺名，首页与推荐页共用同一条记录
const STORE_ID = 'AXSC-001';
const STORE_NAME = '蜜柚店';

// 【待确认：真实商品ID，当前为合成占位】
const PRODUCT_ID = 'SYN-P001';

// 【本团推导·本地测试】展示状态枚举，非真实发布状态
const DISPLAY_STATUS = Object.freeze({ DRAFT: 'draft', PUBLISHED: 'published' });

// 【本团推导·本地模拟角色】guest 只读公开展示；merchant 只能读写自己 storeId 的数据
const ROLE = Object.freeze({ GUEST: 'guest', MERCHANT: 'merchant', OPS: 'ops' });

// 【待确认：运营角色细分】在确认前按最小权限保守处理：运营仅可读展示/审计、改展示状态
const OPS_ALLOWED_ACTIONS = Object.freeze(['display:read', 'display:status:write', 'audit:read']);

// 错误码：负整数，与 docs/10 的统一返回契约一致
const ERR = Object.freeze({
  BAD_REQUEST: -400,
  FORBIDDEN: -403,
  NOT_FOUND: -404,
  METHOD_NOT_ALLOWED: -405,
  PAYLOAD_TOO_LARGE: -413,
  CONFLICT: -409,
  INTERNAL: -500
});

const AUDIT_MAX = 100; // 审计日志最多保留条数（内存态，服务重启即清空）
const BODY_MAX_BYTES = 1024 * 1024; // 请求体上限 1MB，防止本地误传大图原图

// ---------------------------------------------------------------------------
// 路径常量（基于 __dirname，与启动时的当前工作目录无关）
// ---------------------------------------------------------------------------
const ADMIN_DIR = __dirname;
const PUBLIC_DIR = path.join(ADMIN_DIR, 'public');
const DATA_DIR = path.join(ADMIN_DIR, 'data');
const SEED_FILE = path.join(DATA_DIR, 'seed.json');
const STATE_FILE = path.join(DATA_DIR, 'state.json');

// 小程序图片目录：仅做可选静态托管，目录不存在时返回 404，不影响 API
const MINIPROGRAM_IMAGES_DIR = path.join(path.dirname(ADMIN_DIR), 'miniprogram', 'assets', 'images');

// ---------------------------------------------------------------------------
// 内存态：本地合成会话 + 脱敏审计日志（均不落盘、不涉真实身份）
// ---------------------------------------------------------------------------
let session = createGuestSession();

const auditLog = [];

// 串行化状态写入，避免并发 PUT 互相覆盖
let writeChain = Promise.resolve();

// ---------------------------------------------------------------------------
// 通用工具函数
// ---------------------------------------------------------------------------

// 创建游客会话
function createGuestSession() {
  return {
    role: ROLE.GUEST,
    status: 'active', // active / expired（expired 由本地模拟，用于验证过期拦截）
    storeId: null,
    synthetic: true,
    note: '本地模拟角色，非真实授权'
  };
}

// 统一成功响应
function sendOk(res, data, httpStatus) {
  sendJson(res, httpStatus || 200, {
    success: true,
    errcode: 0,
    errMsg: 'ok',
    data: data === undefined ? null : data
  });
}

// 统一失败响应
function sendFail(res, httpStatus, errcode, errMsg) {
  sendJson(res, httpStatus, { success: false, errcode: errcode, errMsg: errMsg, data: null });
}

// 统一 JSON 输出头（本地开发临时放开跨域；生产必须收敛【待确认：本地跨域策略】）
function sendJson(res, httpStatus, payload) {
  const body = Buffer.from(JSON.stringify(payload), 'utf8');
  res.writeHead(httpStatus, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': body.length,
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'X-Content-Type-Options': 'nosniff'
  });
  res.end(body);
}

// 读取并解析 JSON 请求体；非对象/数组体一律拒绝
function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > BODY_MAX_BYTES) {
        reject({ code: ERR.PAYLOAD_TOO_LARGE, msg: '请求体过大；本轮不接受图片原图或大体积内容' });
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      if (!raw.trim()) return resolve({});
      try {
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          return reject({ code: ERR.BAD_REQUEST, msg: '请求体必须是 JSON 对象' });
        }
        resolve(parsed);
      } catch (e) {
        reject({ code: ERR.BAD_REQUEST, msg: '请求体不是合法 JSON' });
      }
    });
    req.on('error', () => reject({ code: ERR.INTERNAL, msg: '读取请求体失败' }));
  });
}

// 清洗普通文本：去控制字符、去首尾空白、限长；返回 null 表示非法
function cleanText(value, maxLength) {
  if (typeof value !== 'string') return null;
  const cleaned = value.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, maxLength);
  return cleaned || null;
}

// 字段名白名单：拒绝原型污染键
function isSafeKey(key) {
  if (['__proto__', 'constructor', 'prototype'].includes(key)) return false;
  return /^[A-Za-z][A-Za-z0-9_]{0,31}$/.test(key);
}

// 图片路径校验：只允许本站相对路径，禁止外链、协议相对、目录穿越、data URI
// 注意：这里只存路径字符串，不接收任何图片原图内容
function cleanImagePath(value) {
  const text = cleanText(value, 200);
  if (!text) return null;
  if (!text.startsWith('/') || text.startsWith('//') || text.includes('..') ||
      text.includes('://') || text.includes('\\') || text.includes('?')) {
    return undefined; // undefined 代表格式非法，与「未提供」的 null 区分
  }
  return text;
}

// 规格数组校验：最多 12 组，每组最多 20 个选项
function cleanSpecs(value) {
  if (!Array.isArray(value) || value.length > 12) return null;
  const result = [];
  for (const item of value) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return null;
    const name = cleanText(item.name, 40);
    if (!name || !Array.isArray(item.options) || item.options.length > 20) return null;
    const options = [];
    for (const opt of item.options) {
      const text = cleanText(opt, 40);
      if (!text) return null;
      options.push(text);
    }
    result.push({ name, options });
  }
  return result;
}

// 图文数组校验：最多 30 段；图片段只存路径，文本段纯文本（不解析 HTML）
function cleanRichText(value) {
  if (!Array.isArray(value) || value.length > 30) return null;
  const result = [];
  for (const item of value) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return null;
    if (item.type !== 'text' && item.type !== 'image') return null;
    if (item.type === 'image') {
      const imagePath = cleanImagePath(item.value);
      if (!imagePath) return null;
      result.push({ type: 'image', value: imagePath });
    } else {
      const text = cleanText(item.value, 500);
      if (!text) return null;
      result.push({ type: 'text', value: text });
    }
  }
  return result;
}

// IP 打码：只保留前三段，绝不明文落审计日志
function maskIp(ip) {
  if (!ip) return '(未知)';
  const parts = String(ip).split('.');
  if (parts.length === 4 && parts.every((p) => /^\d{1,3}$/.test(p))) {
    return parts.slice(0, 3).join('.') + '.x';
  }
  return '(非IPv4)';
}

// 追加一条脱敏审计记录（只记字段名，不记字段值）
function appendAudit(req, action, fields, result) {
  auditLog.unshift({
    time: new Date().toISOString(),
    role: session.role,
    sessionStatus: session.status,
    storeId: session.storeId || '(本地会话未绑定)',
    action: String(action).slice(0, 60),
    // 只记录白名单字段名，杜绝把图片原图/密钥/手机号原文带进日志
    fields: fields.filter(isSafeKey).slice(0, 30),
    result: result === 'denied' ? 'denied' : 'success',
    ipMasked: maskIp(req.socket && req.socket.remoteAddress),
    desensitized: true
  });
  if (auditLog.length > AUDIT_MAX) auditLog.length = AUDIT_MAX;
}

// 读取状态文件；首次缺失时从种子数据复制，不覆盖已有编辑结果
function loadState() {
  if (!fs.existsSync(STATE_FILE)) {
    if (!fs.existsSync(SEED_FILE)) throw new Error('缺少种子数据 admin/data/seed.json');
    fs.copyFileSync(SEED_FILE, STATE_FILE);
  }
  const state = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));

  // 锁定契约标识，防止本地编辑把唯一 storeId / 合成 productId 改掉
  if (!state.store || typeof state.store !== 'object') throw new Error('状态文件缺少 store 对象');
  if (!state.product || typeof state.product !== 'object') throw new Error('状态文件缺少 product 对象');
  state.store.storeId = STORE_ID;
  state.product.productId = PRODUCT_ID;

  // 展示状态只接受枚举值，其它一律降级为草稿
  state.displayStatus = state.displayStatus === DISPLAY_STATUS.PUBLISHED
    ? DISPLAY_STATUS.PUBLISHED
    : DISPLAY_STATUS.DRAFT;

  // 价格/库存恒为合成占位，不存在真实数值（防止被误当作已接入真实数据）
  state.product.price = null;
  state.product.stock = null;
  return state;
}

// 原子写回状态文件（先写临时文件再重命名）
function saveState(state) {
  const tmpFile = STATE_FILE + '.tmp';
  fs.writeFileSync(tmpFile, JSON.stringify(state, null, 2) + '\n', 'utf8');
  fs.renameSync(tmpFile, STATE_FILE);
}

// 串行执行状态变更，返回给调用方的数据由回调决定
function withState(mutator) {
  const task = writeChain.then(() => {
    const state = loadState();
    const outcome = mutator(state);
    if (outcome && outcome.changed) saveState(state);
    return outcome ? outcome.data : null;
  });
  writeChain = task.catch(() => undefined); // 单步失败不阻塞后续请求
  return task;
}

// 构造公开展示载荷：首页/推荐页/按 ID 查询共用同一条记录
function buildDisplayData(state) {
  return {
    source: state.source || 'synthetic-local',
    synthetic: true,
    displayStatus: state.displayStatus,
    displayStatusNote: '【本团推导·本地测试】draft/published 仅为本地状态，非真实发布',
    store: {
      storeId: STORE_ID,
      // 店铺名默认值为【用户提供】蜜柚店；后台编辑后以运行时状态为准
      storeName: state.store.storeName || STORE_NAME,
      coverImage: state.store.coverImage,
      description: state.store.description
    },
    product: {
      productId: PRODUCT_ID,
      name: state.product.name,
      price: null,
      priceText: state.product.priceText,
      stock: null,
      stockText: state.product.stockText,
      images: state.product.images,
      specs: state.product.specs,
      richText: state.product.richText
    },
    reserved: {
      payment: '【分阶段保留】收款状态占位，本轮不实现、不标记为成功',
      trade: '【分阶段保留】交易状态占位，本轮不实现、不标记为成功'
    }
  };
}

// 会话载荷
function buildSessionData() {
  const permissions = [];
  if (session.role === ROLE.GUEST) {
    permissions.push('display:read');
  } else if (session.role === ROLE.MERCHANT) {
    permissions.push('display:read', 'store:write:self', 'product:write:self', 'display:status:write', 'audit:read');
  } else if (session.role === ROLE.OPS) {
    // 【待确认：运营角色细分】确认前按最小权限给出
    OPS_ALLOWED_ACTIONS.forEach((action) => permissions.push(action));
  }
  return {
    role: session.role,
    status: session.status,
    storeId: session.storeId,
    synthetic: session.synthetic,
    permissions,
    note: session.note,
    roleScopeNote: session.role === ROLE.OPS
      ? '【待确认：运营角色细分】当前按最小权限：只读展示与审计、仅可改展示状态'
      : '本地模拟角色，非真实授权',
    identityNote: '本会话为本地合成，不伪造微信身份、不索取手机号、不接触密钥'
  };
}

// 鉴权：是否已登录且未过期
function isActiveSession() {
  return session.role !== ROLE.GUEST && session.status === 'active';
}

// 校验角色是否有某动作权限；拒绝时直接回 403 并写审计
function requireAction(req, res, action) {
  if (!isActiveSession()) {
    appendAudit(req, action, [], 'denied');
    sendFail(res, 403, ERR.FORBIDDEN, '本地会话未登录或已过期，请重新模拟登录');
    return false;
  }
  if (session.role === ROLE.MERCHANT) {
    // 商家仅能读写自己 storeId=AXSC-001 的数据
    if (session.storeId !== STORE_ID) {
      appendAudit(req, action, [], 'denied');
      sendFail(res, 403, ERR.FORBIDDEN, '商家会话未绑定本店铺，禁止越权访问');
      return false;
    }
    return true;
  }
  // ops：按【待确认：运营角色细分】的最小权限清单放行
  if (session.role === ROLE.OPS && OPS_ALLOWED_ACTIONS.includes(action)) return true;

  appendAudit(req, action, [], 'denied');
  sendFail(res, 403, ERR.FORBIDDEN,
    '当前本地模拟角色无此权限（运营细分权限【待确认：运营角色细分】）');
  return false;
}

// ---------------------------------------------------------------------------
// API 路由处理
// ---------------------------------------------------------------------------

// 公开展示接口（guest 只读也可访问）
function handleDisplay(req, res, url) {
  const queryStoreId = url.searchParams.get('storeId');
  const queryProductId = url.searchParams.get('productId');
  if (queryStoreId !== null && queryStoreId !== STORE_ID) {
    return sendFail(res, 403, ERR.FORBIDDEN, '只能读取本店铺 AXSC-001 的展示数据');
  }
  if (queryProductId !== null && queryProductId !== PRODUCT_ID) {
    return sendFail(res, 404, ERR.NOT_FOUND, '合成商品 ID 不匹配（当前仅 SYN-P001）');
  }
  try {
    return sendOk(res, buildDisplayData(loadState()));
  } catch (e) {
    return sendFail(res, 500, ERR.INTERNAL, '读取本地状态失败：' + e.message);
  }
}

// 登录：仅切换本地合成角色，不设真实凭证、不取微信身份
async function handleLogin(req, res) {
  let body;
  try {
    body = await readJsonBody(req);
  } catch (e) {
    return sendFail(res, e.code === ERR.PAYLOAD_TOO_LARGE ? 413 : 400, e.code, e.msg);
  }
  const role = cleanText(body.role, 16);
  if (role !== ROLE.MERCHANT && role !== ROLE.OPS) {
    return sendFail(res, 400, ERR.BAD_REQUEST, 'role 仅支持 merchant / ops（本地模拟）');
  }
  session = {
    role,
    status: body.simulateExpired === true ? 'expired' : 'active',
    storeId: role === ROLE.MERCHANT ? STORE_ID : null,
    synthetic: true,
    note: '本地模拟角色，非真实授权'
  };
  appendAudit(req, 'session:login', ['role', 'status'], 'success');
  return sendOk(res, buildSessionData());
}

// 登出：回到游客只读态
function handleLogout(req, res) {
  appendAudit(req, 'session:logout', [], 'success');
  session = createGuestSession();
  return sendOk(res, buildSessionData());
}

// 编辑店铺（merchant 仅本店）
async function handleStoreUpdate(req, res) {
  if (!requireAction(req, res, 'store:write:self')) return;
  let body;
  try {
    body = await readJsonBody(req);
  } catch (e) {
    return sendFail(res, e.code === ERR.PAYLOAD_TOO_LARGE ? 413 : 400, e.code, e.msg);
  }
  if (body.storeId !== undefined && body.storeId !== STORE_ID) {
    appendAudit(req, 'store:write', [], 'denied');
    return sendFail(res, 403, ERR.FORBIDDEN, '商家只能编辑自己 storeId=AXSC-001 的店铺');
  }

  const patch = {};
  if (body.storeName !== undefined) {
    const value = cleanText(body.storeName, 40);
    if (!value) return sendFail(res, 400, ERR.BAD_REQUEST, 'storeName 不能为空');
    patch.storeName = value;
  }
  if (body.description !== undefined) {
    const value = cleanText(body.description, 500);
    if (!value) return sendFail(res, 400, ERR.BAD_REQUEST, 'description 不能为空');
    patch.description = value;
  }
  if (body.coverImage !== undefined) {
    const value = cleanImagePath(body.coverImage);
    if (!value) return sendFail(res, 400, ERR.BAD_REQUEST, 'coverImage 必须是本站相对路径（不接受原图/外链）');
    patch.coverImage = value;
  }
  const fields = Object.keys(patch);
  if (!fields.length) return sendFail(res, 400, ERR.BAD_REQUEST, '没有可更新的店铺字段');

  try {
    const data = await withState((state) => {
      Object.keys(patch).forEach((key) => { state.store[key] = patch[key]; });
      appendAudit(req, 'store:write', fields, 'success');
      return { changed: true, data: buildDisplayData(state).store };
    });
    return sendOk(res, data);
  } catch (e) {
    return sendFail(res, 500, ERR.INTERNAL, '写入本地状态失败：' + e.message);
  }
}

// 编辑商品（merchant 仅本店；价格/库存仍为合成占位）
async function handleProductUpdate(req, res) {
  if (!requireAction(req, res, 'product:write:self')) return;
  let body;
  try {
    body = await readJsonBody(req);
  } catch (e) {
    return sendFail(res, e.code === ERR.PAYLOAD_TOO_LARGE ? 413 : 400, e.code, e.msg);
  }
  if (body.productId !== undefined && body.productId !== PRODUCT_ID) {
    appendAudit(req, 'product:write', [], 'denied');
    return sendFail(res, 403, ERR.FORBIDDEN, '本轮仅允许编辑合成商品 SYN-P001');
  }
  if (body.price !== undefined || body.stock !== undefined) {
    return sendFail(res, 400, ERR.BAD_REQUEST,
      '真实价格/库存【待确认：真实值】，本轮不接受数值写入；请编辑 priceText / stockText 合成占位');
  }

  const patch = {};
  if (body.name !== undefined) {
    const value = cleanText(body.name, 60);
    if (!value) return sendFail(res, 400, ERR.BAD_REQUEST, 'name 不能为空');
    patch.name = value;
  }
  for (const key of ['priceText', 'stockText']) {
    if (body[key] !== undefined) {
      const value = cleanText(body[key], 60);
      if (!value) return sendFail(res, 400, ERR.BAD_REQUEST, key + ' 不能为空');
      patch[key] = value;
    }
  }
  if (body.images !== undefined) {
    if (!Array.isArray(body.images) || body.images.length > 12) {
      return sendFail(res, 400, ERR.BAD_REQUEST, 'images 最多 12 个路径');
    }
    const images = [];
    for (const raw of body.images) {
      const value = cleanImagePath(raw);
      if (!value) return sendFail(res, 400, ERR.BAD_REQUEST, 'images 只能是本站相对路径（不接受原图/外链）');
      images.push(value);
    }
    patch.images = images;
  }
  if (body.specs !== undefined) {
    const specs = cleanSpecs(body.specs);
    if (!specs) return sendFail(res, 400, ERR.BAD_REQUEST, 'specs 格式非法（最多 12 组，每组最多 20 个选项）');
    patch.specs = specs;
  }
  if (body.richText !== undefined) {
    const richText = cleanRichText(body.richText);
    if (!richText) return sendFail(res, 400, ERR.BAD_REQUEST, 'richText 格式非法（type 仅 text/image，image 只收路径）');
    patch.richText = richText;
  }
  const fields = Object.keys(patch);
  if (!fields.length) return sendFail(res, 400, ERR.BAD_REQUEST, '没有可更新的商品字段');

  try {
    const data = await withState((state) => {
      Object.keys(patch).forEach((key) => { state.product[key] = patch[key]; });
      appendAudit(req, 'product:write', fields, 'success');
      return { changed: true, data: buildDisplayData(state).product };
    });
    return sendOk(res, data);
  } catch (e) {
    return sendFail(res, 500, ERR.INTERNAL, '写入本地状态失败：' + e.message);
  }
}

// 切换展示状态（merchant 与 ops 均可；仅本地语义）
async function handleDisplayStatusUpdate(req, res) {
  if (!requireAction(req, res, 'display:status:write')) return;
  let body;
  try {
    body = await readJsonBody(req);
  } catch (e) {
    return sendFail(res, e.code === ERR.PAYLOAD_TOO_LARGE ? 413 : 400, e.code, e.msg);
  }
  const status = cleanText(body.displayStatus, 20);
  if (status !== DISPLAY_STATUS.DRAFT && status !== DISPLAY_STATUS.PUBLISHED) {
    return sendFail(res, 400, ERR.BAD_REQUEST, 'displayStatus 仅支持 draft / published（本地状态）');
  }
  try {
    const data = await withState((state) => {
      const changed = state.displayStatus !== status;
      state.displayStatus = status;
      appendAudit(req, 'display:status:write', ['displayStatus'], 'success');
      return {
        changed,
        data: {
          displayStatus: state.displayStatus,
          note: '【本团推导·本地测试】draft/published 仅为本地状态，非真实发布'
        }
      };
    });
    return sendOk(res, data);
  } catch (e) {
    return sendFail(res, 500, ERR.INTERNAL, '写入本地状态失败：' + e.message);
  }
}

// 脱敏审计日志（仅返回内存中的白名单字段，不含任何字段值）
function handleAudit(req, res) {
  if (!requireAction(req, res, 'audit:read')) return;
  const data = {
    note: '审计日志为内存态，服务重启即清空；已按最小必要脱敏，不含图片原图/密钥/手机号原文',
    total: auditLog.length,
    items: auditLog
  };
  return sendOk(res, data);
}

// ---------------------------------------------------------------------------
// 静态文件托管（管理后台 + 可选的小程序图片目录）
// ---------------------------------------------------------------------------

const MIME = Object.freeze({
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon'
});

// 安全解析静态路径，拒绝目录穿越与未解码异常
function resolveStatic(baseDir, pathname) {
  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch (e) {
    return null;
  }
  if (decoded.includes('\u0000') || decoded.includes('\\')) return null;
  const target = path.resolve(baseDir, '.' + decoded);
  if (target !== baseDir && !target.startsWith(baseDir + path.sep)) return null;
  return target;
}

function serveStatic(req, res, pathname) {
  let baseDir = PUBLIC_DIR;
  let relative = pathname;

  // /assets/images/xxx 映射到 miniprogram/assets/images/（可选，目录缺失即 404）
  if (pathname.startsWith('/assets/images/')) {
    baseDir = MINIPROGRAM_IMAGES_DIR;
    relative = '/' + pathname.slice('/assets/images/'.length);
  }
  if (pathname === '/') relative = '/index.html';

  const target = resolveStatic(baseDir, relative);
  if (!target) return sendFail(res, 400, ERR.BAD_REQUEST, '非法静态资源路径');

  fs.stat(target, (err, stat) => {
    if (err || !stat.isFile()) {
      return sendFail(res, 404, ERR.NOT_FOUND, '资源不存在（若为 /assets/images/，请检查小程序图片目录是否已创建）');
    }
    const ext = path.extname(target).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Content-Length': stat.size,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff'
    });
    const stream = fs.createReadStream(target);
    stream.on('error', () => { if (!res.headersSent) sendFail(res, 500, ERR.INTERNAL, '读取静态资源失败'); else res.end(); });
    stream.pipe(res);
  });
}

// ---------------------------------------------------------------------------
// 主请求入口
// ---------------------------------------------------------------------------
const server = http.createServer(async (req, res) => {
  let url;
  try {
    url = new URL(req.url, 'http://' + HOST);
  } catch (e) {
    return sendFail(res, 400, ERR.BAD_REQUEST, '非法请求地址');
  }
  const pathname = url.pathname;
  const method = req.method;

  // 预检请求：本地开发临时放行（生产需收敛【待确认：本地跨域策略】）
  if (method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Cache-Control': 'no-store'
    });
    return res.end();
  }

  // 公开展示：guest 只读亦可访问
  if (method === 'GET' &&
      ['/api/display/home', '/api/display/recommend', '/api/display/store'].includes(pathname)) {
    return handleDisplay(req, res, url);
  }

  if (method === 'GET' && pathname === '/api/session') {
    return sendOk(res, buildSessionData());
  }
  if (method === 'POST' && pathname === '/api/login') {
    return handleLogin(req, res);
  }
  if (method === 'POST' && pathname === '/api/logout') {
    return handleLogout(req, res);
  }
  if (method === 'PUT' && pathname === '/api/admin/store') {
    return handleStoreUpdate(req, res);
  }
  if (method === 'PUT' && pathname === '/api/admin/product') {
    return handleProductUpdate(req, res);
  }
  if (method === 'PUT' && pathname === '/api/admin/display/status') {
    return handleDisplayStatusUpdate(req, res);
  }
  if (method === 'GET' && pathname === '/api/admin/audit') {
    return handleAudit(req, res);
  }

  // 任何 /api/ 前缀的未知路径都返回 JSON 404，便于前端统一处理
  if (pathname.startsWith('/api/')) {
    return sendFail(res, 404, ERR.NOT_FOUND, '接口不存在');
  }

  // 非 GET 的静态请求视为方法不允许
  if (method !== 'GET' && method !== 'HEAD') {
    return sendFail(res, 405, ERR.METHOD_NOT_ALLOWED, '不支持的请求方法');
  }

  return serveStatic(req, res, pathname);
});

// 启动失败（如端口被占用）给出中文提示，不静默失败
server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error('[启动失败] 端口 ' + PORT + ' 已被占用。可设置 LOCAL_PORT 换一个【待确认：本地端口】后重试。');
  } else {
    console.error('[启动失败] ' + err.message);
  }
  process.exitCode = 1;
});

server.listen(PORT, HOST, () => {
  console.log('本地展示版 API 已启动：http://' + HOST + ':' + PORT);
  console.log('管理后台：http://' + HOST + ':' + PORT + '/');
  console.log('【待确认：本地端口】当前端口 ' + PORT + '；【本团推导】所有会话与发布状态均为本地模拟，非真实授权/真实发布。');
});
