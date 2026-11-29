'use strict';

/*
 * 管理后台前端逻辑（原生 JS，无框架 / 无 CDN）
 * ---------------------------------------------------------------
 * 1. 所有写操作都走统一 api() 包装，错误按统一响应壳 {success,errcode,errMsg,data} 处理。
 * 2. 页面所有动态文本用 textContent 写入，不拼 innerHTML，避免本地后台自身引入脚本注入。
 * 3. 角色仅本地模拟；draft/published 仅本地状态，界面上持续显式标注。
 */

// 统一 API 包装：成功返回 data，失败抛出带 errcode 的错误
async function api(url, options) {
  const config = Object.assign({ method: 'GET' }, options || {});
  config.headers = Object.assign({ 'Content-Type': 'application/json' }, config.headers || {});
  let response;
  try {
    response = await fetch(url, config);
  } catch (e) {
    throw new Error('无法连接本地服务，请先运行 node admin/server.js');
  }
  let payload;
  try {
    payload = await response.json();
  } catch (e) {
    throw new Error('服务返回的不是合法 JSON');
  }
  if (!payload || payload.success !== true) {
    const error = new Error((payload && payload.errMsg) || '请求失败');
    error.errcode = payload && payload.errcode;
    error.httpStatus = response.status;
    throw error;
  }
  return payload.data;
}

// JSON 化的请求体
function body(data) {
  return { body: JSON.stringify(data) };
}

// 顶部提示条
let toastTimer = null;
function toast(message, isError) {
  const box = document.getElementById('toast');
  box.textContent = message;
  box.className = 'toast show' + (isError ? ' toast-error' : '');
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { box.className = 'toast'; }, 4200);
}

// 把错误转成中文提示（403 单独强调角色边界）
function reportError(e, action) {
  if (e && e.httpStatus === 403) {
    toast('403 无权限：' + (e.message || '当前本地模拟角色不可执行该操作'), true);
  } else {
    toast((action || '操作') + '失败：' + ((e && e.message) || '未知错误'), true);
  }
}

// ------------------------------ 会话 ------------------------------

async function loadSession() {
  const data = await api('/api/session');
  document.getElementById('sessionRole').textContent = data.role;
  document.getElementById('sessionStatus').textContent = data.status;
  document.getElementById('sessionNote').textContent = data.note || '';
  document.getElementById('scopeNote').textContent =
    (data.roleScopeNote || '') + '　权限：' + (data.permissions || []).join('、');
  const expired = data.status === 'expired';
  document.getElementById('sessionStatus').className = 'tag ' + (expired ? 'tag-warn' : 'tag-plain');
  return data;
}

async function switchRole(role) {
  try {
    if (role === 'guest') {
      await api('/api/logout', { method: 'POST' });
      toast('已切换为游客：仅可读取公开展示数据');
    } else {
      await api('/api/login', Object.assign({ method: 'POST' }, body({ role: role })));
      toast('已切换为本地模拟角色：' + role + '（非真实授权）');
    }
    await loadSession();
    await loadAudit();
  } catch (e) {
    reportError(e, '切换角色');
  }
}

async function simulateExpired() {
  try {
    const session = await api('/api/session');
    if (session.role === 'guest') {
      toast('请先切换到商家或运营，再模拟会话过期', true);
      return;
    }
    // 以相同角色重新模拟登录，但标记为过期态，用于验证 403 拦截
    await api('/api/login', Object.assign({ method: 'POST' }, body({
      role: session.role,
      simulateExpired: true
    })));
    await loadSession();
    await loadAudit();
    toast('已模拟会话过期：此时所有后台写操作应返回 403');
  } catch (e) {
    reportError(e, '模拟会话过期');
  }
}

// ------------------------------ 展示数据与表单 ------------------------------

// 规格：文本行「规格名: 选项A|选项B」→ 结构化数组
function parseSpecs(text) {
  const result = [];
  const lines = String(text || '').split('\n').map((line) => line.trim()).filter(Boolean);
  for (const line of lines) {
    const index = line.search(/[:：]/);
    if (index <= 0) throw new Error('规格行格式应为「规格名: 选项A|选项B」');
    const name = line.slice(0, index).trim();
    const options = line.slice(index + 1).split('|').map((s) => s.trim()).filter(Boolean);
    if (!name || !options.length) throw new Error('规格名或选项不能为空');
    result.push({ name: name, options: options });
  }
  return result;
}

// 图文：文本行「文本: 内容」/「图片: /路径」→ 结构化数组
function parseRichText(text) {
  const result = [];
  const lines = String(text || '').split('\n').map((line) => line.trim()).filter(Boolean);
  for (const line of lines) {
    const index = line.search(/[:：]/);
    if (index <= 0) throw new Error('图文行格式应为「文本: 内容」或「图片: /路径」');
    const type = line.slice(0, index).trim();
    const value = line.slice(index + 1).trim();
    if (!value) throw new Error('图文内容不能为空');
    if (type === '文本') result.push({ type: 'text', value: value });
    else if (type === '图片') result.push({ type: 'image', value: value });
    else throw new Error('图文行前缀仅支持「文本」或「图片」');
  }
  return result;
}

// 结构化数组 → 文本行（编辑框回填）
function stringifySpecs(specs) {
  return (specs || []).map((s) => s.name + ': ' + (s.options || []).join('|')).join('\n');
}
function stringifyRichText(items) {
  return (items || []).map((item) =>
    (item.type === 'image' ? '图片' : '文本') + ': ' + item.value).join('\n');
}

// 用展示数据回填表单与只读预览（所有值均以 textContent 写入）
function renderDisplay(data) {
  const storeForm = document.getElementById('storeForm');
  storeForm.elements.storeName.value = data.store.storeName || '';
  storeForm.elements.description.value = data.store.description || '';
  storeForm.elements.coverImage.value = data.store.coverImage || '';

  const productForm = document.getElementById('productForm');
  productForm.elements.name.value = data.product.name || '';
  productForm.elements.priceText.value = data.product.priceText || '';
  productForm.elements.stockText.value = data.product.stockText || '';
  productForm.elements.images.value = (data.product.images || []).join(',');
  productForm.elements.specs.value = stringifySpecs(data.product.specs);
  productForm.elements.richText.value = stringifyRichText(data.product.richText);

  document.getElementById('currentStatus').textContent = data.displayStatus;
  document.getElementById('currentStatusLabel').textContent =
    data.displayStatus === 'published' ? '已发布（本地）' : '草稿';
  document.getElementById('currentStatus').className =
    'status-badge ' + (data.displayStatus === 'published' ? 'status-published' : 'status-draft');
  document.getElementById('displayPreview').textContent = JSON.stringify(data, null, 2);
}

async function loadDisplay() {
  const data = await api('/api/display/home');
  renderDisplay(data);
  return data;
}

async function saveStore(event) {
  event.preventDefault();
  try {
    const form = event.currentTarget;
    await api('/api/admin/store', Object.assign({ method: 'PUT' }, body({
      storeName: form.elements.storeName.value.trim(),
      description: form.elements.description.value.trim(),
      coverImage: form.elements.coverImage.value.trim()
    })));
    await loadDisplay();
    toast('店铺已保存；首页与推荐页读取的是同一条记录');
  } catch (e) {
    reportError(e, '保存店铺');
  }
}

async function saveProduct(event) {
  event.preventDefault();
  try {
    const form = event.currentTarget;
    // 先在本地解析文本行，格式错误时不发请求
    const specs = parseSpecs(form.elements.specs.value);
    const richText = parseRichText(form.elements.richText.value);
    const images = form.elements.images.value.split(',')
      .map((s) => s.trim()).filter(Boolean);
    await api('/api/admin/product', Object.assign({ method: 'PUT' }, body({
      name: form.elements.name.value.trim(),
      priceText: form.elements.priceText.value.trim(),
      stockText: form.elements.stockText.value.trim(),
      images: images,
      specs: specs,
      richText: richText
    })));
    await loadDisplay();
    toast('商品/规格/图文已保存；前端展示接口已同步');
  } catch (e) {
    reportError(e, '保存商品');
  }
}

async function setDisplayStatus(status) {
  try {
    await api('/api/admin/display/status', Object.assign({ method: 'PUT' }, body({
      displayStatus: status
    })));
    await loadDisplay();
    await loadAudit();
    toast('展示状态已切为：' + status + '（本地状态，非真实发布）');
  } catch (e) {
    reportError(e, '切换展示状态');
  }
}

// ------------------------------ 审计日志 ------------------------------

async function loadAudit() {
  const tbody = document.getElementById('auditBody');
  try {
    const data = await api('/api/admin/audit');
    tbody.textContent = '';
    if (!data.items.length) {
      const row = document.createElement('tr');
      const cell = document.createElement('td');
      cell.colSpan = 6;
      cell.textContent = '暂无审计记录';
      row.appendChild(cell);
      tbody.appendChild(row);
      return;
    }
    for (const item of data.items) {
      const row = document.createElement('tr');
      const values = [
        item.time,
        item.role,
        item.action,
        (item.fields || []).join('、') || '—',
        item.result,
        item.ipMasked
      ];
      values.forEach((value) => {
        const cell = document.createElement('td');
        cell.textContent = String(value); // 不使用 innerHTML，避免日志内容注入页面
        row.appendChild(cell);
      });
      tbody.appendChild(row);
    }
  } catch (e) {
    tbody.textContent = '';
    const row = document.createElement('tr');
    const cell = document.createElement('td');
    cell.colSpan = 6;
    cell.textContent = '无法读取审计日志：' + ((e && e.message) || '未知错误');
    row.appendChild(cell);
    tbody.appendChild(row);
  }
}

// ------------------------------ 事件绑定与初始化 ------------------------------

function bindEvents() {
  document.querySelectorAll('[data-role]').forEach((button) => {
    button.addEventListener('click', () => switchRole(button.getAttribute('data-role')));
  });
  document.querySelectorAll('[data-status]').forEach((button) => {
    button.addEventListener('click', () => setDisplayStatus(button.getAttribute('data-status')));
  });
  document.getElementById('btnExpire').addEventListener('click', simulateExpired);
  document.getElementById('btnRefreshSession').addEventListener('click', async () => {
    try { await loadSession(); toast('会话状态已刷新'); } catch (e) { reportError(e, '刷新会话'); }
  });
  document.getElementById('btnRefreshAudit').addEventListener('click', async () => {
    await loadAudit();
  });
  document.getElementById('storeForm').addEventListener('submit', saveStore);
  document.getElementById('productForm').addEventListener('submit', saveProduct);
}

async function init() {
  bindEvents();
  try {
    await Promise.all([loadSession(), loadDisplay()]);
  } catch (e) {
    reportError(e, '初始化');
  }
  await loadAudit();
}

document.addEventListener('DOMContentLoaded', init);
