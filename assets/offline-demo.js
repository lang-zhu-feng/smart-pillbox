'use strict';
window.MedOffline = (() => {
  const storageKey = 'nuanyu.offline.experience.v1';
  const weekdays = ['周一','周二','周三','周四','周五','周六','周日'];
  const slots = [
    {key:'morning',name:'早',fullName:'早餐后',time:'08:00',end:'08:30'},
    {key:'noon',name:'中',fullName:'午餐后',time:'12:00',end:'12:30'},
    {key:'evening',name:'晚',fullName:'晚餐后',time:'19:00',end:'19:30'}
  ];
  const originals = [
    {id:'offline-family-a',name:'爷爷',age:72,relation:'爷爷',medicine:['苯磺酸氨氯地平片','维生素C片','阿托伐他汀钙片']},
    {id:'offline-family-b',name:'奶奶',age:68,relation:'奶奶',medicine:['碳酸钙D3片','维生素B2片','甲钴胺片']}
  ];
  const copy = value => JSON.parse(JSON.stringify(value));
  const today = () => new Date(Date.now() + 8 * 3600000);
  const stamp = () => today().toISOString().slice(0,19) + '+08:00';
  const dayDate = (date, offset) => new Date(date.getTime()+offset*86400000).toISOString().slice(0,10);
  const timeSlot = key => slots.find(slot => slot.key === key);

  function initialData() {
    const families = originals.map((source, familyIndex) => ({
      id:source.id, name:source.name, age:source.age, relation:source.relation,
      address:'', emergencyContact:'', conditions:[], homeTitle:source.name+'的家',
      read:false, resetDate:'',
      plans:slots.map((slot,index)=>({
        id:source.id+'-'+slot.key, medicine:source.medicine[index], dosage:'待核对实际用量',
        note:'示例计划', slotKey:slot.key, time:slot.time,
        days:slot.key==='evening'?[0,2,4,6]:[0,1,2,3,4,5,6],
        doctorReference:'仅为流程演示，未提供实际处方', confirmed:true, enabled:true
      })),
      history:[], medicineNotes:{},
      companion:{enabled:false,alias:'',about:'',disease:'',connections:[],messages:[]}
    }));
    return {families, selected:originals[0].id, updatedAt:stamp()};
  }

  let data;
  try { data=JSON.parse(localStorage.getItem(storageKey)||'null'); } catch (_) {}
  if (!data || !Array.isArray(data.families) || !data.families.length) data=initialData();
  function save() {
    data.updatedAt=stamp();
    try { localStorage.setItem(storageKey,JSON.stringify(data)); }
    catch (_) { throw new Error('此浏览器暂时无法保存本机体验。请允许此网页使用网站数据后重试。'); }
  }
  save();

  function family(id=data.selected) {
    const result=data.families.find(item=>item.id===id);
    if (!result) throw new Error('没有找到这位家人');
    return result;
  }
  function state(id=data.selected) {
    const person=family(id), now=today(), date=dayDate(now,0), index=(now.getUTCDay()+6)%7;
    const reset=person.resetDate===date;
    const tasks=weekdays.flatMap((day,weekday)=>slots.map(slot=>{
      const plan=person.plans.find(item=>item.slotKey===slot.key);
      const scheduled=!!plan?.enabled&&plan.days.includes(weekday);
      const start=dayDate(now,weekday-index)+'T'+(plan?.time||slot.time)+':00+08:00';
      let status=scheduled?'PENDING':'NO_MEDICATION', source;
      if(weekday===index&&scheduled) {
        if(slot.key==='morning'&&reset) status='NO_MEDICATION';
        else if(slot.key==='morning') {status='OVERDUE';source='demo';}
        else if(slot.key==='noon') {status='COMPLETED';source='demo';}
      }
      const opened=person.history.some(item=>item.taskId===weekday+'-'+slot.key&&item.result==='COMPLETED'&&item.date===start.slice(0,10));
      const timedOut=person.history.some(item=>item.taskId===weekday+'-'+slot.key&&item.result==='OVERDUE'&&item.date===start.slice(0,10));
      const confirmed=person.history.some(item=>item.taskId===weekday+'-'+slot.key&&item.result==='SELF_CONFIRMED'&&item.date===start.slice(0,10));
      if(opened) {status='COMPLETED';source='demo';}
      if(timedOut&&!opened) {status='OVERDUE';source='demo';}
      return {id:weekday+'-'+slot.key,date:start.slice(0,10),dayIndex:weekday,day,
        slotKey:slot.key,slotName:slot.name,slotFullName:slot.fullName,
        time:(plan?.time||slot.time)+'-'+slot.end,startAt:start,
        endAt:start.slice(0,11)+slot.end+':00+08:00',
        medicines:scheduled?[plan.medicine+' · '+plan.dosage]:[],status,
        reminderCount:status==='OVERDUE'?3:0,source,
        ...(slot.key==='morning'&&weekday===index&&reset?{manualResetFrom:start}:{}),
        ...(status==='COMPLETED'?{completedAt:'12:10',demoOverride:true}:{}),
        ...(confirmed?{selfConfirmedAt:'12:15'}:{})
      };
    }));
    const alerts=[{id:person.id+'-alert',level:'high',title:'用药待确认',
      detail:'这是示例提醒，请联系家人了解情况。',time:date.slice(5)+' 08:45',
      read:person.read||reset,taskId:index+'-morning',taskKey:date+':'+index+'-morning',source:'demo'}];
    return {
      elderId:id,elders:data.families.map(item=>({id:item.id,name:item.name})),
      elder:{name:person.name,age:person.age,relation:person.relation,homeTitle:person.homeTitle,
        address:person.address,emergencyContact:person.emergencyContact,conditions:copy(person.conditions)},
      device:{name:'安心药盒',code:'体验模拟',hasConnected:false,lastSeen:'离线体验',lastHardwareSeen:null,battery:null,monitoredSlots:[]},
      plans:copy(person.plans),tasks,history:copy(person.history),alerts,
      meta:{isDemo:true,familyName:person.name+'的示例家庭',weekStart:dayDate(now,-index),updatedAt:data.updatedAt,timezone:'Asia/Shanghai'}
    };
  }
  function record(person,task,result,event) {
    person.history.unshift({id:crypto.randomUUID(),date:task.date,slot:task.slotFullName,
      medicine:task.medicines.join('、'),result,event,source:'demo',deviceCode:'体验模拟',
      taskId:task.id,eventId:crypto.randomUUID()});
    person.history=person.history.slice(0,100);
  }
  function findPlan(person,id) { return person.plans.find(item=>item.id===id); }
  function request(path,method='GET',body,id=data.selected) {
    const person=family(id), current=state(id), now=today();
    if(method==='GET'&&path==='/health') return {status:'healthy',mode:'static-offline'};
    if(method==='GET'&&path==='/api/state') {data.selected=id;save();return state(id);}
    if(method==='PATCH'&&path==='/api/profile'||method==='POST'&&path==='/api/profile') {
      Object.assign(person,body,{age:Number(body.age)||0,conditions:Array.isArray(body.conditions)?body.conditions:String(body.conditions||'').split(/[，、,]/).map(s=>s.trim()).filter(Boolean)});
      save();return state(id);
    }
    if(method==='POST'&&path==='/api/elders') {
      const newId='offline-family-'+crypto.randomUUID();
      const added={id:newId,name:body.name,age:Number(body.age)||0,relation:body.relation,homeTitle:body.homeTitle,
        address:body.address||'',emergencyContact:body.emergencyContact||'',conditions:copy(body.conditions||[]),
        read:false,resetDate:'',history:[],medicineNotes:{},companion:{enabled:false,alias:'',about:'',disease:'',connections:[],messages:[]},
        plans:slots.map((slot,index)=>({id:newId+'-'+slot.key,medicine:'示例药品'+(index+1),dosage:'示例用量',note:'仅供操作体验',
          slotKey:slot.key,time:slot.time,days:[0,1,2,3,4,5,6],doctorReference:'仅为流程演示',confirmed:true,enabled:false}))};
      data.families.push(added);data.selected=newId;save();return state(newId);
    }
    if(method==='PATCH'&&path==='/api/plans/'+body?.id) {
      const plan=findPlan(person,body.id);if(!plan)throw new Error('没有找到这项计划');
      Object.assign(plan,body);save();return state(id);
    }
    if(method==='PATCH'&&path.startsWith('/api/plans/')) {
      const plan=findPlan(person,decodeURIComponent(path.split('/').pop()));
      if(!plan)throw new Error('没有找到这项计划');
      if(typeof body.enabled==='boolean')plan.enabled=body.enabled;else Object.assign(plan,body);
      save();return state(id);
    }
    if(method==='POST'&&path==='/api/plans') {
      if(!body.confirmed||!body.doctorReference?.trim())throw new Error('请填写演示依据并确认计划');
      const plan={...body,id:'offline-plan-'+crypto.randomUUID(),enabled:true,days:body.days.map(Number)};
      person.plans.push(plan);save();return state(id);
    }
    if(method==='PUT'&&path.startsWith('/api/plans/')) {
      const plan=findPlan(person,decodeURIComponent(path.split('/').pop()));
      if(!plan)throw new Error('没有找到这项计划');
      if(!body.confirmed||!body.doctorReference?.trim())throw new Error('请填写演示依据并确认计划');
      Object.assign(plan,body,{days:body.days.map(Number)});save();return state(id);
    }
    if(method==='DELETE'&&path.startsWith('/api/plans/')) {
      person.plans=person.plans.filter(item=>item.id!==decodeURIComponent(path.split('/').pop()));
      save();return state(id);
    }
    if(method==='PUT'&&path==='/api/reminders/reset') {
      person.resetDate=dayDate(now,0);save();return state(id);
    }
    if(method==='POST'&&path==='/api/demo/reset-today'||method==='POST'&&path==='/api/demo/reset') {
      person.resetDate='';person.history=[];person.read=false;save();return state(id);
    }
    if(method==='GET'&&path==='/api/medicines') return {items:person.plans.map(plan=>({planId:plan.id,medicine:plan.medicine,enabled:plan.enabled,provenance:'示例药品名称',...person.medicineNotes[plan.id]})),storageTips:['本机示例资料不用于实际用药。请以药品包装和医生交代为准。'],sources:[],retrievalTips:[],prototypeNotice:'药盒为体验原型。'};
    if((method==='PATCH'||method==='POST')&&path.startsWith('/api/medicines/')) {
      const plan=findPlan(person,decodeURIComponent(path.split('/').pop()));if(!plan)throw new Error('没有找到这项计划');
      person.medicineNotes[plan.id]={...(person.medicineNotes[plan.id]||{}),...body,updatedAt:stamp()};save();return request('/api/medicines','GET',undefined,id);
    }
    if(method==='POST'&&path==='/api/alerts/read-all'||method==='POST'&&path.includes('/api/alerts/')) {
      person.read=true;save();return state(id);
    }
    if(method==='GET'&&path==='/api/companions') return {elderName:person.name,diseases:['高血压','糖尿病','心脑血管疾病'],profile:copy(person.companion),candidates:[],requests:[],connections:[]};
    if(method==='PATCH'&&path==='/api/companions/profile'||method==='POST'&&path==='/api/companions/profile') {
      Object.assign(person.companion,body,{enabled:body.enabled!==false});save();return request('/api/companions','GET',undefined,id);
    }
    if(path.startsWith('/api/companions/')) throw new Error('离线体验只演示药友自愿加入流程，不能连接其他家庭或发送消息');
    if(method==='POST'&&path.startsWith('/api/demo/tasks/')) {
      const parts=path.split('/'),task=current.tasks.find(item=>item.id===decodeURIComponent(parts[4]));
      const action=parts[5];if(!task||!task.medicines.length)throw new Error('这个时段没有示例计划');
      if(action==='open'&&task.status!=='COMPLETED') {
        record(person,task,'COMPLETED','模拟开盒 · '+stamp().slice(11,16));
        if(task.date===dayDate(now,0)&&task.slotKey==='morning') person.read=true;
      } else if(action==='confirm'&&task.source==='demo'&&!person.history.some(item=>item.taskId===task.id&&item.result==='SELF_CONFIRMED'&&item.date===task.date)) {
        record(person,task,'SELF_CONFIRMED','模拟确认服药 · '+stamp().slice(11,16));
      } else if(action==='overdue') {
        record(person,task,'OVERDUE','模拟提醒超时 · '+stamp().slice(11,16));
      }
      save();return state(id);
    }
    if(method==='POST'&&path.startsWith('/api/tasks/')) throw new Error('离线体验不会触发真实药盒或家属通知');
    if(path==='/api/device/credentials'||path.startsWith('/api/device/')) throw new Error('此为离线示例家庭，没有连接实体药盒');
    throw new Error('此操作在当前离线体验中不可用');
  }
  return {request};
})();
