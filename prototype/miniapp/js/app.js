/* D版交付原型 · 小程序端导航逻辑（纯静态，无后端、无外部依赖） */
(function () {
  'use strict';

  var PAGES = {
    U1: { title: '拾陆生活', tab: 'U1' },
    U2: { title: '推荐', tab: 'U2' },
    U3: { title: '商品详情', tab: null },
    U4: { title: '我的', tab: 'U4' },
    M0: { title: '商家工作台', tab: null },
    M1: { title: 'M1 · 我的店铺', tab: null },
    M2: { title: 'M2 · 商品 / 图文', tab: null },
    M3: { title: 'M3 · 展示状态', tab: null },
    M4: { title: 'M4 · 入驻申请', tab: null },
    M5: { title: 'M5 · 收款码展示', tab: null }
  };

  var viewport = document.getElementById('viewport');
  var navTitle = document.getElementById('navTitle');
  var navBack = document.getElementById('navBack');
  var tabbar = document.getElementById('tabbar');
  var toastEl = document.getElementById('toast');
  var pages = Array.prototype.slice.call(document.querySelectorAll('.page'));
  var tabs = Array.prototype.slice.call(document.querySelectorAll('.tab'));
  var indexButtons = Array.prototype.slice.call(document.querySelectorAll('.index-group button'));

  var current = 'U1';
  var stack = ['U1'];
  var toastTimer = null;

  function render(id) {
    if (!PAGES[id]) { return; }
    current = id;

    pages.forEach(function (page) {
      page.classList.toggle('active', page.getAttribute('data-page') === id);
    });

    navTitle.textContent = PAGES[id].title;
    navBack.hidden = stack.length <= 1;

    var tab = PAGES[id].tab;
    tabbar.hidden = !tab;
    tabs.forEach(function (btn) {
      btn.classList.toggle('active', btn.getAttribute('data-tab') === tab);
    });

    indexButtons.forEach(function (btn) {
      btn.classList.toggle('active', btn.getAttribute('data-go') === id);
    });

    viewport.scrollTop = 0;
  }

  function go(id) {
    if (!PAGES[id] || id === current) { return; }
    if (id === 'M4') { m4Reset(); }
    stack.push(id);
    render(id);
    if (id === 'M4') { m4ShowStep('S0'); }
  }

  function goTab(id) {
    stack = [id];
    render(id);
  }

  function back() {
    if (stack.length > 1) {
      stack.pop();
    } else {
      stack = ['U1'];
    }
    render(stack[stack.length - 1]);
  }

  function toast(message) {
    toastEl.textContent = message;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      toastEl.classList.remove('show');
    }, 2200);
  }

  document.addEventListener('click', function (event) {
    var goEl = event.target.closest('[data-go]');
    if (goEl) { go(goEl.getAttribute('data-go')); return; }

    var tabEl = event.target.closest('[data-tab]');
    if (tabEl) { goTab(tabEl.getAttribute('data-tab')); return; }

    var toastElTarget = event.target.closest('[data-toast]');
    if (toastElTarget) { toast(toastElTarget.getAttribute('data-toast')); return; }

    if (event.target.closest('#navBack')) { back(); }
  });

  /* ===== M4 入驻资料流程 S0~S7：合成演示状态与校验（无接口、无真实文件） ===== */
  var M4_STEPS = ['S0', 'S1', 'S2', 'S3', 'S4', 'S5', 'S6', 'S7'];
  var m4State = null;

  function m4InitialState() {
    return { step: 'S0', draft: false, front: false, back: false, photo1: false, photo2: false,
      ocrCard: null, cardChecked: false, checkToggle: false };
  }

  function m4Esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function m4Set(selector, text, className) {
    var el = document.querySelector(selector);
    if (!el) { return; }
    el.textContent = text || '';
    el.className = className + (text ? ' show' : '');
  }

  function m4Error(step, message) { m4Set('[data-m4-error="' + step + '"]', message, 'm4-error'); }
  function m4Info(step, message) { m4Set('[data-m4-info="' + step + '"]', message, 'm4-info'); }

  function m4Val(id) {
    var el = document.getElementById(id);
    return el ? el.value.trim() : '';
  }

  function m4Slot(id, done, text) {
    var el = document.getElementById(id);
    if (!el) { return; }
    el.classList.toggle('done', done);
    var state = el.querySelector('.slot-state');
    if (state) { state.textContent = text; }
  }

  function m4UpdateScene() {
    var picked = document.querySelector('input[name="m4-scene"]:checked');
    var isEntity = !!picked && picked.value === '实体';
    var isMini = !!picked && picked.value === '纯小程序';
    var photos = document.getElementById('m4-photo-block');
    var note = document.getElementById('m4-nonentity-note');
    if (photos) { photos.hidden = !isEntity; }
    if (note) { note.hidden = !isMini; }
    if (picked) { m4Info('S3', '已选场景：' + picked.value + (isEntity ? '（实体必传两门店照片）' : '（非实体不沿用实体必传规则）')); }
  }

  function m4UpdateEnterprise() {
    var corporate = document.getElementById('m4-corporate');
    if (corporate) { corporate.hidden = m4Val('m4-entity-type') !== '企业'; }
  }

  function m4Validate(step) {
    var errors = [];
    if (step === 'S1') {
      if (!m4Val('m4-entity-type')) { errors.push('主体类型必选（枚举【待确认】）'); }
      if (!m4Val('m4-entity-name')) { errors.push('主体名称必填'); }
      if (!m4Val('m4-license')) { errors.push('营业执照信息必填'); }
    } else if (step === 'S2') {
      if (!m4Val('m4-legal-name')) { errors.push('法人姓名必填'); }
      if (!m4Val('m4-legal-id')) { errors.push('法人标识必填'); }
      if (!m4State.front) { errors.push('身份证正面未选择合成图'); }
      if (!m4State.back) { errors.push('身份证反面未选择合成图'); }
    } else if (step === 'S3') {
      var picked = document.querySelector('input[name="m4-scene"]:checked');
      if (!picked) { errors.push('经营场景必选'); }
      else if (picked.value === '实体') {
        if (!m4State.photo1) { errors.push('实体场景：门店照片 01 未选择'); }
        if (!m4State.photo2) { errors.push('实体场景：门店照片 02 未选择'); }
      }
    } else if (step === 'S4') {
      if (!m4Val('m4-shop-name')) { errors.push('商铺展示名必填'); }
      if (!m4Val('m4-industry')) { errors.push('行业类目必选'); }
    } else if (step === 'S5') {
      if (m4State.ocrCard !== 'success') { errors.push('结算账户未完成成功回填（合成）'); }
      if (!m4State.cardChecked) { errors.push('请确认核对回填字段'); }
    }
    m4Error(step, errors.length ? errors.join('；') : '');
    return errors;
  }

  function m4AllErrors() {
    var all = [];
    ['S1', 'S2', 'S3', 'S4', 'S5'].forEach(function (step) {
      all = all.concat(m4Validate(step));
    });
    return all;
  }

  function m4RenderSummary() {
    var box = document.getElementById('m4-summary');
    var errBox = document.getElementById('m4-errors');
    if (!box || !errBox) { return; }
    var picked = document.querySelector('input[name="m4-scene"]:checked');
    var rows = [
      ['S1 主体类型', m4Val('m4-entity-type') || '未填'],
      ['S1 主体名称', m4Val('m4-entity-name') || '未填'],
      ['S1 营业执照信息', m4Val('m4-license') || '未填'],
      ['S2 法人姓名', m4Val('m4-legal-name') || '未填'],
      ['S2 法人标识', m4Val('m4-legal-id') || '未填'],
      ['S2 身份证正面', m4State.front ? '已选合成图 SYN-ID-FRONT-0002（合成）' : '未选'],
      ['S2 身份证反面', m4State.back ? '已选合成图 SYN-ID-BACK-0002（合成）' : '未选'],
      ['S3 经营场景', picked ? picked.value : '未选'],
      ['S3 门店照片', picked && picked.value === '实体' ? ('01 ' + (m4State.photo1 ? '已选' : '未选') + ' / 02 ' + (m4State.photo2 ? '已选' : '未选')) : '非实体：不适用（不校验）'],
      ['S4 商铺展示名', m4Val('m4-shop-name') || '未填'],
      ['S4 行业类目', m4Val('m4-industry') || '未选'],
      ['S4 费率 / 周期', '以适用原规范为准，具体值【待确认】'],
      ['S5 结算账户', m4State.ocrCard === 'success' ? ('SYN-BANKCARD-0005 / SYNTHETIC-TEXT-0001（合成回填）' + (m4State.cardChecked ? ' · 已核对' : ' · 未核对')) : '未完成成功回填'],
      ['S5 对公字段', m4Val('m4-entity-type') === '企业' ? '需填（判定条件与字段【待确认】）' : '不适用']
    ];
    box.innerHTML = rows.map(function (row) {
      return '<div class="m4-sum-row"><span>' + m4Esc(row[0]) + '</span><b>' + m4Esc(row[1]) + '</b></div>';
    }).join('');

    var errors = m4AllErrors();
    errBox.innerHTML = errors.length
      ? '<div class="m4-err-title">校验错误清单（就地提示）：</div>' + errors.map(function (error) {
          return '<div class="m4-err-item">· ' + m4Esc(error) + '</div>';
        }).join('')
      : '<div class="m4-ok">校验通过（仅原型，不提交）</div>';
  }

  function m4ShowStep(step) {
    if (M4_STEPS.indexOf(step) < 0) { return; }
    m4State.step = step;
    var steps = Array.prototype.slice.call(document.querySelectorAll('.m4-step'));
    steps.forEach(function (el) { el.classList.toggle('active', el.getAttribute('data-step') === step); });
    var tabs = Array.prototype.slice.call(document.querySelectorAll('[data-step-go]'));
    tabs.forEach(function (el) { el.classList.toggle('active', el.getAttribute('data-step-go') === step); });
    if (step === 'S3') { m4UpdateScene(); }
    if (step === 'S5') { m4UpdateEnterprise(); }
    if (step === 'S6') { m4RenderSummary(); }
    navTitle.textContent = 'M4 · 入驻申请 · ' + step;
    viewport.scrollTop = 0;
  }

  function m4Reset() {
    m4State = m4InitialState();
    var form = document.querySelector('.page[data-page="M4"]');
    if (!form) { return; }
    Array.prototype.slice.call(form.querySelectorAll('input, select, textarea')).forEach(function (el) {
      if (el.type === 'radio') { el.checked = false; }
      else if (el.type === 'checkbox') { el.checked = false; }
      else { el.value = ''; }
    });
    var ocrCase = document.getElementById('m4-ocr-case');
    if (ocrCase) { ocrCase.value = 'OCR-SUCCESS-001'; }
    ['m4-id-front', 'm4-id-back', 'm4-photo-1', 'm4-photo-2'].forEach(function (id) {
      m4Slot(id, false, '未选择合成图');
    });
    M4_STEPS.forEach(function (step) { m4Error(step, ''); m4Info(step, ''); });
    var feedback = document.getElementById('m4-ocr-feedback');
    if (feedback) {
      feedback.textContent = '尚未选择合成图；卡图仅供 OCR、不存卡图、不上传业务存储。';
      feedback.className = 'm4-ocr-feedback';
    }
    var photos = document.getElementById('m4-photo-block');
    var note = document.getElementById('m4-nonentity-note');
    var corporate = document.getElementById('m4-corporate');
    if (photos) { photos.hidden = true; }
    if (note) { note.hidden = true; }
    if (corporate) { corporate.hidden = true; }
  }

  function m4RunOcr() {
    var selected = m4Val('m4-ocr-case');
    var holder = document.getElementById('m4-holder');
    var cardNo = document.getElementById('m4-cardno');
    var bank = document.getElementById('m4-bank');
    m4State.cardChecked = false;
    if (selected === 'OCR-SUCCESS-001') {
      if (holder) { holder.value = 'SYNTHETIC-TEXT-0001（合成回填）'; }
      if (cardNo) { cardNo.value = 'SYN-BANKCARD-0005（合成回填）'; }
      if (bank) { bank.value = '开户行【待确认】（合成回填）'; }
      m4State.ocrCard = 'success';
      m4Set('#m4-ocr-feedback', 'OCR-SUCCESS-001：成功回填（合成值，可核对 / 可改）。不存卡图、不上传业务存储。', 'm4-ocr-feedback ok');
      m4Info('S5', '状态：成功回填；请确认核对回填字段。');
    } else {
      if (holder) { holder.value = ''; }
      if (cardNo) { cardNo.value = ''; }
      if (bank) { bank.value = ''; }
      if (selected === 'OCR-BLURRY-002') {
        m4State.ocrCard = 'blurry';
        m4Set('#m4-ocr-feedback', 'OCR-BLURRY-002：不清晰，请重拍；未静默落库、未生成回填值。请再次点击上方唯一「上传银行卡」入口重拍。', 'm4-ocr-feedback warn');
      } else if (selected === 'OCR-TIMEOUT-003') {
        m4State.ocrCard = 'timeout';
        m4Set('#m4-ocr-feedback', 'OCR-TIMEOUT-003：超时，可重试；不卡死、不重复提交。请再次点击上方唯一入口重试。', 'm4-ocr-feedback warn');
      } else if (selected === 'OCR-CANCEL-004') {
        m4State.ocrCard = 'cancel';
        m4Set('#m4-ocr-feedback', 'OCR-CANCEL-004：已取消（静默返回，无识别结果、无副作用）。', 'm4-ocr-feedback neutral');
      }
      m4Info('S5', '状态：未取得识别结果；不可进入下一步。');
    }
    m4Error('S5', '');
  }

  function m4Next() {
    var step = m4State.step;
    var index = M4_STEPS.indexOf(step);
    if (step === 'S6') {
      var errors = m4AllErrors();
      if (errors.length) {
        m4Error('S6', '存在 ' + errors.length + ' 项校验错误，不能进入下一步；请返回修改。');
        m4Set('[data-m4-info="S6"]', '存在 ' + errors.length + ' 项校验错误，不能进入下一步；请返回修改。', 'm4-info warn');
        return;
      }
      m4Error('S6', '');
      if (index < M4_STEPS.length - 1) { m4ShowStep(M4_STEPS[index + 1]); }
      return;
    }
    if (m4Validate(step).length) { return; }
    if (index < M4_STEPS.length - 1) { m4ShowStep(M4_STEPS[index + 1]); }
  }

  document.addEventListener('click', function (event) {
    var stepBtn = event.target.closest('[data-step-go]');
    if (stepBtn) { m4ShowStep(stepBtn.getAttribute('data-step-go')); return; }

    var actionBtn = event.target.closest('[data-m4-action]');
    if (!actionBtn) { return; }
    var action = actionBtn.getAttribute('data-m4-action');
    var stepIndex = M4_STEPS.indexOf(m4State.step);

    if (action === 'next') { m4Next(); return; }
    if (action === 'prev') {
      if (stepIndex > 0) { m4ShowStep(M4_STEPS[stepIndex - 1]); }
      return;
    }
    if (action === 'edit') { m4ShowStep(actionBtn.getAttribute('data-edit-step')); return; }
    if (action === 'ocr-license') {
      var name = document.getElementById('m4-entity-name');
      var license = document.getElementById('m4-license');
      if (name) { name.value = 'SYNTHETIC-主体-0001（合成回填）'; }
      if (license) { license.value = 'SYN-LICENSE-0001（合成回填 · 字段schema【待确认】）'; }
      m4Info('S1', 'OCR 回填完成：以上值均为合成数据，可手动修改。');
      m4Error('S1', '');
      return;
    }
    if (action === 'draft') {
      m4State.draft = true;
      m4Info('S1', '草稿已留存（仅本地合成演示）；自动回填规则【待确认】。');
      return;
    }
    if (action === 'id-front') {
      m4State.front = true;
      m4Slot('m4-id-front', true, '已选 SYN-ID-FRONT-0002（合成）');
      m4Info('S2', '正面独立槽位已选合成图；不存真实证件。');
      return;
    }
    if (action === 'id-back') {
      m4State.back = true;
      m4Slot('m4-id-back', true, '已选 SYN-ID-BACK-0002（合成）');
      m4Info('S2', '反面独立槽位已选合成图；不存真实证件。');
      return;
    }
    if (action === 'photo-1') {
      m4State.photo1 = true;
      m4Slot('m4-photo-1', true, '已选 SYN-STORE-PHOTO-01（合成）');
      return;
    }
    if (action === 'photo-2') {
      m4State.photo2 = true;
      m4Slot('m4-photo-2', true, '已选 SYN-STORE-PHOTO-02（合成）');
      return;
    }
    if (action === 'card-upload') { m4RunOcr(); return; }
    if (action === 'card-check') {
      if (m4State.ocrCard !== 'success') { m4Error('S5', '尚未取得成功回填（合成），无法核对。'); return; }
      m4State.cardChecked = true;
      m4Info('S5', '已核对回填字段（合成值可改）；上传≠正式进件。');
      m4Error('S5', '');
      return;
    }
    if (action === 'check-toggle') {
      m4State.checkToggle = !m4State.checkToggle;
      m4Info('S6', m4State.checkToggle ? '提交前核对：已勾选（仅原型，不提交）。' : '提交前核对：未勾选。');
    }
  });

  document.addEventListener('change', function (event) {
    if (!event.target) { return; }
    if (event.target.id === 'm4-entity-type') { m4UpdateEnterprise(); }
    if (event.target.name === 'm4-scene') { m4UpdateScene(); m4Error('S3', ''); }
  });

  render('U1');
}());
