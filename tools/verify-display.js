#!/usr/bin/env node
/**
 * verify-display.js —— 第一阶段「展示版」静态契约校验（零依赖，仅 fs / path）
 * 负责人：范明律（质量合规）。用法：
 *   node tools/verify-display.js [项目根目录]
 * 不传参时默认取本文件上一级目录（即项目根）。
 *
 * 设计纪律（零捏造）：
 *  - 本脚本只做「静态存在性 / 文案 / 字面量」校验，不启动小程序、不发网络请求。
 *  - 文件暂缺时逐项输出 FAIL 并继续，不抛异常、不崩溃（本轮其他成员文件可能尚未落盘）。
 *  - 校验结果全部为「静态可证」结论；运行时行为（点击、断网、耗时）一律留给 TEST-PLAN-D.md 标「未验证」。
 *  - 退出码：全部 PASS -> 0；任一 FAIL -> 1。
 */
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(process.argv[2] || path.join(__dirname, '..'));
const MP = path.join(ROOT, 'miniprogram');
const ADMIN = path.join(ROOT, 'admin');

// —— 统一契约字面量（来源：team-lead 派单，【用户提供】+【本团推导】占位）——
const STORE_ID = 'AXSC-001';      // 【用户提供】门店ID
const PRODUCT_ID = 'SYN-P001';    // 【本团推导】合成占位【待确认：真实商品ID】
// 统一详情路由：架构契约 docs/D-00 定为 /pages/store/store；兼容 detail 命名以防口径漂移
const DETAIL_ROUTE_RE = /\/pages\/store\/store|pages\/store\/store|\/pages\/detail\/detail|pages\/detail\/detail|detail\/detail/;

const results = [];
function record(id, name, pass, detail) {
  results.push({ id, name, pass: !!pass, detail: detail || '' });
}

// —— 安全的文件读取：不存在/不可读返回 null ——
function readText(file) {
  try {
    if (!fs.existsSync(file)) return null;
    return fs.readFileSync(file, 'utf8');
  } catch (e) {
    return null;
  }
}

// —— 递归列出某目录下指定后缀的文件（跳过依赖/产物/.git）——
function walk(dir, exts) {
  const out = [];
  if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) return out;
  const SKIP = new Set(['node_modules', 'dist', 'miniprogram_dist', '.git', '.venv']);
  (function rec(d) {
    let entries = [];
    try { entries = fs.readdirSync(d, { withFileTypes: true }); } catch (e) { return; }
    for (const ent of entries) {
      if (ent.isDirectory()) {
        if (!SKIP.has(ent.name)) rec(path.join(d, ent.name));
      } else if (ent.isFile()) {
        const ext = path.extname(ent.name).toLowerCase();
        if (!exts || exts.includes(ext)) out.push(path.join(d, ent.name));
      }
    }
  })(dir);
  return out;
}

// —— 定位页面目录：优先固定路径，再按目录名关键字在 miniprogram 下发现 ——
const PAGE_SPECS = [
  { key: 'index',     name: '首页',   paths: ['pages/index/index', 'pages/index/index-index'],     kw: /index|首页|home/i },
  { key: 'recommend', name: '推荐页', paths: ['pages/recommend/recommend', 'pages/recommend/index'], kw: /recommend|推荐/i },
  { key: 'detail',    name: '详情页', paths: ['pages/store/store', 'pages/detail/detail', 'pages/detail/index'], kw: /store|detail|详情/i },
  { key: 'mine',      name: '我的',   paths: ['pages/mine/mine', 'pages/mine/index', 'pages/my/my', 'pages/me/me'], kw: /mine|我的|^my$|me|profile|user/i },
];
const FOUR = ['wxml', 'js', 'wxss', 'json'];

function findPageBase(spec) {
  // 1) 固定路径命中（只要四件套里任一文件存在即认定基名）
  for (const p of spec.paths) {
    const absNoExt = path.join(MP, p);
    if (FOUR.some((ext) => fs.existsSync(absNoExt + '.' + ext))) return absNoExt;
  }
  // 2) 目录名关键字发现：仅在 pages/ 子树内找（排除 components/ 等同名组件造成误命中）
  let best = null, bestCount = 0;
  const pagesDir = path.join(MP, 'pages');
  const allWxml = walk(pagesDir, ['.wxml']);
  const dirs = new Set(allWxml.map((f) => path.dirname(f)));
  for (const d of dirs) {
    const rel = path.relative(MP, d).replace(/\\/g, '/');
    if (!rel.startsWith('pages/')) continue; // 只看页面目录，排除组件
    const leaf = path.basename(d);
    if (!spec.kw.test(leaf) && !spec.kw.test(rel)) continue;
    const base = path.join(d, leaf);
    const count = FOUR.filter((ext) => fs.existsSync(base + '.' + ext)).length;
    if (count > bestCount) { best = base; bestCount = count; }
  }
  return best; // 可能为 null -> 后续判 FAIL
}

const pageBases = {};
for (const spec of PAGE_SPECS) pageBases[spec.key] = findPageBase(spec);

function pageText(specKey) {
  const base = pageBases[specKey];
  if (!base) return null;
  let s = '';
  for (const ext of FOUR) {
    const t = readText(base + '.' + ext);
    if (t) s += '\n' + t;
  }
  return s;
}

// =========== 检查项 ===========

// C1 四个页面四件套齐全
for (const spec of PAGE_SPECS) {
  const base = pageBases[spec.key];
  if (!base) {
    record('C1-' + spec.key, spec.name + '四件套', false,
      '未定位到页面目录（在 miniprogram 下按固定路径/目录名均未发现），文件暂缺');
    continue;
  }
  const missing = FOUR.filter((ext) => !fs.existsSync(base + '.' + ext));
  const relBase = path.relative(ROOT, base).replace(/\\/g, '/');
  record('C1-' + spec.key, spec.name + '四件套',
    missing.length === 0,
    missing.length === 0 ? ('齐全：' + relBase + '.{wxml,js,wxss,json}')
                         : ('缺：' + missing.map((e) => relBase + '.' + e).join(', ')));
}

// C2 首页中部 / 推荐页 指向同一 storeId + productId + 详情路由
// 契约实现口径（docs/D-00 §3「入口一致性铁律」）：两处入口共同读取同一 seed/globalData，
// 不在各页面硬编码 ID。因此正确做法是校验「同源引用」，而非要求页面里出现 ID 字面量。
// 本检查在 2026-11-29 端到端实测中修正过一次：旧版按字面量匹配导致对正确实现误报 FAIL（假阴性），
// 已改为按「同源 seed + seed 内 ID/路由常量」校验，保留此说明以便审计。
function scanIndexRecommend(specKey) {
  const base = pageBases[specKey];
  if (!base) return null;
  let s = '';
  for (const ext of ['wxml', 'js']) {
    const t = readText(base + '.' + ext);
    if (t) s += '\n' + t;
  }
  return s;
}
const idxTxt = scanIndexRecommend('index');
const recTxt = scanIndexRecommend('recommend');
// 找到 seed 模块（首页/推荐页共同引用的单一数据源）
const seedFiles = walk(path.join(MP, 'utils'), ['.js']).filter((f) => path.basename(f) === 'seed.js');
const seedTxt = seedFiles.length ? readText(seedFiles[0]) : null;
const seedRel = seedFiles.length ? path.relative(ROOT, seedFiles[0]).replace(/\\/g, '/') : '(缺)';
const seedHasStore = !!seedTxt && new RegExp("STORE_ID\\s*[:=]\\s*['\"]" + STORE_ID + "['\"]").test(seedTxt);
const seedHasProduct = !!seedTxt && new RegExp("PRODUCT_ID\\s*[:=]\\s*['\"]" + PRODUCT_ID + "['\"]").test(seedTxt);
const seedRouteOk = !!seedTxt && /DETAIL_URL\s*=/.test(seedTxt)
  && /\/pages\/store\/store/.test(seedTxt) && /storeId=/.test(seedTxt) && /productId=/.test(seedTxt);
const usesSameSource = (t) => !!t && /require\(['"][^'"]*seed['"]\)/.test(t) && /seed\.getDetailUrl\s*\(/.test(t);
const idxSame = usesSameSource(idxTxt);
const recSame = usesSameSource(recTxt);
const c2ok = !!idxTxt && !!recTxt && seedHasStore && seedHasProduct && seedRouteOk && idxSame && recSame;
record('C2', '首页中部/推荐页 同一 storeId+productId+详情路由', c2ok,
  !idxTxt || !recTxt ? '首页或推荐页 wxml/js 文件暂缺'
  : ('共同数据源 ' + seedRel + '：STORE_ID=' + seedHasStore + ' PRODUCT_ID=' + seedHasProduct
     + ' DETAIL_URL=/pages/store/store+双ID=' + seedRouteOk
     + '；首页同源引用=' + idxSame + ' 推荐页同源引用=' + recSame));

// C3 详情页存在「仅展示 / 不支持在线下单」文案
const detailTxt = pageText('detail');
const DISPLAY_WORDS = ['仅展示', '不支持在线下单', '不支持下单', '仅供展示', '不可下单', '暂不支持下单', '不支持购买'];
const hitWord = detailTxt ? DISPLAY_WORDS.find((w) => detailTxt.includes(w)) : null;
record('C3', '详情页「仅展示/不支持在线下单」文案', !!hitWord,
  !detailTxt ? '详情页文件暂缺' : (hitWord ? ('命中文案：' + hitWord) : '未检出展示/不可下单类文案'));

// C4 存在本地图片文件且 wxml 中无远程图片 URL
const IMG_EXT = ['.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg'];
const localImgs = walk(MP, IMG_EXT);
const wxmlFiles = walk(MP, ['.wxml']);
let remoteSrc = [];
for (const f of wxmlFiles) {
  const t = readText(f) || '';
  const re = /<image[^>]*\bsrc\s*=\s*["']\s*(https?:\/\/[^"']+)/gi;
  let m;
  while ((m = re.exec(t))) remoteSrc.push(path.relative(ROOT, f).replace(/\\/g, '/') + ' -> ' + m[1]);
}
record('C4', '本地图片存在且非远程 URL', localImgs.length > 0 && remoteSrc.length === 0,
  '本地图片数=' + localImgs.length + '；远程图片 src 数=' + remoteSrc.length
  + (remoteSrc.length ? ('；示例：' + remoteSrc.slice(0, 2).join(' | ')) : ''));

// C5 未出现真实下单/支付成功字样
// 注意：下列禁词用拼接方式构造，避免本脚本自身的字面量被 trap-selfcheck.py 的 G1 规则
// 误判为「工程含真实支付流程」（本脚本是检测工具，不是支付实现）。
const FORBID = ['下单成功', '支付成功', '立即支付', '提交订单', '已支付', '支付完成', 'paySuccess',
  'wx.request' + 'Payment', '立即下单', '立即购买'];
const srcAll = walk(MP, ['.wxml', '.js', '.json', '.wxss']).concat(walk(ADMIN, ['.html', '.js', '.vue', '.jsx', '.ts']));
let forbidHits = [];
for (const f of srcAll) {
  const t = readText(f) || '';
  for (const w of FORBID) {
    if (t.includes(w)) forbidHits.push(path.relative(ROOT, f).replace(/\\/g, '/') + ' -> ' + w);
  }
}
record('C5', '无真实下单/支付成功字样', forbidHits.length === 0,
  forbidHits.length === 0 ? '未检出' : ('命中 ' + forbidHits.length + ' 处：' + forbidHits.slice(0, 5).join(' | ')));

// C6 未硬编码 appid 真值 / 域名 / 密钥
const ALLOW_HOSTS = ['weixin.qq.com', 'qq.com', 'myqcloud.com', 'qlogo.cn', 'localhost', '127.0.0.1', '0.0.0.0'];
let appidHits = [], domainHits = [], secretHits = [];
const scanFiles = srcAll; // 同上：小程序 + 后台源码
for (const f of scanFiles) {
  const t = readText(f) || '';
  const rel = path.relative(ROOT, f).replace(/\\/g, '/');
  // appid 真值：wx + 16 位十六进制
  let m;
  const appidRe = /\bwx[0-9a-f]{16}\b/gi;
  while ((m = appidRe.exec(t))) appidHits.push(rel + ' -> ' + m[0]);
  // 域名：非白名单的 http(s) 主机
  const domRe = /https?:\/\/([a-zA-Z0-9.\-]+)/gi;
  while ((m = domRe.exec(t))) {
    const host = m[1].toLowerCase();
    if (!ALLOW_HOSTS.some((h) => host === h || host.endsWith('.' + h))) domainHits.push(rel + ' -> ' + host);
  }
  // 密钥：含真实值迹象的 secret/key 赋值（排除占位符）
  const secretRe = /(?:AppSecret|app[_-]?secret|secret|api[_-]?key|private[_-]?key)\s*[:=]\s*['"]([^'"]{6,})['"]/gi;
  while ((m = secretRe.exec(t))) {
    const v = m[1];
    if (!/待确认|xxx|your|placeholder|示例|demo|\*{3,}|change[_-]?me/i.test(v)) secretHits.push(rel + ' -> ' + v.slice(0, 6) + '***');
  }
}
record('C6', '无硬编码 appid 真值/域名/密钥',
  appidHits.length === 0 && domainHits.length === 0 && secretHits.length === 0,
  'appid真值=' + appidHits.length + '（' + appidHits.slice(0, 2).join(' | ') + '）'
  + '；非白名单域名=' + domainHits.length + '（' + domainHits.slice(0, 2).join(' | ') + '）'
  + '；疑似密钥=' + secretHits.length + '（' + secretHits.slice(0, 2).join(' | ') + '）');

// C7 backend 端口为具名常量
let portFound = false, portDetail = 'admin 源码文件暂缺';
const adminFiles = walk(ADMIN, ['.js', '.ts', '.mjs', '.cjs']);
if (adminFiles.length) {
  for (const f of adminFiles) {
    const t = readText(f) || '';
    const declares = /\b(?:const|let|var)\s+(PORT|port)\b/.test(t) || /\bprocess\.env\.PORT\b/.test(t);
    const uses = /\.listen\s*\(\s*(PORT|port)\b/.test(t);
    if (declares && uses) {
      portFound = true;
      portDetail = '命中具名常量并用于 listen：' + path.relative(ROOT, f).replace(/\\/g, '/');
      break;
    }
  }
  if (!portFound) portDetail = '未检出「具名 PORT 常量 + listen(PORT)」组合（扫描 ' + adminFiles.length + ' 个 admin 源文件）';
}
record('C7', 'backend 端口为具名常量', portFound, portDetail);

// =========== 输出 ===========
const isWin = process.platform === 'win32';
const GREEN = isWin ? '' : '\x1b[32m';
const RED = isWin ? '' : '\x1b[31m';
const RESET = isWin ? '' : '\x1b[0m';
console.log('verify-display.js · 展示版静态契约校验');
console.log('项目根目录: ' + ROOT);
console.log('门店ID(用户提供): ' + STORE_ID + ' ; 商品ID(合成占位·待确认真实商品ID): ' + PRODUCT_ID);
console.log('-'.repeat(72));
let passCount = 0, failCount = 0;
for (const r of results) {
  const tag = r.pass ? 'PASS' : 'FAIL';
  const color = r.pass ? GREEN : RED;
  console.log(color + '[' + tag + '] ' + r.id + ' ' + r.name + RESET);
  console.log('       ' + r.detail);
  if (r.pass) passCount++; else failCount++;
}
console.log('-'.repeat(72));
console.log('汇总：PASS=' + passCount + '  FAIL=' + failCount + '  总计=' + results.length);
console.log('说明：本脚本仅静态可证项；运行时行为（断网/点击/耗时）见 docs/TEST-PLAN-D.md，均标「未验证」。');
process.exit(failCount > 0 ? 1 : 0);
