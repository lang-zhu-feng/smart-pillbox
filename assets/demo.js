'use strict';
(() => {
  const $ = s => document.querySelector(s);
  const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const base = location.protocol === 'file:' ? 'http://127.0.0.1:8766' : location.origin;
  const publicScan = document.body.classList.contains('public-scan');
  const offlineScan = document.body.classList.contains('offline-scan');
  const remoteBox = document.body.classList.contains('remote-box');
  const sessionKey = offlineScan ? 'medguard.offline.session.v1' : publicScan ? 'medguard.scan.v2' : 'medguard.session.v2';
  function sessionValue(value) {
    try {
      if (value === undefined) return localStorage.getItem(sessionKey) || '';
      if (value) localStorage.setItem(sessionKey, value);
      else localStorage.removeItem(sessionKey);
    } catch (_) {
      return '';
    }
  }
  let token = sessionValue(), state = null, page = 'home', mode = 'preview', authMode = 'login', modalAction = null, toastTimer, busy = false, lockUntil = 0;
  let addingElder = false, medicineOrigin = 'pillbox', elderVersion = 0;
  function elderPicker() {
    if (!Array.isArray(state.elders) || !state.elders.length)
      return '<span class="elder-control">'+escape(state.elder?.name || '家人')+' · 请重启电脑演示服务以切换老人</span>';
    return '<label class="elder-control">切换老人 <select data-elder-picker>' +
      state.elders.map(e => '<option value="'+escape(e.id)+'" '+(e.id===state.elderId?'selected':'')+'>'+escape(e.name)+'</option>').join('')+'</select></label>';
  }
  const days = ['周一','周二','周三','周四','周五','周六','周日'];
  const slots = [{key:'morning',name:'早',fullName:'早餐后'},{key:'noon',name:'中',fullName:'午餐后'},{key:'evening',name:'晚',fullName:'晚餐后'}];
  const statuses = {PENDING:['待开盒','pending'],REMINDING:['提醒中','reminding'],COMPLETED:['已开盒','completed'],CONFIRMED:['家属已确认','confirmed'],OVERDUE:['待确认','overdue'],NO_MEDICATION:['无计划','none']};
  statuses.SELF_CONFIRMED = ['已确认服药','confirmed'];
  const paths = {home:'<path d="m3 10 9-7 9 7v10H3Z"/><path d="M9 20v-7h6v7"/>',pillbox:'<rect x="3" y="5" width="18" height="15" rx="4"/><path d="M3 11h18M9 5v15m6-15v15"/>',plans:'<rect x="4" y="5" width="16" height="16" rx="3"/><path d="M8 3v4m8-4v4M8 12h8m-8 4h5"/>',alerts:'<path d="M5 16h14l-2-3V9a5 5 0 0 0-10 0v4ZM10 20h4"/>',profile:'<circle cx="12" cy="8" r="4"/><path d="M4 21v-2a8 8 0 0 1 16 0v2"/>',sun:'<circle cx="12" cy="12" r="4"/><path d="M12 1v3m0 16v3M1 12h3m16 0h3M4 4l2 2m12 12 2 2M4 20l2-2M18 6l2-2"/>',heart:'<path d="M20 5c-3-3-6-1-8 1-2-2-5-4-8-1-4 4 0 8 8 15 8-7 12-11 8-15Z"/>'};

  Object.assign(paths, {
    companions:'<circle cx="9" cy="8" r="3"/><path d="M3 21v-3a6 6 0 0 1 12 0v3M16 5a3 3 0 0 1 0 6m2 3a5 5 0 0 1 3 4v3"/>',
    shop:'<path d="M4 8h16l-1 13H5L4 8Zm4 0V6a4 4 0 0 1 8 0v2"/>',
    settings:'<circle cx="12" cy="12" r="3"/><path d="m9 3-1 3-3 1-2 5 2 5 3 1 1 3h6l1-3 3-1 2-5-2-5-3-1-1-3Z"/>',
    history:'<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>',
    medicine:'<path d="m5 13 8-8a4.2 4.2 0 0 1 6 6l-8 8a4.2 4.2 0 0 1-6-6Zm3-3 6 6"/>',
    orders:'<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 8h6m-6 4h6m-6 4h3"/>'
  });

  const icon = name => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name] || paths.heart}</svg>`;
  const deviceLabel = () => state.device.hasConnected ? '曾接入硬件' : '尚未接入硬件';
  const source = s => s === 'hardware' ? '真实设备' : s === 'family' ? '家属确认' : s === 'demo' ? '软件模拟' : '时间规则';
  function connection(ok, message) { $('#connection').className = 'connection ' + (ok ? 'connected' : 'failed'); $('#connection span').textContent = message; }
  async function api(path, method='GET', body, elderId=state?.elderId) {
    if (offlineScan) return window.MedOffline.request(path, method, body, elderId);
    const version=elderVersion;
    let response, data;
    try {
      response = await fetch(base + path, {method,headers:{'Content-Type':'application/json',...(elderId ? {'X-Elder-Id':elderId} : {}),...(token ? {Authorization:'Bearer '+token} : {})},...(body !== undefined ? {body:JSON.stringify(body)} : {}),signal:window.AbortSignal?.timeout?.(10000)});
      data = await response.json();
    } catch (_) {
      if(version!==elderVersion)throw new Error('老人已切换，请在当前档案继续');
      connection(false,'暂时无法连接药盒服务');
      if (path === '/api/reminders/reset') throw new Error('暂时无法确认重置结果，请稍后刷新查看早药格状态');
      throw new Error(remoteBox?'药盒服务暂时无法访问，请稍后刷新':publicScan?'连接失败，请稍后重试':'无法读取药盒服务响应，请检查电脑上的演示服务');
    }
    if(version!==elderVersion)throw new Error('老人已切换，请在当前档案继续');
    if (!response.ok) {
      if (response.status === 401 && !path.startsWith('/api/auth/')) {
        showAuth();
        if (publicScan && !openingScan) startScan();
      }
      const detail = data.detail;
      const error = new Error(typeof detail === 'string' ? detail : Array.isArray(detail) ? '请检查填写内容、手机号及密码格式' : detail?.message || '请求未完成，请重试');
      error.detail = detail; error.status = response.status; throw error;
    }
    connection(true,'本地服务已连接 · 数据自动保存'); return data;
  }
  function toast(message) { clearTimeout(toastTimer); $('#toast').textContent = message; $('#toast').hidden = false; toastTimer=setTimeout(()=>$('#toast').hidden=true,3000); }
  function showAuth() { window.MedSupport.reset();addingElder=false;elderVersion++;token='';state=null;sessionValue('');$('#auth-screen').hidden=false;$('#editor-panel').hidden=true;$('#guide').hidden=false;closeModal(); }
  async function authenticated(session) { token=session.token;sessionValue(token);state=await api('/api/state');$('#auth-screen').hidden=true;page='home';render();fillEditor();setMode(mode); }
  let openingScan = false;
  async function startScan() {
    if (openingScan) return;
    openingScan = true;
    $('#scan-entry').hidden = false;
    $('#tabs').hidden = true;
    $('#scan-retry').hidden = true;
    $('#scan-status').textContent = '正在打开药盒…';
    try {
      if (token) {
        try {
          state = await api('/api/state');
        } catch (error) {
          if (error.status !== 401) throw error;
        }
      }
      if (!token) await authenticated(await api('/api/auth/guest', 'POST'));
      render();
      $('#scan-entry').hidden = true;
      $('#tabs').hidden = false;
    } catch (error) {
      $('#scan-status').textContent = error.message;
      $('#scan-retry').hidden = false;
    } finally {
      openingScan = false;
    }
  }
  async function action(path, method='POST', body, message='已保存') {
    if (busy) return; busy=true;
    try { state=await api(path,method,body);render();toast(message);return state; } catch(e){toast(e.message);} finally{busy=false;}
  }
  function fillEditor() { if (!state) return; const f=$('#profile-form'); for(const key of ['name','age','relation','homeTitle','address','emergencyContact']) f.elements[key].value=state.elder[key] ?? ''; }
  function setMode(value) {mode=value;$('.workspace').classList.toggle('editing',mode==='edit');document.querySelectorAll('[data-mode]').forEach(b=>b.classList.toggle('active',b.dataset.mode===mode));$('#guide').hidden=mode==='edit' && !!state;$('#editor-panel').hidden=mode!=='edit'||!state;if(mode==='edit'&&state)fillEditor();}
  function modal(title, html, label, callback) { $('#modal-title').textContent=title;$('#modal-body').innerHTML=html;$('#modal-confirm').textContent=label||'知道了';$('#modal-confirm').hidden=!callback;modalAction=callback;$('#modal-mask').hidden=false;$('#modal-cancel').focus(); }
  function closeModal() {$('#modal-mask').hidden=true;$('#modal-body').replaceChildren();modalAction=null;}
  const today = () => (state.meta.updatedAt || '').slice(0,10);
  const taskTime = task => task.startAt ? task.startAt.slice(11,16) : task.time || '—';
  const morningTask = () => state.tasks.find(t => t.date === today() && t.slotKey === 'morning');

  function resetMorningPlan() {
    const task = morningTask();
    if (!task?.medicines.length || task.manualResetFrom) {
      toast(task?.manualResetFrom ? '本轮提醒已重置' : '今天没有早药格提醒');
      return;
    }
    modal('重置今天的早药格提醒？',
      '<p>结束本轮提醒，保留每周计划和开盒记录。下一次演示可在「用药计划」修改提醒时间。</p>',
      '确认重置', async () => {
        const result = await action('/api/reminders/reset', 'PUT', {previousStartAt:task.startAt}, '本轮提醒已重置');
        if (result) closeModal();
      });
  }
  const canResetMorning = () => publicScan || offlineScan || (remoteBox && state?.isPresentationBox);
  const canConfirm = task => task && task.date === today() && (state.device.monitoredSlots || ['morning']).includes(task.slotKey) && ['REMINDING','OVERDUE'].includes(task.status) && !task.demoOverride && task.source !== 'demo';
  const alertCard = a => '<button class="alert-card '+(a.read?'':'unread')+'" data-alert="'+escape(a.id)+'"><span class="alert-icon">'+icon('alerts')+'</span><span class="alert-copy"><h3>'+escape(a.title)+'</h3><p>'+escape(a.detail)+'</p><small>'+escape(a.time)+' · '+source(a.source)+' · '+(a.read?'已读':'未读')+'</small></span><span class="chevron">›</span></button>';
  function home() {
    const tasks=state.tasks.filter(t=>t.date===today()&&t.medicines.length), unread=state.alerts.filter(a=>!a.read);
    const recent=unread.slice(0,2), due=tasks.filter(canConfirm);
    return (offlineScan?'<div class="device-summary"><span>离线体验</span><span>数据仅保存在此设备</span></div>':'')+'<div class="home-greeting"><div><div class="eyebrow">每一天，都有牵挂</div><h2>你好，'+escape(state.meta.familyName)+'</h2><div class="date">'+escape(today().replaceAll('-','.'))+' · 记得问候家人</div></div><span class="sun-icon">'+icon('sun')+'</span></div>'+
      '<section class="home-hero"><div><span class="hero-kicker">把关心放进日常</span><h3>安心用药，<br>好好生活。</h3><button data-page="family">看看家人的近况 <span>↗</span></button></div><img src="assets/home-scene.svg" alt="家人在温暖的客厅中相伴"></section>'+
      '<section class="home-messages"><div class="section-row"><h3>消息提醒 <span class="count-badge">'+unread.length+'</span></h3><button class="text-btn" data-page="alerts">全部消息 ›</button></div>'+
      (recent.length?recent.map(alertCard).join(''):'<div class="quiet-message"><span class="quiet-icon">'+icon('alerts')+'</span><div><strong>暂时没有新消息</strong><p>开盒与提醒动态，会出现在这里。</p></div></div>')+
      due.map(t=>'<article class="confirmation-card"><div><strong>'+escape(t.slotFullName)+' · '+escape(taskTime(t))+'</strong><p>请联系家人核实后，再停止本次提醒。</p></div><button class="secondary-btn" data-confirm="'+escape(t.id)+'">家属确认</button></article>').join('')+'</section>';
  }
  function pillbox() {
    return '<header class="box-heading"><div><div class="eyebrow">一周安排 · 一眼看清</div><h2 class="page-heading">家里的药盒</h2>'+elderPicker()+'</div><button class="icon-button" data-page="device" aria-label="设备设置">'+icon('settings')+'</button></header>'+
      (remoteBox && state.isPresentationBox?'<div class="device-summary"><span>实体早药格</span><span class="device-code">'+escape(state.device.code)+'</span></div>':publicScan?'<div class="device-summary"><span class="device-dot"></span><span>药格状态来自示例记录</span></div>':'<button class="device-summary" data-page="device"><span class="device-dot"></span><span>'+deviceLabel()+'</span><span class="device-code">'+escape(state.device.code)+'</span><span>›</span></button>')+
      '<div class="week-board"><div class="week-head">日期</div>'+slots.map(s=>'<div class="week-head">'+s.fullName+'</div>').join('')+
      days.map((day,index)=>{const row=slots.map(s=>state.tasks.find(t=>t.dayIndex===index&&t.slotKey===s.key)), dated=row.find(Boolean), isToday=dated&&dated.date===today();
        return '<div class="week-day '+(isToday?'is-today':'')+'"><strong>'+(isToday?'今天':day)+'</strong><small>'+escape(dated?dated.date.slice(5).replace('-','/'):'')+'</small></div>'+row.map(t=>{
          if (!t) return '<div class="week-cell none"><span>待加载</span></div>';
          const [label, statusClass] = t.manualResetFrom ? ['已重置', 'none'] : statuses[t.selfConfirmedAt ? 'SELF_CONFIRMED' : t.status];
          const displayTime = t.medicines.length && !t.manualResetFrom ? taskTime(t) : '—';
          return '<button class="week-cell '+statusClass+(isToday?' is-today':'')+'" data-task="'+escape(t.id)+'" aria-label="'+escape(day+' '+t.slotFullName+' '+displayTime+' '+label)+'"><span class="cell-time">'+escape(displayTime)+'</span><span class="cell-status">'+(t.selfConfirmedAt||t.status==='CONFIRMED'?'已确认':label)+((t.source==='demo'||t.demoOverride)?'<i>模拟</i>':'')+'</span></button>';
        }).join('');
      }).join('')+'</div><div class="board-hint"><span>点击药格查看详情</span></div>'+
      '<div class="box-actions"><button data-page="plans">'+icon('plans')+'<span>用药计划</span></button><button data-page="medicines">'+icon('medicine')+'<span>药品介绍</span></button><button data-page="history">'+icon('history')+'<span>照护记录</span></button></div>';
  }
  function plans() {return `<button class="back" data-page="pillbox">‹ 返回药盒</button><h2 class="page-heading">用药计划</h2><p class="page-sub">${escape(state.elder.name)}的计划</p>${state.plans.length?state.plans.map(p=>`<article class="plan-card ${p.enabled?'':'disabled'}"><div class="plan-top"><div><h3>${escape(p.medicine)}</h3><p>${escape(p.dosage)} · ${escape(p.note)}</p></div><button class="toggle ${p.enabled?'enabled':''}" data-plan="${escape(p.id)}" aria-label="${p.enabled?'暂停':'启用'}${escape(p.medicine)}">${p.enabled?'已启用':'已暂停'}</button></div><div class="plan-bottom"><span class="plan-time">${escape(p.time)}</span><span class="plan-schedule">${escape(slots.find(s=>s.key===p.slotKey).fullName)}<br>${p.days.map(i=>days[i]).join('、')}</span></div><div class="plan-editor-actions"><button class="text-btn" data-edit-plan="${escape(p.id)}">修改用药计划</button><button class="plan-delete" data-delete-plan="${escape(p.id)}">删除计划</button></div></article>`).join(''):'<div class="list-empty">还没有计划，从第一项安排开始。</div>'}<button class="secondary-btn" data-page="medicines">药品介绍与储存</button><button class="main-cta" data-action="add-plan">＋ 新增计划</button><p class="boundary">同一药格内多项计划需使用相同提醒时间。</p>`;}
  function alerts() { return '<button class="back" data-page="home">‹ 返回首页</button><h2 class="page-heading">消息提醒</h2><p class="page-sub">查看消息只会标记已读；停止药盒提醒需在首页单独确认。</p><div class="section-row"><h3>'+state.alerts.filter(a=>!a.read).length+' 条未读</h3><button class="text-btn" data-action="read-all">全部已读</button></div>'+(state.alerts.some(a=>!a.read)?state.alerts.filter(a=>!a.read).map(alertCard).join(''):'<div class="empty-state">'+icon('alerts')+'<h3>暂时没有消息</h3><p>家人的开盒与提醒动态会保存在这里。</p></div>')+'<p class="boundary">浏览器展示应用内消息。微信订阅授权请在原生小程序中设置，是否送达取决于授权与服务配置。</p>'; }
  function profile() {const e=state.elder;return '<div class="profile-hero"><div class="family-avatar">家</div><div><div class="eyebrow">我和我的家</div><h2>'+escape(state.meta.familyName)+'</h2><p>'+escape(e.name)+' · '+escape(e.relation)+'</p></div></div><section class="profile-menu"><button class="menu" data-page="family"><span class="menu-icon">'+icon('profile')+'</span><span class="menu-copy"><strong>家庭档案</strong><small>家人资料与紧急联系人</small></span><span>›</span></button><button class="menu" data-page="testing"><span class="menu-icon">'+icon('settings')+'</span><span class="menu-copy"><strong>内测工具</strong><small>软件模拟与测试记录管理</small></span><span>›</span></button></section><button class="logout-btn" data-action="logout">退出登录</button><p class="profile-footer">'+(offlineScan?'体验数据保存在此设备浏览器，请勿填写真实健康资料。':state.meta.isDemo?'当前为演示家庭，请使用示例资料。':'当前为独立家庭账号。')+'<br>安心药伴 · 让关心融入生活</p>'; }
  function family() {
    const elder = addingElder ? {homeTitle:state.elder.homeTitle} : state.elder;
    const fields=[['name','家人称呼',30],['age','年龄',3],['relation','与我的关系',12],['homeTitle','家的名字',24],['address','居住地址',100],['emergencyContact','紧急联系人',60],['conditions','情况备注（用顿号分隔）',360]];
    return '<button class="back" data-page="profile">‹ 返回我的</button><h2 class="page-heading">家庭档案</h2><p class="page-sub">把重要的信息，妥善留在家里。</p>'+elderPicker()+'<button class="secondary-btn" '+(Array.isArray(state.elders)?'':'disabled')+' data-action="add-elder">'+(addingElder?'取消添加':'＋ 添加老人')+'</button><form id="family-form" class="family-form">'+fields.map(([name,label,max])=>'<div class="field"><label for="family-'+name+'">'+label+'</label><input id="family-'+name+'" name="'+name+'" value="'+escape(name==='conditions'?(elder.conditions||[]).join('、'):elder[name]??'')+'" '+(name==='age'?'type="number" min="0" max="120" step="1"':'maxlength="'+max+'"')+(['name','relation','homeTitle'].includes(name)?' required':'')+'></div>').join('')+'<button class="main-cta" type="submit">'+(addingElder?'保存新老人':'保存家庭档案')+'</button></form>';
  }
  function testing() {
    const tasks=state.tasks.filter(t=>t.date===today()&&t.medicines.length&&!['COMPLETED','CONFIRMED','NO_MEDICATION'].includes(t.status));
    return '<button class="back" data-page="profile">‹ 返回我的</button><h2 class="page-heading">内测工具</h2><p class="page-sub">仅用于联调。所有模拟记录会单独标注，不代表真实设备开盒。</p>'+(tasks.length?tasks.map(t=>'<article class="card"><h3>'+escape(t.slotFullName)+' · '+escape(taskTime(t))+'</h3><p class="page-sub">'+escape(t.medicines.join('、'))+'</p><div class="test-actions"><button class="secondary-btn" data-simulate="open" data-id="'+escape(t.id)+'">模拟开盒</button><button class="secondary-btn" data-simulate="overdue" data-id="'+escape(t.id)+'">模拟超时</button></div></article>').join(''):'<div class="list-empty">今天暂无可模拟的未完成计划。</div><button class="secondary-btn" data-page="plans">查看用药计划</button>')+'<div class="card"><h3>重新开始今天的测试</h3><p class="boundary">会清除今天的开盒与提醒记录，包括真实设备记录；账号、计划和设备绑定保留。</p><button class="secondary-btn danger-btn" data-action="reset">重置今天的记录</button></div>';
  }
  function shop() {return '<div class="service-heading"><div><div class="eyebrow">让照护，多一种选择</div><h2 class="page-heading">药盒与服务</h2></div><button class="text-btn" data-page="orders">我的订单 ›</button></div><p class="shop-notice"><span></span>正在筹备，暂未开放购买</p><article class="product-card"><div class="product-visual">'+icon('pillbox')+'<span>智能药盒</span><div class="product-pills"><i></i><i></i><i></i></div></div><div class="product-copy"><span class="eyebrow">单独购买</span><h3>给日常，多一份安心</h3><p>已有适合自己的照护安排，<br>可以选择单独购买药盒。</p><div class="product-bottom"><strong>价格待公布</strong><span>暂未开售</span></div><small>型号、规格、运费与售后规则待公布。</small></div></article><article class="product-card service-product"><div class="product-copy"><div class="service-symbol">'+icon('heart')+'</div><span class="eyebrow">服务套餐 · 赠送药盒</span><h3>一份陪伴，一起照护</h3><p>希望同时获得服务支持，<br>可以选择包含赠送药盒的服务套餐。</p><div class="product-bottom"><strong>套餐待公布</strong><span>暂未开售</span></div><small>服务内容、有效期、价格与赠送条件待公布。</small></div></article><p class="boundary">免费与付费范围待公布，现有功能权限不变。当前药盒为测试原型，尚不能实际存药。</p>'; }
  function orders() {return '<button class="back" data-page="shop">‹ 返回服务</button><h2 class="page-heading">我的订单</h2><div class="empty-state">'+icon('orders')+'<h3>购买服务还在筹备中</h3><p>当前尚未接入订单与支付服务，<br>开放购买后可在这里查看订单。</p><button class="secondary-btn" data-page="shop">看看药盒与服务</button></div>'; }
  function history() {return `<button class="back" data-page="pillbox">‹ 返回药盒</button><h2 class="page-heading">开盒与提醒记录</h2><p class="page-sub">软件模拟、时间规则与真实设备分开标注。</p>${state.history.length?state.history.map(h=>`<article class="history-card"><strong>${escape(h.date)} · ${escape(h.slot)} · ${statuses[h.result][0]}</strong><p>${escape(h.medicine)}<br>${escape(h.event)}</p><small>${source(h.source)} · ${escape(h.deviceCode)}<br>事件 ${escape(h.eventId)}</small></article>`).join(''):'<div class="list-empty">还没有记录，演示开盒后会保存在这里。</div>'}`;}
  function devicePage() {const d=state.device;return `<button class="back" data-page="pillbox">‹ 返回药盒</button><h2 class="page-heading">把药盒连回家</h2><p class="page-sub">设备完成接线、联网与绑定后，才可按计划提醒。<br>首次真实开盒上传后，这里会显示接入记录。</p><div class="card"><div class="detail-row"><span>当前状态</span><span>${deviceLabel()}</span></div><div class="detail-row"><span>设备编号</span><span>${escape(d.code)}</span></div><div class="detail-row"><span>最后通信</span><span>${escape(d.lastHardwareSeen || '等待首次真实开盒')}</span></div><div class="detail-row"><span>电量</span><span>${d.battery==null?'等待设备上报':d.battery+'%'}</span></div></div>${(remoteBox || publicScan) ? '' : `<div class="code">GET  /api/device/schedule\nPOST /api/device/events</div><p class="boundary">无需定时上报心跳，不检测实时在线状态。设备使用独立密钥；软件模拟不会改变硬件接入记录。硬件联调时请启动局域网模式。</p><button class="secondary-btn" data-action="credentials">生成 / 更换设备接入密钥</button><p class="boundary">更换后旧密钥立即失效；新密钥仅显示一次，请妥善保存。</p>`}`;}
  function render() {
    if(!state)return;
    const pages={home,pillbox,plans,alerts,profile,history,family,testing,shop,orders,device:devicePage,medicines:()=>'<div id="support-root"></div>',companions:()=>'<div id="support-root"></div>'};
    const titles={home:'安心药伴',pillbox:'本周药盒',plans:'用药计划',alerts:'消息提醒',profile:'我的',history:'照护记录',family:'家庭档案',testing:'内测工具',shop:'药盒与服务',orders:'我的订单',device:'设备设置',medicines:'药品介绍',companions:'药友'};
    if(!pages[page])page='home';
    $('#screen').classList.toggle('single-screen',page==='pillbox');
    $('#screen').innerHTML='<div class="page active" data-current-page="'+page+'">'+pages[page]()+'</div>';
    if (page === 'profile' && canResetMorning()) {
      $('.profile-menu').insertAdjacentHTML('beforeend',
        '<button class="menu" data-action="reset-morning"><span class="menu-icon">'+icon('settings')+
        '</span><span class="menu-copy"><strong>重置</strong><small>'+
        (morningTask()?.manualResetFrom ? '今天的早药格提醒已重置' : '结束今天的早药格提醒')+
        '</small></span><span>›</span></button>');
    }
    $('#nav-title').textContent=(publicScan||offlineScan) && page === 'home' ? '暖屿家庭药盒' : titles[page];
    const parent={plans:'pillbox',medicines:'pillbox',history:'pillbox',device:'pillbox',alerts:'home',family:'profile',testing:'profile',orders:'shop'};
    $('#tabs').innerHTML=[['home','首页'],['pillbox','药盒'],['companions','药友'],['shop','服务'],['profile','我的']].map(([key,label])=>'<button class="tab '+((parent[page]||page)===key?'active':'')+'" data-page="'+key+'" aria-label="'+label+'">'+(key==='home'&&state.alerts.some(a=>!a.read)?'<i class="tab-count"></i>':'')+icon(key)+'<span>'+label+'</span></button>').join('');
    if (page === 'medicines' || page === 'companions') {
      window.MedSupport.mount(page,{api,toast,escape,medicineOrigin});
    }
  }
  function addPlan(planId) {const existing=state.plans.find(p=>p.id===planId);modal('给日常加一项安排',`<form id="plan-form"><div class="field"><label for="medicine">药品名称</label><input id="medicine" name="medicine" maxlength="60" required></div><div class="field"><label for="dosage">每次剂量（按医嘱）</label><input id="dosage" name="dosage" maxlength="40" required></div><div class="field-row"><div class="field"><label for="slot-key">药格时段</label><select id="slot-key" name="slotKey">${slots.map(s=>`<option value="${s.key}">${s.fullName}</option>`).join('')}</select></div><div class="field"><label for="plan-time">提醒时间</label><input id="plan-time" name="time" type="time" value="08:00" required></div></div><p class="boundary">调整用药前请与医生确认。</p><div class="days-input">${days.map((d,i)=>`<label class="day-option"><input type="checkbox" name="days" value="${i}" checked>${d}</label>`).join('')}</div><div class="field"><label for="plan-note">备注</label><input id="plan-note" name="note" maxlength="160" placeholder="例如：按医生的交代准备"></div><div class="field"><label for="doctor-reference">医嘱依据</label><input name="doctorReference" id="doctor-reference" maxlength="160" placeholder="填写处方日期及编号，或就诊日期与医嘱摘录" required></div><label class="support-consent"><input name="confirmed" type="checkbox" required>我已核对医生的用药安排，确认保存</label><p class="form-error" id="plan-error" role="alert"></p></form>`,'保存计划',async()=>{const f=$('#plan-form');if(!f.reportValidity())return;const data=new FormData(f), body=Object.fromEntries(data);body.confirmed=data.has('confirmed');body.days=data.getAll('days').map(Number);if(!body.days.length){$('#plan-error').textContent='请至少选择一天';return;}try{state=await api(existing?'/api/plans/'+encodeURIComponent(existing.id):'/api/plans',existing?'PUT':'POST',body);closeModal();render();toast('计划已保存');}catch(e){$('#plan-error').textContent=e.message;}});if(existing){const f=$('#plan-form');for(const key of ['medicine','dosage','slotKey','time','note','doctorReference'])f.elements[key].value=existing[key]||'';f.querySelectorAll('[name=days]').forEach(input=>input.checked=existing.days.includes(Number(input.value)));$('#modal-title').textContent='修改用药计划';}$('#slot-key').addEventListener('change',e=>$('#plan-time').value={morning:'08:00',noon:'12:00',evening:'19:00'}[e.target.value]);$('#plan-form').addEventListener('submit',e=>{e.preventDefault();$('#modal-confirm').click();});}
  function openTask(id) {
    const t=state.tasks.find(t=>t.id===id);if(!t)return;
    if (t.manualResetFrom) {
      modal(t.day+' · '+t.slotFullName, '<p>本轮提醒已重置。可在「药盒 → 用药计划」修改下一次演示的提醒时间。</p>', null, null);
      return;
    }
    if (publicScan) {
      const canOpen = t.medicines.length && !['COMPLETED', 'CONFIRMED'].includes(t.status);
      const canSelfConfirm = t.status === 'COMPLETED' && t.source === 'demo' && !t.selfConfirmedAt;
      const detail = [
        t.date + ' ' + taskTime(t), t.medicines.join('\n') || '这个时段没有计划',
        '开盒状态：' + statuses[t.status][0], '服药确认：' + (t.selfConfirmedAt ? '已模拟确认' : '尚未确认'),
      ].join('\n');
      modal(t.day + ' · ' + t.slotFullName, '<p class="modal-text">' + escape(detail) + '</p>',
        canOpen ? '模拟开盒' : '模拟确认服药', (canOpen || canSelfConfirm) ? async () => {
          const operation = canOpen ? 'open' : 'confirm';
          const message = canOpen ? '已保存模拟开盒' : '已保存模拟服药确认';
          const result = await action('/api/demo/tasks/' + encodeURIComponent(id) + '/' + operation, 'POST', undefined, message);
          if (result) openTask(id);
        } : null);
      return;
    }
    modal(t.day+' · '+t.slotFullName,'<p class="modal-text">'+escape(t.date+' '+taskTime(t))+'<br>'+escape(t.medicines.join('\n')||'这个时段没有计划')+'<br><br>当前状态：'+statuses[t.status][0]+(t.source?' · '+source(t.source):'')+(t.demoOverride?' · 软件模拟':'')+'<br>提醒次数：'+t.reminderCount+' / 5<br><br>查看详情不会改变记录。</p>',null,null);
  }
  function simulate(id,kind) {
    const t=state.tasks.find(t=>t.id===id);
    if(!t||t.date!==today()||!t.medicines.length||['COMPLETED','CONFIRMED'].includes(t.status)||!['open','overdue'].includes(kind))return;
    modal(kind==='open'?'模拟今天的开盒':'模拟今天的超时','<p class="modal-text">'+escape(t.slotFullName+' '+taskTime(t))+'<br>将生成明确标注的软件模拟记录，不代表真实硬件事件。</p>','确认模拟',async()=>{const result=await action('/api/demo/tasks/'+encodeURIComponent(id)+'/'+kind,'POST',undefined,'已保存软件模拟记录');if(result)closeModal();});
  }
  document.addEventListener('click',async e=>{
    const b=e.target.closest('button');if(!b||b.disabled)return;
    if(b.dataset.page){if(b.dataset.page==='medicines')medicineOrigin=page==='plans'?'plans':'pillbox';addingElder=false;page=b.dataset.page;render();$('#screen').scrollTop=0;}
    if(b.dataset.mode)setMode(b.dataset.mode);
    if(b.dataset.auth){authMode=b.dataset.auth;document.querySelectorAll('[data-auth]').forEach(x=>x.classList.toggle('active',x.dataset.auth===authMode));$('#register-name').hidden=authMode!=='register';$('#account-name').required=authMode==='register';$('#register-confirm').hidden=authMode!=='register';$('#confirm-password').disabled=authMode!=='register';$('#confirm-password').value='';$('#password').minLength=authMode==='register'?8:1;$('#password').autocomplete=authMode==='register'?'new-password':'current-password';$('#password').placeholder=authMode==='register'?'至少 8 位，含字母和数字':'请输入密码';$('#auth-submit').textContent=authMode==='register'?'注册并进入家庭':'登录，回家看看';$('#auth-error').textContent=authMode==='register'?'注册后可在“我的”中完善家庭资料。':'登录失败 3 次后，需等待 60 秒重试。';lockUntil=0;}
    if(b.dataset.task)openTask(b.dataset.task);
    if(b.dataset.simulate)simulate(b.dataset.id,b.dataset.simulate);
    if(b.dataset.confirm&&canConfirm(state.tasks.find(t=>t.id===b.dataset.confirm)))modal('停止本次药盒提醒','<p class="modal-text">请先联系家人核实。确认后药盒联网读取新状态会停止本次响铃，尚未发出的超时通知会取消；已发出的不能撤回。</p>','确认停止',async()=>{const result=await action('/api/tasks/'+encodeURIComponent(b.dataset.confirm)+'/confirm','POST',undefined,'本次提醒已确认');if(result)closeModal();});
    if(b.dataset.editPlan)addPlan(b.dataset.editPlan);
    if(b.dataset.plan){const p=state.plans.find(p=>p.id===b.dataset.plan);await action('/api/plans/'+p.id,'PATCH',{enabled:!p.enabled},p.enabled?'计划已暂停':'计划已启用');}
    if(b.dataset.deletePlan){const p=state.plans.find(p=>p.id===b.dataset.deletePlan);if(p)modal('删除服药计划',`<p>确定删除“${escape(p.medicine)}”吗？删除后药盒联网更新计划，将停止这项计划的后续提醒；历史记录保留。</p>`,'确认删除',async()=>{const result=await action('/api/plans/'+encodeURIComponent(p.id),'DELETE',undefined,'计划已删除');if(result)closeModal();});}
    if(b.dataset.alert){const a=state.alerts.find(a=>a.id===b.dataset.alert);if(!a)return;const result=await action('/api/alerts/'+encodeURIComponent(a.id)+'/read');if(!result)return;modal(a.title,`<p class="modal-text">${escape(a.detail)}<br><br>请先联系家人确认实际情况。</p>`,null,null);}
    const a=b.dataset.action;
    if (a==='reset-morning' && canResetMorning()) resetMorningPlan();
    if(a==='add-elder'){addingElder=!addingElder;render();}if(a==='add-plan')addPlan();if(a==='read-all')await action('/api/alerts/read-all');
    if(a==='edit-profile'){page='family';render();$('#screen').scrollTop=0;}
    if(a==='reset')modal('重置今天的演示记录？','<p class="modal-text">会清除今天的全部开盒与提醒记录，包括真实设备记录；账号、计划和设备绑定保留。已发出的微信消息无法撤回；旧计划若已过时，请先改设未来时间再演示。</p>','确认重置',async()=>{const result=await action('/api/demo/reset-today');if(result){closeModal();fillEditor();}});
    if(a==='logout'){try{await api('/api/auth/logout','POST');showAuth();}catch(e){toast(e.message);}}
    if(a==='credentials')modal('生成独立设备密钥','<p class="modal-text">新密钥仅显示一次。若设备之前已接入，更换后需为设备重新配置。请勿分享密钥。</p>','生成密钥',async()=>{try{const d=await api('/api/device/credentials','POST');modal('请保存设备密钥',`<p class="modal-text">${escape(d.message)}</p><div class="code">串口绑定命令（整行复制，不加 Bearer）：<br>bind ${escape(d.deviceCode)} ${escape(d.deviceToken)}</div><p class="boundary">硬件接入说明见项目文档。关闭此窗口后不再显示。</p>`,null,null);}catch(e){toast(e.message);}});
  });
  document.addEventListener('change', async event => {
    if (!event.target.matches('[data-elder-picker]')) return;
    if (busy) {event.target.value=state.elderId;return;}
    busy=true;
    const version=++elderVersion;
    try {
      const next=await api('/api/state','GET',undefined,event.target.value);
      if(version!==elderVersion)return;
      state=next; addingElder=false; window.MedSupport.reset(); closeModal(); render(); fillEditor();
    } catch(error){event.target.value=state?.elderId || '';toast(error.message);}
    finally {busy=false;}
  });
  $('#modal-cancel').addEventListener('click',closeModal);$('#modal-confirm').addEventListener('click',async()=>{if(!modalAction)return;const cb=modalAction;$('#modal-confirm').disabled=true;try{await cb();}finally{$('#modal-confirm').disabled=false;}});
  document.addEventListener('keydown',e=>{if(e.key==='Escape')closeModal();});
  $('#auth-form').addEventListener('submit',async e=>{e.preventDefault();if(Date.now()<lockUntil)return;const data=Object.fromEntries(new FormData(e.target));if(authMode==='login')delete data.name;else if(data.confirmPassword!==data.password){$('#auth-error').textContent='两次输入的密码不一致';return;}$('#auth-submit').disabled=true;try{await authenticated(await api('/api/auth/'+authMode,'POST',data));$('#password').value='';$('#confirm-password').value='';$('#auth-error').textContent='';}catch(err){const d=err.detail;lockUntil=d?.retryAfter ? Date.now()+d.retryAfter*1000 : 0;$('#auth-error').textContent=err.message+(d?.remainingAttempts!==undefined?'，还可重试 '+d.remainingAttempts+' 次':'');}finally{$('#auth-submit').disabled=Date.now()<lockUntil;}});
  $('#demo-login').addEventListener('click',async()=>{$('#demo-login').disabled=true;try{await authenticated(await api('/api/auth/demo','POST'));}catch(e){$('#auth-error').textContent=e.message;}finally{$('#demo-login').disabled=false;}});
  document.addEventListener('submit',async e=>{
    if(e.target.id!=='family-form')return;e.preventDefault();
    if(!e.target.reportValidity()||busy)return;
    const f=e.target, body=Object.fromEntries(new FormData(f));body.age=body.age===''?0:Number(body.age);body.conditions=body.conditions.split(/[，、,]/).map(s=>s.trim()).filter(Boolean);
    if(!['name','relation','homeTitle'].every(k=>body[k].trim())){toast('称呼、关系和家的名字不能为空');return;}
    f.querySelector('[type="submit"]').disabled=true;
    const creating=addingElder;
    const result=await action(creating?'/api/elders':'/api/profile',creating?'POST':'PATCH',body,creating?'已添加老人':'家庭档案已保存');
    if(result){addingElder=false;elderVersion++;window.MedSupport.reset();render();fillEditor();}else if(f.isConnected)f.querySelector('[type="submit"]').disabled=false;
  });
  $('#profile-form').addEventListener('submit',async e=>{e.preventDefault();if(!state){toast('请先登录');return;}const body=Object.fromEntries(new FormData(e.target));body.age=Number(body.age);body.conditions=state.elder.conditions;await action('/api/profile','PATCH',body,'家庭档案已同步');});
  if (offlineScan) {
    token=sessionValue('offline-visitor');
    (async()=>{try{state=await api('/api/state');$('#auth-screen').hidden=true;$('#scan-entry').hidden=true;render();fillEditor();connection(true,'离线体验 · 仅保存在此设备');}catch(e){$('#auth-error').textContent=e.message;}})();
  }
  setInterval(()=>{if(lockUntil>Date.now()){$('#auth-submit').disabled=true;$('#auth-error').textContent='尝试次数已用完，'+Math.ceil((lockUntil-Date.now())/1000)+' 秒后可重试。';}else if(lockUntil){lockUntil=0;$('#auth-submit').disabled=false;$('#auth-error').textContent='可以重新尝试登录了。';}},500);
  const signature = s => JSON.stringify(s ? {...s,meta:{...s.meta,updatedAt:(s.meta.updatedAt||'').slice(0,10)}} : null);
  setInterval(async()=>{if(!state||!token||busy||!!$('#family-form')||window.MedSupport.editing()||!$('#modal-mask').hidden||document.hidden)return;try{const version=elderVersion;const s=await api('/api/state');if(busy||version!==elderVersion||$('#family-form')||!$('#modal-mask').hidden)return;if(signature(s)!==signature(state)){const top=$('#screen').scrollTop;state=s;render();$('#screen').scrollTop=top;}}catch(e){connection(false,e.message);}},5000);
  if (offlineScan) {
    // State is read directly from this browser's local storage.
  } else if (publicScan) {
    $('#scan-retry').addEventListener('click', startScan);
    startScan();
  } else {
    if (remoteBox) {
      $('.auth-copy p').textContent = '用已绑定这台药盒的家属账号登录。';
    }
    (async()=>{try{await api('/health');if(token){state=await api('/api/state');$('#auth-screen').hidden=true;render();fillEditor();}}catch(e){$('#auth-error').textContent=e.message;}})();
  }
})();
