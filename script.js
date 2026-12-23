'use strict';
const $=s=>document.querySelector(s), $$=s=>Array.from(document.querySelectorAll(s));
const MONTHS=['Январь','Февраль','Март','Апрель','Май','Июнь','Июль','Август','Сентябрь','Октябрь','Ноябрь','Декабрь'];
const STATUS={work:['Р','Рабочая'],half:['½','Полсмены'],off:['В','Выходной'],replace:['П','Подмена'],vacation:['О','Отпуск'],sick:['Б','Больничный'],plan:['Пл','План']};
const TYPES={advance:'Аванс',official:'Официальная',cash:'Наличные',deduction:'Удержание'};
const KEY='salary-diary-v1';
const n=v=>Number.isFinite(Number(v))?Math.max(0,Number(v)):0;
const round=v=>Math.round((v+Number.EPSILON)*100)/100;
const fmt=(v,d=0)=>Number(v).toLocaleString('ru-RU',{minimumFractionDigits:d,maximumFractionDigits:d});
const money=(v,d=0)=>fmt(v,d)+' ₸';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const amount=(v,d=0)=>'<span class="sensitive">'+money(v,d)+'</span>';
const dateKey=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
const current=()=>dateKey(new Date()).slice(0,7);
const validMonth=k=>/^\d{4}-(0[1-9]|1[0-2])$/.test(k);
const monthName=k=>MONTHS[Number(k.slice(5))-1]+' '+k.slice(0,4);
const blank=()=>({mode:'manual',shifts:0,advance:0,official:0,cash:0,deduction:0,rate:32000,goal:800000,planned:0,note:'',days:{},entries:[],debts:[]});
const fresh=()=>({version:1,months:{},settings:{hide:false}});
function normalize(raw){
 if(!raw||raw.version!==1||!raw.months||typeof raw.months!=='object'||Array.isArray(raw.months))throw Error('Неверный формат резервной копии');
 const out=fresh();out.settings.hide=Boolean(raw.settings?.hide);
 for(const [k,v] of Object.entries(raw.months)){
  if(!validMonth(k)||!v||typeof v!=='object')throw Error('Неверный месяц в копии');
  const r=blank();for(const f of ['shifts','advance','official','cash','deduction','rate','goal','planned'])if(v[f]!=null)r[f]=round(n(v[f]));
  r.mode=v.mode==='calendar'?'calendar':'manual';r.note=String(v.note||'').slice(0,1000);
  for(const [day,x] of Object.entries(v.days||{})){const dd=Number(day);if(!Number.isInteger(dd)||String(dd)!==day||dd<1||dd>new Date(Number(k.slice(0,4)),Number(k.slice(5)),0).getDate()||!Object.hasOwn(STATUS,x?.status))continue;r.days[day]={status:x.status,start:validTime(x.start)?x.start:'',end:validTime(x.end)?x.end:'',break:Math.min(1439,n(x.break)),note:String(x.note||'').slice(0,200)}}
  if(Array.isArray(v.entries))r.entries=v.entries.filter(e=>e&&Object.hasOwn(TYPES,e.type)&&typeof e.date==='string'&&e.date.slice(0,7)===k&&/^\d{4}-\d{2}-\d{2}$/.test(e.date)&&n(e.amount)>0).map(e=>({id:String(e.id||uid()),date:e.date,type:e.type,amount:round(n(e.amount)),note:String(e.note||'').slice(0,200)}));
  if(Array.isArray(v.debts))r.debts=v.debts.filter(e=>e&&['owe','owed'].includes(e.direction)).map(e=>({id:String(e.id||uid()),name:String(e.name||'').slice(0,100),date:String(e.date||'').slice(0,10),direction:e.direction,amount:round(n(e.amount)),paid:Math.min(n(e.amount),round(n(e.paid))),note:String(e.note||'').slice(0,200)}));
  out.months[k]=r;
 }
 return out;
}
function uid(){return globalThis.crypto?.randomUUID?.()||Date.now().toString(36)+Math.random().toString(36).slice(2)}
function validTime(v){return typeof v==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(v)}
function read(){try{const raw=localStorage.getItem(KEY);return raw?normalize(JSON.parse(raw)):fresh()}catch(e){console.warn(e);return fresh()}}
let data=read(), selected=current(), page='overview', dayEditing=null, installPrompt=null, toastTimer;
function save(){try{localStorage.setItem(KEY,JSON.stringify(data));return true}catch(e){alert('Не удалось сохранить данные. Сделайте резервную копию JSON.');return false}}
function get(k=selected){return data.months[k]||blank()}
function ensure(k=selected){return data.months[k]||(data.months[k]=blank())}
function shiftHours(x){if(!validTime(x.start)||!validTime(x.end))return 0;const mins=t=>Number(t.slice(0,2))*60+Number(t.slice(3));const delta=(mins(x.end)-mins(x.start)+1440)%1440;return Math.max(0,delta-n(x.break))/60}
function calc(r){
 const c={advance:n(r.advance),official:n(r.official),cash:n(r.cash),deduction:n(r.deduction)};
 for(const e of r.entries)c[e.type]+=n(e.amount);
 for(const k of Object.keys(c))c[k]=round(c[k]);
 const days=Object.values(r.days), actual=days.filter(x=>['work','half','replace'].includes(x.status)), calendarShifts=actual.reduce((s,x)=>s+(x.status==='half'?.5:1),0);
 const shifts=r.mode==='calendar'?calendarShifts:n(r.shifts), hours=actual.reduce((s,x)=>s+shiftHours(x),0), gross=round(c.advance+c.official+c.cash), net=round(gross-c.deduction);
 return {...c,gross,net,shifts,calendarShifts,hours,per:shifts?net/shifts:0,perHour:hours?net/hours:0,calendarPlan:days.filter(x=>x.status==='plan').length};
}
function summary(list){const s=list.reduce((a,[,r])=>{const c=calc(r);for(const k of ['net','shifts','advance','official','cash','deduction'])a[k]+=c[k];return a},{net:0,shifts:0,advance:0,official:0,cash:0,deduction:0});return {...s,per:s.shifts?s.net/s.shifts:0,avg:list.length?s.net/list.length:0}}
function listYear(){return Object.entries(data.months).filter(([k])=>k.slice(0,4)===selected.slice(0,4)).sort(([a],[b])=>a.localeCompare(b))}
function toast(message){const el=$('#toast');el.textContent=message;el.hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.hidden=true,2800)}
function change(k){if(!validMonth(k))return;selected=k;render()}
function move(delta){const d=new Date(Number(selected.slice(0,4)),Number(selected.slice(5))-1+delta,1);change(dateKey(d).slice(0,7))}
function go(p){page=p;render();window.scrollTo({top:0,behavior:'instant'})}
function metric(label,value,sub='',highlight=false){return '<div class="panel metric '+(highlight?'highlight':'')+'"><span class="label">'+esc(label)+'</span><strong>'+value+'</strong><small>'+esc(sub)+'</small></div>'}
function row(label,value,sub=''){return '<div class="rowline"><div>'+esc(label)+(sub?'<small>'+esc(sub)+'</small>':'')+'</div><strong>'+value+'</strong></div>'}
function empty(s){return '<div class="empty">'+esc(s)+'</div>'}
function btn(label,action,extra='',cls='secondary'){return '<button type="button" class="'+cls+'" data-action="'+action+'" '+extra+'>'+esc(label)+'</button>'}
function field(label,name,val,step='1',extra=''){return '<label>'+esc(label)+'<input name="'+name+'" type="number" min="0" step="'+step+'" value="'+esc(val)+'" '+extra+' required></label>'}
function chart(list){
 if(!list.length)return empty('Добавьте данные за месяц или импортируйте свою резервную копию.');
 const max=Math.max(1,...list.map(([,r])=>Math.abs(calc(r).net)));
 return '<div class="chart" role="img" aria-label="Диаграмма зарплат">'+list.map(([k,r])=>{const v=calc(r).net;return '<div class="bar-col"><div class="bar-value sensitive">'+fmt(v)+'</div><div title="'+esc(monthName(k)+': '+money(v))+'" class="bar '+(v<0?'negative':'')+'" style="height:'+Math.max(1,Math.abs(v)/max*75)+'%"></div><span class="bar-label">'+MONTHS[Number(k.slice(5))-1].slice(0,3)+'</span></div>'}).join('')+'</div>';
}
function overview(){
 const r=get(),c=calc(r),list=listYear(),s=summary(list),goal=n(r.goal),pct=goal?Math.max(0,Math.min(100,c.net/goal*100)):0,projected=n(r.rate)*(c.shifts+Math.max(0,n(r.planned)||c.calendarPlan))-c.deduction;
 return '<div class="metrics">'+metric('Заработано за '+selected.slice(0,4),amount(s.net),list.length+' учт. мес.',true)+metric('Рабочие смены',fmt(s.shifts,Math.round(s.shifts)===s.shifts?0:1),'За выбранный год')+metric('В среднем за смену',amount(s.per,2),'Средневзвешенная')+'</div><div class="split"><div class="stack"><section class="panel"><div class="section-title"><h2>Зарплата по месяцам</h2>'+btn('История','go','data-page="history"')+'</div>'+chart(list)+'</section><section class="panel"><h2>Последние месяцы</h2>'+(list.length?list.slice().reverse().slice(0,6).map(([k,x])=>{const q=calc(x);return '<div class="rowline"><button class="table-btn" data-action="select-record" data-month="'+k+'">'+esc(monthName(k))+'<small>'+fmt(q.shifts,1)+' смен • '+amount(q.per,2)+' / смена</small></button><strong>'+amount(q.net)+'</strong></div>'}).join(''):empty('История пока пуста.'))+'</section></div><div class="stack"><section class="panel"><h2>'+esc(monthName(selected))+'</h2>'+row('Итого',amount(c.net))+row('За смену',amount(c.per,2))+row('Смены',fmt(c.shifts,1))+row('Удержания',amount(c.deduction))+'<div class="spaced">'+btn('Внести зарплату','go','data-page="salary"','primary')+'</div></section><section class="panel"><h2>Цель по зарплате</h2><div class="rowline"><strong>'+amount(c.net)+'</strong><span>'+amount(goal)+'</span></div><div class="progress"><div style="width:'+pct+'%"></div></div><p class="muted">'+fmt(pct,1)+'% • Осталось '+amount(Math.max(0,goal-c.net))+'</p></section><section class="panel"><h2>Прогноз за месяц</h2><strong class="green" style="font-size:27px">'+amount(projected)+'</strong><p class="note">Ставка × (отработанные + планируемые смены) − удержания.</p><div class="spaced">'+btn('Настроить','go','data-page="salary"')+'</div></section></div></div>';
}
function shiftsPage(){
 const r=get(),c=calc(r);const y=Number(selected.slice(0,4)),m=Number(selected.slice(5))-1,first=(new Date(y,m,1).getDay()+6)%7,last=new Date(y,m+1,0).getDate();
 let cells=['Пн','Вт','Ср','Чт','Пт','Сб','Вс'].map(x=>'<div class="weekday">'+x+'</div>').join('')+'<div></div>'.repeat(first);
 for(let i=1;i<=last;i++){const x=r.days[i],s=STATUS[x?.status];cells+='<button class="day '+(x?.status||'')+'" data-action="day" data-day="'+i+'" title="'+esc(s?.[1]||'Не отмечено')+'">'+i+(s?'<small>'+s[0]+'</small>':'')+'</button>'}
 return '<div class="metrics">'+metric('Учтено в зарплате',fmt(c.shifts,1),r.mode==='manual'?'Ручной ввод':'Из календаря',true)+metric('Отмечено в календаре',fmt(c.calendarShifts,1),'Рабочие смены')+metric('Рабочее время',fmt(c.hours,1)+' ч','Только отмеченные часы')+'</div><div class="split"><section class="panel"><h2>'+esc(monthName(selected))+'</h2><div class="calendar">'+cells+'</div><div class="legend"><span><b>Р</b> Работа</span><span><b>½</b> Полсмены</span><span><b>В</b> Выходной</span><span><b>П</b> Подмена</span><span><b>О</b> Отпуск</span><span><b>Б</b> Больничный</span><span><b>Пл</b> План</span></div><p class="note">Нажмите на число, чтобы отметить статус и время. Для ночной смены укажите время окончания следующего дня.</p></section><section class="panel"><h2>Источник количества смен</h2><form id="mode-form"><label>Режим<select name="mode"><option value="manual" '+(r.mode==='manual'?'selected':'')+'>Указать вручную</option><option value="calendar" '+(r.mode==='calendar'?'selected':'')+'>Считать по календарю</option></select></label>'+field('Смены вручную','shifts',r.shifts,'0.5','max="62"')+'<button class="primary">Сохранить</button></form><p class="note spaced">При ручном режиме календарь используется для заметок, а число смен в зарплате не меняется. В режиме календаря полсмены = 0,5.</p>'+row('Среднее за час*',amount(c.perHour,2))+'<p class="note">* Вся итоговая зарплата / отмеченные часы. Корректно только если отмечены все отработанные часы.</p></section></div>';
}
function salaryPage(){
 const r=get(),c=calc(r);const entries=r.entries.slice().sort((a,b)=>b.date.localeCompare(a.date));
 return '<div class="metrics">'+metric('Итого за месяц',amount(c.net),monthName(selected),true)+metric('За смену',amount(c.per,2),fmt(c.shifts,1)+' смен')+metric('Удержания',amount(c.deduction),'Всего вычтено')+'</div><div class="split"><div class="stack"><section class="panel"><h2>Суммы за месяц</h2><p class="notice">В этом блоке — исходные суммы. Отдельные платежи из истории прибавляются к ним. Не вводите одну и ту же выплату дважды.</p><form id="salary-form"><div class="form-grid"><label class="wide">Источник смен<select name="mode"><option value="manual" '+(r.mode==='manual'?'selected':'')+'>Вручную</option><option value="calendar" '+(r.mode==='calendar'?'selected':'')+'>По календарю</option></select></label>'+field('Рабочие смены (вручную)','shifts',r.shifts,'0.5','max="62"')+field('Аванс, ₸','advance',r.advance,'0.01')+field('Официальная, ₸','official',r.official,'0.01')+field('Наличные, ₸','cash',r.cash,'0.01')+field('Удержания, ₸','deduction',r.deduction,'0.01')+field('Ставка для прогноза, ₸','rate',r.rate,'0.01')+field('Цель месяца, ₸','goal',r.goal,'0.01')+field('Осталось смен по плану (0 = календарь)','planned',r.planned,'0.5','max="62"')+'<label class="wide">Примечание<textarea name="note" maxlength="1000">'+esc(r.note)+'</textarea></label></div><button class="primary">Сохранить месяц</button></form></section><section class="panel"><h2>История выплат и удержаний</h2>'+(entries.length?entries.map(e=>'<div class="rowline"><div>'+esc(TYPES[e.type])+'<small>'+esc(e.date)+' · '+esc(e.note||'Без примечания')+'</small></div><strong class="'+(e.type==='deduction'?'red':'green')+'">'+(e.type==='deduction'?'−':'+')+amount(e.amount,2)+'</strong>'+btn('×','delete-entry','data-id="'+esc(e.id)+'"','danger')+'</div>').join(''):empty('Отдельные выплаты пока не добавлены.'))+'</section></div><div class="stack"><section class="panel"><h2>Разбивка зарплаты</h2>'+row('Аванс',amount(c.advance))+row('Официальная',amount(c.official))+row('Наличные',amount(c.cash))+row('До удержаний',amount(c.gross))+row('Удержания','<span class="red">−'+amount(c.deduction)+'</span>')+row('Итого',amount(c.net,2))+'</section><section class="panel"><h2>Добавить выплату / удержание</h2><form id="entry-form"><label>Дата<input name="date" type="date" value="'+(current()===selected?dateKey(new Date()):selected+'-01')+'" min="'+selected+'-01" max="'+selected+'-'+String(new Date(Number(selected.slice(0,4)),Number(selected.slice(5)),0).getDate()).padStart(2,'0')+'" required></label><label>Тип<select name="type">'+Object.entries(TYPES).map(([k,v])=>'<option value="'+k+'">'+v+'</option>').join('')+'</select></label><label>Сумма, ₸<input name="amount" type="number" min="0.01" step="0.01" required></label><label>Причина / способ оплаты<input name="note" placeholder="Например: ревизия, Kaspi Gold" maxlength="200"></label><button class="primary">Добавить</button></form></section></div></div>';
}
function historyPage(){
 const list=listYear(),s=summary(list);
 return '<div class="metrics">'+metric('Заработано за год',amount(s.net),selected.slice(0,4),true)+metric('Среднее в месяц',amount(s.avg,2),'По учтённым месяцам')+metric('Среднее за смену',amount(s.per,2),fmt(s.shifts,1)+' смен')+'</div><section class="panel"><div class="section-title"><h2>Архив '+selected.slice(0,4)+'</h2><div class="actions">'+btn('Excel','export-xlsx')+btn('PNG','export-png')+btn('PDF','export-pdf')+'</div></div>'+(list.length?'<div class="table-wrap"><table><thead><tr><th>Месяц</th><th class="num">Смены</th><th class="num">Аванс</th><th class="num">Офиц.</th><th class="num">Нал.</th><th class="num">Удерж.</th><th class="num">Итого</th><th class="num">За смену</th><th>Динамика</th><th></th></tr></thead><tbody>'+list.map(([k,r],i)=>{const c=calc(r),prev=i?calc(list[i-1][1]).net:0,change=prev>0?(c.net-prev)/prev*100:null;return '<tr><td><button class="table-btn" data-action="select-record" data-month="'+k+'">'+esc(monthName(k))+'</button></td><td class="num">'+fmt(c.shifts,1)+'</td>'+['advance','official','cash','deduction','net','per'].map(v=>'<td class="num">'+amount(c[v],v==='per'?2:0)+'</td>').join('')+'<td>'+(change===null?'—':'<span class="'+(change>=0?'green':'red')+'">'+(change>=0?'+':'')+fmt(change,2)+'%</span>')+'</td><td>'+btn('Удалить','delete-month','data-month="'+k+'"','danger')+'</td></tr>'}).join('')+'</tbody></table></div>':empty('Нет записей за этот год.'))+'<p class="note spaced">Динамика относительно предыдущего учтённого месяца. PDF сохраняется через меню печати.</p></section><section class="panel spaced"><h2>График за год</h2>'+chart(list)+'</section>';
}
function debtsPage(){
 const r=get(),all=Object.entries(data.months).flatMap(([k,x])=>x.debts.map(d=>({...d,month:k}))).sort((a,b)=>b.date.localeCompare(a.date));const total=dir=>all.filter(d=>d.direction===dir).reduce((s,d)=>s+d.amount-d.paid,0);
 return '<div class="metrics">'+metric('Мне должны',amount(total('owed')),'Остаток долгов',true)+metric('Я должен',amount(total('owe')),'Остаток долгов')+metric('Баланс',amount(total('owed')-total('owe')),'По всем месяцам')+'</div><div class="split"><section class="panel"><h2>Список подмен и долгов</h2>'+(all.length?all.map(d=>'<div class="rowline"><div><b>'+esc(d.name)+'</b><small>'+esc(d.date)+' · '+(d.direction==='owed'?'Мне должны':'Я должен')+' · '+esc(d.note)+'</small><small>Погашено '+amount(d.paid)+'</small></div><div><strong>'+amount(d.amount-d.paid)+'</strong><div class="actions">'+(d.amount>d.paid?btn('Погасить','pay-debt','data-month="'+d.month+'" data-id="'+esc(d.id)+'"'):'<span class="pill">Закрыт</span>')+btn('×','delete-debt','data-month="'+d.month+'" data-id="'+esc(d.id)+'"','danger')+'</div></div></div>').join(''):empty('Нет долгов и подмен.'))+'<p class="note spaced">Долги не меняют зарплату. Если деньги выплачены или удержаны из зарплаты, внесите это отдельно в разделе «Зарплата».</p></section><section class="panel"><h2>Добавить подмену / долг</h2><form id="debt-form"><label>Имя<input name="name" required maxlength="100"></label><label>Дата<input name="date" type="date" value="'+dateKey(new Date())+'" required></label><label>Направление<select name="direction"><option value="owed">Мне должны</option><option value="owe">Я должен</option></select></label><label>Сумма, ₸<input name="amount" type="number" min="0.01" step="0.01" required></label><label>Примечание<input name="note" maxlength="200" placeholder="Например: подмена 15 числа"></label><button class="primary">Сохранить</button></form></section></div>';
}
function settingsPage(){return '<div class="split"><div class="stack"><section class="panel"><h2>Резервные копии</h2><p class="note">Данные хранятся в браузере этого устройства. Скачивайте JSON после изменений, чтобы перенести их на новый телефон или восстановить после очистки браузера.</p><div class="actions spaced">'+btn('Скачать JSON','export-json','','primary')+btn('Импорт JSON','import-json')+'</div></section><section class="panel"><h2>Установка на телефон</h2><p class="note">Приложение поддерживает установку PWA и работу офлайн после первой загрузки по HTTPS.</p><div class="spaced">'+btn('Установить приложение','install','','primary')+'</div></section></div><div class="stack"><section class="panel"><h2>Конфиденциальность</h2><p class="note">Скрытие сумм — визуальная функция, не защита доступа. Данные не шифруются и не синхронизируются между устройствами.</p><div class="spaced">'+btn(data.settings.hide?'Показать суммы':'Скрыть суммы','privacy')+'</div><div class="actions spaced">'+btn(pinHash?'Изменить PIN':'Настроить PIN','set-pin')+(pinHash?btn('Заблокировать','lock')+btn('Удалить PIN','clear-pin'):'')+'</div><p class="note spaced">PIN блокирует только интерфейс, не шифрует данные.</p></section><section class="panel"><h2>Очистка данных</h2><p class="note">Перед очисткой сохраните резервную копию.</p><div class="spaced">'+btn('Удалить все данные','reset','','danger')+'</div></section></div></div>'}
function render(){
 const titles={overview:'Обзор',shifts:'Смены',salary:'Зарплата',history:'История',debts:'Подмены и долги',settings:'Настройки'};
 $('#heading').textContent=titles[page];$('#header-year').textContent='МОЯ ЗАРПЛАТА • '+selected.slice(0,4);
 const years=new Set([Number(selected.slice(0,4)),new Date().getFullYear(),...Object.keys(data.months).map(k=>Number(k.slice(0,4)))]);years.add(Number(selected.slice(0,4))-1);years.add(Number(selected.slice(0,4))+1);
 $('#month-select').innerHTML=[...years].sort((a,b)=>b-a).map(y=>'<optgroup label="'+y+'">'+MONTHS.map((m,i)=>{const k=y+'-'+String(i+1).padStart(2,'0');return '<option value="'+k+'" '+(k===selected?'selected':'')+'>'+m+' '+y+'</option>'}).join('')+'</optgroup>').join('');
 $('#month-select').value=selected;
 $$('#nav button').forEach(b=>{b.classList.toggle('active',b.dataset.page===page);b.setAttribute('aria-current',b.dataset.page===page?'page':'false')});
 $('#content').innerHTML=({overview,shifts:shiftsPage,salary:salaryPage,history:historyPage,debts:debtsPage,settings:settingsPage}[page])();
 $('#app').classList.toggle('hide-money',data.settings.hide);$('#privacy').textContent=data.settings.hide?'⊘':'◉';$('#privacy').setAttribute('aria-pressed',String(data.settings.hide));$('#privacy').setAttribute('aria-label',data.settings.hide?'Показать суммы':'Скрыть суммы');
}
function openDay(day){dayEditing=day;const x=get().days[day]||{},form=$('#day-form');form.reset();$('#day-title').textContent=day+' '+monthName(selected);for(const k of ['status','start','end','break','note'])form.elements[k].value=x[k]??(k==='break'?0:'');$('#day-dialog').showModal()}
function done(message){save();render();if(message)toast(message)}
function values(form){return Object.fromEntries(new FormData(form))}
document.addEventListener('submit',e=>{
 const f=e.target;if(!f.id)return;e.preventDefault();const v=values(f);
 if(f.id==='unlock-form'){unlock(v.pin);return}
 if(f.id==='day-form'){
  const r=ensure();if(!v.status)delete r.days[dayEditing];else r.days[dayEditing]={status:v.status,start:v.start,end:v.end,break:n(v.break),note:v.note};$('#day-dialog').close();done('День сохранён');
 }else if(f.id==='mode-form'){const r=ensure();r.mode=v.mode;r.shifts=n(v.shifts);done('Режим сохранён')}
 else if(f.id==='salary-form'){const r=ensure();for(const k of ['shifts','advance','official','cash','deduction','rate','goal','planned'])r[k]=round(n(v[k]));r.mode=v.mode;r.note=v.note;done('Месяц сохранён')}
 else if(f.id==='entry-form'){if(v.date.slice(0,7)!==selected||!Object.hasOwn(TYPES,v.type)||n(v.amount)<=0)return;ensure().entries.push({id:uid(),date:v.date,type:v.type,amount:round(n(v.amount)),note:v.note});done('Запись добавлена')}
 else if(f.id==='debt-form'){const k=v.date.slice(0,7);if(!validMonth(k)||!v.name.trim()||n(v.amount)<=0)return;ensure(k).debts.push({id:uid(),date:v.date,name:v.name.trim(),direction:v.direction,amount:round(n(v.amount)),paid:0,note:v.note});done('Долг добавлен')}
});
document.addEventListener('click',e=>{
 const close=e.target.closest('[data-close]');if(close){document.getElementById(close.dataset.close).close();return}
 const nav=e.target.closest('#nav button');if(nav){go(nav.dataset.page);return}
 const b=e.target.closest('[data-action]');if(!b)return;const a=b.dataset.action,k=b.dataset.month,id=b.dataset.id;
 if(a==='go')go(b.dataset.page);
 else if(a==='select-record'){selected=k;go('salary')}
 else if(a==='day')openDay(Number(b.dataset.day));
 else if(a==='delete-entry'&&confirm('Удалить эту выплату?')){const r=ensure();r.entries=r.entries.filter(x=>x.id!==id);done('Запись удалена')}
 else if(a==='delete-month'&&confirm('Удалить все данные за '+monthName(k)+'?')){delete data.months[k];done('Месяц удалён')}
 else if(a==='delete-debt'&&confirm('Удалить запись о долге?')){const r=ensure(k);r.debts=r.debts.filter(d=>d.id!==id);done('Долг удалён')}
 else if(a==='pay-debt'){const d=ensure(k).debts.find(x=>x.id===id);if(!d)return;const v=prompt('Сколько погашено, ₸?',String(round(d.amount-d.paid)));if(v===null)return;const num=Number(v.replace(',','.'));if(!Number.isFinite(num)||num<=0||num>d.amount-d.paid+0.001){toast('Введите сумму не больше остатка');return}d.paid=Math.min(d.amount,round(d.paid+num));done('Погашение сохранено')}
 else if(a==='privacy')togglePrivacy();
 else if(a==='set-pin')setPin();
 else if(a==='lock')lock();
 else if(a==='clear-pin')clearPin();
 else if(a==='install')installApp();
 else if(a==='export-json')download(JSON.stringify(data,null,2),'salary-backup-'+dateKey(new Date())+'.json','application/json');
 else if(a==='import-json')$('#import-file').click();
 else if(a==='export-xlsx')exportXlsx();
 else if(a==='export-png')exportPNG();
 else if(a==='export-pdf')exportPDF();
 else if(a==='reset'&&confirm('Удалить все данные? Это действие нельзя отменить без резервной копии.')){data=fresh();done('Данные удалены')}
});
$('#month-select').addEventListener('change',e=>change(e.target.value));$('#prev-month').onclick=()=>move(-1);$('#next-month').onclick=()=>move(1);$('#current-month').onclick=()=>change(current());
function togglePrivacy(){data.settings.hide=!data.settings.hide;done()}
$('#privacy').onclick=togglePrivacy;$('#install').onclick=installApp;
$('#import-file').onchange=async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;try{if(f.size>5e6)throw Error('Файл слишком большой');const newData=normalize(JSON.parse(await f.text()));if(Object.keys(data.months).length&&!confirm('Импорт заменит все текущие данные. Продолжить?'))return;data=newData;const keys=Object.keys(data.months).sort();if(keys.length)selected=keys.at(-1);page='overview';done('Резервная копия восстановлена')}catch(err){toast('Ошибка импорта: '+err.message)}};
function download(content,name,type){const blob=content instanceof Blob?content:new Blob([content],{type});const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1500)}
function installApp(){if(matchMedia('(display-mode: standalone)').matches||navigator.standalone){toast('Приложение уже открыто в установленном режиме');return}if(installPrompt){installPrompt.prompt();installPrompt.userChoice.finally(()=>installPrompt=null)}else $('#install-dialog').showModal()}
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installPrompt=e});
window.addEventListener('appinstalled',()=>{installPrompt=null;toast('Приложение установлено')});
if('serviceWorker'in navigator&&['https:','http:'].includes(location.protocol)){window.addEventListener('load',()=>navigator.serviceWorker.register('./sw.js').catch(console.warn))}
function reportRows(){const list=listYear();return [['Месяц','Смены','Аванс','Официальная','Наличные','Удержания','Итого','За смену'],...list.map(([k,r])=>{const c=calc(r);return [monthName(k),c.shifts,c.advance,c.official,c.cash,c.deduction,c.net,round(c.per)]}),(()=>{const s=summary(list);return ['Итого',s.shifts,s.advance,s.official,s.cash,s.deduction,s.net,round(s.per)]})()]}
function crc32(bytes){let c=0xffffffff;for(const b of bytes){c^=b;for(let i=0;i<8;i++)c=(c>>>1)^((c&1)?0xedb88320:0)}return(c^0xffffffff)>>>0}
function zipStore(files){const enc=new TextEncoder(),parts=[],central=[];let offset=0,centralSize=0;for(const [name,content] of Object.entries(files)){const nm=enc.encode(name),payload=enc.encode(content),crc=crc32(payload),head=new Uint8Array(30+nm.length),v=new DataView(head.buffer);v.setUint32(0,0x04034b50,true);v.setUint16(4,20,true);v.setUint16(6,0x800,true);v.setUint32(14,crc,true);v.setUint32(18,payload.length,true);v.setUint32(22,payload.length,true);v.setUint16(26,nm.length,true);head.set(nm,30);parts.push(head,payload);const cd=new Uint8Array(46+nm.length),d=new DataView(cd.buffer);d.setUint32(0,0x02014b50,true);d.setUint16(4,20,true);d.setUint16(6,20,true);d.setUint16(8,0x800,true);d.setUint32(16,crc,true);d.setUint32(20,payload.length,true);d.setUint32(24,payload.length,true);d.setUint16(28,nm.length,true);d.setUint32(42,offset,true);cd.set(nm,46);central.push(cd);centralSize+=cd.length;offset+=head.length+payload.length}const end=new Uint8Array(22),e=new DataView(end.buffer);e.setUint32(0,0x06054b50,true);e.setUint16(8,central.length,true);e.setUint16(10,central.length,true);e.setUint32(12,centralSize,true);e.setUint32(16,offset,true);return new Blob([...parts,...central,end],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'})}
function exportXlsx(){
 const rows=reportRows(),xml='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',ns='http://schemas.openxmlformats.org/spreadsheetml/2006/main',rel='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
 const sheet=xml+'<worksheet xmlns="'+ns+'"><cols><col min="1" max="1" width="24" customWidth="1"/><col min="2" max="8" width="16" customWidth="1"/></cols><sheetData>'+rows.map((r,i)=>'<row r="'+(i+1)+'">'+r.map((v,j)=>{const ref=String.fromCharCode(65+j)+(i+1);return typeof v==='number'?'<c r="'+ref+'"><v>'+v+'</v></c>':'<c r="'+ref+'" t="inlineStr"><is><t>'+esc(v)+'</t></is></c>'}).join('')+'</row>').join('')+'</sheetData></worksheet>';
 const files={'[Content_Types].xml':xml+'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>','_rels/.rels':xml+'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="'+rel+'/officeDocument" Target="xl/workbook.xml"/></Relationships>','xl/workbook.xml':xml+'<workbook xmlns="'+ns+'" xmlns:r="'+rel+'"><sheets><sheet name="Зарплата" sheetId="1" r:id="rId1"/></sheets></workbook>','xl/_rels/workbook.xml.rels':xml+'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="'+rel+'/worksheet" Target="worksheets/sheet1.xml"/></Relationships>','xl/worksheets/sheet1.xml':sheet};
 download(zipStore(files),'salary-'+selected.slice(0,4)+'.xlsx');
}
function exportPNG(){
 const rows=reportRows(),c=document.createElement('canvas');c.width=1440;c.height=280+rows.length*64;const ctx=c.getContext('2d');ctx.fillStyle='#0a1320';ctx.fillRect(0,0,c.width,c.height);ctx.fillStyle='#3be3a1';ctx.font='bold 28px system-ui';ctx.fillText('МОЯ ЗАРПЛАТА',45,56);ctx.fillStyle='#f1f6fa';ctx.font='bold 48px system-ui';ctx.fillText('Отчёт за '+selected.slice(0,4)+' год',45,121);ctx.fillStyle='#91a6b8';ctx.font='24px system-ui';ctx.fillText('Суммы в тенге (₸)',45,166);
 const xs=[45,330,500,690,860,1030,1200,1395];
 rows.forEach((r,i)=>{const y=205+i*64;ctx.fillStyle=i===0?'#254033':i===rows.length-1?'#164537':i%2?'#142432':'#101e2d';ctx.fillRect(30,y,1380,62);r.forEach((v,j)=>{ctx.fillStyle=i===rows.length-1?'#77f2bc':'#f1f6fa';ctx.font=(i===0||i===rows.length-1?'bold ':'')+'22px system-ui';ctx.textAlign=j===0?'left':'right';ctx.fillText(typeof v==='number'?fmt(v,j===1?1:j===7?2:0):v,xs[j],y+38)})});c.toBlob(blob=>{if(blob)download(blob,'salary-'+selected.slice(0,4)+'.png')},'image/png');
}
function exportPDF(){document.querySelector('.print-only')?.remove();const div=document.createElement('div');div.className='print-only';div.innerHTML='<h1>Моя зарплата — '+selected.slice(0,4)+'</h1><p>Суммы в тенге (₸)</p><table>'+reportRows().map((r,i)=>'<tr>'+r.map((v,j)=>'<'+(i===0?'th':'td')+'>'+esc(typeof v==='number'?fmt(v,j===1?1:j===7?2:0):v)+'</'+(i===0?'th':'td')+'>').join('')+'</tr>').join('')+'</table>';document.body.append(div);window.print();}
const PINKEY='salary-diary-pin-v1';
let pinHash='';try{pinHash=localStorage.getItem(PINKEY)||''}catch{}
async function hashPin(pin){if(!crypto.subtle)throw Error('PIN доступен по HTTPS или localhost');return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode('salary-diary:'+pin)))).map(b=>b.toString(16).padStart(2,'0')).join('')}
async function verifyOld(){if(!pinHash)return true;const pin=prompt('Текущий PIN-код');return pin!==null&&await hashPin(pin)===pinHash}
async function setPin(){try{if(!await verifyOld()){toast('Неверный PIN');return}const pin=prompt('Придумайте PIN (4–8 цифр)');if(pin===null)return;if(!/^\d{4,8}$/.test(pin)){toast('Введите 4–8 цифр');return}if(prompt('Повторите PIN')!==pin){toast('PIN не совпадает');return}const h=await hashPin(pin);localStorage.setItem(PINKEY,h);pinHash=h;render();toast('PIN установлен')}catch(e){toast(e.message)}}
async function clearPin(){try{if(!await verifyOld()){toast('Неверный PIN');return}localStorage.removeItem(PINKEY);pinHash='';render();toast('PIN удалён')}catch(e){toast(e.message)}}
function lock(){if(!pinHash)return;$('#app').style.visibility='hidden';$('#unlock-form').reset();$('#pin-error').textContent='';$('#lock-dialog').showModal()}
async function unlock(pin){try{if(await hashPin(pin)===pinHash){$('#lock-dialog').close();$('#app').style.visibility='';$('#unlock-form').reset()}else $('#pin-error').textContent='Неверный PIN'}catch(e){$('#pin-error').textContent=e.message}}
$('#lock-dialog').addEventListener('cancel',e=>e.preventDefault());
render();if(pinHash)lock();
