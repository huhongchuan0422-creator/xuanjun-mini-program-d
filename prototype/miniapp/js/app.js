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
    stack.push(id);
    render(id);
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

  render('U1');
}());
