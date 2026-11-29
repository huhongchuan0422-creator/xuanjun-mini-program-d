/* D版交付原型 · PC 运营后台导航逻辑（纯静态，无后端、无外部依赖） */
(function () {
  'use strict';

  var TITLES = {
    P1: '平台首页 / 概览',
    P2: '商家管理',
    P3: '店铺与商品审核',
    P4: '入驻核对',
    P5: '场景 / 行业 / 结算规则',
    P6: '广告配置',
    P7: '收款与交易只读核对',
    P8: '审计日志'
  };

  var ROLE_NOTE = {
    ops: '当前身份：平台运营 · 查看 / 审核【待确认：运营权限矩阵】',
    admin: '当前身份：平台管理员 · 管理商家（列表 / 状态 / 审核入口）【待确认：管理员独有动作】'
  };

  var views = Array.prototype.slice.call(document.querySelectorAll('.view'));
  var sideItems = Array.prototype.slice.call(document.querySelectorAll('.side-item'));
  var crumbTitle = document.getElementById('crumbTitle');
  var roleNote = document.getElementById('roleNote');
  var toastEl = document.getElementById('toast');
  var toastTimer = null;

  function showView(id) {
    if (!TITLES[id]) { return; }
    views.forEach(function (view) {
      view.classList.toggle('active', view.getAttribute('data-view') === id);
    });
    sideItems.forEach(function (item) {
      item.classList.toggle('active', item.getAttribute('data-view') === id);
    });
    crumbTitle.textContent = TITLES[id];
    document.getElementById('content').scrollTop = 0;
    window.scrollTo(0, 0);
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
    var viewEl = event.target.closest('[data-view]');
    if (viewEl) { showView(viewEl.getAttribute('data-view')); return; }

    var roleEl = event.target.closest('[data-role]');
    if (roleEl) {
      var role = roleEl.getAttribute('data-role');
      Array.prototype.slice.call(document.querySelectorAll('.seg')).forEach(function (btn) {
        btn.classList.toggle('active', btn === roleEl);
      });
      if (roleNote) { roleNote.textContent = ROLE_NOTE[role]; }
      return;
    }

    var toastTarget = event.target.closest('[data-toast]');
    if (toastTarget) { toast(toastTarget.getAttribute('data-toast')); }
  });

  showView('P1');
}());
