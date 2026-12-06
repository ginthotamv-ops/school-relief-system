function teacherSubjectList(t) { return [...new Map([t?.subject || t?.mainSubject, ...advIds(t?.subjects)].filter(Boolean).map(s=>[cleanSubjectKey(s),s])).values()]; }
function teacherMatchesSubject(t,s) { return teacherSubjectList(t).some(x=>cleanSubjectKey(x)===cleanSubjectKey(s)); }
function adminOnlyTeacher(t) { return (t.sections||[]).length===1 && t.sections[0]==='ADMIN'; }
// V3.1: initialize diagnostics before any startup code can save data.
const v3Metrics = [];

const v7Collator = new Intl.Collator('si', {numeric:true,sensitivity:'base'});
function v7ClassSort(a,b){return (cleanGradeNum(a.grade)||0)-(cleanGradeNum(b.grade)||0)||v7Collator.compare(a.name||a.id,b.name||b.id);}
function v7TeacherSort(a,b){const num=t=>String(t.schoolNo??'').trim(); const x=num(a),y=num(b);return (x?0:1)-(y?0:1)||v7Collator.compare(x,y)||v7Collator.compare(a.name||'',b.name||'')||v7Collator.compare(a.id,b.id);}
function v7TeacherIds(cs){return advIds((schoolClasses||[]).filter(c=>cleanGradeNum(c.grade)===cleanGradeNum(cs.grade)).flatMap(c=>advKey(getAssignedTeacherIdForClass(c,cs.subject))==='excluded'?[]:[...advIds(getAssignedTeacherIdForClass(c,cs.subject)),...advRuleIds(advRule(c,cs.subject))]));}
function v7FilterOptions(id,items){const el=document.getElementById(id);if(!el)return '';const old=el.value;el.replaceChildren(new Option(el.dataset.all,''),...items.map(([v,l])=>new Option(l,v)));el.value=items.some(([v])=>v===old)?old:'';return el.value;}
function coreCount(cs) { return cs?.teacherMode === 'CORE3' ? 3 : cs?.teacherMode === 'CORE2' ? 2 : 1; }
function coreLabel(cs) { const n=coreCount(cs);return `<span title="${['Single','Core-2','Core-3'][n-1]}" aria-label="${['Single','Core-2','Core-3'][n-1]}" class="inline-flex gap-0.5 text-indigo-700">${'<i class="fa-solid fa-user" aria-hidden="true"></i>'.repeat(n)}</span>`; }
function coreSubject(cls,sub) { return (curriculumSubjects||[]).find(c=>cleanGradeNum(c.grade)===cleanGradeNum(cls?.grade)&&cleanSubjectKey(c.subject)===cleanSubjectKey(sub)); }
function coreBuildRow(row,cls,cs) {
  const rule=advRule(cls,cs.subject);
  if(rule?.mode==='PARALLEL_MEDIUM') return; // preserve existing parallel medium editor
  const first=row.querySelector('.sub-teacher-assign-select');
  if(!first)return;
  const n=coreCount(cs), ids=advCanonical(rule?.enabled?(rule.coreTeacherIds || advRuleIds(rule)):[first.value]);
  const wrap=first.parentElement; wrap.classList.add('space-y-1'); wrap.classList.remove('min-w-[200px]'); wrap.classList.add('min-w-[150px]');
  row.classList.add('flex-wrap','sm:flex-nowrap','items-start'); row.classList.remove('items-center','gap-3','p-2.5'); row.classList.add('gap-2','p-2');
  const selects=[first];
  for(let i=1;i<n;i++) {const s=first.cloneNode(true);s.removeAttribute('onchange');s.classList.remove('sub-teacher-assign-select');s.classList.add('core-extra-select');wrap.appendChild(s);selects.push(s);}
  const details=document.createElement('details'); details.className='core-days-details shrink-0 rounded-lg border border-indigo-200 bg-indigo-50 px-2 py-1 text-[10px]';
  details.innerHTML='<summary class="cursor-pointer font-bold text-indigo-700">Adv.</summary>';
  const panel=document.createElement('div');panel.className='space-y-1 mt-1';details.appendChild(panel);
  selects.forEach((s,i)=>{
    for(const option of s.options){if(advKey(option.value)===advKey(ids[i]))option.disabled=false;} s.value=ids[i]||'NONE';s.setAttribute('aria-label','Teacher '+(i+1)); const teacherLabel=document.createElement('label');teacherLabel.className='block text-[10px] font-bold text-slate-600';teacherLabel.textContent='Teacher '+(i+1);s.before(teacherLabel); s.onchange=()=>coreSyncGroup(row); 
    const line=document.createElement('div');line.className='flex flex-wrap items-center gap-1 border-t border-indigo-100 pt-1';
    const label=document.createElement('span');label.className='font-bold';label.textContent='T'+(i+1);line.appendChild(label);
    const days=DAYS.map((day,d)=>{const l=document.createElement('label');l.className='flex items-center gap-1';const c=document.createElement('input');c.type='checkbox';c.className='core-day';c.dataset.day=d;c.checked=typeof rule?.coreDays?.['t'+i]==='string'?rule.coreDays['t'+i][d]==='1':rule?.mode==='DAY_BASED'&&ids[i]?advIds(rule.dayTeachers?.[d]).some(id=>advKey(id)===advKey(ids[i])):true;l.append(c,document.createTextNode(day.slice(0,3)));return {l,c};});
    const all=document.createElement('button');all.type='button';all.className='text-indigo-700 font-bold';all.textContent='All';all.onclick=()=>{days.forEach(x=>x.c.checked=true);coreSyncGroup(row);}; days.forEach(x=>x.c.onchange=()=>coreSyncGroup(row));line.appendChild(all);days.forEach(x=>line.appendChild(x.l));panel.appendChild(line);
  });
  row.dataset.coreManaged='1';
  const old=Array.from(row.children).find(el=>el.tagName==='BUTTON'); if(old)old.remove();
  details.querySelector('summary').title='Advanced teaching days'; row.appendChild(details);
}
function corePrepareAssignments(cs,rows) {
  const teacherClashes = new Set();
  const plans=[];const updates=[];const key=cleanSubjectKey(cs.subject);
  for(const row of rows){
    if(!row.dataset.coreManaged)continue;
    const first=row.querySelector('.sub-teacher-assign-select'), cls=advClass(first.dataset.classIdentifier);if(!cls)continue;
    const excluded=row.querySelector('.sub-exclude-class-chk').checked;
    const group=row.querySelector('.sub-cluster-group-select').value;
    const selections=[first,...row.querySelectorAll('.core-extra-select')];
    const ids=selections.map(s=>s.value).filter(v=>advIds(v).length);
    const dayTeachers={};for(let d=0;d<5;d++)dayTeachers[d]=[];
    let rule=null;
    if(!excluded&&ids.length){
      if(ids.length!==coreCount(cs)||advIds(ids).length!==ids.length||!advRegistered(ids))throw Error(cls.name+': select '+coreCount(cs)+' different active teachers.');
      const lines=row.querySelectorAll('details > div > div');
      selections.forEach((s,i)=>{const days=[...lines[i].querySelectorAll('.core-day:checked')];if(!days.length)throw Error(cls.name+': select at least one day for each teacher.');days.forEach(c=>dayTeachers[c.dataset.day].push(s.value));});
      const all=Object.values(dayTeachers).every(a=>a.length===ids.length);
      
      if(!all)rule={enabled:true,mode:'DAY_BASED',dayTeachers,coreTeacherIds:ids,coreManaged:true};
      else if(ids.length>1)rule={enabled:true,mode:'CO_TEACHING',teacherIds:ids,coreTeacherIds:ids,coreManaged:true};
      if(rule)rule.coreDays=Object.fromEntries(ids.map((id,i)=>['t'+i,[...lines[i].querySelectorAll('.core-day')].map(c=>c.checked?1:0).join('')]));
    }
    const old=advRule(cls,cs.subject);
    const slots=(masterSchedule||[]).filter(s=>advClass(s.classId)===cls&&(cleanSubjectKey(s.subject)===key || Object.values(s.basketItems||{}).some(b=>cleanSubjectKey(b.subject)===key)));
    for(const slot of slots){
      const items=Object.values(slot.basketItems||{});
      const targets=items.length?items.filter(b=>cleanSubjectKey(b.subject)===key):[slot];
      const wanted=excluded?[]:rule?.mode==='DAY_BASED'?dayTeachers[normalizeDayNumber(slot.day)]:ids;
      for(const target of targets){
        if(advSlotIds(target).map(advKey).sort().join('|')===wanted.map(advKey).sort().join('|'))continue;
        if(!wanted.length && (excluded || rule?.enabled))throw Error(cls.name+': existing periods conflict with exclusion or configured teaching days.');
        if(advSlotGroups(slot).length)throw Error(cls.name+': use the parallel medium editor.');
        updates.push({slot,target,wanted});
      }
    }
    plans.push({cls,rule,first,excluded});
  }
  const groupSignatures=new Map();
  for(const row of rows){
    const group=row.querySelector('.sub-cluster-group-select')?.value;
    if(!group||group==='none'||row.querySelector('.sub-exclude-class-chk')?.checked)continue;
    const cls=advClass(row.querySelector('.sub-teacher-assign-select')?.dataset.classIdentifier);
    const rule=advRule(cls,cs.subject);
    const selections=coreRowSelects(row).map(x=>x.value);
    const signature=rule?.mode==='PARALLEL_MEDIUM'?JSON.stringify(Object.values(rule.groups||{}).map(g=>[g.medium,advIds(g.teacherIds)])): advIds(selections).length ? JSON.stringify([selections,[...row.querySelectorAll('.core-day')].map(x=>x.checked)]) : 'UNASSIGNED';
    if(groupSignatures.has(group)&&groupSignatures.get(group)!==signature)throw Error('Group teachers/days differ. Re-select the group to sync all teachers.');
    groupSignatures.set(group,signature);
  }
  // Validate the entire proposed timetable before changing any live records.
  const proposed=new Map();
  for(const u of updates){
    if(!proposed.has(u.slot))proposed.set(u.slot,JSON.parse(JSON.stringify(u.slot)));
    const copy=proposed.get(u.slot);
    const target=u.target===u.slot?copy:Object.values(copy.basketItems)[Object.values(u.slot.basketItems).indexOf(u.target)];
    target.teacherId=u.wanted[0] || null;target.teacherIds=[...u.wanted];
  }
  const schedule=(masterSchedule||[]).map(slot=>proposed.get(slot)||slot);
  for(const [original,slot] of proposed){
    const changed=updates.filter(u=>u.slot===original);
    const items=Object.values(slot.basketItems||{});
    const ids=advSlotIds(slot).map(advKey);
    if(items.length && items.flatMap(advSlotIds).length!==ids.length)throw Error(slot.classId+': teacher conflict within basket.');
    for(const other of schedule){
      if(other===slot||normalizeDayNumber(other.day)!==normalizeDayNumber(slot.day)||Number(other.period)!==Number(slot.period))continue;
      const common=ids.filter(id=>advHasTeacher(other,id));
      if(!common.length)continue;
      const sameGroup=isLegitimateSameGroupSession(slot,other);
      const otherItems=Object.values(other.basketItems||{});
      const subjects=(s,id)=> (Object.values(s.basketItems||{}).length?Object.values(s.basketItems):[s]).filter(b=>advHasTeacher(b,id)).map(b=>cleanSubjectKey(b.subject));
      if(!sameGroup||common.some(id=>!subjects(slot,id).some(sub=>subjects(other,id).includes(sub))))teacherClashes.add([slot.classId,other.classId].sort().join(' / ')+': '+DAYS[normalizeDayNumber(slot.day)]+' — P'+slot.period);
    }
  }
  if(teacherClashes.size && !confirm('ගුරු ගැටුම් හමු විය ('+teacherClashes.size+').\n\n'+[...teacherClashes].join('\n')+'\n\nOK — ගැටුම් සහිතව ක්‍රියාත්මක කරන්න. පසුව AI ගැටුම් නිරාකරණය භාවිත කරන්න.\nCancel — වෙනස් නොකර ඉවත් වන්න.')) return false;
  for(const u of updates){u.target.teacherId=u.wanted[0] || null;u.target.teacherIds=[...u.wanted];}
  for(const x of plans){x.cls.advancedTeacherRules ||= {};if(x.rule){x.rule.coreTeacherIds=Object.fromEntries(advIds(x.rule.coreTeacherIds).map((id,i)=>['t'+i,id]));x.cls.advancedTeacherRules[key]=x.rule;}else delete x.cls.advancedTeacherRules[key];if(!advIds(x.first.value).length)x.first.value='NONE';}
}


// ADVANCED TEACHER ASSIGNMENT — canonical helpers (Monday=0, Friday=4).
function advKey(v) { return String(v ?? '').trim().toLowerCase(); }
function advIds(value) {
  const a = Array.isArray(value) ? value : value && typeof value === 'object' ? Object.values(value) : [value];
  const seen = new Set();
  return a.filter(v => { const k = advKey(v); if (!k || ['none','excluded'].includes(k) || seen.has(k)) return false; seen.add(k); return true; }).map(v=>String(v).trim());
}
function advClass(id) { return (schoolClasses || []).find(c => [c.id,c.name].some(v => advKey(v) === advKey(id))); }
function advRule(cls, sub) { return cls?.advancedTeacherRules?.[cleanSubjectKey(sub)]; }
function advMediums(t) { return advIds(t?.teachingMediums).map(v=>v.toUpperCase()); }
function advCanTeachMedium(id, medium) { const media=advMediums((teachers||[]).find(t=>advKey(t.id)===advKey(id))); return !medium || !media.length || media.includes(String(medium).toUpperCase()); }
function advParallelGroups(cls, sub, day) {
  const r=advRule(cls,sub); if(!r?.enabled || r.mode!=='PARALLEL_MEDIUM') return [];
  const groups=Object.values(r.groups||{}).map(g=>({groupId:String(g.groupId||''),medium:String(g.medium||'').toUpperCase(),roomId:String(g.roomId||'').trim(),teacherIds:advCanonical(g.dayTeachers ? g.dayTeachers[normalizeDayNumber(day)] : g.teacherIds)}));
  const ids=groups.flatMap(g=>g.teacherIds).map(advKey);
  if(groups.length<2 || groups.length>3 || new Set(groups.map(g=>g.medium)).size!==groups.length || new Set(groups.filter(g=>g.roomId).map(g=>advKey(g.roomId))).size!==groups.filter(g=>g.roomId).length || new Set(ids).size!==ids.length || groups.some(g=>!g.groupId||!['SINHALA','ENGLISH','TAMIL'].includes(g.medium)||g.teacherIds.length>3||!advRegistered(g.teacherIds)||g.teacherIds.some(id=>!advCanTeachMedium(id,g.medium)))) return [];
  return groups;
}
function advRuleIds(r) { return r?.mode==='PARALLEL_MEDIUM' ? Object.values(r.groups||{}).flatMap(g=>g.dayTeachers?Object.values(g.dayTeachers).flatMap(advIds):advIds(g.teacherIds)) : advIds(r?.coreTeacherIds || r?.teacherIds || Object.values(r?.dayTeachers||{}).flatMap(advIds)); }
function advSlotGroups(slot) { return Object.values(slot?.parallelGroups||{}); }
function advRoomFree(schedule, groups, day, periods, ignore=[]) {
  return groups.every(g=>!advKey(g.roomId)||periods.every(p=>!schedule.some(s=>!ignore.includes(s)&&normalizeDayNumber(s.day)===normalizeDayNumber(day)&&Number(s.period)===Number(p)&&[s.roomId,s.labId,...advSlotGroups(s).map(x=>x.roomId)].some(room=>advKey(room)===advKey(g.roomId)))));
}
function advSlotFields(cls,subject,day,ids) { const groups=advParallelGroups(cls,subject,day); return {teacherIds:ids,...(groups.length?{parallelGroups:groups}:{})}; }
function configureTeacherMediums() {
  const list=(teachers||[]).map(t=>`${t.id}: ${t.name}`).join('\n');
  const id=prompt('Teacher ID\n'+list); if(id===null)return;
  const t=(teachers||[]).find(x=>advKey(x.id)===advKey(id)); if(!t){alert('Invalid teacher ID');return;}
  const value=prompt('Teaching mediums: SINHALA, ENGLISH, TAMIL (comma separated)',advMediums(t).join(',')); if(value===null)return;
  const mediums=advIds(value.split(',')).map(x=>x.toUpperCase()); if(mediums.some(x=>!['SINHALA','ENGLISH','TAMIL'].includes(x))){alert('Invalid medium');return;}
  const used=(schoolClasses||[]).flatMap(c=>Object.values(c.advancedTeacherRules||{})).filter(r=>r?.enabled&&r.mode==='PARALLEL_MEDIUM').flatMap(r=>Object.values(r.groups||{}));
  if(used.some(g=>advRuleIds({mode:'PARALLEL_MEDIUM',groups:[g]}).some(x=>advKey(x)===advKey(t.id))&&mediums.length>0&&!mediums.includes(g.medium))){alert('Remove the affected parallel assignment before changing qualifications.');return;}
  t.teachingMediums=mediums; const other=(window.schoolTeachers||[]).find(x=>advKey(x.id)===advKey(t.id)); if(other)other.teachingMediums=mediums; saveAllToStorage();
}
window.configureTeacherMediums=configureTeacherMediums;
function resolveTeachersForDay(cls, sub, day) {
  if (!cls || !sub) return [];
  const primary = getAssignedTeacherIdForClass(cls, sub);
  if (advKey(primary) === 'excluded') return [];
  const r = advRule(cls, sub);
  if (!r?.enabled) return advIds(primary);
  if (r.mode === 'PARALLEL_MEDIUM') return advParallelGroups(cls,sub,day).flatMap(g=>g.teacherIds);
  if (r.coreManaged && r.coreTeacherIds && r.coreDays) { const d=normalizeDayNumber(day); return advCanonical(r.coreTeacherIds).filter((id,i)=>r.coreDays['t'+i]?.[d]==='1'); }
  if (r.mode === 'CO_TEACHING') return advCanonical(r.teacherIds);
  if (r.mode === 'DAY_BASED') return advCanonical(r.dayTeachers?.[normalizeDayNumber(day)]);
  return [];
}
function advRegistered(ids) { return ids.length > 0 && ids.every(id => (teachers || []).some(t => advKey(t.id) === advKey(id) && t.isActive !== false)); }
function advSlotIds(slot) {
  if (!slot) return [];
  const basket = slot.basketItems && typeof slot.basketItems === 'object' ? Object.values(slot.basketItems) : [];
  if (basket.length) return advIds(basket.flatMap(b => advIds(b.teacherIds ?? b.teacherId)));
  return advIds(slot.teacherIds ?? slot.teacherId);
}
function advHasTeacher(slot,id) { return advSlotIds(slot).some(t => advKey(t) === advKey(id)); }
function timetableTeacherLabel(id) {
  const t=(teachers||[]).find(t=>advKey(t.id)===advKey(id));
  return `[${String(t?.schoolNo ?? '').trim() || id}] ${t?.name || id}`;
}
function advTeacherNames(slot) {
  const items=Object.values(slot?.basketItems||{});
  if(items.length) return items.map(item=>advTeacherNames(item)).filter(Boolean).join('\n');
  const groups=advSlotGroups(slot);
  if(groups.length) return groups.flatMap(g=>advIds(g.teacherIds).map(id=>`${timetableTeacherLabel(id)} (${g.medium})${g.roomId ? ` [${g.roomId}]` : ''}`)).join('\n');
  return advSlotIds(slot).map(timetableTeacherLabel).join('\n');
}
function timetableTeacherHtml(value) { return String(value||'').split('\n').map(line=>`<span style="display:block;white-space:normal;overflow-wrap:anywhere">${advEscape(line)}</span>`).join(''); }
function advEscape(v) { return String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
function advCanonical(ids) { return advIds(ids).map(id=>(teachers||[]).find(t=>advKey(t.id)===advKey(id))?.id ?? id); }
function advTaskIds(task,day) {
  const cls=advClass(task.classId);
  return advRule(cls,task.subject)?.enabled ? resolveTeachersForDay(cls,task.subject,day) : advIds(task.teacherId);
}
function advCanPlace(schedule, ids, day, periods, ignore = []) {
  return advRegistered(ids) && ids.every(id => periods.every(p => !schedule.some(s => !ignore.includes(s) && normalizeDayNumber(s.day)===normalizeDayNumber(day) && Number(s.period)===Number(p) && advHasTeacher(s,id))));
}

const unifiedPlanCache = new WeakMap();
function unifiedBasketPlan(task, day) {
  let cache=unifiedPlanCache.get(task);if(!cache){cache=new Map();unifiedPlanCache.set(task,cache);}if(cache.has(day))return cache.get(day);
  const result=unifiedBasketPlanUncached(task,day);cache.set(day,result);return result;
}
function unifiedBasketPlanUncached(task, day) {
  const classes = advIds(task.linkedClassIds || [task.classId]);
  const result = new Map(), teacherSubjects = new Map();
  for (const cid of classes) {
    const cls = advClass(cid), items = [];
    if (!cls) return null;
    for (const subject of advIds(task.basketSubjects)) {
      const rule = advRule(cls, subject);
      if (advKey(getAssignedTeacherIdForClass(cls,subject)) === 'excluded') continue;
      const groups = advParallelGroups(cls,subject,day);
      if(rule?.mode==='PARALLEL_MEDIUM' && !groups.length)return null;
      const ids = resolveTeachersForDay(cls,subject,day);
      // Unassigned subjects remain schedulable; configured advanced rules stay strict.
      if (rule?.enabled ? !advRegistered(ids) : (ids.length > 0 && (!advRegistered(ids) || coreCount(coreSubject(cls,subject)) > 1))) return null;
      for (const id of ids) {
        const k = advKey(id), sub = cleanSubjectKey(subject)+":"+(groups.find(g=>advIds(g.teacherIds).some(t=>advKey(t)===k))?.medium||"");
        if (teacherSubjects.has(k) && teacherSubjects.get(k) !== sub) return null;
        teacherSubjects.set(k,sub);
      }
      items.push({subject,teacherId:ids[0] || null,teacherIds:ids,...(groups.length?{parallelGroups:groups}:{})});
    }
    if (!items.length) return null;
    result.set(advKey(cid),items);
  }
  if(String(task.combinedSubjectId||'').startsWith('core-group:') && new Set([...result.values()].map(unifiedSignature)).size!==1)return null;
  return result;
}
function unifiedSignature(items) {
  return JSON.stringify(Object.values(items||{}).map(b=>[cleanSubjectKey(b.subject),advSlotIds(b).map(advKey).sort(),advSlotGroups(b).map(g=>[g.medium,advIds(g.teacherIds).map(advKey).sort(),g.roomId||""]).sort((a,b)=>a[0].localeCompare(b[0]))]).sort((a,b)=>a[0].localeCompare(b[0])));
}
function unifiedSameEvent(task,slot) {
  return Boolean(task.combinedSubjectId && slot.combinedSubjectId === task.combinedSubjectId && (task.linkedClassIds||[task.classId]).some(c=>advKey(c)===advKey(slot.classId)));
}
function unifiedBasketValid(schedule,task,day,periods) {
  const plan=unifiedBasketPlan(task,day); if(!plan)return false;
  const ids=new Set([...plan.values()].flatMap(items=>items.flatMap(advSlotIds)).map(advKey));
  const rooms=[...plan.values()].flatMap(items=>items.flatMap(advSlotGroups));
  if(!advRoomFree(schedule,rooms,day,periods,schedule.filter(s=>unifiedSameEvent(task,s))))return false;
  for(const slot of schedule) {
    if(normalizeDayNumber(slot.day)!==normalizeDayNumber(day)||!periods.includes(Number(slot.period)))continue;
    const items=plan.get(advKey(slot.classId));
    if(items){if(!unifiedSameEvent(task,slot)||unifiedSignature(items)!==unifiedSignature(slot.basketItems))return false;}
    else if(advSlotIds(slot).some(id=>ids.has(advKey(id))))return false;
  }
  return true;
}

function advAnyRule() { return (schoolClasses || []).some(c=>Object.values(c.advancedTeacherRules || {}).some(r=>r?.enabled)); }
// Optional class-specific configuration, independent of the normal subject-save workflow.
function editAdvancedTeacherRule(classId, subject) {
  const cls=advClass(classId); if (!cls) return;
  const key=cleanSubjectKey(subject);
  if (advKey(getAssignedTeacherIdForClass(cls,subject))==='excluded') { alert('මෙම විෂය පන්තියට අදාළ නොවේ.'); return; }
  if (cls.combinedSubjectGroups?.[key] && cls.combinedSubjectGroups[key] !== 'none') { alert('Advanced rules දැනට standalone විෂයන් සඳහා පමණි.'); return; }
  const existing=advRule(cls,subject);
  if(existing?.mode==='PARALLEL_MEDIUM'){mmOpen(cls.id,coreSubject(cls,subject)?.id);return;}
  const mode=prompt('0 = Normal, 1 = Co-teaching, 2 = Day-based, 3 = Parallel medium, 4 = Configure teacher mediums', existing?.mode==='PARALLEL_MEDIUM'?'3':existing?.mode==='DAY_BASED'?'2':existing?.enabled?'1':'0');
  if (mode===null) return;
  if(mode.trim()==='4'){configureTeacherMediums();return;}
  if (!['0','1','2','3'].includes(mode.trim())) { alert('0, 1, 2, 3 හෝ 4 තෝරන්න.'); return; }
  const list=(teachers || []).filter(t=>t.isActive!==false).map(t=>`${t.id}: ${t.name}`).join('\n');
  const read=(label,initial)=>{const v=prompt(label+'\n'+list+'\nIDs comma වලින් වෙන් කරන්න. හිස් දිනයකට - යොදන්න.',initial); return v===null?null:advIds(v.trim()==='-'?[]:v.split(','));};
  let rule=null;
  if(mode.trim()==='1') { const ids=read('එකවර යෙදවිය යුතු ගුරුවරුන් 2 හෝ 3',advIds(existing?.teacherIds).join(',')); if(ids===null)return; if(ids.length<2||ids.length>3||!advRegistered(ids)){alert('වලංගු ගුරුවරුන් 2 හෝ 3 අවශ්‍යයි.');return;} rule={enabled:true,mode:'CO_TEACHING',teacherIds:ids}; }
  if(mode.trim()==='2') { const dayTeachers={}; for(let d=0;d<5;d++){const ids=read(['Monday','Tuesday','Wednesday','Thursday','Friday'][d],advIds(existing?.dayTeachers?.[d]).join(','));if(ids===null)return;if(ids.length>3||(ids.length&&!advRegistered(ids))){alert('වැරදි ගුරු ID හෝ ගුරුවරුන් 3කට වැඩියි.');return;} dayTeachers[d]=ids;} if(!Object.values(dayTeachers).some(a=>a.length)){alert('අවම වශයෙන් එක් දිනයක් අවශ්‍යයි.');return;} rule={enabled:true,mode:'DAY_BASED',dayTeachers}; }
  if(mode.trim()==='3') { mmOpen(cls.id,coreSubject(cls,subject)?.id); return; }
  const oldSlots=(masterSchedule || []).filter(s=>advClass(s.classId)===cls && (cleanSubjectKey(s.subject)===key || Object.values(s.basketItems||{}).some(b=>cleanSubjectKey(b.subject)===key)));
  if(oldSlots.length){alert('පළමුව මෙම විෂයේ දැනට පවතින කාලච්ඡේද ඉවත් කරන්න. Locked slots ආරක්ෂා කිරීම සඳහා ස්වයංක්‍රීයව වෙනස් නොකරයි.');return;}
  cls.advancedTeacherRules ||= {};
  if(rule){cls.advancedTeacherRules[key]=rule; const ids=advCanonical(advRuleIds(rule)); cls.subjectTeachers ||= {}; cls.subjectTeachers[key]=ids[0]; const cs=(curriculumSubjects||[]).find(c=>cleanGradeNum(c.grade)===cleanGradeNum(cls.grade)&&cleanSubjectKey(c.subject)===key); if(cs)cs.teacherIds=advIds([...advIds(cs.teacherIds),...ids]);} else delete cls.advancedTeacherRules[key];
  saveAllToStorage(); renderCurriculumTable(); openSubjectTeachersModal(cleanGradeNum(cls.grade),encodeURIComponent(subject));
}
window.editAdvancedTeacherRule=editAdvancedTeacherRule;

  var DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];
    var DAY_LABELS = { Monday: "සඳුදා", Tuesday: "අඟහරුවාදා", Wednesday: "බදාදා", Thursday: "බ්‍රහස්පතින්දා", Friday: "සිකුරාදා" };

    var activeDay = "Monday";
    var activeClass = "10-A";
    var modalMode = "single";
    var currentModalEditingSlot = null;
    var currentManualReliefIndex = null;
    var currentGradeModalSlot = null;
    var gradeModalMode = "single";
    var currentWhatsAppQueue = [];
    var currentQueueStep = 0;

    var DEFAULT_GRADES = [
      { grade: 1, group: "1-5", enabled: false }, { grade: 2, group: "1-5", enabled: false },
      { grade: 3, group: "1-5", enabled: false }, { grade: 4, group: "1-5", enabled: false },
      { grade: 5, group: "1-5", enabled: false }, { grade: 6, group: "6-7", enabled: true },
      { grade: 7, group: "6-7", enabled: true }, { grade: 8, group: "8-11", enabled: true },
      { grade: 9, group: "8-11", enabled: true }, { grade: 10, group: "8-11", enabled: true },
      { grade: 11, group: "8-11", enabled: true }, { grade: 12, group: "12-13", enabled: true },
      { grade: 13, group: "12-13", enabled: true }
    ];

    var DEFAULT_CLASSES = [
      { id: "6-A", grade: 6, name: "6-A", classTeacherId: "T03", allowSecondClass: false },
      { id: "10-A", grade: 10, name: "10-A", classTeacherId: "T01", allowSecondClass: false },
      { id: "10-B", grade: 10, name: "10-B", classTeacherId: "T05", allowSecondClass: false }
    ];

var DEFAULT_CURRICULUM = [
  // Grade 6
  { id: "CS01", grade: 6, subject: "Science", maxWeekly: 6, periodType: "DOUBLE", teacherIds: [] },
  { id: "CS02", grade: 6, subject: "Mathematics", maxWeekly: 6, periodType: "SINGLE", teacherIds: [] },
  { id: "CS03", grade: 6, subject: "Sinhala", maxWeekly: 6, periodType: "SINGLE", teacherIds: [] },
  { id: "CS04", grade: 6, subject: "English", maxWeekly: 5, periodType: "SINGLE", teacherIds: [] },
  { id: "CS05", grade: 6, subject: "History", maxWeekly: 3, periodType: "SINGLE", teacherIds: [] },
  { id: "CS06", grade: 6, subject: "Music", maxWeekly: 3, periodType: "SINGLE", teacherIds: [] },

  // Grade 10
  { id: "CS10", grade: 10, subject: "Mathematics", maxWeekly: 6, periodType: "SINGLE", teacherIds: [] },
  { id: "CS11", grade: 10, subject: "Science", maxWeekly: 6, periodType: "DOUBLE", teacherIds: [] },
  { id: "CS12", grade: 10, subject: "Sinhala", maxWeekly: 6, periodType: "SINGLE", teacherIds: [] },
  { id: "CS13", grade: 10, subject: "English", maxWeekly: 5, periodType: "SINGLE", teacherIds: [] },
  { id: "CS14", grade: 10, subject: "ICT", maxWeekly: 5, periodType: "DOUBLE", teacherIds: [] },
  { id: "CS15", grade: 10, subject: "History", maxWeekly: 3, periodType: "SINGLE", teacherIds: [] },
  { id: "CS16", grade: 10, subject: "Music", maxWeekly: 3, periodType: "SINGLE", teacherIds: [] },
  { id: "CS17", grade: 10, subject: "Dancing", maxWeekly: 3, periodType: "SINGLE", teacherIds: [] }
];
/*   
  var DEFAULT_TEACHERS = [
      { id: "T01", name: "කමල් පෙරේරා", phone: "0712345671", subject: "ICT", sections: ["8-11"], leaveStatus: "present", isExempt: false, allowOver35: false },
      { id: "T02", name: "සුනිල් ශාන්ත", phone: "0712345672", subject: "Music", sections: ["6-7", "8-11"], leaveStatus: "absent", isExempt: false, allowOver35: false },
      { id: "T03", name: "මාලිනී ෆොන්සේකා", phone: "0712345673", subject: "Science", sections: ["6-7", "8-11"], leaveStatus: "present", isExempt: false, allowOver35: false },
      { id: "T04", name: "චන්ද්‍රිකා සිරිවර්ධන", phone: "0712345674", subject: "Dancing", sections: ["6-7", "8-11"], leaveStatus: "present", isExempt: false, allowOver35: false },
      { id: "T05", name: "නිමල් සිල්වා", phone: "0712345675", subject: "Science", sections: ["8-11", "12-13"], leaveStatus: "present", isExempt: false, allowOver35: false },
      { id: "T06", name: "රංජිත් ප්‍රනාන්දු", phone: "0712345676", subject: "Mathematics", sections: ["6-7", "8-11"], leaveStatus: "present", isExempt: false, allowOver35: false },
      { id: "T07", name: "අනූෂා දමයන්ති", phone: "0712345677", subject: "Sinhala", sections: ["6-7", "8-11"], leaveStatus: "present", isExempt: false, allowOver35: false },
      { id: "T08", name: "ප්‍රියන්ත කුමාර", phone: "0712345678", subject: "English", sections: ["6-7", "8-11"], leaveStatus: "present", isExempt: false, allowOver35: false },
      { id: "T09", name: "ජගත් විජේසිංහ", phone: "0712345679", subject: "History", sections: ["6-7", "8-11"], leaveStatus: "present", isExempt: false, allowOver35: false }
    ];
*/
  var DEFAULT_TEACHERS = [];

// =========================================================================
// 🟢 RELIEF SYSTEM හිස් ආරම්භක ආකෘතිය (DEFAULT INITIAL STATE)
// =========================================================================

// 1. දීර්ඝකාලීන නිවාඩු ලේඛනය (හිස් Array එකක් ලෙස)
window.longTermAbsences = window.longTermAbsences || [];

// 2. අද දිනට අදාළ පැමිණීම් සහ Duty ආකෘතිය (හිස් ලැයිස්තු සහිතව)
window.dailyReliefContext = window.dailyReliefContext || {
  date: new Date().toISOString().split('T')[0], // අද සැබෑ දිනය (YYYY-MM-DD)
  fullDayAbsent: [],
  partialAbsent: [],
  specialDuty: []
};

// 3. සහන ප්‍රතිඵල තැන්පත් වන Arrays
window.dailyReliefAssignments = window.dailyReliefAssignments || [];
window.unassignedReliefSessions = window.unassignedReliefSessions || [];


    
// Dropdown එකෙන් පිටත ක්ලික් කළ විට Dropdown එක වැසීම
document.addEventListener("click", (e) => {
  const dropdown = document.getElementById("classAutoFillDropdown");
  if (dropdown && !dropdown.contains(e.target)) {
    dropdown.classList.add("hidden");
  }
});
    
// Dropdown එකෙන් පිටත ක්ලික් කළ විට Dropdown එක වැසීම
document.addEventListener("click", (e) => {
  const dropdown = document.getElementById("classAutoFillDropdown");
  if (dropdown && !dropdown.contains(e.target)) {
    dropdown.classList.add("hidden");
  }
});

    
window.closeSubjectTeachersModal = function() {
      const modal = document.getElementById("subjectTeachersModal");
      if (modal) modal.classList.add("hidden");
    };
    

    
    function buildDefaultGradeMaster() {
      var gm = [];
      var subs = ["Mathematics", "Science", "Sinhala", "English", "ICT", "History", "Science", "Mathematics"];
      DAYS.forEach(day => {
        for (var p = 1; p <= 8; p++) {
          if (day === "Monday" && p === 1) {
            gm.push({ grade: 10, day, period: p, isBasket: true, basketSubjects: ["Music", "Dancing"] });
          } else {
            gm.push({ grade: 10, day, period: p, isBasket: false, subject: subs[(p - 1) % subs.length] });
          }
        }
      });
      return gm;
    }

    function buildDefaultSchedule() {
      var schedule = [];
      var subs = ["Mathematics", "Science", "Sinhala", "English", "ICT", "History", "Science", "Mathematics"];
      var tchs = ["T06", "T05", "T07", "T08", "T01", "T09", "T05", "T06"];
      DAYS.forEach(day => {
        for (var p = 1; p <= 8; p++) {
          if (day === "Monday" && p === 1) {
            schedule.push({ classId: "10-A", day, period: p, isBasket: true, basketItems: [{ subject: "Music", teacherId: "T02" }, { subject: "Dancing", teacherId: "T04" }], isCombined: true, combinedWithClasses: ["10-B"] });
            schedule.push({ classId: "10-B", day, period: p, isBasket: true, basketItems: [{ subject: "Music", teacherId: "T02" }, { subject: "Dancing", teacherId: "T04" }], isCombined: true, combinedWithClasses: ["10-A"] });
            schedule.push({ classId: "6-A", day, period: p, isBasket: false, subject: "Science", teacherId: "T03", isCombined: false, combinedWithClasses: [] });
          } else {
            var s = subs[(p - 1) % subs.length];
            var t = tchs[(p - 1) % tchs.length];
            schedule.push({ classId: "10-A", day, period: p, isBasket: false, subject: s, teacherId: t, isCombined: false, combinedWithClasses: [] });
            schedule.push({ classId: "10-B", day, period: p, isBasket: false, subject: s, teacherId: (s === "Science" ? "T03" : t), isCombined: false, combinedWithClasses: [] });
            schedule.push({ classId: "6-A", day, period: p, isBasket: false, subject: (p % 2 === 0 ? "Mathematics" : "Sinhala"), teacherId: (p % 2 === 0 ? "T06" : "T07"), isCombined: false, combinedWithClasses: [] });
          }
        }
      });
      return schedule;
    }

    // Direct variable initialization
    var gradeSettings = JSON.parse(JSON.stringify(DEFAULT_GRADES));
    var schoolClasses = JSON.parse(JSON.stringify(DEFAULT_CLASSES));
    var curriculumSubjects = JSON.parse(JSON.stringify(DEFAULT_CURRICULUM));
    var teachers = JSON.parse(JSON.stringify(DEFAULT_TEACHERS));
    var gradeMasterSchedule = buildDefaultGradeMaster();
    var masterSchedule = buildDefaultSchedule();
    var generatedReliefResults = [];

    // =========================================================================
    // 2. FIREBASE INTEGRATION (ginthota-bdb63)
    // =========================================================================
    const firebaseConfig = {
      apiKey: "AIzaSyCJj4SvS46Witm-n4JXOuzEc9a4Lw-iiKU",
      authDomain: "ginthota-bdb63.firebaseapp.com",
      databaseURL: "https://ginthota-bdb63-default-rtdb.firebaseio.com",
      projectId: "ginthota-bdb63",
      storageBucket: "ginthota-bdb63.firebasestorage.app",
      messagingSenderId: "137990730045",
      appId: "1:137990730045:web:fbe7d3c2c3b7145aeb1554",
      measurementId: "G-CV79BHXPZ5"
    };

    if (!firebase.apps.length) {
      firebase.initializeApp(firebaseConfig);
      console.log("🔥 Firebase App සාර්ථකව සම්බන්ධ විය!");
    }
    
    let firebaseDb = null;
    let isFirebaseActive = false;


    
    function markLocalStorageMode() {
      const badge = document.getElementById("cloudStatusBadge");
      if (badge) {
        badge.className = "bg-amber-400 text-slate-900 text-[10px] font-black px-2.5 py-0.5 rounded-full flex items-center gap-1 shadow-sm";
        badge.innerHTML = '<span class="w-2 h-2 rounded-full bg-slate-900"></span> Local Mode (Browser)';
      }
    }

    function refreshAllUI() {
      populateClassSelects();
      populateGradeMasterSelect();
      renderGradeToggles();
      renderClassesList();
      renderCurriculumTable();
      renderTeachersMasterList();
      renderReliefAttendance();
      renderGradeMasterGrid();
      renderClassTimetableGrid();
      renderIndividualTeacherSchedule();
      if (typeof populateTeacherSubjectDropdown === "function") populateTeacherSubjectDropdown();

    }

// =========================================================================
// 🎨 DYNAMIC & CURATED SUBJECT COLOR PALETTE ENGINE
// =========================================================================

// පාසල් විෂය මාලාවේ ප්‍රධාන විෂයන් සඳහා ප්‍රවේශමෙන් තේරූ වර්ණ (Accessible Pastel Palette)
const CURATED_SUBJECT_COLORS = {
  // ප්‍රධාන විෂයන්
  "ගණිතය":            { bg: "#e0f2fe", border: "#7dd3fc", text: "#0369a1" }, // Sky Blue
  "විද්‍යාව":           { bg: "#dcfce7", border: "#86efac", text: "#15803d" }, // Emerald Green
  "සිංහල":             { bg: "#ffedd5", border: "#fdba74", text: "#c2410c" }, // Soft Orange
  "ඉංග්‍රීසි":          { bg: "#ede9fe", border: "#c4b5fd", text: "#6d28d9" }, // Violet / Purple
  "බුද්ධ ධර්මය":        { bg: "#fef9c3", border: "#fde047", text: "#a16207" }, // Soft Gold / Yellow
  "ඉතිහාසය":           { bg: "#ffe4e6", border: "#fda4af", text: "#be123c" }, // Rose Tint
  "භූගෝල විද්‍යාව":     { bg: "#ccfbf1", border: "#5eead4", text: "#0f766e" }, // Teal
  "පුරවැසි අධ්‍යාපනය":  { bg: "#ecfccb", border: "#bef264", text: "#4d7c0f" }, // Lime
  "සෞඛ්‍යය":           { bg: "#fce7f3", border: "#f472b6", text: "#be185d" }, // Pink / Fuchsia
  "තොරතුරු තාක්ෂණය":   { bg: "#e0e7ff", border: "#a5b4fc", text: "#4338ca" }, // Indigo
  "දෙමළ":              { bg: "#fed7aa", border: "#fb923c", text: "#9a3412" }, // Warm Amber

  // සෞන්දර්ය සහ කාණ්ඩ විෂයන්
  "චිත්‍ර":             { bg: "#fae8ff", border: "#f0abfc", text: "#a21caf" }, // Fuchsia Light
  "සංගීතය":            { bg: "#cffafe", border: "#67e8f9", text: "#0e7490" }, // Cyan
  "නැටුම්":             { bg: "#fef08a", border: "#facc15", text: "#854d0e" }, // Bright Yellow
  "නාට්‍ය":             { bg: "#d1fae5", border: "#6ee7b7", text: "#065f46" }, // Mint Green
  "සාහිත්‍යය":          { bg: "#f5d0fe", border: "#e879f9", text: "#86198f" }, // Light Purple
  "වාණිජ":             { bg: "#f1f5f9", border: "#cbd5e1", text: "#334155" }  // Slate Gray
};

// පෙර සැකසූ ලැයිස්තුවේ නැති ඕනෑම අමතර විෂයක් සඳහා ස්වයංක්‍රීයව ලැබෙන අතිරේක වර්ණ මාලාව
const DYNAMIC_FALLBACK_PALETTE = [
  { bg: "#fef3c7", border: "#fcd34d", text: "#92400e" },
  { bg: "#e0e7ff", border: "#818cf8", text: "#3730a3" },
  { bg: "#f3e8ff", border: "#d8b4fe", text: "#6b21a8" },
  { bg: "#ffe4e6", border: "#f43f5e", text: "#9f1239" },
  { bg: "#ecfeff", border: "#a5f3fc", text: "#155e75" },
  { bg: "#f7fee7", border: "#d9f99d", text: "#3f6212" },
  { bg: "#fff1f2", border: "#fecdd3", text: "#9f1239" },
  { bg: "#f8fafc", border: "#94a3b8", text: "#1e293b" }
];

// විෂය නාමය පිරිසිදු කර ගැළපෙන වර්ණය ලබාගැනීම
function getSubjectColor(subjectName) {
  if (!subjectName || String(subjectName).trim() === "") {
    return { bg: "#ffffff", border: "#e2e8f0", text: "#334155" };
  }

  const clean = String(subjectName).trim().toLowerCase();

  for (const [key, val] of Object.entries(CURATED_SUBJECT_COLORS)) {
    const k = key.toLowerCase();
    if (clean === k || clean.includes(k) || k.includes(clean)) {
      return val;
    }
  }

  // ලැයිස්තුවේ නැතිනම් නමේ Hash අගය අනුව වෙනස්ම වර්ණයක් ලබා දීම
  let hash = 0;
  for (let i = 0; i < clean.length; i++) {
    hash = clean.charCodeAt(i) + ((hash << 5) - hash);
  }
  const index = Math.abs(hash) % DYNAMIC_FALLBACK_PALETTE.length;
  return DYNAMIC_FALLBACK_PALETTE[index];
}

// 🔴 Slot එක සඳහා අවසාන පසුබිම් විලාසය (Single Color හෝ 2-Color Gradient) ගණනය කරන ශ්‍රිතය
function getSlotBackgroundStyle(slot, hasClash, isHighlighted, isLocked) {
  // 1. ගැටුමක් ඇත්නම් (Clash) - රතු පැහැය
  if (hasClash) {
    return {
      style: "background-color: #fff1f2; border-color: #f43f5e; color: #881337;",
      extraClasses: "ring-2 ring-rose-500 shadow-sm animate-pulse"
    };
  }

  // 2. පරිශීලකයා Highlight කර ඇත්නම් - අහස් නිල් පැහැය
  if (isHighlighted) {
    return {
      style: "background-color: #e0f2fe; border-color: #0ea5e9; color: #0369a1;",
      extraClasses: "ring-2 ring-sky-500 shadow-md font-black"
    };
  }

  const isComb = Boolean(slot.isCombined || slot.isBasket || slot.combinedSubjectId);

  // 🔴 3. COMBINED SUBJECT: විෂයන් 2ක් හෝ වැඩි ගණනක වර්ණ සංකලනය (Gradient)
  if (isComb) {
    let subList = [];
    if (Array.isArray(slot.basketItems) && slot.basketItems.length > 0) {
      subList = slot.basketItems.map(b => b.subject).filter(Boolean);
    } else if (Array.isArray(slot.subList) && slot.subList.length > 0) {
      subList = slot.subList;
    }

    // Combined Configuration DB එකෙන් විෂය ලැයිස්තුව සෙවීම
    if (subList.length === 0 && window.combinedCurriculumSubjects) {
      const cfg = window.combinedCurriculumSubjects.find(c => 
        c.id === slot.combinedSubjectId || c.name === slot.subject
      );
      if (cfg && Array.isArray(cfg.subjects)) {
        subList = cfg.subjects;
      }
    }

    // විෂයන් 2ක් හෝ වැඩි නම් වර්ණ 2ක Gradient එකක් සෑදීම
    if (subList.length >= 2) {
      const color1 = getSubjectColor(subList[0]);
      const color2 = getSubjectColor(subList[1]);
      
      return {
        style: `background: linear-gradient(135deg, ${color1.bg} 0%, ${color1.bg} 48%, #ffffff 50%, ${color2.bg} 52%, ${color2.bg} 100%); border-color: ${color1.border}; color: #0f172a;`,
        extraClasses: "shadow-2xs font-extrabold"
      };
    }
  }

  // 4. සාමාන්‍ය තනි විෂය සඳහා අනන්‍ය වර්ණය
  const singleColor = getSubjectColor(slot.subject);
  return {
    style: `background-color: ${singleColor.bg}; border-color: ${singleColor.border}; color: ${singleColor.text};`,
    extraClasses: "shadow-2xs"
  };
}

window.getSubjectColor = getSubjectColor;
window.getSlotBackgroundStyle = getSlotBackgroundStyle;


    
    // =========================================================================
    // 3. STORAGE AND BACKUP HELPERS
    // =========================================================================
    function ensureDataIntegrity() {
      if (!gradeSettings || !Array.isArray(gradeSettings) || gradeSettings.length === 0) gradeSettings = JSON.parse(JSON.stringify(DEFAULT_GRADES));
      if (!schoolClasses || !Array.isArray(schoolClasses) || schoolClasses.length === 0) schoolClasses = JSON.parse(JSON.stringify(DEFAULT_CLASSES));
      if (!curriculumSubjects || !Array.isArray(curriculumSubjects) || curriculumSubjects.length === 0) curriculumSubjects = JSON.parse(JSON.stringify(DEFAULT_CURRICULUM));
      if (!gradeMasterSchedule || !Array.isArray(gradeMasterSchedule) || gradeMasterSchedule.length === 0) gradeMasterSchedule = buildDefaultGradeMaster();
      if (!teachers || !Array.isArray(teachers) || teachers.length === 0) teachers = JSON.parse(JSON.stringify(DEFAULT_TEACHERS));
      if (!masterSchedule || !Array.isArray(masterSchedule) || masterSchedule.length === 0) masterSchedule = buildDefaultSchedule();

      teachers.forEach(t => {
        if (!t.sections || !Array.isArray(t.sections) || t.sections.length === 0) t.sections = ["All"];
        if (!t.leaveStatus) t.leaveStatus = "present";
        if (typeof t.isExempt === "undefined") t.isExempt = false;
      });
    }

    // =========================================================================
    // FAIL-SAFE FIREBASE & LOCALSTORAGE SYNC ENGINE
    // =========================================================================

    // Helper: ඕනෑම ආකාරයකින් එන teacherIds නිවැරදි Array එකක් බවට හැරවීම
    function getNormalizedTeacherIds(teacherIds) {
      if (!teacherIds) return [];
      let list = [];
      if (Array.isArray(teacherIds)) {
        list = teacherIds;
      } else if (typeof teacherIds === "object") {
        list = Object.values(teacherIds);
      } else if (typeof teacherIds === "string") {
        list = [teacherIds];
      }
      return list.map(item => {
        if (!item) return null;
        if (typeof item === "object" && item.id) return String(item.id).trim();
        return String(item).trim();
      }).filter(Boolean);
    }

    
    function initFirebaseCloud() {
  const badge = document.getElementById("cloudStatusBadge");

  // Firebase වෙත Save කිරීමේදී භාවිත කරන
  // encodeFirebaseKey() ක්‍රමයට අනුකූල Decoder.
  const KEY_PREFIX = "__fbkey__";

  function decodeCloudData(value) {
    if (Array.isArray(value)) {
      return value.map(decodeCloudData);
    }

    if (value !== null && typeof value === "object") {
      const result = {};

      for (const [key, child] of Object.entries(value)) {
        let originalKey = key;

        if (key.startsWith(KEY_PREFIX)) {
          const encoded = key.slice(KEY_PREFIX.length);

          if (/^[0-9a-f]+(?:_[0-9a-f]+)*$/i.test(encoded)) {
            try {
              const points = encoded
                .split("_")
                .map(h => parseInt(h, 16));

              if (points.every(
                n => n >= 0 && n <= 0x10FFFF
              )) {
                originalKey = String.fromCodePoint(...points);
              }
            } catch (error) {
              console.warn("Key Decode Error:", key, error);
            }
          }
        }

        if (Object.prototype.hasOwnProperty.call(result, originalKey)) {
          throw new Error(
            "Firebase key collision after decoding: " + originalKey
          );
        }

        result[originalKey] = decodeCloudData(child);
      }

      return result;
    }

    return value;
  }

  function saveLocalBackup(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch (error) {
      console.warn("LocalStorage Backup Error:", key, error);
    }
  }

  try {
    if (
      typeof firebase === "undefined" ||
      typeof firebaseConfig === "undefined" ||
      !firebaseConfig ||
      !firebaseConfig.apiKey
    ) {
      console.warn("Firebase configuration unavailable.");

      isFirebaseActive = false;

      if (typeof markLocalStorageMode === "function") {
        markLocalStorageMode();
      }

      return;
    }

    if (!firebase.apps.length) {
      firebase.initializeApp(firebaseConfig);
    }

    firebaseDb = firebase.database();
    isFirebaseActive = true;

    // Firebase Live Synchronization
    firebaseDb.ref("timetable_system").on(
      "value",

      function(snapshot) {
        try {
          const rawData = snapshot.val();

          // Firebase Keys මුල් ආකාරයට පරිවර්තනය කිරීම
          const data = rawData
            ? decodeCloudData(rawData)
            : null;

          // Cloud හි දත්ත නොමැති නම් පවතින
          // LocalStorage දත්ත Cloud වෙත ස්වයංක්‍රීයව
          // ලිවීමෙන් වළකින්න.
          if (!data) {
            console.warn(
              "Firebase timetable data not found. " +
              "Automatic overwrite skipped."
            );

            if (badge) {
              badge.textContent = "Cloud Empty";
            }

            if (typeof refreshAllUI === "function") {
              refreshAllUI();
            }

            return;
          }

          // 1. Grade Settings
          if (data.grades != null) {
            gradeSettings = data.grades;
          }

          // 2. School Classes
          // subjectTeachers සහ EXCLUDED අගයන්
          // වෙනස් නොකර පවත්වාගැනීම
          if (data.classes != null) {
            schoolClasses = Array.isArray(data.classes)
              ? data.classes
              : Object.values(data.classes);
          }

          // 3. Curriculum Subjects
          if (data.curriculum != null) {
            curriculumSubjects = Array.isArray(data.curriculum)
              ? data.curriculum
              : Object.values(data.curriculum);

            curriculumSubjects.forEach(cs => {
              if (
                cs &&
                typeof getNormalizedTeacherIds === "function"
              ) {
                cs.teacherIds = getNormalizedTeacherIds(
                  cs.teacherIds
                );
              }
            });
          }

          // 4. Grade Master Schedule
          if (data.gradeMaster != null) {
            gradeMasterSchedule = data.gradeMaster;
          }

          // 5. Teachers
          if (data.teachers != null) {
            teachers = Array.isArray(data.teachers)
              ? data.teachers
              : Object.values(data.teachers);
          }

          // 6. Master Timetable
          if (
            data.schedule != null &&
            typeof data.schedule === "object"
          ) {
            masterSchedule = Array.isArray(data.schedule)
              ? data.schedule
              : Object.values(data.schedule);
          } else {
            masterSchedule = [];
          }

          // 7. Class Subject Allocations
          if (data.classSubjectAllocations != null) {
            window.classSubjectAllocations =
              data.classSubjectAllocations;

            saveLocalBackup(
              "sch_permanent_allocations_v1",
              window.classSubjectAllocations
            );
          }

          // 8. Combined Curriculum Subjects
          if (data.combinedCurriculumSubjects != null) {
            window.combinedCurriculumSubjects =
              Array.isArray(data.combinedCurriculumSubjects)
                ? data.combinedCurriculumSubjects
                : Object.values(data.combinedCurriculumSubjects);

            saveLocalBackup(
              "sch_combined_subjects_v1",
              window.combinedCurriculumSubjects
            );
          } else {
            window.combinedCurriculumSubjects = [];
          }

          // 9. Cluster Groups
          if (data.clusterGroups != null) {
            saveLocalBackup(
              "sch_cluster_groups_v1",
              data.clusterGroups
            );
          }

          // 10. Full LocalStorage Backup
          // Encode නොකළ මුල් Keys සහිත දත්ත
          saveLocalBackup(
            "sch_app_data_v2026_final",
            data
          );

          // 11. Firebase Status Badge
          if (badge) {
            badge.className =
              "bg-emerald-500 text-white text-[10px] " +
              "font-black px-2.5 py-0.5 rounded-full " +
              "flex items-center gap-1 shadow-sm";

            badge.innerHTML =
              '<span class="w-2 h-2 rounded-full ' +
              'bg-white"></span> ' +
              'Live Cloud (Firebase)';
          }

          console.log(
            "Firebase data loaded and keys decoded successfully."
          );

          // Refresh the comparison baseline from the applied cloud snapshot.
          v3Baseline = v3BuildPayload();
          for (const key of Object.keys(v3Baseline)) if (!Object.prototype.hasOwnProperty.call(data, key)) delete v3Baseline[key];
          // Update relief data on every actual teacher-data change, including empty lists.
          if (typeof syncTeachersToRelief === "function") syncTeachersToRelief();
          // 12. Refresh Entire UI
          if (typeof refreshAllUI === "function") {
            refreshAllUI();
          }

        } catch (error) {
          console.error(
            "Firebase Data Processing Error:",
            error
          );

          if (badge) {
            badge.textContent = "Cloud Data Error";
          }
        }
      },

      function(error) {
        console.warn("Firebase Read Error:", error);

        isFirebaseActive = false;

        if (typeof markLocalStorageMode === "function") {
          markLocalStorageMode();
        }
      }
    );

  } catch (error) {
    console.warn("Firebase Init Error:", error);

    isFirebaseActive = false;

    if (typeof markLocalStorageMode === "function") {
      markLocalStorageMode();
    }
  }
}
/*
function initFirebaseCloud() {
      const badge = document.getElementById("cloudStatusBadge");
      try {
        if (typeof firebase !== "undefined" && firebaseConfig && firebaseConfig.apiKey) {
          if (!firebase.apps.length) firebase.initializeApp(firebaseConfig);
          firebaseDb = firebase.database();
          isFirebaseActive = true;

          firebaseDb.ref("timetable_system").on("value", (snapshot) => {
             const rawData = snapshot.val();
              const data = rawData ? decodeFirebaseData(rawData) : null;
            
            if (data && data.teachers && data.teachers.length > 0) {
              if (data.grades) gradeSettings = data.grades;
              if (data.classes) schoolClasses = data.classes;

              if (data.curriculum) {
                curriculumSubjects = Array.isArray(data.curriculum) ? data.curriculum : Object.values(data.curriculum);
                curriculumSubjects.forEach(cs => {
                  cs.teacherIds = getNormalizedTeacherIds(cs.teacherIds);
                });
              }

              if (data.gradeMaster) gradeMasterSchedule = data.gradeMaster;
              if (data.teachers) teachers = data.teachers;

              // Schedule දත්ත කියවීම
              if (data.schedule && (Array.isArray(data.schedule) || typeof data.schedule === "object")) {
                masterSchedule = Array.isArray(data.schedule) ? data.schedule : Object.values(data.schedule);
              } else {
                masterSchedule = [];
              }

              if (data.classSubjectAllocations) {
                window.classSubjectAllocations = data.classSubjectAllocations;
              }

              // 🔴 1. Combined Subjects Cloud එකෙන් කියවා ගැනීම (අනිවාර්යයි):
              if (data.combinedCurriculumSubjects) {
                window.combinedCurriculumSubjects = Array.isArray(data.combinedCurriculumSubjects) 
                  ? data.combinedCurriculumSubjects 
                  : Object.values(data.combinedCurriculumSubjects);
                try {
                  localStorage.setItem("sch_combined_subjects_v1", JSON.stringify(window.combinedCurriculumSubjects));
                } catch(e) {}
              } else {
                window.combinedCurriculumSubjects = [];
              }

              // 🔴 2. Cluster Groups (පන්ති කාණ්ඩ) Cloud එකෙන් කියවා ගැනීම:
              if (data.clusterGroups) {
                try {
                  localStorage.setItem("sch_cluster_groups_v1", JSON.stringify(data.clusterGroups));
                } catch(e) {}
              }

              localStorage.setItem("sch_app_data_v2026_final", JSON.stringify(data));
              if (badge) {
                badge.className = "bg-emerald-500 text-white text-[10px] font-black px-2.5 py-0.5 rounded-full flex items-center gap-1 shadow-sm";
                badge.innerHTML = '<span class="w-2 h-2 rounded-full bg-white"></span> Live Cloud (Firebase)';
              }

              refreshAllUI();

              // 🔴 3. දෙවන පරිගණකයේ Drag Tray එක ක්ෂණිකව යාවත්කාලීන කිරීම:
              const activeClassId = window.currentSelectedClassId || (schoolClasses && schoolClasses[0] ? schoolClasses[0].id : null);
              if (activeClassId && typeof renderSubjectQuotaTray === "function") {
                renderSubjectQuotaTray(activeClassId);
              }

            } else {
              saveAllToStorage();
              refreshAllUI();
            }
          }, (err) => {
            console.warn("Firebase Read Error:", err);
            if (typeof markLocalStorageMode === "function") markLocalStorageMode();
          });
        }
      } catch (err) {
        console.warn("Firebase Init Error:", err);
        if (typeof markLocalStorageMode === "function") markLocalStorageMode();
      }
    }

*/
    // =========================================================================
// 🔗 TEACHERS DATA BRIDGE & RELIEF INITIALIZER (FIX FOR window.teachers)
// =========================================================================

function syncTeachersToRelief() {
  // 1. window.teachers වෙතින් ගුරු දත්ත 55 ලබා ගැනීම
  const rawList = window.teachers || (typeof teachers !== "undefined" ? teachers : []);

  if (!Array.isArray(rawList) || rawList.length === 0) {
    // Firebase වෙතින් දත්ත ලැබීමට සුළු වේලාවක් ගතවේ නම් නැවත පරීක්ෂා කරයි
    window.schoolTeachers = [];
    populateTeacherSelects();
    updateLiveAttendanceBadges();
    renderDailyReliefResults();
    return;
  }

  // 2. Relief Engine එකට ගැළපෙන පරිදි window.schoolTeachers වෙත Map කිරීම
  window.schoolTeachers = rawList.map(t => ({
    id: t.id || t.teacherId || "T-ID",
    name: t.name || t.teacherName || "ගුරු භවතා",
    sections: t.sections || (t.section ? [t.section] : ["All"]),
    subject: teacherSubjectList(t)[0] || "",
    subjects: teacherSubjectList(t),
    teachingMediums: advMediums(t),
    isActive: t.isActive !== false,
    isExempt: Boolean(t.isExempt),
    fixedReliefPeriods: fixedReliefPeriods(t),
    fixedReliefReason: t.fixedReliefReason || "",
    leaveStatus: t.leaveStatus || "present",
    phone: t.phone || ""
  }));

  // 3. Dropdowns (නොපැමිණීම් සහ දීර්ඝකාලීන නිවාඩු) පිරවීම
  populateTeacherSelects();

  // 4. දෛනික සාරාංශ Badges සහ ගුරු පැමිණීම් කාඩ්පත් 55 ජනනය කිරීම
  updateLiveAttendanceBadges();

  // 5. සහන ප්‍රතිඵල වගුව Refresh කිරීම
  renderDailyReliefResults();

  console.log(`✅ සාර්ථකයි: ගුරුවරුන් ${window.schoolTeachers.length} දෙනාගේ දත්ත Relief පද්ධතියට සක්‍රිය විය!`);
}

// පිටුව මුලින් Load වන විට සක්‍රිය වීම
document.addEventListener("DOMContentLoaded", () => {
  syncTeachersToRelief();
});

// Firebase වෙතින් teachers දත්ත ලැබෙන ස්ථානයේදීද (Data Fetch Callback) මෙය කැඳවන්න:
// syncTeachersToRelief();
   //***************************

    function loadAllFromStorage() {
      try {
        const raw = localStorage.getItem("sch_app_data_v2026_final");
        if (raw) {
          const d = JSON.parse(raw);
          if (d.grades && Array.isArray(d.grades) && d.grades.length > 0) gradeSettings = d.grades;
          if (d.classes && Array.isArray(d.classes) && d.classes.length > 0) schoolClasses = d.classes;
          if (d.curriculum && Array.isArray(d.curriculum) && d.curriculum.length > 0) curriculumSubjects = d.curriculum;
          if (d.gradeMaster && Array.isArray(d.gradeMaster) && d.gradeMaster.length > 0) gradeMasterSchedule = d.gradeMaster;
          if (d.teachers && Array.isArray(d.teachers) && d.teachers.length > 0) teachers = d.teachers;
          if (d.schedule && Array.isArray(d.schedule) && d.schedule.length > 0) masterSchedule = d.schedule;
        }
      } catch (err) { console.warn(err); }
      ensureDataIntegrity();
    }

function resetSystemData() {
      if (!confirm("සියලුම ගුරුවරුන්ගේ නිවාඩු තත්ත්වයන් ඉවත් කර 'පැමිණි' (Present) ලෙස සලකුණු කිරීමට අවශ්‍යද?")) return;

      // 1. සියලුම ගුරුවරුන් Present ලෙස සකස් කිරීම
      teachers.forEach(t => {
        t.leaveStatus = "present";
      });

      // 2. සහන කාලසටහන (Relief list) හිස් කිරීම
      generatedReliefResults = [];

      // 3. වෙනස්කම් LocalStorage සහ Firebase වෙත Save කිරීම
      saveAllToStorage();

      // 4. තිරය (UI) අලුත් කිරීම
      renderReliefAttendance();

      const tbody = document.getElementById("reliefResultsTableBody");
      if (tbody) {
        tbody.innerHTML = '<tr><td colspan="7" class="p-4 text-center text-slate-400">තවමත් Relief Generate කර නොමැත. ඉහත \'සහන කාලසටහන සකසන්න\' ඔබන්න.</td></tr>';
      }

      const unassignedContainer = document.getElementById("unassignedReliefContainer");
      if (unassignedContainer) {
        unassignedContainer.classList.add("hidden");
      }

      alert("සියලුම ගුරුවරුන් සාර්ථකව 'පැමිණි' (Present) ලෙස සලකුණු කරන ලදි!");
    }
    

    function exportDataBackup() {
      const backupData = {
        grades: gradeSettings, classes: schoolClasses, curriculum: curriculumSubjects,
        gradeMaster: gradeMasterSchedule, teachers: teachers, schedule: masterSchedule,
        exportDate: new Date().toISOString()
      };
      const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(backupData, null, 2));
      const a = document.createElement("a");
      a.setAttribute("href", dataStr);
      a.setAttribute("download", `Timetable_Backup_${new Date().toISOString().slice(0,10)}.json`);
      document.body.appendChild(a);
      a.click();
      a.remove();
      alert("පාසල් කාලසටහන් සම්පූර්ණ Backup ගොනුව සාර්ථකව බාගත විය!");
    }

    function triggerImportFileInput() { document.getElementById("importBackupFileInput").click(); }

    function handleImportBackup(event) {
      const file = event.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = async function(e) {
        try {
          const imported = JSON.parse(e.target.result);
          if (imported.grades) gradeSettings = imported.grades;
          if (imported.classes) schoolClasses = imported.classes;
          if (imported.curriculum) curriculumSubjects = imported.curriculum;
          if (imported.gradeMaster) gradeMasterSchedule = imported.gradeMaster;
          if (imported.teachers && imported.teachers.length > 0) teachers = imported.teachers;
          if (imported.schedule) masterSchedule = imported.schedule;
          await saveAllToStorage(true);
          alert("Backup ගොනුවේ දත්ත සාර්ථකව Restore කරන ලදි!");
          location.reload();
        } catch (err) { alert("Restore failed: " + err.message); }
      };
      reader.readAsText(file);
    }

    // =========================================================================
    // 4. CALCULATION HELPERS & NAVIGATION
    // =========================================================================
    function getSectionOfGrade(gradeNum) {
      const n=cleanGradeNum(gradeNum); const entry=gradeSettings.find(g=>Number(g.grade)===n); return entry?.groupDeleted ? 'Unassigned' : entry?.group || DEFAULT_GRADES.find(g=>g.grade===n)?.group || 'General';
    }



// V3: a fresh index per read-only pass; no stale cache after edits.
function v3WorkloadIndex(schedule) {
  const weekly = new Map(), daily = new Map(), legacyWeekly = new Map(), legacyDaily = new Map();
  function add(w, d, id, day, period) {
    if (!w.has(id)) w.set(id, new Set());
    w.get(id).add(`${day}-P${period}`);
    if (!d.has(id)) d.set(id, new Map());
    const days = d.get(id);
    if (!days.has(day)) days.set(day, new Set());
    days.get(day).add(`P${period}`);
  }
  for (const slot of schedule || []) {
    const day = normalizeDayNumber(slot.day), period = String(slot.period);
    const ids = advSlotIds(slot).map(advKey);
    for (const id of ids) add(weekly, daily, id, day, period);
    // Preserve the original exact-ID fallback for legacy basket rows.
    if (slot.isBasket && Array.isArray(slot.basketItems)) {
      for (const item of slot.basketItems) if (!ids.includes(advKey(item.teacherId))) {
        add(legacyWeekly, legacyDaily, item.teacherId, day, period);
      }
    }
  }
  const size = (a,b) => b ? new Set([...(a || []), ...b]).size : (a?.size || 0);
  return {weekly: id => size(weekly.get(advKey(id)),legacyWeekly.get(id)),
          daily: (id, day) => size(daily.get(advKey(id))?.get(normalizeDayNumber(day)),legacyDaily.get(id)?.get(normalizeDayNumber(day)))};
}

    function calculateTeacherWeeklyWorkload(teacherId) {
      let unique = new Set();
      masterSchedule.forEach(s => {
        if (advHasTeacher(s,teacherId)) unique.add(`${normalizeDayNumber(s.day)}-P${s.period}`);
        else if (s.isBasket && s.basketItems && s.basketItems.some(b => b.teacherId === teacherId)) unique.add(`${normalizeDayNumber(s.day)}-P${s.period}`);
      });
      return unique.size;
    }

    function calculateTeacherDailyWorkload(teacherId, day) {
      let unique = new Set();
      masterSchedule.forEach(s => {
        if (normalizeDayNumber(s.day) === normalizeDayNumber(day)) {
          if (advHasTeacher(s,teacherId)) unique.add(`P${s.period}`);
          else if (s.isBasket && s.basketItems && s.basketItems.some(b => b.teacherId === teacherId)) unique.add(`P${s.period}`);
        }
      });
      return unique.size;
    }

    function getGradeScheduledSubjectCount(grade, subjectName) {
      let count = 0;
      gradeMasterSchedule.forEach(s => {
        if (s.grade === grade) {
          if (!s.isBasket && s.subject && s.subject.toLowerCase() === subjectName.toLowerCase()) count++;
          else if (s.isBasket && s.basketSubjects && s.basketSubjects.some(sub => sub.toLowerCase() === subjectName.toLowerCase())) count++;
        }
      });
      return count;
    }

    function getClassScheduledSubjectCount(classId, subjectName) {
      let count = 0;
      masterSchedule.forEach(s => {
        if (s.classId === classId) {
          if (!s.isBasket && s.subject && s.subject.toLowerCase() === subjectName.toLowerCase()) count++;
          else if (s.isBasket && s.basketItems && s.basketItems.some(b => b.subject.toLowerCase() === subjectName.toLowerCase())) count++;
        }
      });
      return count;
    }

    function formatPhoneForWhatsApp(phoneStr) {
      if (!phoneStr) return "";
      let p = phoneStr.replace(/\D/g, "");
      if (p.startsWith("0")) p = "94" + p.slice(1);
      return p;
    }

    function isTeacherAbsentDuringPeriod(teacher, period) {
      const status = teacher.leaveStatus || "present";
      if (status === "absent") return true;
      if (status === "half_pm" && period >= 5) return true;
      if (status === "half_am" && period <= 4) return true;
      if (status === "short_pm" && period >= 7) return true;
      if (status === "short_am" && period <= 2) return true;
      return false;
    }


  // =========================================================================
// 🔀 UNIFIED MASTER TAB SWITCHER (FOR BOTH switchTab & switchMainTab)
// =========================================================================

// =========================================================================
// 🔀 UNIFIED MASTER TAB SWITCHER (FOR BOTH switchTab & switchMainTab)
// =========================================================================
function switchTab(tabId) {
  const cleanId = String(tabId || '').trim();
  const isRelief = (cleanId === 'relief' || cleanId === 'reliefTab');

  let labPane = document.getElementById('tabContentLabTimetable');
  const labBtn = document.getElementById('btnTabLabTimetable');

  // -------------------------------------------------------------------------
  // 1. විද්‍යාගාර කාලසටහන (Lab Timetable) Toggle කිරීම
  // -------------------------------------------------------------------------
  if (cleanId === 'labTimetable') {
    if (!labPane) {
      labPane = document.createElement('div');
      labPane.id = 'tabContentLabTimetable';
      labPane.className = 'tab-pane space-y-4 hidden';
      labPane.innerHTML = `
        <div class="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-xs mt-3">
          <div class="flex flex-wrap items-center justify-between gap-3 pb-3.5 border-b border-slate-200 mb-3.5 no-print">
            <div class="flex items-center gap-2.5">
              <div class="w-9 h-9 rounded-xl bg-emerald-100 text-emerald-800 flex items-center justify-center font-black">
                <i class="fa-solid fa-microscope text-base"></i>
              </div>
              <div>
                <h3 class="font-bold text-sm text-slate-800">විද්‍යාගාර කාලසටහන් පුවරුව (Lab Timetable Board)</h3>
                <p class="text-[11px] text-slate-500 font-medium">තෝරාගත් විද්‍යාගාරය භාවිත වන කාලච්ඡේද සහ පන්ති</p>
              </div>
            </div>
            <div class="flex flex-wrap items-center gap-1.5">
              <select id="labTimetableSelect" onchange="renderLabTimetableGrid()" class="bg-slate-50 border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-bold text-slate-700 cursor-pointer outline-none"></select>
              <button type="button" onclick="syncExistingScheduleLabs()" class="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-2xs transition">
                <i class="fa-solid fa-rotate text-[11px]"></i> <span>Labs Sync</span>
              </button>
              <button type="button" onclick="window.print()" class="px-3 py-1.5 bg-slate-700 hover:bg-slate-800 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-2xs transition">
                <i class="fa-solid fa-print text-[11px]"></i> මුද්‍රණය
              </button>
              <button type="button" onclick="openAdvancedLabModal()" class="px-3 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-300 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-2xs transition">
                <i class="fa-solid fa-gear text-[11px]"></i> Labs සැකසුම්
              </button>
            </div>
          </div>
          <div id="labTimetableGridContainer" class="overflow-x-auto"></div>
        </div>
      `;
      const parentContainer = document.querySelector('.tab-pane')?.parentElement || document.querySelector('main') || document.body;
      parentContainer.appendChild(labPane);
    }

    const isAlreadyOpen = !labPane.classList.contains('hidden');

    if (isAlreadyOpen) {
      labPane.classList.add('hidden');
      if (labBtn) {
        labBtn.classList.remove('bg-indigo-600', 'text-white', 'shadow-xs');
        labBtn.classList.add('text-slate-600', 'hover:bg-slate-100');
      }
      const classPane = document.getElementById('classTimetableTab');
      if (classPane) classPane.classList.remove('hidden');
      return;
    }

    // Lab පුවරුව පෙන්වීම සහ අනෙක් සියල්ල සැඟවීම
    hideAllTabPanels([labPane]);
    labPane.classList.remove('hidden');
    if (labBtn) {
      labBtn.classList.remove('text-slate-600', 'hover:bg-slate-100');
      labBtn.classList.add('bg-indigo-600', 'text-white', 'shadow-xs');
    }
    if (typeof populateLabDropdown === 'function') populateLabDropdown();
    if (typeof renderLabTimetableGrid === 'function') renderLabTimetableGrid();
    return;
  }

  // -------------------------------------------------------------------------
  // 2. ප්‍රධාන Tabs මාරු කිරීම (Panels පාලනය)
  // -------------------------------------------------------------------------
  if (labPane) labPane.classList.add('hidden');
  if (labBtn) {
    labBtn.classList.remove('bg-indigo-600', 'text-white', 'shadow-xs');
    labBtn.classList.add('text-slate-600', 'hover:bg-slate-100');
  }

  // ඉලක්කගත Panel එක හඳුනා ගැනීම
  let targetPanel = null;
  if (isRelief) {
    targetPanel = document.getElementById('reliefTab') || document.getElementById('relief');
  } else {
    targetPanel = document.getElementById(cleanId);
  }

  // සියලුම Panels සැඟවීම
  hideAllTabPanels(targetPanel ? [targetPanel] : []);

  // තෝරාගත් Panel එක ප්‍රදර්ශනය කිරීම
  if (targetPanel) {
    targetPanel.classList.remove('hidden');
  }

  // -------------------------------------------------------------------------
  // 3. Navigation Bar Buttons වල Active Styles මාරු කිරීම
  // -------------------------------------------------------------------------
  document.querySelectorAll('nav button').forEach(btn => {
    btn.classList.remove('border-indigo-600', 'text-indigo-600', 'bg-indigo-50/50');
    btn.classList.add('border-transparent', 'text-slate-500');
  });

  const activeBtn = document.getElementById('tab-' + cleanId) || 
                    document.getElementById('tab-' + (isRelief ? 'reliefTab' : cleanId)) ||
                    document.querySelector(`nav button[onclick*="'${cleanId}'"]`);
  if (activeBtn) {
    activeBtn.classList.add('border-indigo-600', 'text-indigo-600', 'bg-indigo-50/50');
    activeBtn.classList.remove('border-transparent', 'text-slate-500');
  }

  // -------------------------------------------------------------------------
  // 4. තෝරාගත් Tab එකට අදාළ දත්ත Render කිරීම සහ Sync කිරීම
  // -------------------------------------------------------------------------
  
  // 🔴 RELIEF TAB (සත්‍ය දත්ත 55 සහ නවීන UI එක පමණක් Refresh කිරීම)
  if (isRelief) {
    if (typeof syncTeachersToRelief === 'function') syncTeachersToRelief();
    else {
      if (typeof populateTeacherSelects === 'function') populateTeacherSelects();
      if (typeof updateLiveAttendanceBadges === 'function') updateLiveAttendanceBadges();
      if (typeof renderDailyReliefResults === 'function') renderDailyReliefResults();
    }
  }
  
  // 🔵 ශ්‍රේණියේ කාලසටහන (Grade Master)
  else if (cleanId === 'gradeMasterTab') {
    if (typeof populateGradeDropdown === 'function') populateGradeDropdown();
    if (typeof renderGradeTimetableGrid === 'function') {
      renderGradeTimetableGrid();
    } else if (typeof renderGradeMasterGrid === 'function') {
      renderGradeMasterGrid();
    }
  } 
  
  // 🟢 පන්තියේ කාලසටහන (Class Timetable)
  else if (cleanId === 'classTimetableTab') {
    if (typeof renderClassTimetableGrid === 'function') renderClassTimetableGrid();
  } 
  
  // 🟣 ගුරු කාලසටහන් (Individual Teacher Schedule)
  else if (cleanId === 'teacherScheduleTab') {
    if (typeof renderIndividualTeacherSchedule === 'function') renderIndividualTeacherSchedule();
  } 
  
  // 🟠 ශ්‍රේණි විෂයන් & සීමා (Curriculum)
  else if (cleanId === 'subjectCurriculumTab') {
    if (typeof renderCurriculumTable === 'function') renderCurriculumTable();
  } 
  
  // 🟡 පන්ති & ගුරුවරු (Grade Settings)
  else if (cleanId === 'gradeSettingsTab') {
    if (typeof renderGradeToggles === 'function') renderGradeToggles();
    if (typeof renderClassesList === 'function') renderClassesList();
  } 
  
  // ⚪ ගුරුවරුන් & අංශ (Teachers Master)
  else if (cleanId === 'teachersTab') {
    if (typeof renderTeachersMasterList === 'function') renderTeachersMasterList();
    if (typeof onTeacherSectionCheckboxesChange === 'function') onTeacherSectionCheckboxesChange();
  }

  if (typeof populatePriorityTrays === "function") populatePriorityTrays();
}

// =========================================================================
// 🛡️ සහායක ශ්‍රිතය: සියලුම Panels එකවර සැඟවීම (ReferenceError වැළැක්වීමට)
// =========================================================================
function hideAllTabPanels(excludeElements = []) {
  const panelIds = [
    'reliefTab',
    'classTimetableTab', 
    'gradeMasterTab', 
    'teacherScheduleTab', 
    'subjectCurriculumTab', 
    'gradeSettingsTab', 
    'teachersTab',
    'tabContentLabTimetable'
  ];

  panelIds.forEach(id => {
    const el = document.getElementById(id);
    if (el && !excludeElements.includes(el)) {
      el.classList.add('hidden');
    }
  });

  document.querySelectorAll('.tab-pane').forEach(el => {
    if (el && !excludeElements.includes(el)) {
      el.classList.add('hidden');
    }
  });
}

// ගෝලීයව ප්‍රවේශ විය හැකි වන පරිදි Window එකට සම්බන්ධ කිරීම
window.switchTab = switchTab;
window.switchMainTab = switchTab;
window.hideAllTabPanels = hideAllTabPanels;
    
// සහායක ශ්‍රිතය: සියලුම Panels එකවර සැඟවීම
function hideAllTabPanels(excludeElements = []) {
  const panelIds = [
    'reliefTab',
    'classTimetableTab', 
    'gradeMasterTab', 
    'teacherScheduleTab', 
    'subjectCurriculumTab', 
    'gradeSettingsTab', 
    'teachersTab',
    'tabContentLabTimetable'
  ];

  panelIds.forEach(id => {
    const el = document.getElementById(id);
    if (el && !excludeElements.includes(el)) {
      el.classList.add('hidden');
    }
  });

  // අනෙකුත් .tab-pane divs ඇත්නම් සැඟවීම
  document.querySelectorAll('.tab-pane').forEach(el => {
    if (el && !excludeElements.includes(el)) {
      el.classList.add('hidden');
    }
  });
}

// නම් දෙකෙන්ම කැඳවීමට හැකි වන පරිදි Global Window එකට සම්බන්ධ කිරීම
window.switchTab = switchTab;
window.switchMainTab = switchTab;  

    function changeActiveDay(day) {
      activeDay = day;
      renderReliefAttendance();
      const ctTab = document.getElementById("classTimetableTab");
      if (ctTab && !ctTab.classList.contains("hidden")) {
        document.getElementById("classViewDaySelect").value = day;
        renderClassTimetableGrid();
      }
      const gmTab = document.getElementById("gradeMasterTab");
      if (gmTab && !gmTab.classList.contains("hidden")) {
        document.getElementById("gradeMasterDaySelect").value = day;
        renderGradeMasterGrid();
      }
    }


    // 🔴 පාසලේ පවතින විද්‍යාගාර ලැයිස්තුව (Global School Labs State)
// 🔴 නව ආකෘතියට අනුව යාවත්කාලීන කළ ආරම්භක විද්‍යාගාර ලැයිස්තුව
var schoolLabs = (typeof window !== "undefined" && window.schoolLabs && window.schoolLabs.length > 0 && window.schoolLabs[0].subjects) 
  ? window.schoolLabs 
  : [
      {
        id: "LAB_COMP_1",
        name: "පරිගණක විද්‍යාගාරය 01",
        capacity: 1,
        subjects: ["තොරතුරු හා සන්නිවේදන තාක්ෂණය (ICT)", "ICT", "තොරතුරු තාක්ෂණය", "GIT"],
        priority1Classes: ["10-A", "10-B", "11-A", "11-B"], // ප්‍රමුඛතාව 1 පන්ති
        priority2Classes: ["6-A", "6-B", "7-A", "7-B", "8-A", "8-B", "9-A", "9-B"]  // ප්‍රමුඛතාව 2 පන්ති
      },
      {
        id: "LAB_SCI_1",
        name: "විද්‍යා විද්‍යාගාරය (Science Lab)",
        capacity: 1,
        subjects: ["විද්‍යාව", "Science"],
        priority1Classes: ["10-A", "10-B", "11-A", "11-B"],
        priority2Classes: ["9-A", "9-B"]
      },
      {
        id: "LAB_HOME_SCI",
        name: "ගෘහ විද්‍යාගාරය (Home Science Lab)",
        capacity: 1,
        subjects: ["ගෘහ විද්‍යාව", "කෘෂි විද්‍යාව", "තාක්ෂණවේදය (PTS)", "PTS"],
        priority1Classes: ["10-A", "10-B", "11-A", "11-B"],
        priority2Classes: ["8-A", "8-B", "9-A", "9-B"]
      }
    ];

window.schoolLabs = schoolLabs;
    
    // =========================================================================
    // 5. ATTENDANCE & AUTO RELIEF
    // =========================================================================
    function getLeaveCounts() {
      let halfDays = 0, shortLeaves = 0, absent = 0, present = 0;
      teachers.forEach(t => {
        const s = t.leaveStatus || "present";
        if (s === "half_pm" || s === "half_am") halfDays++;
        else if (s === "short_pm" || s === "short_am") shortLeaves++;
        else if (s === "absent") absent++;
        else present++;
      });
      return { halfDays, shortLeaves, absent, present };
    }

    function updateLeaveQuotaBadges() {
      const counts = getLeaveCounts();
      const pEl = document.getElementById("badgePresentCount");
      const aEl = document.getElementById("badgeAbsentCount");
      if (pEl) pEl.innerText = `පැමිණි: ${counts.present}`;
      if (aEl) aEl.innerText = `නොපැමිණි: ${counts.absent}`;
      
      const halfEl = document.getElementById("badgeHalfDayCount");
      if (halfEl) {
        halfEl.innerText = `Half Day: ${counts.halfDays} / 5`;
        halfEl.className = counts.halfDays >= 5 ? "bg-amber-200 text-amber-950 border border-amber-400 px-3 py-1 rounded-lg font-bold" : "bg-amber-50 text-amber-900 border border-amber-200 px-3 py-1 rounded-lg font-bold";
      }

      const shortEl = document.getElementById("badgeShortLeaveCount");
      if (shortEl) {
        shortEl.innerText = `Short Leave: ${counts.shortLeaves} / 5`;
        shortEl.className = counts.shortLeaves >= 5 ? "bg-blue-200 text-blue-950 border border-blue-400 px-3 py-1 rounded-lg font-bold" : "bg-blue-50 text-blue-900 border border-blue-200 px-3 py-1 rounded-lg font-bold";
      }
    }

    // 🛑 පැරණි Card UI එක ඇඳීම වැළැක්වීම සඳහා අක්‍රිය කරන ලදී
function renderReliefAttendance() {
  // පැරණි කාඩ්පත් අඳින්නේ නැත. නව පද්ධතියේ Badges පමණක් යාවත්කාලීන කරයි.
  if (typeof updateLiveAttendanceBadges === 'function') {
    updateLiveAttendanceBadges();
  }
}
window.renderReliefAttendance = renderReliefAttendance;

    function changeTeacherLeaveStatus(teacherId, newStatus) {
      const teacher = teachers.find(t => t.id === teacherId);
      if (!teacher) return;
      const counts = getLeaveCounts();

      if ((newStatus === "half_pm" || newStatus === "half_am") && (teacher.leaveStatus !== "half_pm" && teacher.leaveStatus !== "half_am")) {
        if (counts.halfDays >= 5) {
          alert("දිනකට අර්ධ දින නිවාඩු (Half Day) ලබාගත හැක්කේ උපරිම ගුරුවරුන් 5 දෙනෙකුට පමණි!");
          renderReliefAttendance();
          return;
        }
      }

      if ((newStatus === "short_pm" || newStatus === "short_am") && (teacher.leaveStatus !== "short_pm" && teacher.leaveStatus !== "short_am")) {
        if (counts.shortLeaves >= 5) {
          alert("දිනකට කෙටි නිවාඩු (Short Leave) ලබාගත හැක්කේ උපරිම ගුරුවරුන් 5 දෙනෙකුට පමණි!");
          renderReliefAttendance();
          return;
        }
      }

      teacher.leaveStatus = newStatus;
      saveAllToStorage();
      renderReliefAttendance();
    }

    function toggleReliefExemption(id, isExempt) {
      const t = teachers.find(x => String(x.id) === String(id));
      if (!t) return;
      t.isExempt = Boolean(isExempt);
      // Keep the relief engine's mirrored teacher records current immediately.
      for (const item of (window.schoolTeachers || [])) {
        if (String(item.id) === String(id)) item.isExempt = t.isExempt;
      }
      saveAllToStorage();
      renderTeachersMasterList();
      renderReliefAttendance();
    }

// =========================================================================
// 🚀 දෛනික සහන කළමනාකරණ ප්‍රධාන එන්ජිම (AUTO RELIEF ENGINE)
// =========================================================================




    function renderUnassignedReliefTable(unassignedList) {
      const container = document.getElementById("unassignedReliefContainer");
      const tbody = document.getElementById("unassignedReliefTableBody");
      if (!tbody || !container) return;
      tbody.innerHTML = "";
      if (unassignedList.length === 0) { container.classList.add("hidden"); return; }
      container.classList.remove("hidden");
      unassignedList.forEach(item => {
        tbody.innerHTML += `
          <tr class="border-b border-red-100">
            <td class="p-2 border font-bold">Period ${item.period}</td>
            <td class="p-2 border font-bold text-indigo-900">${item.classId}</td>
            <td class="p-2 border">${item.section}</td>
            <td class="p-2 border font-semibold">${item.subject}</td>
            <td class="p-2 border text-red-700 font-bold">${item.absentTeacherName}</td>
            <td class="p-2 border italic">${item.reason}</td>
          </tr>
        `;
      });
    }

    function renderReliefTable() {
      const tbody = document.getElementById("reliefResultsTableBody");
      if (!tbody) return;
      tbody.innerHTML = "";
      generatedReliefResults.forEach((item, index) => {
        tbody.innerHTML += `
          <tr class="border-b hover:bg-slate-50 transition">
            <td class="p-2.5 font-bold text-indigo-700">Period ${item.period}</td>
            <td class="p-2.5 font-bold">${item.classId}</td>
            <td class="p-2.5"><span class="px-2 py-0.5 rounded text-[10px] bg-slate-100 font-bold">${item.section}</span></td>
            <td class="p-2.5 font-medium">${advEscape(item.subject)}<div class="text-[10px] text-rose-700">නිවාඩු: ${advEscape(item.absentTeacherName || "-")}</div></td>
            <td class="p-2.5 font-bold ${item.assignedId ? 'text-slate-800' : 'text-red-500'}">
              ${item.assignedName} <span class="text-[10px] text-slate-500 font-normal">(${item.assignedSubject})</span>
              ${item.isManual ? '<span class="ml-1 text-[9px] bg-purple-100 text-purple-700 px-1 rounded font-bold border border-purple-200">Manual</span>' : ''}
            </td>
            <td class="p-2.5"><span class="px-2 py-0.5 text-[10px] font-semibold rounded-full border ${item.badge}">${item.status}</span></td>
            <td class="p-2.5 text-center">
              <button type="button" onclick="openManualReliefModal(${index})" class="text-[11px] bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-bold px-2.5 py-1 rounded border border-indigo-200 transition">
                <i class="fa-solid fa-user-pen"></i> Edit
              </button>
            </td>
          </tr>
        `;
      });
    }

    function isTeacherOccupiedInDayPeriod(teacherId, day, period, excludeReliefIndex = null) {
      const teacher = teachers.find(t => t.id === teacherId);
      if (teacher && isTeacherAbsentDuringPeriod(teacher, period)) return true;

      const hasRegular = masterSchedule.some(s => {
        if (normalizeDayNumber(s.day) !== normalizeDayNumber(day) || Number(s.period) !== Number(period)) return false;
        if (advHasTeacher(s,teacherId)) return true;
        if (s.isBasket && s.basketItems && s.basketItems.some(b => b.teacherId === teacherId)) return true;
        return false;
      });
      if (hasRegular) return true;

      return generatedReliefResults.some((r, idx) => {
        if (idx === excludeReliefIndex) return false;
        return Number(r.period) === Number(period) && advKey(r.assignedId) === advKey(teacherId);
      });
    }

    
    // =========================================================================
// 📅 ගුරුවරයෙකුගේ අදාළ දින කාලච්ඡේද 1 - 8 විස්තරය ලබාගැනීම
// =========================================================================
function getTeacherFullDaySchedule(teacherId, targetDayNum) {
  const tid = String(teacherId || '').trim().toLowerCase();
  const allSlots = window.masterSchedule || [];
  const results = window.generatedReliefResults || window.dailyReliefAssignments || [];
  const ctx = window.dailyReliefContext || {};

  // කාලච්ඡේද 1 සිට 8 දක්වා ආරම්භක සැකසුම
  const periodsData = {};
  for (let p = 1; p <= 8; p++) {
    periodsData[p] = { period: p, status: 'FREE', title: 'නිදහස්', detail: '-' };
  }

  // 1. නිවාඩු / විශේෂ රාජකාරි පරීක්ෂාව
  const shortRecord = (ctx.partialAbsent || []).find(p => String(p.teacherId).trim().toLowerCase() === tid);
  if (shortRecord && Array.isArray(shortRecord.absentPeriods)) {
    shortRecord.absentPeriods.forEach(p => {
      const pNum = Number(p);
      if (periodsData[pNum]) {
        periodsData[pNum] = { status: 'LEAVE', title: 'කෙටි නිවාඩු', detail: shortRecord.reason || 'Short Leave' };
      }
    });
  }

  const dutyRecord = (ctx.specialDuty || []).find(d => String(d.teacherId).trim().toLowerCase() === tid);
  if (dutyRecord && Array.isArray(dutyRecord.dutyPeriods)) {
    dutyRecord.dutyPeriods.forEach(p => {
      const pNum = Number(p);
      if (periodsData[pNum]) {
        periodsData[pNum] = { status: 'DUTY', title: 'රාජකාරි', detail: dutyRecord.dutyName || 'Special Duty' };
      }
    });
  }

  // 2. කාලසටහනේ සාමාන්‍ය පන්ති (Master Schedule)
  allSlots.forEach(slot => {
    if (typeof normalizeDayNumber === 'function' ? normalizeDayNumber(slot.day) === targetDayNum : Number(slot.day) === targetDayNum) {
      const pNum = Number(slot.period);
      if (pNum >= 1 && pNum <= 8) {
        const teachers = typeof extractSlotTeachers === 'function' ? extractSlotTeachers(slot) : [{ teacherId: slot.teacherId, subject: slot.subject }];
        const match = teachers.find(t => String(t.teacherId).trim().toLowerCase() === tid);
        if (match) {
          periodsData[pNum] = {
            status: 'CLASS',
            title: slot.classId,
            detail: match.subject || slot.subject || 'විෂයය'
          };
        }
      }
    }
  });

  // 3. දැනටමත් වෙනත් සහන පන්තියකට පවරා ඇත්නම්
  results.forEach(res => {
    if (res.assignedId && String(res.assignedId).trim().toLowerCase() === tid) {
      const pNum = Number(res.period);
      if (periodsData[pNum] && periodsData[pNum].status === 'FREE') {
        periodsData[pNum] = {
          status: 'RELIEF',
          title: `සහන: ${res.classId}`,
          detail: res.subject || 'ආදේශනයක්'
        };
      }
    }
  });

  return periodsData;
}

// =========================================================================
// 🎨 තෝරාගත් ගුරුවරයාගේ කාලසටහන Modal එක තුළ ඇඳීම
// =========================================================================
function renderTeacherSchedulePreview(teacherId, currentReliefPeriod) {
  const container = document.getElementById("teacherDayScheduleContainer");
  if (!container) return;

  if (!teacherId) {
    container.innerHTML = `<div class="text-xs text-slate-400 text-center p-3 border border-dashed rounded-xl bg-slate-50">ගුරුවරයෙකු තේරූ විට දෛනික කාලසටහන මෙහි දිස්වේ.</div>`;
    return;
  }

const targetDayNum = typeof normalizeDayNumber === 'function' 
    ? normalizeDayNumber(window.activeDay ?? 0) 
    : (window.activeDay ?? 0);

  const tObj = (window.teachers || []).find(t => String(t.id).trim().toLowerCase() === String(teacherId).trim().toLowerCase());
  const tName = tObj ? tObj.name : teacherId;
  const schedule = getTeacherFullDaySchedule(teacherId, targetDayNum);

  let gridHtml = "";

  for (let p = 1; p <= 8; p++) {
    const item = schedule[p];
    const isTargetSlot = (Number(p) === Number(currentReliefPeriod));

    let bgClass = "bg-emerald-50 border-emerald-200 text-emerald-800"; // FREE
    let icon = '<i class="fa-solid fa-check text-[10px]"></i>';

    if (item.status === 'CLASS') {
      bgClass = "bg-slate-100 border-slate-300 text-slate-800";
      icon = '<i class="fa-solid fa-chalkboard-user text-[10px] text-slate-500"></i>';
    } else if (item.status === 'RELIEF') {
      bgClass = "bg-purple-50 border-purple-200 text-purple-800";
      icon = '<i class="fa-solid fa-hand-holding-hand text-[10px] text-purple-600"></i>';
    } else if (item.status === 'DUTY' || item.status === 'LEAVE') {
      bgClass = "bg-amber-50 border-amber-200 text-amber-800";
      icon = '<i class="fa-solid fa-clock text-[10px] text-amber-600"></i>';
    }

    // සහන ලබාදීමට නියමිත කාලච්ඡේදය විශේෂ Highlight එකකින් පෙන්වීම
    const ringClass = isTargetSlot ? "ring-2 ring-indigo-600 ring-offset-1 scale-[1.03] z-10 shadow-sm" : "";

    gridHtml += `
      <div class="flex flex-col items-center justify-between p-2 rounded-xl border text-center transition ${bgClass} ${ringClass}">
        <div class="flex items-center gap-1">
          <span class="text-[10px] font-black uppercase">P${p}</span>
          ${icon}
        </div>
        <div class="font-bold text-[11px] truncate max-w-full my-0.5" title="${item.title}">${item.title}</div>
        <div class="text-[9px] opacity-75 truncate max-w-full" title="${item.detail}">${item.detail}</div>
        ${isTargetSlot ? '<span class="mt-1 text-[8px] bg-indigo-600 text-white font-extrabold px-1 rounded-sm">මෙම කාලච්ඡේදය</span>' : ''}
      </div>
    `;
  }

  container.innerHTML = `
    <div class="mt-3 p-3 bg-white border border-slate-200 rounded-2xl shadow-xs">
      <div class="flex items-center justify-between mb-2 pb-1.5 border-b border-slate-100 text-xs">
        <span class="font-bold text-slate-700 flex items-center gap-1.5">
          <i class="fa-regular fa-calendar-check text-indigo-600"></i>
          <span class="text-indigo-900">${tName}</span> ගුරුතුමාගේ/තුමියගේ අද දින කාලසටහන:
        </span>
        <span class="text-[11px] text-slate-400 font-medium">කාලච්ඡේද 1 - 8</span>
      </div>
      <div class="grid grid-cols-4 sm:grid-cols-8 gap-1.5">
        ${gridHtml}
      </div>
    </div>
  `;
}

window.renderTeacherSchedulePreview = renderTeacherSchedulePreview;
    
    
function openManualReliefModal(index) {
  currentManualReliefIndex = index;
  const item = generatedReliefResults[index];
  
  document.getElementById("manualModalPeriod").innerText = item.period;
  document.getElementById("manualModalClass").innerText = item.classId;
  document.getElementById("manualModalSection").innerText = item.section;
  document.getElementById("manualModalSubject").innerText = item.subject;
  document.getElementById("manualModalAbsentTeacher").innerText = item.absentTeacherName;
  document.getElementById("chkForceOverrideTeachers").checked = false;
  
  // 1. Dropdown එක සාමාන්‍ය පරිදි පුරවයි
  populateManualReliefDropdown();

  // 2. 🟢 Dropdown එක හඳුනාගෙන, එය මාරු වන විට (onchange) කාලසටහන පෙන්වීම
  const teacherSelect = document.getElementById("manualTeacherSelect") || 
                        document.getElementById("manualReliefTeacherSelect") || 
                        document.querySelector("#manualReliefModal select");

  if (teacherSelect) {
    // Dropdown එක වෙනස් කරන විට අලුත් ගුරුවරයාගේ කාලසටහන පෙන්වයි
    teacherSelect.onchange = function() {
      if (typeof renderTeacherSchedulePreview === 'function') {
        renderTeacherSchedulePreview(this.value, item.period);
      }
    };

    // Modal එක විවෘත වූ සැනින් දැනට තෝරා ඇති ගුරුවරයාගේ කාලසටහන පෙන්වයි
    const initialTeacherId = item.assignedId || teacherSelect.value;
    if (typeof renderTeacherSchedulePreview === 'function') {
      renderTeacherSchedulePreview(initialTeacherId, item.period);
    }
  }

  // 3. Modal එක තිරයේ පෙන්වීම
  document.getElementById("manualReliefModal").classList.remove("hidden");
}

// 1. ශ්‍රේණි (Grade) ටැබ් එකේ ගුරු Dropdown එක
function handleGradeFilterTypeChange() {
  const typeSelect = document.getElementById("gradeHighlightTypeSelect");
  const valueSelect = document.getElementById("gradeHighlightValueSelect");
  const countBadge = document.getElementById("gradeHighlightCountBadge");
  if (!typeSelect || !valueSelect) return;

  const type = typeSelect.value;
  window.gradeViewFilterType = type;
  valueSelect.innerHTML = `<option value="">-- තෝරන්න --</option>`;

  if (type === "SUBJECT") {
    valueSelect.disabled = false;
    const subs = new Set();
    (window.masterSchedule || []).forEach(s => {
      if (s.subject && String(s.subject).trim() !== "") subs.add(s.subject.trim());
      if (Array.isArray(s.basketItems)) {
        s.basketItems.forEach(b => { if (b.subject) subs.add(b.subject.trim()); });
      }
    });
    Array.from(subs).sort().forEach(sub => {
      valueSelect.innerHTML += `<option value="${sub}">${sub}</option>`;
    });
  } else if (type === "TEACHER") {
    valueSelect.disabled = false;
    const teacherList = (window.teachers && window.teachers.length > 0 ? window.teachers : (window.schoolTeachers || [])).slice();

    teacherList.sort((a, b) => {
      const numA = parseInt(getTeacherDisplayNumber(a), 10);
      const numB = parseInt(getTeacherDisplayNumber(b), 10);
      if (!isNaN(numA) && !isNaN(numB)) return numA - numB;
      return String(a.name || "").localeCompare(String(b.name || ""));
    });

    teacherList.forEach(t => {
      if (!t || !t.id) return;
      valueSelect.innerHTML += `<option value="${t.id}">${formatTeacherLabel(t)}</option>`;
    });
  } else {
    valueSelect.disabled = true;
    window.gradeViewSelectedValue = "";
    if (countBadge) countBadge.classList.add("hidden");
  }

  renderGradeTimetableGrid();
}

// 2. පන්තිභාර ගුරුභවතා තෝරන Dropdown එක
function populateClassTeacherSelect(editClassId = null) {
  const sel = document.getElementById("newClassTeacherSelect");
  if (!sel) return;
  const curVal = sel.value;
  sel.innerHTML = '<option value="">-- පන්තිභාර ගුරුතුමා තෝරන්න --</option>';

  const teacherList = (window.teachers && window.teachers.length > 0 ? window.teachers : (typeof teachers !== 'undefined' ? teachers : [])).slice();

  teacherList.sort((a, b) => {
    const numA = parseInt(getTeacherDisplayNumber(a), 10);
    const numB = parseInt(getTeacherDisplayNumber(b), 10);
    if (!isNaN(numA) && !isNaN(numB)) return numA - numB;
    return String(a.name || "").localeCompare(String(b.name || ""));
  });

  teacherList.forEach(t => {
    if (!t || !t.id) return;
    const label = formatTeacherLabel(t);
    const assignedCount = schoolClasses.filter(c => c.classTeacherId === t.id && c.id !== editClassId).length;
    if (assignedCount === 0) {
      sel.innerHTML += `<option value="${t.id}">${label} (${t.subject})</option>`;
    } else if (schoolClasses.some(c => c.classTeacherId === t.id && c.allowSecondClass) && assignedCount < 2) {
      sel.innerHTML += `<option value="${t.id}">${label} (${t.subject}) [2 වන පන්තිය]</option>`;
    }
  });

  if (curVal) sel.value = curVal;
}

// 3. Manual Relief Edit Dropdown එක
function populateManualReliefDropdown() {
  if (currentManualReliefIndex === null) return;
  const item = generatedReliefResults[currentManualReliefIndex];
  const select = document.getElementById("manualModalTeacherSelect") || document.getElementById("manualTeacherSelect");
  if (!select) return;

  const isForceOverride = document.getElementById("chkForceOverrideTeachers")?.checked || false;
  select.innerHTML = '<option value="">-- ආදේශක ගුරුවරයෙකු තෝරන්න --</option>';

  const teacherList = (window.teachers && window.teachers.length > 0 ? window.teachers : (window.schoolTeachers || []));
  const targetDayNum = typeof normalizeDayNumber === 'function'
    ? normalizeDayNumber(window.activeDay ?? 0)
    : (window.activeDay ?? 0);

  const presentTeachers = teacherList.filter(t => {
    if (!t || !t.id || t.isActive === false || !advCanTeachMedium(t.id,item.medium) || isFixedReliefBlocked(t.id,item.period)) return false;
    if (typeof isTeacherAbsentDuringPeriod === 'function' && isTeacherAbsentDuringPeriod(t, item.period)) return false;
    if (typeof getPeriodAbsenceInfo === 'function') {
      const absence = getPeriodAbsenceInfo(t.id, item.period);
      if (absence && absence.isAbsent) return false;
    }
    return true;
  });

  const eligible = (isForceOverride
    ? presentTeachers
    : presentTeachers.filter(t => {
        if (t.isExempt || adminOnlyTeacher(t) || (t.sections||[]).includes('NO_GROUP')) return false;
        const isBusy = typeof isTeacherOccupiedInDayPeriod === 'function'
          ? isTeacherOccupiedInDayPeriod(t.id, targetDayNum, item.period, currentManualReliefIndex)
          : false;
        return !isBusy;
      })).slice();

  eligible.sort((a, b) => {
    const numA = parseInt(getTeacherDisplayNumber(a), 10);
    const numB = parseInt(getTeacherDisplayNumber(b), 10);
    if (!isNaN(numA) && !isNaN(numB)) return numA - numB;
    return String(a.name || "").localeCompare(String(b.name || ""));
  });

  if (eligible.length === 0) {
    select.innerHTML = '<option value="">⚠️ නිදහස් ගුරුවරුන් නැත (Force Override Tick කරන්න)</option>';
  } else {
    eligible.forEach(t => {
      const isSelected = String(t.id).trim().toLowerCase() === String(item.assignedId || '').trim().toLowerCase();
      const isBusy = typeof isTeacherOccupiedInDayPeriod === 'function'
        ? isTeacherOccupiedInDayPeriod(t.id, targetDayNum, item.period, currentManualReliefIndex)
        : false;

      select.innerHTML += `<option value="${t.id}" ${isSelected ? 'selected' : ''}>${formatTeacherLabel(t)} (${advEscape(teacherSubjectList(t).join(" / ") || "සාමාන්‍ය")}) ${isBusy ? ' - [Busy]' : ' - [Free]'}</option>`;
    });
  }
}
    
    /*
function populateManualReliefDropdown() {
  if (currentManualReliefIndex === null) return;
  const item = generatedReliefResults[currentManualReliefIndex];
  const select = document.getElementById("manualModalTeacherSelect") || document.getElementById("manualTeacherSelect");
  if (!select) return;

  const isForceOverride = document.getElementById("chkForceOverrideTeachers")?.checked || false;
  select.innerHTML = '<option value="">-- ආදේශක ගුරුවරයෙකු තෝරන්න --</option>';

  // 🟢 schoolNo අඩංගු window.teachers ලැයිස්තුවට ප්‍රමුඛතාව දීම
  const teacherList = (window.teachers && window.teachers.length > 0 ? window.teachers : (window.schoolTeachers || []));
  const targetDayNum = typeof normalizeDayNumber === 'function'
    ? normalizeDayNumber(window.activeDay ?? 0)
    : (window.activeDay ?? 0);

  // 1. අදාළ කාලච්ඡේදයේ නිවාඩු ගුරුවරුන් සම්පූර්ණයෙන්ම ඉවත් කිරීම
  const presentTeachers = teacherList.filter(t => {
    if (!t || !t.id) return false;

    if (typeof isTeacherAbsentDuringPeriod === 'function' && isTeacherAbsentDuringPeriod(t, item.period)) {
      return false;
    }

    if (typeof getPeriodAbsenceInfo === 'function') {
      const absence = getPeriodAbsenceInfo(t.id, item.period);
      if (absence && absence.isAbsent) return false;
    }

    return true;
  });

  // 2. Force Override නොමැති නම්, එම කාලච්ඡේදයේ පන්ති ඇති (Busy) ගුරුවරුන්ද ඉවත් කිරීම
  const eligible = (isForceOverride
    ? presentTeachers
    : presentTeachers.filter(t => {
        if (t.isExempt || adminOnlyTeacher(t) || (t.sections||[]).includes('NO_GROUP')) return false;
        const isBusy = typeof isTeacherOccupiedInDayPeriod === 'function'
          ? isTeacherOccupiedInDayPeriod(t.id, targetDayNum, item.period, currentManualReliefIndex)
          : false;
        return !isBusy;
      })).slice();

  // 🟢 3. පාසල් අංකය (1, 2, 3...) අනුපිළිවෙළට සකස් කිරීම
  eligible.sort((a, b) => {
    const numA = parseInt(getTeacherDisplayNumber(a), 10);
    const numB = parseInt(getTeacherDisplayNumber(b), 10);
    if (!isNaN(numA) && !isNaN(numB)) return numA - numB;
    return String(a.name || "").localeCompare(String(b.name || ""));
  });

  if (eligible.length === 0) {
    select.innerHTML = '<option value="">⚠️ නිදහස් ගුරුවරුන් නැත (Force Override Tick කරන්න)</option>';
  } else {
    eligible.forEach(t => {
      const isSelected = String(t.id).trim().toLowerCase() === String(item.assignedId || '').trim().toLowerCase();
      const isBusy = typeof isTeacherOccupiedInDayPeriod === 'function'
        ? isTeacherOccupiedInDayPeriod(t.id, targetDayNum, item.period, currentManualReliefIndex)
        : false;
      
      // 🟢 පාසල් අංකය පමණක් ලබා ගැනීම (T අංකය නොපෙන්වයි)
      const sNo = typeof getTeacherDisplayNumber === 'function' ? getTeacherDisplayNumber(t) : "";
      const numPrefix = sNo ? `[${sNo}] ` : "";

      select.innerHTML += `<option value="${t.id}" ${isSelected ? 'selected' : ''}>${numPrefix}${t.name} (${advEscape(teacherSubjectList(t).join(" / ") || "සාමාන්‍ය")}) ${isBusy ? ' - [Busy]' : ' - [Free]'}</option>`;
    });
  }
}*/

    function closeManualReliefModal() {
      document.getElementById("manualReliefModal").classList.add("hidden");
      currentManualReliefIndex = null;
    }

function saveManualReliefSelection() {
  if (currentManualReliefIndex === null) return;
  const select = document.getElementById("manualModalTeacherSelect") || document.getElementById("manualTeacherSelect");
  const selectedId = select ? select.value : "";
  if (!selectedId) {
    alert("⚠️ කරුණාකර ආදේශක ගුරුවරයෙකු තෝරන්න.");
    return;
  }

  const item = generatedReliefResults[currentManualReliefIndex];
  const teacherList = window.schoolTeachers || window.teachers || [];
  const teacher = teacherList.find(t => String(t.id).trim().toLowerCase() === String(selectedId).trim().toLowerCase());

  if (teacher && item) {
    if(isFixedReliefBlocked(teacher.id,item.period)){alert("මෙම කාලච්ඡේදයට ස්ථිර සහන සීමාවක් ඇත.");return;}
    if(!advCanTeachMedium(teacher.id,item.medium)){alert('Teacher is not qualified for this medium.');return;}
    if (teacher.isActive === false) {alert("අක්‍රිය ගුරුවරයෙකු පවරන්න බැහැ.");return;}
    if (getPeriodAbsenceInfo(teacher.id,item.period).isAbsent || (masterSchedule || []).some(s=>normalizeDayNumber(s.day)===normalizeDayNumber(window.activeDay ?? activeDay) && Number(s.period)===Number(item.period) && advHasTeacher(s,teacher.id)) || generatedReliefResults.some((r,i)=>i!==currentManualReliefIndex && Number(r.period)===Number(item.period) && advKey(r.assignedId)===advKey(teacher.id))) {alert('මෙම ගුරුවරයා එම කාලච්ඡේදයේ නිදහස් නැත.');return;}
    item.assignedId = teacher.id;
    item.assignedName = teacher.name;
    item.assignedSubject = teacherSubjectList(teacher).join(" / ") || "සාමාන්‍ය";
    item.assignedSections = (teacher.sections || []).join(', ');
    item.status = "Manual Override";
    item.badge = "bg-purple-100 text-purple-800";
    item.isManual = true;

    // 🟢 නව සහන ලැයිස්තුව යාවත්කාලීන කර Firebase සහ LocalStorage වෙත සුරැකීම
    window.dailyReliefAssignments = generatedReliefResults.filter(r => r.assignedId !== null);
    window.unassignedReliefSessions=generatedReliefResults.filter(r=>!r.assignedId).map(r=>({...r,reason:r.status}));
    if (typeof saveReliefStateToStorage === 'function') {
      saveReliefStateToStorage();
    }

    renderReliefTable();
    closeManualReliefModal();
  }
}

function clearManualReliefSelection() {
  if (currentManualReliefIndex === null) return;
  const item = generatedReliefResults[currentManualReliefIndex];
  if (item) {
    item.assignedId = null;
    item.assignedName = "කිසිවෙකු නැත";
    item.assignedSubject = "-";
    item.assignedSections = "-";
    item.status = "Cleared";
    item.badge = "bg-red-100 text-red-800";
    item.isManual = true;

    // 🟢 වෙනස්කම Firebase සහ LocalStorage වෙත සුරැකීම
    window.dailyReliefAssignments = generatedReliefResults.filter(r => r.assignedId !== null);
    window.unassignedReliefSessions=generatedReliefResults.filter(r=>!r.assignedId).map(r=>({...r,reason:r.status}));
    if (typeof saveReliefStateToStorage === 'function') {
      saveReliefStateToStorage();
    }

    renderReliefTable();
    closeManualReliefModal();
  }
}
    // =========================================================================
    // 6. WHATSAPP DISPATCH ENGINE
    // =========================================================================
    function adminOpenReliefQueue() {
      const assigned = generatedReliefResults.filter(r => r.assignedId !== null);
      if (assigned.length === 0) {
        alert("සහන කාලච්ඡේද කිසිවක් සකස් කර නොමැත. කරුණාකර පළමුව 'සහන කාලසටහන සකසන්න' ඔබන්න.");
        return;
      }
      const byTeacher = {};
      assigned.forEach(r => {
        if (!byTeacher[r.assignedId]) byTeacher[r.assignedId] = [];
        byTeacher[r.assignedId].push(r);
      });

      const queue = [];
      Object.keys(byTeacher).forEach(tId => {
        const teacher = teachers.find(t => t.id === tId);
        const myReliefs = byTeacher[tId];
        let msg = `🔔 *පාසල් සහන කාලච්ඡේද නිල දැනුම්දීම (Relief Notice)*\n═══════════════════════════\n👤 *ගුරුතුමා/ගුරුතුමිය:* ${teacher ? teacher.name : 'Unknown'}\n📅 *දිනය:* ${DAY_LABELS[activeDay]}\n📌 *පැවරී ඇති මුළු සහන පන්ති:* ${myReliefs.length}\n═══════════════════════════\n\n`;
        myReliefs.forEach(r => {
          msg += `┌─── 🕒 *Period ${r.period}* ───\n│ 🏫 *පන්තිය:* ${r.classId} (${r.section})\n│ 📖 *විෂය:* ${r.subject}\n└─── 🏷️ *තත්ත්වය:* ${r.status}\n\n`;
        });
        msg += `═══════════════════════════\n_කරුණාකර නියමිත වේලාවට අදාළ පන්ති වෙත සහභාගී වන්න._`;

        queue.push({
          teacherName: teacher ? teacher.name : 'Unknown',
          phone: teacher ? teacher.phone : '',
          description: `Relief පන්ති ${myReliefs.length} ක්`,
          message: msg,
          sent: false
        });
      });
      openWhatsAppQueueModal("දෛනික Relief WhatsApp Queue", queue);
    }

    function adminOpenTimetablesQueue() {
      const queue = [];
      teachers.forEach(t => {
        let msg = `📅 *ගුරු පෞද්ගලික කාලසටහන (Timetable Notice)*\n═══════════════════════════\n👤 *ගුරුතුමා/ගුරුතුමිය:* ${t.name}\n📚 *ප්‍රධාන විෂය:* ${t.subject}\n═══════════════════════════\n\n`;
        DAYS.forEach(d => {
          let daySlots = [];
          for (let p = 1; p <= 8; p++) {
            const slot = masterSchedule.find(s => normalizeDayNumber(s.day) === normalizeDayNumber(d) && Number(s.period) === p && (
              (advHasTeacher(s,t.id)) ||
              (s.isBasket && s.basketItems && s.basketItems.some(b => advHasTeacher(b,t.id)))
            ));
            if (slot) {
              const cls = slot.isCombined && slot.combinedWithClasses ? [slot.classId, ...slot.combinedWithClasses].join('+') : slot.classId;
              const sub = !slot.isBasket ? slot.subject : (slot.basketItems.find(b => advHasTeacher(b,t.id))?.subject || "Basket");
              daySlots.push(`P${p}: ${cls} (${sub})`);
            }
          }
          if (daySlots.length > 0) {
            msg += `📌 *${DAY_LABELS[d]}*:\n${daySlots.map(s => '  • ' + s).join('\n')}\n\n`;
          }
        });
        msg += `═══════════════════════════\n_සුබ දවසක් වේවා!_`;
        queue.push({
          teacherName: t.name,
          phone: t.phone || '',
          description: `සතිපතා කාලසටහන`,
          message: msg,
          sent: false
        });
      });
      openWhatsAppQueueModal("ගුරු කාලසටහන් WhatsApp Queue", queue);
    }

    function adminBroadcastReliefToSchoolGroup() {
      if (generatedReliefResults.length === 0) { alert("සහන කාලච්ඡේද සකසා නොමැත."); return; }
      let msg = `📢 *පාසල් දෛනික සහන කාලසටහන (Daily Relief Schedule)*\n══════════════════════════════\n📅 *දිනය:* ${DAY_LABELS[activeDay]}\n\n`;
      generatedReliefResults.forEach((r, idx) => {
        msg += `*${idx + 1}. Period ${r.period}* | *${r.classId}*\n   ├ 📖 විෂය: ${r.subject}\n   └ ${r.assignedId ? `👉 *සහන ගුරුතුමා:* *${r.assignedName}*` : `⚠️ *සහන ගුරුතුමා:* *නැත*`}\n\n`;
      });
      msg += `══════════════════════════════\n_සියලුම ගුරුභවතුන්ගේ අවධානය පිණිසයි._`;
      window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, "_blank");
    }

    function openWhatsAppQueueModal(title, queueList) {
      currentWhatsAppQueue = queueList; currentQueueStep = 0;
      document.getElementById("queueModalTitle").innerText = title;
      renderQueueList();
      document.getElementById("whatsappQueueModal").classList.remove("hidden");
    }

    function closeWhatsAppQueueModal() {
      document.getElementById("whatsappQueueModal").classList.add("hidden");
      currentWhatsAppQueue = []; currentQueueStep = 0;
    }

    function renderQueueList() {
      const container = document.getElementById("queueItemsContainer");
      if (!container) return;
      container.innerHTML = "";
      const total = currentWhatsAppQueue.length;
      const sentCount = currentWhatsAppQueue.filter(x => x.sent).length;
      document.getElementById("queueProgressText").innerText = `${sentCount} / ${total} Sent`;

      if (currentQueueStep < total) {
        document.getElementById("queueCurrentTargetLabel").innerText = `ඊළඟට යැවිය යුතු: ${currentWhatsAppQueue[currentQueueStep].teacherName}`;
        document.getElementById("btnQueueNext").disabled = false;
        document.getElementById("btnQueueNext").classList.remove("opacity-50", "cursor-not-allowed");
      } else {
        document.getElementById("queueCurrentTargetLabel").innerText = `සියලු පණිවිඩ යවා අවසන්!`;
        document.getElementById("btnQueueNext").disabled = true;
        document.getElementById("btnQueueNext").classList.add("opacity-50", "cursor-not-allowed");
      }

      currentWhatsAppQueue.forEach((item, index) => {
        const isCurrent = index === currentQueueStep;
        const row = document.createElement("div");
        row.className = `p-3 rounded-xl border flex justify-between items-center transition ${item.sent ? 'bg-emerald-50 border-emerald-200' : (isCurrent ? 'bg-white border-indigo-400 ring-2 ring-indigo-200' : 'bg-slate-50 border-slate-200')}`;
        row.innerHTML = `<div><div class="flex items-center gap-2"><span class="font-bold text-xs text-slate-800">${index + 1}. ${item.teacherName}</span>${item.sent ? '<span class="text-[10px] bg-emerald-100 text-emerald-800 px-1.5 py-0.2 rounded font-bold">Sent ✓</span>' : ''}${isCurrent ? '<span class="text-[10px] bg-indigo-100 text-indigo-700 px-1.5 py-0.2 rounded font-bold animate-pulse">Next ▶</span>' : ''}</div><div class="text-[11px] text-slate-500 mt-0.5">${item.phone || '<span class="text-red-500 font-bold">No WhatsApp</span>'}</div></div><button type="button" onclick="dispatchSpecificQueueItem(${index})" class="bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs py-1.5 px-3 rounded-lg shadow transition flex items-center gap-1"><i class="fa-brands fa-whatsapp"></i> Send</button>`;
        container.appendChild(row);
      });
    }

    function dispatchNextQueueItem() {
      if (currentQueueStep >= currentWhatsAppQueue.length) return;
      dispatchSpecificQueueItem(currentQueueStep);
      currentQueueStep++;
      renderQueueList();
    }

    function dispatchSpecificQueueItem(index) {
      const item = currentWhatsAppQueue[index];
      if (!item) return;
      const phone = formatPhoneForWhatsApp(item.phone);
      const waUrl = phone ? `https://wa.me/${phone}?text=${encodeURIComponent(item.message)}` : `https://wa.me/?text=${encodeURIComponent(item.message)}`;
      item.sent = true;
      if (index === currentQueueStep) currentQueueStep++;
      renderQueueList();
      window.open(waUrl, "_blank");
    }


    // =========================================================================
    // 7. PRINT & PDF DISPATCHERS (SAFE AUTO-CONTAINER)
    // =========================================================================
    function getOrCreateSlipsContainer() {
      let targetArea = document.getElementById("printable16SlipsArea");
      if (!targetArea) {
        targetArea = document.createElement("div");
        targetArea.id = "printable16SlipsArea";
        targetArea.className = "hidden p-2 bg-white";
        document.body.appendChild(targetArea);
      }
      let container = document.getElementById("slips16UpContainer");
      if (!container) {
        container = document.createElement("div");
        container.id = "slips16UpContainer";
        container.className = "slips-16up-container";
        targetArea.appendChild(container);
      }
      return { targetArea, container };
    }

    function build16SlipsDOM(assignedReliefs) {
  const { container } = getOrCreateSlipsContainer();
  const byTeacher = {};
  assignedReliefs.forEach(r => {
    if (!byTeacher[r.assignedId]) byTeacher[r.assignedId] = { teacherName: r.assignedName, items: [] };
    byTeacher[r.assignedId].items.push(r);
  });

  // අද මාසය සහ දිනය "Nov-17" ලෙස සකස් කිරීම
  const now = new Date();
  const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const slipDateLabel = `${monthNames[now.getMonth()]}-${String(now.getDate()).padStart(2, '0')}`;

  container.innerHTML = "";

  Object.keys(byTeacher).forEach(tId => {
    const teacherData = byTeacher[tId];
    const tnum = typeof getTeacherDisplayNumber === 'function' ? getTeacherDisplayNumber(tId) : '';
    const numPrefix = (tnum && tnum !== tId) ? `[${tnum}] ` : '';

    // 🟢 සහන කාලච්ඡේද 4කට වඩා වැඩි නම් පමණක් කොටු 2ක් ඒකාබද්ධ කිරීම
    const isLargeSlip = teacherData.items.length > 4;

    let periodsListHtml = "";
    teacherData.items.forEach(item => {
      periodsListHtml += `<div style="font-size: 6.8pt; line-height: ${isLargeSlip ? '1.35' : '1.18'}; margin-top: 1px; color: #0f172a; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">• <b>P${item.period}</b>: <b>${item.classId}</b> (${item.subject})</div>`;
    });

    const slip = document.createElement("div");
    slip.className = isLargeSlip ? "relief-cut-slip-16 relief-cut-slip-span2" : "relief-cut-slip-16";
    slip.innerHTML = `
      <div>
        <div style="display: flex; justify-content: space-between; border-bottom: 1px solid #475569; padding-bottom: 1px; font-weight: bold; font-size: 6.8pt;">
          <span>සහන පත්‍රිකාව (Relief)</span>
          <span>${slipDateLabel}</span>
        </div>
        <div style="margin-top: 1.5px; font-size: 7.2pt; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
          ගුරු: <b style="color: #1e1b4b;">${numPrefix}${teacherData.teacherName}</b>
        </div>
        <div style="margin-top: 1.5px; border-top: 0.5px solid #cbd5e1; padding-top: 1px;">${periodsListHtml}</div>
      </div>
      <div style="display: flex; justify-content: space-between; font-size: 6pt; border-top: 1px dashed #94a3b8; padding-top: 1px; color: #475569;">
        <span>වේලාවට යන්න</span><span>අත්සන: ..............</span>
      </div>
    `;
    container.appendChild(slip);
  });
}
window.build16SlipsDOM = build16SlipsDOM;


    
function print16ReliefCutSlipsA4() {
  const results = window.generatedReliefResults || generatedReliefResults || [];
  if (results.length === 0) {
    runAutoReliefEngine();
  }
  const activeResults = window.generatedReliefResults || generatedReliefResults || [];
  const assignedReliefs = activeResults.filter(r => r.assignedId !== null);

  if (assignedReliefs.length === 0) {
    alert("දැනට සහන කාලච්ඡේද කිසිවක් සකසා නොමැත. පළමුව නිවාඩු සටහන් කර 'සහන කාලසටහන සකසන්න' ඔබන්න.");
    return;
  }

  build16SlipsDOM(assignedReliefs);

  const { targetArea } = getOrCreateSlipsContainer();
  document.querySelectorAll(".print-target").forEach(el => el.classList.remove("print-target"));
  targetArea.classList.remove("hidden");
  targetArea.classList.add("print-target");

  window.print();

  setTimeout(() => {
    targetArea.classList.remove("print-target");
    targetArea.classList.add("hidden");
  }, 500);
}
window.print16ReliefCutSlipsA4 = print16ReliefCutSlipsA4;
    
    
  /*  function build16SlipsDOM(assignedReliefs) {
      const { container } = getOrCreateSlipsContainer();
      const byTeacher = {};
      assignedReliefs.forEach(r => {
        if (!byTeacher[r.assignedId]) byTeacher[r.assignedId] = { teacherName: r.assignedName, items: [] };
        byTeacher[r.assignedId].items.push(r);
      });

      container.innerHTML = "";

      Object.keys(byTeacher).forEach(tId => {
        const teacherData = byTeacher[tId];
        let periodsListHtml = "";
        teacherData.items.forEach(item => {
          periodsListHtml += `<div style="font-size: 7.5pt; line-height: 1.25; margin-top: 1px; color: #0f172a;">• <b>Period ${item.period}</b>: <b>${item.classId}</b> - ${item.subject}</div>`;
        });
        const slip = document.createElement("div");
        slip.className = "relief-cut-slip-16";
        slip.innerHTML = `
          <div>
            <div style="display: flex; justify-content: space-between; border-bottom: 1px solid #475569; padding-bottom: 1px; font-weight: bold; font-size: 7.5pt;">
              <span>පාසල් සහන පත්‍රිකාව (Relief Slip)</span>
              <span>${DAY_LABELS[activeDay]}</span>
            </div>
            <div style="margin-top: 2px; font-size: 8pt;">ගුරු භවතා: <b style="font-size: 8.5pt; color: #1e1b4b;">${teacherData.teacherName}</b></div>
            <div style="margin-top: 2px; border-top: 0.5px solid #cbd5e1; padding-top: 2px;">${periodsListHtml}</div>
          </div>
          <div style="display: flex; justify-content: space-between; font-size: 6.5pt; border-top: 1px dashed #94a3b8; padding-top: 1px; color: #475569;">
            <span>නියමිත වේලාවට පන්තියට යන්න</span><span>අත්සන: ....................</span>
          </div>
        `;
        container.appendChild(slip);
      });
    }

    function print16ReliefCutSlipsA4() {
      if (!generatedReliefResults || generatedReliefResults.length === 0) {
        runAutoReliefEngine();
      }
      const assignedReliefs = generatedReliefResults.filter(r => r.assignedId !== null);
      if (assignedReliefs.length === 0) {
        alert("දැනට කිසිදු ගුරුවරයෙකු නොපැමිණි ලෙස සලකුණු කර නැති බැවින් සහන කාලච්ඡේද නොමැත. පළමුව ගුරුවරුන්ගේ නිවාඩු තත්ත්වය සලකුණු කර 'සහන කාලසටහන සකසන්න' ඔබන්න.");
        return;
      }
      
      build16SlipsDOM(assignedReliefs);

      const { targetArea } = getOrCreateSlipsContainer();
      document.querySelectorAll(".print-target").forEach(el => el.classList.remove("print-target"));
      targetArea.classList.remove("hidden");
      targetArea.classList.add("print-target");
      
      window.print();
      
      setTimeout(() => {
        targetArea.classList.remove("print-target");
        targetArea.classList.add("hidden");
      }, 500);
    }
*/
    
    function download16ReliefCutSlipsPDF() {
      if (!generatedReliefResults || generatedReliefResults.length === 0) {
        runAutoReliefEngine();
      }
      const assignedReliefs = generatedReliefResults.filter(r => r.assignedId !== null);
      if (assignedReliefs.length === 0) {
        alert("බාගත කිරීමට සහන කාලච්ඡේද නොමැත. පළමුව ගුරුවරුන්ගේ නිවාඩු තත්ත්වය සලකුණු කර 'සහන කාලසටහන සකසන්න' ඔබන්න.");
        return;
      }

      build16SlipsDOM(assignedReliefs);
      const { targetArea } = getOrCreateSlipsContainer();
      targetArea.classList.remove("hidden");

      const opt = {
        margin: [5, 5, 5, 5],
        filename: `Relief_16_Slips_${activeDay}.pdf`,
        image: { type: 'jpeg', quality: 0.98 },
        html2canvas: { scale: 2 },
        jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' }
      };

      html2pdf().set(opt).from(targetArea).save().then(() => {
        targetArea.classList.add("hidden");
        alert("A4 Slips 16 PDF ගොනුව සාර්ථකව බාගත විය!");
      }).catch(err => {
        targetArea.classList.add("hidden");
        console.error("PDF Gen Error:", err);
        alert("PDF සෑදීමේ දෝෂයක්. Print බොත්තම භාවිත කරන්න.");
      });
    }


    
    
  /*  function build16SlipsDOM(assignedReliefs) {
      const byTeacher = {};
      assignedReliefs.forEach(r => {
        if (!byTeacher[r.assignedId]) byTeacher[r.assignedId] = { teacherName: r.assignedName, items: [] };
        byTeacher[r.assignedId].items.push(r);
      });

      const container = document.getElementById("slips16UpContainer");
      container.innerHTML = "";

      Object.keys(byTeacher).forEach(tId => {
        const teacherData = byTeacher[tId];
        let periodsListHtml = "";
        teacherData.items.forEach(item => {
          periodsListHtml += `<div style="font-size: 7.5pt; line-height: 1.25; margin-top: 1px; color: #0f172a;">• <b>Period ${item.period}</b>: <b>${item.classId}</b> - ${item.subject}</div>`;
        });
        const slip = document.createElement("div");
        slip.className = "relief-cut-slip-16";
        slip.innerHTML = `
          <div>
            <div style="display: flex; justify-content: space-between; border-bottom: 1px solid #475569; padding-bottom: 1px; font-weight: bold; font-size: 7.5pt;">
              <span>පාසල් සහන පත්‍රිකාව (Relief Slip)</span>
              <span>${DAY_LABELS[activeDay]}</span>
            </div>
            <div style="margin-top: 2px; font-size: 8pt;">ගුරු භවතා: <b style="font-size: 8.5pt; color: #1e1b4b;">${teacherData.teacherName}</b></div>
            <div style="margin-top: 2px; border-top: 0.5px solid #cbd5e1; padding-top: 2px;">${periodsListHtml}</div>
          </div>
          <div style="display: flex; justify-content: space-between; font-size: 6.5pt; border-top: 1px dashed #94a3b8; padding-top: 1px; color: #475569;">
            <span>නියමිත වේලාවට පන්තියට යන්න</span><span>අත්සන: ....................</span>
          </div>
        `;
        container.appendChild(slip);
      });
    }*/

    function print16ReliefCutSlipsA4() {
      if (!generatedReliefResults || generatedReliefResults.length === 0) {
        runAutoReliefEngine();
      }
      const assignedReliefs = generatedReliefResults.filter(r => r.assignedId !== null);
      if (assignedReliefs.length === 0) {
        alert("දැනට කිසිදු ගුරුවරයෙකු නොපැමිණි ලෙස සලකුණු කර නැති බැවින් සහන කාලච්ඡේද නොමැත. පළමුව ගුරුවරුන්ගේ නිවාඩු තත්ත්වය සලකුණු කර 'සහන කාලසටහන සකසන්න' ඔබන්න.");
        return;
      }
      
      build16SlipsDOM(assignedReliefs);

      document.querySelectorAll(".print-target").forEach(el => el.classList.remove("print-target"));
      const target = document.getElementById("printable16SlipsArea");
      target.classList.remove("hidden");
      target.classList.add("print-target");
      
      window.print();
      
      setTimeout(() => {
        target.classList.remove("print-target");
        target.classList.add("hidden");
      }, 500);
    }

    function download16ReliefCutSlipsPDF() {
      if (!generatedReliefResults || generatedReliefResults.length === 0) {
        runAutoReliefEngine();
      }
      const assignedReliefs = generatedReliefResults.filter(r => r.assignedId !== null);
      if (assignedReliefs.length === 0) {
        alert("බාගත කිරීමට සහන කාලච්ඡේද නොමැත. පළමුව ගුරුවරුන්ගේ නිවාඩු තත්ත්වය සලකුණු කර 'සහන කාලසටහන සකසන්න' ඔබන්න.");
        return;
      }

      build16SlipsDOM(assignedReliefs);
      const targetArea = document.getElementById("printable16SlipsArea");
      targetArea.classList.remove("hidden");

      const opt = {
        margin: [5, 5, 5, 5],
        filename: `Relief_16_Slips_${activeDay}.pdf`,
        image: { type: 'jpeg', quality: 0.98 },
        html2canvas: { scale: 2 },
        jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' }
      };

      html2pdf().set(opt).from(targetArea).save().then(() => {
        targetArea.classList.add("hidden");
        alert("A4 Slips 16 PDF ගොනුව සාර්ථකව බාගත විය!");
      }).catch(err => {
        targetArea.classList.add("hidden");
        console.error("PDF Gen Error:", err);
        alert("PDF සෑදීමේ දෝෂයක්. Print බොත්තම භාවිත කරන්න.");
      });
    }

async function downloadReliefPDFForStaffGroup() {
  const results = window.generatedReliefResults || generatedReliefResults || [];
  if (results.length === 0) {
    alert("PDF සෑදීමට සහන කාලසටහනක් නොමැත. පළමුව 'සහන කාලසටහන සකසන්න' ඔබන්න.");
    return;
  }

  // 1. දිනය "2026-November-17" ආකාරයට සකස් කිරීම
  const now = new Date();
  const fullMonthNames = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December"
  ];
  const formattedDate = `${now.getFullYear()}-${fullMonthNames[now.getMonth()]}-${String(now.getDate()).padStart(2, '0')}`;

  document.getElementById("printReliefSlipDay").innerText = formattedDate;
  document.getElementById("printReliefSlipTotalCount").innerText = results.length;

  // 2. සිංහල අකුරු කැඩීම වැළැක්වීම සහ ප්‍රධාන ශීර්ෂය සැකසීම
  const area = document.getElementById("printableReliefArea");
  area.style.fontFamily = "'Noto Sans Sinhala', sans-serif";
  area.style.letterSpacing = "normal";
  area.style.padding = "4mm 6mm";
  area.style.backgroundColor = "#ffffff";

  const mainTitle = area.querySelector("h2");
  if (mainTitle) {
    mainTitle.classList.remove("tracking-wider");
    mainTitle.style.letterSpacing = "normal";
    mainTitle.style.fontFamily = "'Noto Sans Sinhala', sans-serif";
  }

  // 3. වගුවේ තීරු 3 පමණක් සැකසීම (පන්තිය, විෂය, සහන ගුරුභවතා)
  const thead = area.querySelector("thead");
  if (thead) {
    thead.innerHTML = `
      <tr class="bg-slate-200 text-slate-900 font-bold border-b border-slate-400">
        <th class="p-2 border border-slate-400 w-1/3" style="font-family: 'Noto Sans Sinhala', sans-serif;">පන්තිය (අංශය)</th>
        <th class="p-2 border border-slate-400 w-1/3" style="font-family: 'Noto Sans Sinhala', sans-serif;">විෂය</th>
        <th class="p-2 border border-slate-400 w-1/3" style="font-family: 'Noto Sans Sinhala', sans-serif;">පැවරූ සහන ගුරුභවතා</th>
      </tr>
    `;
  }

  // 4. කාලච්ඡේද 1 සිට 8 දක්වා වෙන වෙනම කොටස් ලෙස පේළි සකස් කිරීම
  const tbody = document.getElementById("printableReliefSlipTableBody");
  tbody.innerHTML = "";

  for (let p = 1; p <= 8; p++) {
    tbody.innerHTML += `
      <tr class="bg-indigo-100 text-indigo-950 font-bold">
        <td colspan="3" class="p-1.5 px-2.5 border border-slate-400 text-xs" style="font-family: 'Noto Sans Sinhala', sans-serif;">
          කාලච්ඡේදය ${p} (Period ${p})
        </td>
      </tr>
    `;

    const periodItems = results.filter(r => Number(r.period) === p);

    if (periodItems.length === 0) {
      tbody.innerHTML += `
        <tr>
          <td colspan="3" class="p-1.5 px-3 border border-slate-300 text-slate-400 italic text-[11px]" style="font-family: 'Noto Sans Sinhala', sans-serif;">
            මෙම කාලච්ඡේදය සඳහා සහන පන්ති නොමැත.
          </td>
        </tr>
      `;
    } else {
      periodItems.forEach(r => {
        const tnum = (r.assignedId && typeof getTeacherDisplayNumber === 'function') ? getTeacherDisplayNumber(r.assignedId) : '';
        const numPrefix = (tnum && tnum !== r.assignedId) ? `[${tnum}] ` : '';

        tbody.innerHTML += `
          <tr class="border-b border-slate-300">
            <td class="p-1.5 px-2.5 border border-slate-400 font-bold text-slate-800" style="font-family: 'Noto Sans Sinhala', sans-serif;">${r.classId} (${r.section})</td>
            <td class="p-1.5 px-2.5 border border-slate-400 font-semibold text-slate-700" style="font-family: 'Noto Sans Sinhala', sans-serif;">${r.subject}</td>
            <td class="p-1.5 px-2.5 border border-slate-400 font-bold ${r.assignedId ? 'text-slate-900' : 'text-rose-600'}" style="font-family: 'Noto Sans Sinhala', sans-serif;">
              ${numPrefix}${r.assignedName}
            </td>
          </tr>
        `;
      });
    }
  }

  // 5. පිටු 1කට හෝ පිටු කිහිපයකට පිළිවෙළට බෙදී යන සේ Padding සහ Page Break සැකසීම
  area.querySelectorAll("th, td").forEach(cell => {
    cell.style.padding = "3px 6px";
    cell.style.fontSize = "10.5px";
  });

  area.querySelectorAll("tr").forEach(tr => {
    tr.style.pageBreakInside = "avoid";
    tr.style.breakInside = "avoid";
  });

  area.classList.remove("hidden");

  if (document.fonts && document.fonts.ready) {
    await document.fonts.ready;
  }

  // 6. PDF ගොනුව බාගත කිරීම (Scroll Offset 0 සහ Multi-page Support)
  const opt = {
    margin: [6, 6, 8, 6],
    filename: `Staff_Relief_${formattedDate}.pdf`,
    image: { type: 'jpeg', quality: 0.98 },
    html2canvas: {
      scale: 2,
      useCORS: true,
      letterRendering: false,
      scrollY: 0,
      scrollX: 0
    },
    pagebreak: { mode: ['avoid-all', 'css', 'legacy'] },
    jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' }
  };

  html2pdf().set(opt).from(area).save().then(() => {
    area.classList.add("hidden");
    alert(`✅ Staff Group සඳහා වූ Relief PDF ගොනුව (${formattedDate}) සාර්ථකව බාගත විය!`);
  }).catch(err => {
    area.classList.add("hidden");
    console.error("PDF Gen Error:", err);
    alert("PDF සෑදීමේ දෝෂයක්. Print බොත්තම භාවිත කරන්න.");
  });
}
window.downloadReliefPDFForStaffGroup = downloadReliefPDFForStaffGroup;


    

    function printReliefSlip() {
      if (generatedReliefResults.length === 0) { alert("ප්‍රින්ට් කිරීමට සහන කාලසටහනක් නැත."); return; }
      document.getElementById("printReliefSlipDay").innerText = DAY_LABELS[activeDay];
      document.getElementById("printReliefSlipTotalCount").innerText = generatedReliefResults.length;

      const sortedReliefs = generatedReliefResults.slice().sort((a, b) => a.period - b.period);
      const tbody = document.getElementById("printableReliefSlipTableBody");
      tbody.innerHTML = "";

      sortedReliefs.forEach(r => {
        tbody.innerHTML += `
          <tr class="border-b border-slate-300">
            <td class="p-2 border border-slate-400 font-bold text-indigo-950">Period ${r.period}</td>
            <td class="p-2 border border-slate-400 font-bold">${r.classId} (${r.section})</td>
            <td class="p-2 border border-slate-400 font-semibold">${r.subject}</td>
            <td class="p-2 border border-slate-400 font-black text-slate-900">${r.assignedName}</td>
            <td class="p-2 border border-slate-400 text-[10px]">${r.status}</td>
          </tr>
        `;
      });

      document.querySelectorAll(".print-target").forEach(el => el.classList.remove("print-target"));
      const target = document.getElementById("printableReliefArea");
      target.classList.remove("hidden");
      target.classList.add("print-target");
      window.print();
      setTimeout(() => {
        target.classList.remove("print-target");
        target.classList.add("hidden");
      }, 500);
    }

    function print2ClassesPerA4() {
      const container = document.getElementById("classes2UpContainer");
      container.innerHTML = "";
      for (let i = 0; i < schoolClasses.length; i += 2) {
        const pair = [schoolClasses[i], schoolClasses[i + 1]].filter(Boolean);
        let pairHtml = `<div class="classes-2up-container">`;
        pair.forEach(cls => {
          const teacher = teachers.find(t => t.id === cls.classTeacherId);
          let rowsHtml = "";
          DAYS.forEach(day => {
            let cellsHtml = "";
            for (let p = 1; p <= 8; p++) {
              const slot = masterSchedule.find(s => s.classId === cls.id && s.day === day && s.period === p);
              if (slot) {
                if (slot.isBasket) {
                  const subs = (slot.basketItems || []).map(b => b.subject).join(',');
                  cellsHtml += `<td class="p-1 border border-slate-300 font-bold bg-purple-50 text-[9px]"><div class="text-purple-950">${subs}</div></td>`;
                } else {
                  const t = teachers.find(x => x.id === slot.teacherId);
                  cellsHtml += `<td class="p-1 border border-slate-300 bg-indigo-50/40 text-[9px]"><div class="font-bold text-indigo-950">${slot.subject}</div><div class="text-[8px] text-slate-500">${timetableTeacherHtml(advTeacherNames(slot) || '-')}</div></td>`;
                }
              } else {
                cellsHtml += `<td class="p-1 border border-slate-300 text-[9px] text-slate-300">-</td>`;
              }
            }
            rowsHtml += `<tr class="border-b border-slate-300"><td class="p-1 border border-slate-300 font-bold bg-slate-50 text-[9px]">${DAY_LABELS[day]}</td>${cellsHtml}</tr>`;
          });
          pairHtml += `
            <div class="class-half-page">
              <div style="text-align: center; border-bottom: 1px solid #334155; padding-bottom: 2px; margin-bottom: 3px;">
                <h4 style="font-weight: 900; font-size: 10pt; text-transform: uppercase;">පන්ති කාලසටහන - ${cls.name}</h4>
                <div style="display: flex; justify-content: space-between; font-size: 8pt; font-weight: bold; margin-top: 1px;">
                  <span>ශ්‍රේණිය: Grade ${cls.grade} (${getSectionOfGrade(cls.grade)})</span>
                  <span>පන්තිභාර: <b>${teacher ? teacher.name : 'පත් කර නොමැත'}</b></span>
                </div>
              </div>
              <table style="width: 100%; text-align: center; border-collapse: collapse; font-size: 8pt;">
                <thead style="background: #f1f5f9; font-weight: bold;">
                  <tr>
                    <th style="border: 1px solid #cbd5e1; padding: 2px;">දිනය</th>
                    <th style="border: 1px solid #cbd5e1; padding: 2px;">P1</th><th style="border: 1px solid #cbd5e1; padding: 2px;">P2</th>
                    <th style="border: 1px solid #cbd5e1; padding: 2px;">P3</th><th style="border: 1px solid #cbd5e1; padding: 2px;">P4</th>
                    <th style="border: 1px solid #cbd5e1; padding: 2px;">P5</th><th style="border: 1px solid #cbd5e1; padding: 2px;">P6</th>
                    <th style="border: 1px solid #cbd5e1; padding: 2px;">P7</th><th style="border: 1px solid #cbd5e1; padding: 2px;">P8</th>
                  </tr>
                </thead>
                <tbody>${rowsHtml}</tbody>
              </table>
            </div>
          `;
        });
        pairHtml += `</div>`;
        container.innerHTML += pairHtml;
      }
      document.querySelectorAll(".print-target").forEach(el => el.classList.remove("print-target"));
      const target = document.getElementById("printable2ClassesArea");
      target.classList.remove("hidden");
      target.classList.add("print-target");
      window.print();
      setTimeout(() => {
        target.classList.remove("print-target");
        target.classList.add("hidden");
      }, 500);
    }

    function print2TeachersPerA4() {
      const container = document.getElementById("teachers2UpContainer");
      container.innerHTML = "";
      for (let i = 0; i < teachers.length; i += 2) {
        const pair = [teachers[i], teachers[i + 1]].filter(Boolean);
        let pairHtml = `<div class="teachers-2up-container">`;
        pair.forEach(teacher => {
          const totalLoad = calculateTeacherWeeklyWorkload(teacher.id);
          let rowsHtml = "";
          DAYS.forEach(day => {
            let dailyCount = 0;
            let cellsHtml = "";
            for (let p = 1; p <= 8; p++) {
              const entries=v16TeacherPeriodEntries(teacher.id,day,p);
              if(entries.length){
                dailyCount++;
                cellsHtml += `<td class="p-1 border border-slate-300 font-bold bg-indigo-50/40 text-[9px]">${v16TeacherPeriodHTML(entries)}</td>`;
              } else {
                cellsHtml += `<td class="p-1 border border-slate-300 text-[9px] text-slate-300">-</td>`;
              }
            }
            rowsHtml += `<tr class="border-b border-slate-300"><td class="p-1 border border-slate-300 font-bold bg-slate-50 text-[9px]">${DAY_LABELS[day]}</td>${cellsHtml}<td class="p-1 border border-slate-300 font-black text-indigo-800 text-[9px]">${dailyCount}</td></tr>`;
          });
          pairHtml += `
            <div class="teacher-half-page">
              <div style="text-align: center; border-bottom: 1px solid #334155; padding-bottom: 2px; margin-bottom: 3px;">
                <h4 style="font-weight: 900; font-size: 10pt; text-transform: uppercase;">ගුරු පෞද්ගලික කාලසටහන</h4>
                <div style="display: flex; justify-content: space-between; font-size: 8pt; font-weight: bold; margin-top: 2px;">
                  <span>නම: <b>${teacher.name}</b></span><span>කාලච්ඡේද: <b>${totalLoad}/35</b></span>
                </div>
              </div>
              <table style="width: 100%; text-align: center; border-collapse: collapse; font-size: 8pt;">
                <thead style="background: #f1f5f9; font-weight: bold;">
                  <tr>
                    <th style="border: 1px solid #cbd5e1; padding: 2px;">දිනය</th>
                    <th style="border: 1px solid #cbd5e1; padding: 2px;">P1</th><th style="border: 1px solid #cbd5e1; padding: 2px;">P2</th>
                    <th style="border: 1px solid #cbd5e1; padding: 2px;">P3</th><th style="border: 1px solid #cbd5e1; padding: 2px;">P4</th>
                    <th style="border: 1px solid #cbd5e1; padding: 2px;">P5</th><th style="border: 1px solid #cbd5e1; padding: 2px;">P6</th>
                    <th style="border: 1px solid #cbd5e1; padding: 2px;">P7</th><th style="border: 1px solid #cbd5e1; padding: 2px;">P8</th>
                    <th style="border: 1px solid #cbd5e1; padding: 2px;">එකතුව</th>
                  </tr>
                </thead>
                <tbody>${rowsHtml}</tbody>
              </table>
            </div>
          `;
        });
        pairHtml += `</div>`;
        container.innerHTML += pairHtml;
      }
      document.querySelectorAll(".print-target").forEach(el => el.classList.remove("print-target"));
      const target = document.getElementById("printable2TeachersArea");
      target.classList.remove("hidden");
      target.classList.add("print-target");
      window.print();
      setTimeout(() => {
        target.classList.remove("print-target");
        target.classList.add("hidden");
      }, 500);
    }

    function printClassTimetableSlip() {
      const clsId = document.getElementById("activeClassSelect")?.value;
      const clsObj = schoolClasses.find(c => c.id === clsId);
      if (!clsObj) { alert('කරුණාකර පන්තියක් තෝරන්න.'); return; }
      // Reuse the verified manual-download preview with only the selected class.
      printCustomTimetables('CLASS', '1', clsObj.id);
    }

    function printTeacherSlipFromAdmin() {
      renderIndividualTeacherSchedule();
      document.querySelectorAll(".print-target").forEach(el => el.classList.remove("print-target"));
      const target = document.getElementById("printableTeacherArea");
      target.classList.remove("hidden");
      target.classList.add("print-target");
      window.print();
      setTimeout(() => {
        target.classList.remove("print-target");
        target.classList.add("hidden");
      }, 500);
    }

// =========================================================================
// 👨‍🏫 ආරක්‍ෂිත INDIVIDUAL TEACHER SCHEDULE RENDERER (CRASH-PROOF)
// =========================================================================
function v16TeacherPeriodEntries(id,day,period) {
  const result=new Map();
  for(const slot of masterSchedule||[]){
    if(!slot || normalizeDayNumber(slot.day)!==normalizeDayNumber(day)||Number(slot.period)!==Number(period)||!advHasTeacher(slot,id))continue;
    const items=Object.values(slot.basketItems||{});
    for(const item of items.length?items:[slot]){
      if(!advHasTeacher(item,id))continue;
      const medium=advSlotGroups(item).filter(g=>advIds(g.teacherIds).some(x=>advKey(x)===advKey(id))).map(g=>g.medium).join('/');
      const cls=String(advClass(slot.classId)?.name||slot.classId||'-');
      const subject=String(item.subject||slot.subject||'-');
      result.set(JSON.stringify([cls,subject,medium]),{cls,subject,medium});
    }
  }
  return [...result.values()];
}
function v16TeacherPeriodHTML(entries){return entries.map(e=>'<div class="font-bold text-indigo-900">'+advEscape(e.cls)+'</div><div class="text-[10px] text-slate-600">'+advEscape(e.subject+(e.medium?' ('+e.medium+')':''))+'</div>').join('');}
function renderIndividualTeacherSchedule() {
  const select = document.getElementById("printTeacherSelect");
  const teacherList = (teachers || []).slice().sort(v7TeacherSort);
  

  // Dropdown එක පිරවීම
  if (select) {
    const previous = select.value;
    let optionsHtml = '<option value="">-- ගුරුභවතෙකු තෝරන්න --</option>';
    teacherList.forEach(t => {
      if (t) {
        optionsHtml += `<option value="${t.id}">${t.name || t.id} (${advEscape(teacherSubjectList(t).join(" / ") || "සාමාන්‍ය")})</option>`;
      }
    });
    if(select.dataset.v7Options !== optionsHtml){ select.innerHTML = optionsHtml; select.dataset.v7Options=optionsHtml; select.value=previous; }
  }

  const tId = select ? select.value : null;
  const tbody = document.getElementById("individualTeacherGridBody");

  // ගුරුවරයෙකු තෝරා නොමැති නම් ආරක්ෂිතව හිස් කිරීම
  if (!tId) {
    if (tbody) tbody.innerHTML = '<tr><td colspan="10" class="p-6 text-center text-slate-400 font-bold">කරුණාකර ගුරුභවතෙකු තෝරන්න.</td></tr>';
    const slipName = document.getElementById("slipTeacherName");
    if (slipName) slipName.innerText = "-";
    return;
  }

  // 🔴 1. ගුරු Object එක ආරක්ෂිතව සෙවීම (Case/Type Insensitive)
  const teacher = teacherList.find(t => t && String(t.id).trim().toLowerCase() === String(tId).trim().toLowerCase());

  // ගුරුවරයා හමු නොවූවත් Crash නොවී තබා ගැනීම
  const teacherName = teacher ? (teacher.name || teacher.id) : tId;
  const teacherSections = teacher && Array.isArray(teacher.sections) ? teacher.sections.join(', ') : '-';
  const teacherSubject = teacher ? (teacher.subject || '-') : '-';

  // Workload ගණනය කිරීම
  const totalLoad = typeof calculateTeacherWeeklyWorkload === "function" ? calculateTeacherWeeklyWorkload(tId) : 0;

  // 🔴 2. DOM Elements පරීක්ෂා කර ආරක්ෂිතව අගයන් ලබා දීම
  const elName = document.getElementById("slipTeacherName");
  const elSec = document.getElementById("slipTeacherSection");
  const elSub = document.getElementById("slipTeacherSubject");
  const elLoad = document.getElementById("slipTeacherTotalLoad");

  if (elName) elName.innerText = teacherName;
  if (elSec) elSec.innerText = teacherSections;
  if (elSub) elSub.innerText = teacherSubject;
  if (elLoad) elLoad.innerText = `${totalLoad} / 35`;

  if (!tbody) return;
  tbody.innerHTML = "";

  const daysList = (typeof DAYS !== "undefined" && Array.isArray(DAYS)) ? DAYS : [0, 1, 2, 3, 4];
  const dayLabels = (typeof DAY_LABELS !== "undefined" && DAY_LABELS) ? DAY_LABELS : {
    0: "සඳුදා", 1: "අඟහරුවාදා", 2: "බදාදා", 3: "බ්‍රහස්පතින්දා", 4: "සිකුරාදා"
  };

  daysList.forEach(day => {
    let dailyCount = 0;
    const label = dayLabels[day] || `දින ${day}`;
    let rowHtml = `<tr class="border-b border-slate-300"><td class="p-2 border border-slate-300 font-bold bg-slate-50 text-left text-xs">${label}</td>`;

    for (let p = 1; p <= 8; p++) {
      const entries=v16TeacherPeriodEntries(tId,day,p);
      const isOccupied=entries.length>0;
      if(isOccupied)dailyCount++;
      const cellContent=isOccupied?v16TeacherPeriodHTML(entries):'-';
      rowHtml += `<td class="p-1.5 border border-slate-300 text-center ${isOccupied ? 'bg-indigo-50/50 font-bold' : 'text-slate-300'}">${cellContent}</td>`;
    }

    rowHtml += `<td class="p-2 border border-slate-300 font-bold bg-slate-50 text-indigo-800 text-center text-xs">${dailyCount}</td></tr>`;
    tbody.innerHTML += rowHtml;
  });
}

window.renderIndividualTeacherSchedule = renderIndividualTeacherSchedule;

    function openReshuffleModal() {
      document.getElementById("reshuffleClassLabel").innerText = activeClass;
      document.getElementById("reshuffleDay1Select").value = activeDay;
      document.getElementById("reshuffleDay2Select").value = activeDay;
      document.getElementById("reshufflePeriod1Select").value = "1";
      document.getElementById("reshufflePeriod2Select").value = "2";
      document.getElementById("reshuffleModal").classList.remove("hidden");
    }

    function closeReshuffleModal() { document.getElementById("reshuffleModal").classList.add("hidden"); }

    function executePeriodReshuffle() {
      const d1 = document.getElementById("reshuffleDay1Select").value;
      const p1 = parseInt(document.getElementById("reshufflePeriod1Select").value);
      const d2 = document.getElementById("reshuffleDay2Select").value;
      const p2 = parseInt(document.getElementById("reshufflePeriod2Select").value);

      if (d1 === d2 && p1 === p2) { alert("වෙනස් කාලච්ඡේද දෙකක් හෝ දින දෙකක් තෝරන්න."); return; }
      const slot1 = masterSchedule.find(s => s.classId === activeClass && s.day === d1 && s.period === p1);
      const slot2 = masterSchedule.find(s => s.classId === activeClass && s.day === d2 && s.period === p2);

      if (!slot1 && !slot2) { alert("තෝරාගත් කාලච්ඡේද දෙකම හිස්ය."); return; }

      if (slot1) { slot1.day = d2; slot1.period = p2; }
      if (slot2) { slot2.day = d1; slot2.period = p1; }

      saveAllToStorage();
      closeReshuffleModal();
      renderClassTimetableGrid();
      alert(`[${DAY_LABELS[d1]} P${p1}] සහ [${DAY_LABELS[d2]} P${p2}] සාර්ථකව මාරු කරන ලදි!`);
    }

// =========================================================================
// 📅 පද්ධතියේ අද දිනය තිරයේ ප්‍රදර්ශනය කිරීම (AUTO-DETECT ID)
// =========================================================================
function setSystemDisplayDate() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  const todayStr = `${year}-${month}-${day}`; // "2026-11-11"

  const daysOfWeek = ["ඉරිදා", "සඳුදා", "අඟහරුවාදා", "බදාදා", "බ්‍රහස්පතින්දා", "සිකුරාදා", "සෙනසුරාදා"];
  const sinhalaDay = daysOfWeek[now.getDay()];
  const fullDisplayText = `${todayStr} (${sinhalaDay})`;

  // HTML එකේ තිබිය හැකි සියලුම පොදු Date IDs පරීක්ෂා කර දිනය ඇතුළත් කිරීම
  const possibleIds = [
    "reliefDayLabel",
    "currentDateDisplay",
    "todayDateDisplay",
    "currentDate",
    "todayDate",
    "headerDateDisplay",
    "headerDate",
    "reliefDateDisplay",
    "activeDateText",
    "modalCurrentDate"
  ];

  let applied = false;
  possibleIds.forEach(id => {
    const el = document.getElementById(id);
    if (el) {
      el.innerText = fullDisplayText;
      applied = true;
    }
  });

  // ඔබගේ HTML එකේ class="today-date-text" ලෙස යොදා ඇත්නම්:
  document.querySelectorAll(".today-date-text").forEach(el => {
    el.innerText = fullDisplayText;
    applied = true;
  });

  if (!applied) {
    console.warn("⚠️ දිනය පෙන්වන HTML Element එකේ ID එක හමු නොවීය. කරුණාකර HTML හි දිනය ඇති span එකට id='currentDate' ලබා දෙන්න.");
  }
}

// පිටුව Load වූ සැනින් ධාවනය කිරීම
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', setSystemDisplayDate);
} else {
  setSystemDisplayDate();
}

// =========================================================================
// 🗑️ SMART CLEAR CLASS TIMETABLE CONTROLLER (WITH CUSTOM MODAL & LOCKED CHECK)
// =========================================================================

// ගෝලීයව තාවකාලික තොරතුරු රඳවා ගැනීමට
let pendingClearClassData = null;

function clearClassTimetable(classId) {
  const select = document.getElementById("activeClassSelect") || document.getElementById("classTimetableSelectClass");
  const targetClassId = classId || (select ? select.value : null);

  if (!targetClassId) {
    alert("කරුණාකර පළමුව පන්තියක් තෝරන්න.");
    return;
  }

  const cleanCid = String(targetClassId).trim().toLowerCase();
  let scheduleList = (typeof masterSchedule !== "undefined" && Array.isArray(masterSchedule)) 
    ? masterSchedule 
    : (window.masterSchedule || []);

  const cls = (window.schoolClasses || []).find(c => 
    String(c.id).trim().toLowerCase() === cleanCid || 
    String(c.name).trim().toLowerCase() === cleanCid
  );

  const className = cls ? cls.name : targetClassId;

  // මෙම පන්තියට අයත් Slots සොයා ගැනීම
  const classSlots = scheduleList.filter(s => 
    String(s.classId).trim().toLowerCase() === cleanCid || 
    (cls && String(s.classId).trim().toLowerCase() === String(cls.name).trim().toLowerCase())
  );

  if (classSlots.length === 0) {
    alert(`[${className}] පන්තියේ කාලසටහන දැනටමත් හිස්ව පවතී.`);
    return;
  }

  const totalCount = classSlots.length;
  const lockedCount = classSlots.filter(s => Boolean(s.isLocked)).length;

  // Modal එක සඳහා තොරතුරු සැකසීම
  pendingClearClassData = {
    cleanCid,
    className,
    cls,
    targetClassId,
    classSlots
  };

  // Modal එකේ අගයන් යාවත්කාලීන කිරීම
  const classInfoEl = document.getElementById("clearModalClassInfo");
  const statsEl = document.getElementById("clearModalSlotStats");
  const chkLocked = document.getElementById("chkDeleteLockedSlots");

  if (classInfoEl) {
    classInfoEl.innerHTML = `<span class="font-bold text-indigo-700">[${className}]</span> පන්තියේ කාලසටහන ඉවත් කිරීමට සූදානම් වේ.`;
  }

  if (statsEl) {
    statsEl.innerHTML = `හමු වූ කාලච්ඡේද: <b>${totalCount}</b> කි. (අගුළු ලූ කාලච්ඡේද: <span class="text-rose-600 font-extrabold">${lockedCount}</span>)`;
  }

  // 🔴 DEFAULT RULE: අගුළු ලූ විෂයන් මැකීමට ඉඩ නොදීම (Checkbox Unchecked)
  if (chkLocked) {
    chkLocked.checked = false;
  }

  // Modal එක විවෘත කිරීම
  const modal = document.getElementById("clearClassConfirmModal");
  if (modal) {
    modal.classList.remove("hidden");
  }
}

function closeClearClassModal() {
  const modal = document.getElementById("clearClassConfirmModal");
  if (modal) {
    modal.classList.add("hidden");
  }
  pendingClearClassData = null;
}

// තහවුරු කළ පසු කාලසටහන ඉවත් කිරීම සැබෑවටම ක්‍රියාත්මක වීම
function executeClearClassTimetable() {
  if (!pendingClearClassData) return;

  const { cleanCid, className, cls, targetClassId, classSlots } = pendingClearClassData;
  const chkLocked = document.getElementById("chkDeleteLockedSlots");
  const deleteLocked = chkLocked ? chkLocked.checked : false;

  let scheduleList = (typeof masterSchedule !== "undefined" && Array.isArray(masterSchedule)) 
    ? masterSchedule 
    : (window.masterSchedule || []);

  // 1. මෙම පන්තියෙන් ඉවත් වීමට නියමිත Basket / Combined විෂයයන් හඳුනාගැනීම
  const basketSignaturesToRemove = [];
  classSlots.forEach(s => {
    if (s.isLocked && !deleteLocked) return;

    if (s.isCombined || s.isBasket || s.combinedSubjectId) {
      basketSignaturesToRemove.push({
        day: Number(s.day),
        period: Number(s.period),
        combId: s.combinedSubjectId ? String(s.combinedSubjectId).trim() : null,
        subKey: typeof cleanSubjectKey === "function" ? cleanSubjectKey(s.subject) : String(s.subject || '').trim().toLowerCase()
      });
    }
  });

  // 2. Master Schedule එක Filter කර ඉවත් කිරීම
  scheduleList = scheduleList.filter(s => {
    const isThisClass = String(s.classId).trim().toLowerCase() === cleanCid || 
      (cls && String(s.classId).trim().toLowerCase() === String(cls.name).trim().toLowerCase());

    // A. මෙම පන්තියේ Slots සඳහා:
    if (isThisClass) {
      if (s.isLocked && !deleteLocked) {
        return true; // Locked ඒවා ආරක්ෂා කරයි
      }
      return false; // ඉවත් කරයි
    }

    // B. වෙනත් පන්තිවල Slots සඳහා (Basket සම්බන්ධතා පරීක්ෂාව):
    if (basketSignaturesToRemove.length > 0 && (s.isCombined || s.isBasket || s.combinedSubjectId)) {
      const sDay = Number(s.day);
      const sPeriod = Number(s.period);
      const sCombId = s.combinedSubjectId ? String(s.combinedSubjectId).trim() : null;
      const sSubKey = typeof cleanSubjectKey === "function" ? cleanSubjectKey(s.subject) : String(s.subject || '').trim().toLowerCase();

      const matchesRemovedBasket = basketSignaturesToRemove.some(b => {
        const dayMatch = (typeof isSlotMatchingDay === "function" ? isSlotMatchingDay(sDay, b.day) : sDay === b.day);
        const periodMatch = (sPeriod === b.period);
        if (!dayMatch || !periodMatch) return false;

        if (b.combId && sCombId && b.combId === sCombId) return true;
        if (b.subKey && sSubKey && b.subKey === sSubKey) return true;
        return false;
      });

      if (matchesRemovedBasket) {
        if (s.isLocked && !deleteLocked) {
          return true; // අනෙක් පන්තියේ Locked ඒවා ආරක්ෂා කරයි
        }
        return false; // අනෙක් පන්තියේ Basket slot එකද ඉවත් කරයි
      }
    }

    return true;
  });

  // 3. මතකය සහ Storage යාවත්කාලීන කිරීම
  if (typeof masterSchedule !== "undefined") masterSchedule = scheduleList;
  window.masterSchedule = scheduleList;

  if (typeof saveAllToStorage === "function") saveAllToStorage();
  if (typeof syncToFirebase === "function") syncToFirebase();

  // Grids යාවත්කාලීන කිරීම
  if (typeof renderClassTimetableGrid === "function") renderClassTimetableGrid();
  if (typeof renderGradeTimetableGrid === "function") renderGradeTimetableGrid();
  if (typeof renderLabTimetableGrid === "function") renderLabTimetableGrid();
  if (typeof renderSubjectQuotaTray === "function") renderSubjectQuotaTray(targetClassId);

  // Modal එක වැසීම
  closeClearClassModal();
}

window.clearClassTimetable = clearClassTimetable;
window.closeClearClassModal = closeClearClassModal;
window.executeClearClassTimetable = executeClearClassTimetable;
    
//

// =========================================================================
// 🗑️ ADVANCED MULTI-SCOPE TIMETABLE RESET CONTROLLER
// (Full School, Grade/Section, or Specific Custom Classes)
// =========================================================================

function resetAllTimetables() {
  let scheduleList = (typeof masterSchedule !== "undefined" && Array.isArray(masterSchedule)) 
    ? masterSchedule 
    : (window.masterSchedule || []);

  if (scheduleList.length === 0) {
    alert("කාලසටහන දැනටමත් සම්පූර්ණයෙන්ම හිස්ව පවතී.");
    return;
  }

  const allClasses = (typeof schoolClasses !== "undefined" && Array.isArray(schoolClasses)) 
    ? schoolClasses 
    : (window.schoolClasses || []);

  // 1. ශ්‍රේණි ලැයිස්තුව Dropdown එකට පිරවීම
  const gradeSelect = document.getElementById("resetGradeSelect");
  if (gradeSelect) {
    const gradesSet = new Set();
    allClasses.forEach(c => {
      const g = (typeof cleanGradeNum === "function") ? cleanGradeNum(c.grade) : parseInt(c.grade || c.name);
      if (g) gradesSet.add(g);
    });
    const sortedGrades = Array.from(gradesSet).sort((a, b) => a - b);
    
    gradeSelect.innerHTML = sortedGrades.map(g => 
      `<option value="${g}">${g} ශ්‍රේණිය (Grade ${g})</option>`
    ).join("");
  }

  // 2. Custom Classes Checkboxes ජාලය පිරවීම
  const customGrid = document.getElementById("resetClassesCheckboxGrid");
  if (customGrid) {
    customGrid.innerHTML = allClasses.map(c => {
      const cid = String(c.id).trim();
      const cname = c.name || cid;
      return `
        <label class="flex items-center gap-1.5 p-1 hover:bg-slate-50 rounded text-xs cursor-pointer select-none">
          <input type="checkbox" value="${cid}" class="reset-class-cb text-rose-600 rounded focus:ring-rose-500 cursor-pointer" onchange="updateResetModalStats()">
          <span class="font-bold text-slate-700 truncate" title="${cname}">${cname}</span>
        </label>
      `;
    }).join("");
  }

  // පෙරනිමි සැකසුම් (Defaults)
  const defaultRadio = document.querySelector('input[name="resetScopeRadio"][value="ALL"]');
  if (defaultRadio) defaultRadio.checked = true;

  const chkLocked = document.getElementById("chkResetDeleteLocked");
  if (chkLocked) chkLocked.checked = false; // 🔴 Locked ඒවා පෙරනිමියෙන් ආරක්ෂා වේ

  handleResetScopeChange();

  // Modal විවෘත කිරීම
  const modal = document.getElementById("resetAllTimetablesModal");
  if (modal) modal.classList.remove("hidden");
}

function closeResetModal() {
  const modal = document.getElementById("resetAllTimetablesModal");
  if (modal) modal.classList.add("hidden");
}

// පරාසය (Scope Radio) වෙනස් වන විට UI මාරු කිරීම
function handleResetScopeChange() {
  const selectedScope = document.querySelector('input[name="resetScopeRadio"]:checked')?.value || "ALL";
  const gradeContainer = document.getElementById("resetGradeContainer");
  const customContainer = document.getElementById("resetCustomClassesContainer");

  if (gradeContainer) gradeContainer.classList.toggle("hidden", selectedScope !== "GRADE");
  if (customContainer) customContainer.classList.toggle("hidden", selectedScope !== "CUSTOM");

  updateResetModalStats();
}

// Custom පන්ති සියල්ල එකවර තෝරාගැනීම හෝ ඉවත් කිරීම
function toggleSelectAllResetClasses() {
  const cbs = document.querySelectorAll(".reset-class-cb");
  const btn = document.getElementById("btnToggleSelectAllClasses");
  const anyUnchecked = Array.from(cbs).some(cb => !cb.checked);

  cbs.forEach(cb => { cb.checked = anyUnchecked; });
  if (btn) btn.innerText = anyUnchecked ? "සියල්ල ඉවත් කරන්න" : "සියල්ල තෝරන්න";

  updateResetModalStats();
}

// බලපෑමට ලක්වන කාලච්ඡේද ගණන තත්‍ය කාලීනව (Real-time) ගණනය කර පෙන්වීම
function updateResetModalStats() {
  let scheduleList = (typeof masterSchedule !== "undefined" && Array.isArray(masterSchedule)) 
    ? masterSchedule 
    : (window.masterSchedule || []);

  const allClasses = (typeof schoolClasses !== "undefined" && Array.isArray(schoolClasses)) 
    ? schoolClasses 
    : (window.schoolClasses || []);

  const selectedScope = document.querySelector('input[name="resetScopeRadio"]:checked')?.value || "ALL";
  const deleteLocked = Boolean(document.getElementById("chkResetDeleteLocked")?.checked);

  let targetClassIdsSet = new Set();

  if (selectedScope === "ALL") {
    targetClassIdsSet = new Set(allClasses.map(c => String(c.id).trim().toLowerCase()));
  } else if (selectedScope === "GRADE") {
    const selectedGrade = parseInt(document.getElementById("resetGradeSelect")?.value) || 0;
    allClasses.forEach(c => {
      const g = (typeof cleanGradeNum === "function") ? cleanGradeNum(c.grade) : parseInt(c.grade || c.name);
      if (g === selectedGrade) {
        targetClassIdsSet.add(String(c.id).trim().toLowerCase());
        if (c.name) targetClassIdsSet.add(String(c.name).trim().toLowerCase());
      }
    });
  } else if (selectedScope === "CUSTOM") {
    const checkedCbs = document.querySelectorAll(".reset-class-cb:checked");
    checkedCbs.forEach(cb => {
      targetClassIdsSet.add(String(cb.value).trim().toLowerCase());
      const clsObj = allClasses.find(c => String(c.id).trim().toLowerCase() === String(cb.value).trim().toLowerCase());
      if (clsObj && clsObj.name) targetClassIdsSet.add(String(clsObj.name).trim().toLowerCase());
    });
  }

  // අදාළ Slots ගණනය
  let affectedSlots = 0;
  let lockedInScope = 0;

  scheduleList.forEach(s => {
    const scid = String(s.classId || '').trim().toLowerCase();
    if (targetClassIdsSet.has(scid)) {
      if (s.isLocked) {
        lockedInScope++;
        if (deleteLocked) affectedSlots++;
      } else {
        affectedSlots++;
      }
    }
  });

  const lblStats = document.getElementById("lblResetTotalSlots");
  if (lblStats) {
    lblStats.innerHTML = `${affectedSlots} කි. <span class="text-slate-500 font-normal">(Locked: ${lockedInScope})</span>`;
  }
}

// Reset ක්‍රියාවලිය සැබෑ ලෙසම ක්‍රියාත්මක කිරීම
function executeResetTimetables() {
  let scheduleList = (typeof masterSchedule !== "undefined" && Array.isArray(masterSchedule)) 
    ? masterSchedule 
    : (window.masterSchedule || []);

  const allClasses = (typeof schoolClasses !== "undefined" && Array.isArray(schoolClasses)) 
    ? schoolClasses 
    : (window.schoolClasses || []);

  const selectedScope = document.querySelector('input[name="resetScopeRadio"]:checked')?.value || "ALL";
  const deleteLocked = Boolean(document.getElementById("chkResetDeleteLocked")?.checked);

  // 1. ඉවත් කළ යුතු පන්ති හඳුනාගැනීම
  let targetClassIdsSet = new Set();
  let scopeLabel = "මුළු පාසලේම";

  if (selectedScope === "ALL") {
    targetClassIdsSet = new Set(allClasses.map(c => String(c.id).trim().toLowerCase()));
    allClasses.forEach(c => { if (c.name) targetClassIdsSet.add(String(c.name).trim().toLowerCase()); });
    scopeLabel = "මුළු පාසලේම සියලු පන්තිවල";
  } else if (selectedScope === "GRADE") {
    const selectedGrade = parseInt(document.getElementById("resetGradeSelect")?.value) || 0;
    allClasses.forEach(c => {
      const g = (typeof cleanGradeNum === "function") ? cleanGradeNum(c.grade) : parseInt(c.grade || c.name);
      if (g === selectedGrade) {
        targetClassIdsSet.add(String(c.id).trim().toLowerCase());
        if (c.name) targetClassIdsSet.add(String(c.name).trim().toLowerCase());
      }
    });
    scopeLabel = `${selectedGrade} ශ්‍රේණියේ සියලු පන්තිවල`;
  } else if (selectedScope === "CUSTOM") {
    const checkedCbs = document.querySelectorAll(".reset-class-cb:checked");
    if (checkedCbs.length === 0) {
      alert("කරුණාකර Reset කිරීමට අවම වශයෙන් එක් පන්තියක්වත් තෝරන්න.");
      return;
    }
    const classNames = [];
    checkedCbs.forEach(cb => {
      targetClassIdsSet.add(String(cb.value).trim().toLowerCase());
      const clsObj = allClasses.find(c => String(c.id).trim().toLowerCase() === String(cb.value).trim().toLowerCase());
      if (clsObj) {
        if (clsObj.name) targetClassIdsSet.add(String(clsObj.name).trim().toLowerCase());
        classNames.push(clsObj.name || clsObj.id);
      }
    });
    scopeLabel = `තෝරාගත් [${classNames.join(", ")}] පන්තිවල`;
  }

  // 2. අදාළ පන්තිවලින් ඉවත් වන Basket Signatures හඳුනාගැනීම (අනුබද්ධ පන්ති සමමුහුර්තව තැබීමට)
  const basketSignaturesToRemove = [];
  scheduleList.forEach(s => {
    const scid = String(s.classId || '').trim().toLowerCase();
    if (targetClassIdsSet.has(scid)) {
      if (s.isLocked && !deleteLocked) return;
      if (s.isCombined || s.isBasket || s.combinedSubjectId) {
        basketSignaturesToRemove.push({
          day: Number(s.day),
          period: Number(s.period),
          combId: s.combinedSubjectId ? String(s.combinedSubjectId).trim() : null,
          subKey: typeof cleanSubjectKey === "function" ? cleanSubjectKey(s.subject) : String(s.subject || '').trim().toLowerCase()
        });
      }
    }
  });

  // 3. Schedule List එක පෙරීම (Filter කිරීම)
  const initialLength = scheduleList.length;
  scheduleList = scheduleList.filter(s => {
    const scid = String(s.classId || '').trim().toLowerCase();
    const isTargetClass = targetClassIdsSet.has(scid);

    // A. තෝරාගත් පන්ති සඳහා
    if (isTargetClass) {
      if (s.isLocked && !deleteLocked) {
        return true; // Locked ඒවා ආරක්ෂා කරයි
      }
      return false; // ඉවත් කරයි
    }

    // B. වෙනත් පන්තිවල අනුබද්ධ Basket slots ඉවත් කිරීම
    if (basketSignaturesToRemove.length > 0 && (s.isCombined || s.isBasket || s.combinedSubjectId)) {
      const sDay = Number(s.day);
      const sPeriod = Number(s.period);
      const sCombId = s.combinedSubjectId ? String(s.combinedSubjectId).trim() : null;
      const sSubKey = typeof cleanSubjectKey === "function" ? cleanSubjectKey(s.subject) : String(s.subject || '').trim().toLowerCase();

      const matchesRemovedBasket = basketSignaturesToRemove.some(b => {
        const dayMatch = (typeof isSlotMatchingDay === "function" ? isSlotMatchingDay(sDay, b.day) : sDay === b.day);
        const periodMatch = (sPeriod === b.period);
        if (!dayMatch || !periodMatch) return false;
        if (b.combId && sCombId && b.combId === sCombId) return true;
        if (b.subKey && sSubKey && b.subKey === sSubKey) return true;
        return false;
      });

      if (matchesRemovedBasket) {
        if (s.isLocked && !deleteLocked) return true;
        return false; // අනෙක් පන්තියේ Basket slot එකද ඉවත් කරයි
      }
    }

    return true; // අනෙක් කිසිදු විෂයකට හානි නොවේ
  });

  const removedCount = initialLength - scheduleList.length;

  // 4. මතකය, LocalStorage සහ Firebase යාවත්කාලීන කිරීම
  if (typeof masterSchedule !== "undefined") masterSchedule = scheduleList;
  window.masterSchedule = scheduleList;

  if (typeof saveAllToStorage === "function") saveAllToStorage();
  if (typeof syncToFirebase === "function") syncToFirebase();

  // 5. සියලුම Grids Refresh කිරීම
  if (typeof renderGradeTimetableGrid === "function") renderGradeTimetableGrid();
  if (typeof renderClassTimetableGrid === "function") renderClassTimetableGrid();
  if (typeof renderLabTimetableGrid === "function") renderLabTimetableGrid();

  const select = document.getElementById("activeClassSelect") || document.getElementById("classTimetableSelectClass");
  if (select && select.value && typeof renderSubjectQuotaTray === "function") {
    renderSubjectQuotaTray(select.value);
  }

  closeResetModal();

  alert(`🎉 සාර්ථකයි! ${scopeLabel} කාලච්ඡේද ${removedCount} ක් සාර්ථකව Reset කරන ලදී.${!deleteLocked ? " (අගුළු ලූ කාලච්ඡේද සුරක්ෂිතව තබන ලදී)" : ""}`);
}

window.resetAllTimetables = resetAllTimetables;
window.closeResetModal = closeResetModal;
window.handleResetScopeChange = handleResetScopeChange;
window.toggleSelectAllResetClasses = toggleSelectAllResetClasses;
window.updateResetModalStats = updateResetModalStats;
window.executeResetTimetables = executeResetTimetables;
    
    
    function clearCurrentClassSchedule() {
      const select = document.getElementById("activeClassSelect") || document.getElementById("classTimetableSelectClass");
      if (!select || !select.value) {
        alert("කරුණාකර පළමුව පන්තියක් තෝරන්න.");
        return;
      }

      const classId = select.value;
      const cls = (schoolClasses || []).find(c => String(c.id) === String(classId));
      const className = cls ? cls.name : classId;

      // දැනට මෙම පන්තියට කාලච්ඡේද වෙන් කර ඇත්දැයි බැලීම
      const currentSlots = (masterSchedule || []).filter(s => String(s.classId) === String(classId));
      if (currentSlots.length === 0) {
        alert(`'${className}' පන්තියේ ඉවත් කිරීමට කාලච්ඡේද කිසිවක් වෙන් කර නොමැත.`);
        return;
      }

      const confirmed = confirm(`අවවාදයයි!\n\n'${className}' පන්තියේ දැනට සකසා ඇති සියලුම කාලච්ඡේද (${currentSlots.length}) ඉවත් කිරීමට අවශ්‍ය බව තහවුරු කරන්නද?`);
      if (!confirmed) return;

      // masterSchedule වෙතින් මෙම classId එකට අදාළ සියලු කාලච්ඡේද ඉවත් කිරීම
      masterSchedule = (masterSchedule || []).filter(s => String(s.classId) !== String(classId));

      // Firebase සහ LocalStorage වෙත සුරැකීම
      saveAllToStorage();

      // කාලසටහන සහ විෂය සංචිතය (Quota Tray) ක්ෂණිකව Re-render කිරීම
      renderClassTimetableGrid();
      if (typeof renderIndividualTeacherSchedule === "function") renderIndividualTeacherSchedule();

      alert(`සාර්ථකයි! '${className}' පන්තියේ සියලු කාලච්ඡේද ඉවත් කරන ලදි. (විෂය සංචිතය නැවත මුල් තත්ත්වයට පත් විය).`);
    }

    // 2. පාසලේ සියලුම පන්තිවල මුළු කාලසටහනම එකවර Reset කිරීම
    function clearAllMasterSchedule() {
      if (!masterSchedule || masterSchedule.length === 0) {
        alert("කාලසටහනේ ඉවත් කිරීමට කිසිදු දත්තයක් නොමැත.");
        return;
      }

      const confirmed = confirm(`බරපතල අනතුරු ඇඟවීමයි!\n\nපාසලේ සියලුම පන්තිවල සකසා ඇති මුළු කාලච්ඡේද ${masterSchedule.length} ම සම්පූර්ණයෙන්ම මැකී යනු ඇත.\n\nඔබට මුළු කාලසටහනම Reset කිරීමට අවශ්‍ය බව තහවුරුද?`);
      if (!confirmed) return;

      const doubleConfirm = prompt("මෙය ආපසු හැරවිය නොහැක! තහවුරු කිරීම සඳහා 'RESET' ලෙස English අකුරින් Type කර OK ඔබන්න:");
      if (doubleConfirm !== "RESET") {
        alert("තහවුරු කිරීම අසාර්ථකයි. කාලසටහන Reset කිරීම අවලංගු කරන ලදි.");
        return;
      }

      // සම්පූර්ණ කාලසටහනම හිස් කිරීම
      masterSchedule = [];

      // Firebase සහ LocalStorage වෙත සුරැකීම
      saveAllToStorage();

      // UI Re-render කිරීම
      renderClassTimetableGrid();
      if (typeof renderIndividualTeacherSchedule === "function") renderIndividualTeacherSchedule();

      alert("සාර්ථකයි! පාසලේ සියලුම පන්ති කාලසටහන් සම්පූර්ණයෙන්ම ඉවත් කර Reset කරන ලදි.");
    }

    window.clearCurrentClassSchedule = clearCurrentClassSchedule;
    window.clearAllMasterSchedule = clearAllMasterSchedule;


    
    function populateClassSelects() {
      const sel = document.getElementById("activeClassSelect");
      if (!sel) return;
      const currentVal = sel.value;
      sel.innerHTML = "";
      const enabledGrades = new Set(gradeSettings.filter(g => g.enabled).map(g => g.grade));
      const valid = schoolClasses.filter(c => enabledGrades.has(c.grade)).sort(v7ClassSort);
      valid.forEach(c => {
        sel.innerHTML += `<option value="${c.id}">${c.name} (${getSectionOfGrade(c.grade)})</option>`;
      });
      if (valid.some(c => c.id === currentVal)) sel.value = currentVal;
      else if (valid.length > 0) sel.value = valid[0].id;
      activeClass = sel.value || (valid[0] ? valid[0].id : "");
    }

    function populateGradeMasterSelect() {
      const sel = document.getElementById("gradeMasterSelect");
      if (!sel) return;
      const cur = sel.value;
      sel.innerHTML = "";
      gradeSettings.filter(g => g.enabled).forEach(g => {
        sel.innerHTML += `<option value="${g.grade}">Grade ${g.grade} (${g.group})</option>`;
      });
      if (cur && Array.from(sel.options).some(o => o.value === cur)) sel.value = cur;
      else if (Array.from(sel.options).some(o => o.value === "10")) sel.value = "10";
    }




    
    function renderGradeMasterGrid() {
      populateGradeMasterSelect();
      const sel = document.getElementById("gradeMasterSelect");
      if (!sel || !sel.value) return;
      const grade = parseInt(sel.value);
      const day = document.getElementById("gradeMasterDaySelect").value;
      const container = document.getElementById("gradeMasterSlotsContainer");
      if (!container) return;
      container.innerHTML = "";

      renderGradeWeeklyQuotaTracker(grade);

      for (let p = 1; p <= 8; p++) {
        const slot = gradeMasterSchedule.find(s => s.grade === grade && s.day === day && s.period === p);
        const card = document.createElement("div");
        card.className = "bg-slate-50 p-3 rounded-xl border border-slate-200 flex flex-col justify-between hover:border-indigo-400 transition";

        let contentHtml = "";
        if (slot) {
          if (slot.isBasket && slot.basketSubjects && slot.basketSubjects.length > 0) {
            contentHtml = `<div class="flex justify-between items-center mb-1.5"><span class="font-black text-indigo-700 text-xs">Period ${p}</span><span class="text-[10px] bg-purple-100 text-purple-700 px-1.5 py-0.2 rounded font-bold">Basket</span></div><div class="font-bold text-xs text-purple-900 bg-white p-2 rounded border border-purple-200">${slot.basketSubjects.map(s => `• ${s}`).join('<br>')}</div>`;
          } else if (!slot.isBasket && slot.subject) {
            contentHtml = `<div class="flex justify-between items-center mb-1.5"><span class="font-black text-indigo-700 text-xs">Period ${p}</span><span class="text-[10px] bg-emerald-100 text-emerald-800 px-1.5 py-0.2 rounded font-bold">Planned</span></div><div class="font-bold text-sm text-slate-800">${slot.subject}</div>`;
          }
        } else {
          contentHtml = `<div class="flex justify-between items-center mb-1.5"><span class="font-black text-slate-400 text-xs">Period ${p}</span><span class="text-[10px] bg-slate-200 text-slate-500 px-1.5 py-0.2 rounded">Empty</span></div><div class="text-xs text-slate-400 italic py-1">විෂයක් තෝරා නැත</div>`;
        }

        card.innerHTML = `<div>${contentHtml}</div><div class="mt-3 pt-2 border-t border-slate-200 flex gap-1"><button type="button" onclick="openGradeSlotModal(${grade}, '${day}', ${p})" class="flex-1 bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold py-1 rounded transition"><i class="fa-solid fa-pen"></i> Edit</button><button type="button" onclick="clearGradeMasterPeriod(${grade}, '${day}', ${p})" class="px-2 bg-slate-200 hover:bg-red-100 hover:text-red-600 text-slate-600 text-[11px] rounded transition"><i class="fa-solid fa-trash"></i></button></div>`;
        container.appendChild(card);
      }
    }

    function renderGradeWeeklyQuotaTracker(grade) {
      const trackerDiv = document.getElementById("gradeWeeklyQuotaStatus");
      if (!trackerDiv) return;
      trackerDiv.innerHTML = `<span class="font-bold text-indigo-900"><i class="fa-solid fa-calculator"></i> සතිපතා කාලච්ඡේද:</span>`;
      const list = curriculumSubjects.filter(c => c.grade === grade);
      if (list.length === 0) { trackerDiv.innerHTML += `<span class="text-slate-400 italic">විෂයන් ඇතුළත් කර නැත.</span>`; return; }
      list.forEach(cs => {
        const scheduled = getGradeScheduledSubjectCount(grade, cs.subject);
        const isCompleted = scheduled === cs.maxWeekly;
        const badgeClass = isCompleted ? "bg-emerald-100 text-emerald-800 border-emerald-300 font-bold" : (scheduled > cs.maxWeekly ? "bg-red-100 text-red-800 border-red-300 font-bold animate-pulse" : "bg-white text-indigo-700 border-indigo-200");
        trackerDiv.innerHTML += `<span class="px-2 py-0.5 rounded-lg text-[11px] border ${badgeClass}">${cs.subject}: <b>${scheduled}/${cs.maxWeekly}</b> ${isCompleted ? '✓' : ''}</span>`;
      });
    }

// =========================================================================
    // AUTO FILL
    // =========================================================================



// =========================================================================
// 1. ගෝලීය නීති සහ සීමාවන් (GLOBAL CONFIGURATION)
// =========================================================================
// =========================================================================
// 🌐 විෂයයන් Highlight කිරීමේ ගෝලීය තත්ත්වය සහ පාලක ශ්‍රිත (Highlight Manager)
// =========================================================================
window.activeHighlightedSubject = null;

// A. විෂයයන් දෙකක නම් සමානදැයි (Basket ද ඇතුළුව) සසඳන ශ්‍රිතය
function isMatchingSubjectName(sub1, sub2) {
  if (!sub1 || !sub2) return false;
  const s1 = String(sub1).trim().toLowerCase();
  const s2 = String(sub2).trim().toLowerCase();
  return s1 === s2 || s1.includes(s2) || s2.includes(s1);
}

// B. Highlight කිරීම සක්‍රීය / අක්‍රිය කිරීම (Toggle Highlight)
function toggleSubjectHighlight(subjectName) {
  if (!subjectName) return;
  const cleanTarget = String(subjectName).trim();

  // දැනටමත් Highlight වී ඇත්නම් ඉවත් කරයි, නැතහොත් නව විෂය සක්‍රිය කරයි
  if (window.activeHighlightedSubject && isMatchingSubjectName(window.activeHighlightedSubject, cleanTarget)) {
    window.activeHighlightedSubject = null;
  } else {
    window.activeHighlightedSubject = cleanTarget;
  }

  // Grid එක සහ Tray එක ක්ෂණිකව Refresh කිරීම
  const select = document.getElementById("activeClassSelect") || document.getElementById("classTimetableSelectClass");
  const selectedClassId = select ? select.value : null;

  if (typeof renderClassTimetableGrid === "function") {
    renderClassTimetableGrid();
  }
  if (selectedClassId && typeof renderSubjectQuotaTray === "function") {
    renderSubjectQuotaTray(selectedClassId);
  }
}

// C. Grid Slot එකක් ක්ලික් කළ විට ක්‍රියාත්මක වන Handler එක
function handleSlotCellClick(event, classId, day, period, subject) {
  // Slot එක තුළ විෂයක් තිබේ නම් Highlight ක්‍රියාත්මක කරයි
  if (subject && subject !== "null" && subject !== "undefined" && String(subject).trim() !== "") {
    toggleSubjectHighlight(subject);
  } else {
    // හිස් කොටුවක් නම් සාමාන්‍ය පරිදි Modal එක විවෘත කරයි
    if (typeof openTimetableSlotModal === "function") {
      openTimetableSlotModal(classId, day, period);
    }
  }
}

window.toggleSubjectHighlight = toggleSubjectHighlight;
window.handleSlotCellClick = handleSlotCellClick;

    
// =========================================================================
// 1. ගෝලීය නීති සහ සීමාවන් (GLOBAL CONFIGURATION)
// =========================================================================
// 🔴 පද්ධතියේ ගෝලීය සීමාවන් (Global Config)
var timetableConfig = window.timetableConfig || {
  priorityTeacherIds: [],
  prioritizeClassTeacher: true,
  labCapacities: {
    computer: 1,
    science: 1
  },
  fixedSchoolEvents: [],
  maxConsecutivePeriods: 4,
  breakAfterPeriod: 4
};
window.timetableConfig = timetableConfig;

let pendingAutoFillTargetClassId = null;

// 1. Modal එක විවෘත කිරීමේ ශ්‍රිතය
function openAutoFillConfigModal(targetClassId = null) {
  pendingAutoFillTargetClassId = targetClassId;
  const modal = document.getElementById("autoFillConfigModal");
  if (!modal) {
    // Modal එක නැතිනම් Default ලෙස ධාවනය කරයි
    runAutomatedTimetableGenerator('FAST', targetClassId);
    return;
  }

  // ගුරුවරුන්ගේ Checklist එක සැකසීම
  const container = document.getElementById("cfgTeachersList");
  if (container) {
    container.innerHTML = "";
    const teachers = window.teachers || [];
    if (teachers.length === 0) {
      container.innerHTML = '<span class="text-slate-400">ගුරුවරුන් ඇතුළත් කර නැත.</span>';
    } else {
      teachers.forEach(t => {
        const isChecked = (timetableConfig.priorityTeacherIds || []).includes(t.id);
        const div = document.createElement("label");
        div.className = "flex items-center gap-2 p-1.5 rounded hover:bg-white cursor-pointer transition";
        div.innerHTML = `
          <input type="checkbox" value="${t.id}" class="cfg-teacher-chk accent-indigo-600 rounded cursor-pointer" ${isChecked ? 'checked' : ''}>
          <span class="font-bold text-slate-800">${t.name}</span>
          <span class="text-[10px] text-slate-500">${t.schoolNo ? `[${t.schoolNo}]` : ''} - ${(t.subjects || []).join(', ')}</span>
        `;
        container.appendChild(div);
      });
    }
  }

  // පවතින අගයන් Form එකට පැවරීම
  const chkCT = document.getElementById("cfgPrioritizeClassTeacher");
  if (chkCT) chkCT.checked = timetableConfig.prioritizeClassTeacher !== false;

  const txtComp = document.getElementById("cfgComputerLabs");
  if (txtComp) txtComp.value = timetableConfig.labCapacities?.computer || 1;

  const txtSci = document.getElementById("cfgScienceLabs");
  if (txtSci) txtSci.value = timetableConfig.labCapacities?.science || 1;

  modal.classList.remove("hidden");
}

function closeAutoFillConfigModal() {
  const modal = document.getElementById("autoFillConfigModal");
  if (modal) modal.classList.add("hidden");
  pendingAutoFillTargetClassId = null;
}

// 2. පරිශීලකයා තෝරාගත් දත්ත ලබාගෙන Auto-Fill ධාවනය කිරීම
function applyAndExecuteAutoFill() {
  // A. Priority Teachers ලබා ගැනීම
  const checkedBoxes = document.querySelectorAll(".cfg-teacher-chk:checked");
  const selectedTeacherIds = Array.from(checkedBoxes).map(cb => cb.value);
  timetableConfig.priorityTeacherIds = selectedTeacherIds;

  // B. Class Teacher Priority
  const chkCT = document.getElementById("cfgPrioritizeClassTeacher");
  timetableConfig.prioritizeClassTeacher = chkCT ? chkCT.checked : true;

  // C. Lab Capacities
  const compCount = parseInt(document.getElementById("cfgComputerLabs")?.value) || 1;
  const sciCount = parseInt(document.getElementById("cfgScienceLabs")?.value) || 1;
  timetableConfig.labCapacities = {
    computer: compCount,
    science: sciCount
  };

  // D. Mode
  const modeRadio = document.querySelector('input[name="autoGenMode"]:checked');
  const selectedMode = modeRadio ? modeRadio.value : "FAST";

  const targetCid = pendingAutoFillTargetClassId;
  closeAutoFillConfigModal();

  // එන්ජිම ධාවනය කිරීම
  runAutomatedTimetableGenerator(selectedMode, targetCid);
}
    
/////////////////////////////////////////////////////////////////////
    
// =========================================================================
// 2. ආගමික විෂයන් හඳුනාගැනීමේ ශ්‍රිතය (RELIGIOUS SUBJECT DETECTOR)
// =========================================================================
function isReligiousSubject(subjectName) {
  if (!subjectName) return false;
  const s = String(subjectName).trim().toLowerCase();
  return s.includes("ධර්ම") || s.includes("ආගම") || s.includes("බුද්ධ") || 
         s.includes("ඉස්ලාම්") || s.includes("හින්දු") || s.includes("ක්‍රිස්තියානි") || 
         s.includes("කතෝලික") || s.includes("buddhism") || s.includes("islam") || 
         s.includes("hindu") || s.includes("christian") || s.includes("catholic") || 
         s.includes("religion");
}


// 🔴 විෂයයකට අදාළ Lab වර්ගය හඳුනාගැනීම
function getRequiredLabType(subject) {
  const s = String(subject || '').toLowerCase();
  if (s.includes("ict") || s.includes("පරිගණක") || s.includes("තොරතුරු")) return "computer";
  if (s.includes("science") || s.includes("විද්‍යා")) return "science";
  return null; // සාමාන්‍ය පන්ති කාමර
}

    
// =========================================================================
// 2. කාලච්ඡේද කොටස් වෙන් කිරීමේ ශ්‍රිතය (SMART CHUNKING)
// =========================================================================
function calculateSubjectChunks(totalPeriods, type = "single") {
  totalPeriods = Number(totalPeriods);
  const chunks = [];
  const cleanType = String(type || '').trim().toLowerCase();

  if (cleanType === "double") {
    let remaining = totalPeriods;
    while (remaining >= 2) {
      chunks.push(2);
      remaining -= 2;
    }
    if (remaining === 1) {
      chunks.push(1);
    }
  } else {
    // Single වර්ගය: දින 5ට වඩා වැඩි නම් එකම දින දෙවරක් යාම වැළැක්වීමට Doubles මිශ්‍ර කරයි
    if (totalPeriods <= 5) {
      for (let i = 0; i < totalPeriods; i++) chunks.push(1);
    } else if (totalPeriods === 6) {
      chunks.push(2, 1, 1, 1, 1);
    } else if (totalPeriods === 7) {
      chunks.push(2, 2, 1, 1, 1);
    } else if (totalPeriods >= 8) {
      chunks.push(2, 2, 2, 1, 1);
    }
  }
  return chunks;
}

// =========================================================================
// 4. මනෝවිද්‍යාත්මක ඇගයීම් ලකුණු (PEDAGOGICAL SCORER)
// =========================================================================
// =========================================================================
// 🧠 නවීකරණය කළ මනෝවිද්‍යාත්මක, LAB & පන්තිභාර ගුරු ප්‍රමුඛතා ශ්‍රිතය
// (Pedagogical, Psychological, Lab Balancing & Basket Snap Scoring)
// =========================================================================
function getPedagogicalScore(subjectOrTask, day, startPeriod, existingSlotsForClass = [], clsObjOrSchedule = null, optionalFullSchedule = null) {
  // -----------------------------------------------------------------------
  // 1. පරාමිතිය String හෝ Task Object වුවද ආරක්ෂිතව විග්‍රහ කිරීම
  // -----------------------------------------------------------------------
  let subject = "";
  let teacherId = null;
  let classId = null;
  let grade = null;
  let isBasket = false;
  let combinedSubjectId = null;
  let chunkSize = 1;

  if (typeof subjectOrTask === "object" && subjectOrTask !== null) {
    subject = subjectOrTask.subject || "";
    teacherId = subjectOrTask.teacherId || null;
    classId = subjectOrTask.classId || null;
    grade = subjectOrTask.grade || null;
    isBasket = Boolean(subjectOrTask.isBasket);
    combinedSubjectId = subjectOrTask.combinedSubjectId || null;
    chunkSize = Number(subjectOrTask.chunkSize) || 1;
  } else {
    subject = String(subjectOrTask || "");
  }

  const sub = subject.toLowerCase();
  let score = 100;

  // -----------------------------------------------------------------------
  // 2. පන්ති වස්තුව (clsObj) සහ මුළු කාලසටහන (fullSchedule) හඳුනාගැනීම
  // -----------------------------------------------------------------------
  let clsObj = null;
  let fullSchedule = null;

  if (Array.isArray(clsObjOrSchedule)) {
    fullSchedule = clsObjOrSchedule;
  } else if (typeof clsObjOrSchedule === "object" && clsObjOrSchedule !== null) {
    clsObj = clsObjOrSchedule;
  }

  if (Array.isArray(optionalFullSchedule)) {
    fullSchedule = optionalFullSchedule;
  } else if (!fullSchedule && typeof masterSchedule !== "undefined" && Array.isArray(masterSchedule)) {
    fullSchedule = masterSchedule;
  } else if (!fullSchedule && Array.isArray(window.masterSchedule)) {
    fullSchedule = window.masterSchedule;
  }

  if (!clsObj && classId && Array.isArray(window.schoolClasses)) {
    clsObj = window.schoolClasses.find(c => 
      String(c.id).trim().toLowerCase() === String(classId).trim().toLowerCase() ||
      String(c.name).trim().toLowerCase() === String(classId).trim().toLowerCase()
    );
  }

  // -----------------------------------------------------------------------
  // 🔴 3. පන්තිභාර ගුරු ප්‍රමුඛතාව (Class Teacher Priority)
  // -----------------------------------------------------------------------
  const shouldPrioritizeCT = typeof timetableConfig !== "undefined" 
    ? timetableConfig.prioritizeClassTeacher !== false 
    : true;

  if (shouldPrioritizeCT && clsObj && clsObj.classTeacherId && teacherId) {
    const isClassTeacher = String(clsObj.classTeacherId).trim().toLowerCase() === String(teacherId).trim().toLowerCase();
    
    // සඳුදා (day 0) 1 වන කාලච්ඡේදය පන්තිභාර ගුරුට ලබා දීමට ඉහළම ප්‍රමුඛතාව (+250)
    if (isClassTeacher && Number(day) === 0 && Number(startPeriod) === 1) {
      score += 250;
    }

    // සිකුරාදා (day 4) අවසන් කාලච්ඡේදය (Period 8) පන්තිභාර ගුරුට පන්ති කාමර කළමනාකරණය සඳහා (+40)
    if (isClassTeacher && Number(day) === 4 && Number(startPeriod) === 8) {
      score += 40;
    }
  }

  // -----------------------------------------------------------------------
  // 🔴 4. COMBINED / BASKET විෂයන් සමමුහුර්ත වීම (Basket Snap Bonus)
  // -----------------------------------------------------------------------
  // වෙනත් අනුබද්ධ පන්තියක මෙම Basket එක දැනටමත් මෙම වේලාවට දමා ඇත්නම් ඊට සම්බන්ධ වීමට උපරිම ලකුණු
  if (isBasket && fullSchedule) {
    const matchesExistingBasket = fullSchedule.some(s => 
      s && s.isCombined && 
      ((combinedSubjectId && s.combinedSubjectId === combinedSubjectId) || s.subject === subject) &&
      Number(s.day) === Number(day) && 
      Number(s.period) === Number(startPeriod)
    );
    if (matchesExistingBasket) {
      score += 350; // අනුබද්ධ පන්ති එකම කාලච්ඡේදයට snap වේ
    }
  }

  // -----------------------------------------------------------------------
  // 🔴 5. විද්‍යාගාර (LAB) සතිය පුරා විසිරුවා හැරීම (Lab Balancing Heuristic)
  // -----------------------------------------------------------------------
  const targetLab = (typeof getRequiredLabForClassSubject === "function")
    ? getRequiredLabForClassSubject(subject, grade)
    : null;

  if (targetLab && fullSchedule) {
    // එම දිනයේ පාසලේ මෙම Lab එක දැනට භාවිත වන වාර ගණන
    const labUsageCount = fullSchedule.filter(s => 
      s && s.labId === targetLab.id && normalizeDayNumber(s.day) === normalizeDayNumber(day)
    ).length;

    // දිනකට lab එක වැඩිපුර පාවිච්චි වී ඇත්නම් ලකුණු අඩු කර අඩුවෙන් පාවිච්චි වන දිනවලට විසුරුවයි
    score -= (labUsageCount * 25);

    // විද්‍යාගාර ප්‍රායෝගික ක්‍රියාකාරකම් සිකුරාදා අවසන් කාලච්ඡේදයට (Period 8) නොයැවීම
    if (Number(day) === 4 && startPeriod >= 7) {
      score -= 40;
    }
  }

  // -----------------------------------------------------------------------
  // 6. බර විෂයන් (Heavy Cognitive Subjects: ගණිතය, විද්‍යාව, ඉංග්‍රීසි, සිංහල, ICT)
  // -----------------------------------------------------------------------
  const isHeavy = sub.includes("math") || sub.includes("ගණිත") || 
                  sub.includes("science") || sub.includes("විද්‍යා") || 
                  sub.includes("english") || sub.includes("ඉංග්‍රීසි") ||
                  sub.includes("sinhala") || sub.includes("සිංහල") ||
                  sub.includes("ict") || sub.includes("තොරතුරු") ||
                  sub.includes("history") || sub.includes("ඉතිහාස") ||
                  sub.includes("commerce") || sub.includes("වාණිජ");

  if (isHeavy) {
    // උදෑසන මනස ප්‍රබෝධමත්ව ඇති 1, 2, 3 කාලච්ඡේද සඳහා වැඩි ප්‍රමුඛතාව
    if (startPeriod <= 3) score += 50;
    if (startPeriod === 4) score += 20;

    // විවේකයෙන් පසු 5 වන කාලච්ඡේදය මඟහැරීමට (කම්මැලිකම නිසා)
    if (startPeriod === 5) score -= 40;

    // සිකුරාදා සවස 6, 7, 8 කාලච්ඡේද වලට දැමීම දැඩිව සීමා කිරීම
    if (Number(day) === 4 && startPeriod >= 6) score -= 60;
  }

  // -----------------------------------------------------------------------
  // 7. සැහැල්ලු / ප්‍රායෝගික විෂයන් (Light Subjects: සෞන්දර්ය, PTS, සෞඛ්‍ය)
  // -----------------------------------------------------------------------
  const isLight = sub.includes("art") || sub.includes("චිත්‍ර") || 
                  sub.includes("music") || sub.includes("සංගීත") || 
                  sub.includes("dance") || sub.includes("නැටුම්") || 
                  sub.includes("health") || sub.includes("සෞඛ්‍ය") || 
                  sub.includes("pts") || sub.includes("නාට්‍ය") ||
                  sub.includes("drama") || sub.includes("physical") ||
                  sub.includes("ශාරීරික");

  if (isLight) {
    // විවේකයෙන් පසු (5 වන කාලච්ඡේදය) සහ සවස කාලච්ඡේද සඳහා ප්‍රමුඛතාව
    if (startPeriod === 5) score += 60;
    if (startPeriod >= 6) score += 40;

    // උදෑසන 1 වන කාලච්ඡේදයට වැටීම අවම කිරීමට
    if (startPeriod === 1) score -= 30;
  }

  // -----------------------------------------------------------------------
  // 🔴 8. විෂයන් දින 5 පුරා විහිදී යාම සහ වෙන් වූ කාලච්ඡේද (Split) වැළැක්වීම
  // -----------------------------------------------------------------------
  if (Array.isArray(existingSlotsForClass) && existingSlotsForClass.length > 0) {
    const sKey = typeof cleanSubjectKey === "function" ? cleanSubjectKey(subject) : sub.trim();
    
    // අදාළ දිනයේ දැනටමත් මෙම විෂය යොදා ඇති කාලච්ඡේද අංක ලබා ගැනීම
    const existingPeriodsToday = [];
    existingSlotsForClass.forEach(s => {
      const existingKey = typeof cleanSubjectKey === "function" 
        ? cleanSubjectKey(s.subject) 
        : String(s.subject || '').trim().toLowerCase();
      
      const isMatch = (existingKey === sKey) || 
                      (isBasket && s.isCombined && (s.combinedSubjectId === combinedSubjectId || s.subject === subject));
      
      if (isMatch && Number(s.day) === Number(day)) {
        existingPeriodsToday.push(Number(s.period));
      }
    });

    if (existingPeriodsToday.length > 0) {
      // ද්විත්ව කාලච්ඡේදයක් සාදන්නේදැයි බැලීම (යාබදව වැටෙන්නේ නම් පමණක් අවසර දීම)
      const isAdjacent = existingPeriodsToday.some(p => Math.abs(startPeriod - p) === 1);
      const isCrossingInterval = (startPeriod === 4 && existingPeriodsToday.includes(5)) || 
                                 (startPeriod === 5 && existingPeriodsToday.includes(4));

      if (isAdjacent && !isCrossingInterval && existingPeriodsToday.length === 1 && chunkSize === 1) {
        // ද්විත්ව කාලච්ඡේදයක් සම්පූර්ණ කිරීම සඳහා සුදුසුයි
        score += 30;
      } else {
        // ⚠️ උදේ 1 සහ සවස 5 වැනි වෙන් වූ (Split/Isolated) කාලච්ඡේද හැදීම දැඩිව වළකයි
        score -= 120;
      }
    }
  }

  // -----------------------------------------------------------------------
  // 9. පළමු කාලච්ඡේදයේ ඒකාකාරී බව වැළැක්වීම (Period 1 Variety)
  // -----------------------------------------------------------------------
  if (Number(startPeriod) === 1 && Array.isArray(existingSlotsForClass)) {
    const alreadyP1 = existingSlotsForClass.some(s => {
      const existingKey = typeof cleanSubjectKey === "function" 
        ? cleanSubjectKey(s.subject) 
        : String(s.subject || '').trim().toLowerCase();
      const sKey = typeof cleanSubjectKey === "function" ? cleanSubjectKey(subject) : sub.trim();
      return Number(s.period) === 1 && existingKey === sKey;
    });

    if (alreadyP1) {
      score -= 75; // වෙනත් දිනයක 1 වන කාලච්ඡේදයේ ඇත්නම් නැවත 1 ට වැටීම වළකයි
    }
  }

  return score;
}

window.getPedagogicalScore = getPedagogicalScore;

// V30: soft preferences shared by FAST, FILL_REMAINING and the advanced solver.
function v30TaskTeachers(task,day) {
  if (!task.isBasket) return advTaskIds(task,day);
  const plan=unifiedBasketPlan(task,day);
  return plan?advIds([...plan.values()].flatMap(items=>items.flatMap(advSlotIds))):[];
}
function v30Priority(task) {
  const selected=new Set(advIds(timetableConfig.priorityTeacherIds).map(advKey));
  return [0,1,2,3,4].some(d=>v30TaskTeachers(task,d).some(id=>selected.has(advKey(id))))?1:0;
}
function v30Preference(task,day,period,schedule) {
  const ids=new Set(v30TaskTeachers(task,day).map(advKey));
  const selected=new Set(advIds(timetableConfig.priorityTeacherIds).map(advKey));
  const cids=task.isBasket?(task.linkedClassIds||[task.classId]):[task.classId];
  const classes=cids.map(advClass).filter(Boolean);
  let score=0;
  if(timetableConfig.prioritizeClassTeacher!==false && period<=2) {
    const plan=task.isBasket?unifiedBasketPlan(task,day):null;
    for(const cls of classes) {
      const local=plan?advIds((plan.get(advKey(cls.id))||[]).flatMap(advSlotIds)): [...ids];
      if(local.some(id=>advKey(id)===advKey(cls.classTeacherId))) score+=period===1?180:145;
    }
  }
  if([...ids].some(id=>selected.has(id))) score+=period<=4?35:15;
  const grades=new Set(classes.map(c=>cleanGradeNum(c.grade)));
  const groups=new Set(classes.map(c=>getSectionOfGrade(c.grade)));
  for(const slot of schedule) {
    if(normalizeDayNumber(slot.day)!==normalizeDayNumber(day) || !advSlotIds(slot).some(id=>ids.has(advKey(id))))continue;
    const p=Number(slot.period), end=period+Number(task.chunkSize||1)-1;
    // Only consecutive teaching periods in the same half-day imply a tight transfer.
    if(!((p===period-1 && period!==5)||(p===end+1 && p!==5)))continue;
    const cls=advClass(slot.classId);if(!cls)continue;
    if(grades.has(cleanGradeNum(cls.grade)))score+=95;
    else if(groups.has(getSectionOfGrade(cls.grade)))score+=25;
    else score-=120;
  }
  return score;
}

    
// =========================================================================
// 5. වලංගුතා පරීක්ෂාව (INTERVAL, CLASH, RELIGIOUS & CONSECUTIVE VALIDATION)
// =========================================================================

// =========================================================================
// 🛡️ ZERO-DAY AWARE & CONTIGUOUS PLACEMENT VALIDATOR
// =========================================================================
function isPlacementValid(scheduleList, task, day, startPeriod, isSingleClass = false) {
  const chunkSize = Number(task.chunkSize) || 1;
  const cleanCid = String(task.classId || '').trim().toLowerCase();
  const subKey = typeof cleanSubjectKey === "function" ? cleanSubjectKey(task.subject) : String(task.subject || '').trim().toLowerCase();
  const validTid = (task.teacherId && task.teacherId !== "NONE" && task.teacherId !== "EXCLUDED") ? String(task.teacherId).trim().toLowerCase() : null;

  const cfg = window.timetableConfig || {};
  const advanced = !task.isBasket && advRule(advClass(task.classId),task.subject)?.enabled;
  const requiredIds = task.isBasket ? [] : advTaskIds(task,day);
  if (advanced && !advRegistered(requiredIds)) return false;
  if (!task.isBasket && coreCount(coreSubject(advClass(task.classId),task.subject))>1 && !advanced && requiredIds.length>0) return false;
  if (!task.isBasket && requiredIds.some(id => scheduleList.some(s => normalizeDayNumber(s.day) === normalizeDayNumber(day) && Number(s.period) >= startPeriod && Number(s.period) < startPeriod + chunkSize && advHasTeacher(s,id)))) return false;

  // 1. කාලච්ඡේද සීමා (1-8) සහ විවේකයේ නීතිය (4 සහ 5 යා වීම වැළැක්වීම)
  if (startPeriod + chunkSize - 1 > 8) return false;

  if (startPeriod < 1 || (startPeriod <= 4 && startPeriod + chunkSize - 1 >= 5)) return false;

  const targetPeriods = [];
  for (let offset = 0; offset < chunkSize; offset++) {
    targetPeriods.push(startPeriod + offset);
  }

  const parallelGroups=advParallelGroups(advClass(task.classId),task.subject,day);
  if(advanced && advRule(advClass(task.classId),task.subject)?.mode==='PARALLEL_MEDIUM' && (!parallelGroups.length||!advRoomFree(scheduleList,parallelGroups,day,targetPeriods)))return false;
  // 2. පාසල් පොදු ඉසව් (Fixed Events)
  for (let p of targetPeriods) {
    if ((cfg.fixedSchoolEvents || []).some(e => Number(e.day) === Number(day) && Number(e.period) === Number(p))) {
      return false;
    }
  }

  // 3. ආගමික විෂය නීති
  if (typeof isReligiousSubject === "function" && [task.subject,...(task.basketSubjects||[])].some(isReligiousSubject)) {
    for (let p of targetPeriods) {
      if (p === 6) return false;
      if (Number(day) === 4 && (p === 7 || p === 8)) return false;
    }
  }

  // 4. විද්‍යාගාර (LAB) - ද්විත්ව/ප්‍රායෝගික සඳහා පමණි
  const targetLab = (typeof getRequiredLabForClassSubject === "function" && (chunkSize >= 2 || task.isPractical))
    ? getRequiredLabForClassSubject(task.subject, task.grade)
    : null;

  if (targetLab) {
    if (!advRoomFree(scheduleList,[{roomId:targetLab.id}],day,targetPeriods) && scheduleList.some(s=>normalizeDayNumber(s.day)===normalizeDayNumber(day)&&targetPeriods.includes(Number(s.period))&&advSlotGroups(s).some(g=>advKey(g.roomId)===advKey(targetLab.id)))) return false;
    const maxCapacity = Number(targetLab.capacity) || 1;
    const labType=getRequiredLabType(task.subject);
    const configuredCap=Number(cfg.labCapacities?.[labType]);
    if(labType && configuredCap>0) {
      for(const p of targetPeriods) {
        const occupied=new Set(scheduleList.filter(s=>normalizeDayNumber(s.day)===normalizeDayNumber(day)&&Number(s.period)===p&&s.labId&&getRequiredLabType(s.subject)===labType).map(s=>advKey(s.classId)));
        if(occupied.size+(task.isBasket?(task.linkedClassIds||[task.classId]).length:1)>configuredCap)return false;
      }
    }
    for (let p of targetPeriods) {
      const occupyingClasses = new Set();
      scheduleList.forEach(s => {
        if (normalizeDayNumber(s.day) === normalizeDayNumber(day) && Number(s.period) === Number(p) && (s.labId === targetLab.id || advSlotGroups(s).some(g=>advKey(g.roomId)===advKey(targetLab.id)))) {
          const sCid = String(s.classId).trim().toLowerCase();
          const isSameBasket = task.isBasket && s.isCombined && (
            (s.combinedSubjectId && s.combinedSubjectId === task.combinedSubjectId) ||
            (s.subject === task.subject)
          );
          if (sCid !== cleanCid && !isSameBasket) {
            occupyingClasses.add(sCid);
          }
        }
      });
      if (occupyingClasses.size >= maxCapacity) return false;
    }
  }

  // -----------------------------------------------------------------------
  // 🔴 5. එම දිනයේ මෙම විෂය දැනටමත් තිබේදැයි නිවැරදිව පරීක්ෂා කිරීම
  // -----------------------------------------------------------------------
  const linkedIds = task.isBasket ? (task.linkedClassIds || [task.classId]) : [task.classId];
  for (const cid of linkedIds) {
    const existing = new Set(scheduleList.filter(s =>
      advKey(advClass(s.classId)?.id || s.classId) === advKey(advClass(cid)?.id || cid) &&
      normalizeDayNumber(s.day) === normalizeDayNumber(day) &&
      (task.isBasket ? s.isCombined && (task.combinedSubjectId ? s.combinedSubjectId === task.combinedSubjectId : s.subject === task.subject) : !s.isCombined && cleanSubjectKey(s.subject) === subKey)
    ).map(s => Number(s.period)));
    const merged = [...new Set([...existing,...targetPeriods])].sort((a,b)=>a-b);
    const dailyLimit = task.dailyLimit || Math.max(2,chunkSize);
    if (merged.length > dailyLimit || merged.some((p,i)=>i>0 && (p!==merged[i-1]+1 || p===5))) return false;
  }
  // Preserve the existing 35-period teacher allowance in generated timetables.
  const plan = task.isBasket ? unifiedBasketPlan(task,day) : null;
  if (task.isBasket && !plan) return false;
  const ids = task.isBasket ? advIds([...plan.values()].flatMap(items=>items.flatMap(advSlotIds))) : requiredIds;
  for (const id of ids) {
    const teacher = (teachers||[]).find(t=>advKey(t.id)===advKey(id));
    if (!teacher || teacher.isActive===false) return false;
    if (!teacher.allowOver35) {
      const occupied = new Set(scheduleList.filter(s=>advHasTeacher(s,id)).map(s=>normalizeDayNumber(s.day)+':'+Number(s.period)));
      targetPeriods.forEach(p=>occupied.add(normalizeDayNumber(day)+':'+p));
      if (occupied.size>35) return false;
    }
  }

  // -----------------------------------------------------------------------
  // 6. BASKET / COMBINED පරීක්ෂාව
  // -----------------------------------------------------------------------
  if (task.isBasket) {
    // Tasks represent NEW periods; a retained or previously generated slot must not satisfy them twice.
    const linked = new Set((task.linkedClassIds||[task.classId]).map(cid=>advKey(advClass(cid)?.id||cid)));
    if(scheduleList.some(s=>linked.has(advKey(advClass(s.classId)?.id||s.classId))&&normalizeDayNumber(s.day)===normalizeDayNumber(day)&&targetPeriods.includes(Number(s.period))))return false;
    return unifiedBasketValid(scheduleList,task,day,targetPeriods);
  }

  // -----------------------------------------------------------------------
  // 7. සාමාන්‍ය තනි විෂයන් පරීක්ෂාව
  // -----------------------------------------------------------------------
  for (let p of targetPeriods) {
    const isOccupied = scheduleList.some(s => 
      String(s.classId).trim().toLowerCase() === cleanCid &&
      normalizeDayNumber(s.day) === normalizeDayNumber(day) &&
      Number(s.period) === Number(p)
    );
    if (isOccupied) return false;

    if (validTid && !advanced) {
      const isTeacherBusy = scheduleList.some(s => {
        if (normalizeDayNumber(s.day) !== normalizeDayNumber(day) || Number(s.period) !== Number(p)) return false;
        if (s.teacherId && String(s.teacherId).trim().toLowerCase() === validTid) return true;
        if (Array.isArray(s.basketItems) && s.basketItems.some(b => b.teacherId && String(b.teacherId).trim().toLowerCase() === validTid)) {
          return true;
        }
        return false;
      });
      if (isTeacherBusy) return false;
    }
  }

  return true;
}

window.isPlacementValid = isPlacementValid;




// =========================================================================
// 7. ප්‍රධාන AUTO-FILL එන්ජිම (BOUNDED CSP BACKTRACKING)
// =========================================================================

// =========================================================================
// 🚀 ZERO-DAY PRIORITY ENFORCED AUTOMATED GENERATOR
// =========================================================================
// Expand the selected scope transitively, without touching unrelated classes.
function expandAutoFillScope(allClasses, targetClassId) {
  const selected = new Set(allClasses.filter(c=>[c.id,c.name].some(v=>advKey(v)===advKey(targetClassId))).map(c=>advKey(c.id)));
  let changed=true;
  while(changed){
    changed=false;
    const add=c=>{const id=advKey(c.id);if(!selected.has(id)){selected.add(id);changed=true;}};
    for(const cls of allClasses.filter(c=>selected.has(advKey(c.id)))){
      for(const [key,group] of Object.entries(cls.combinedSubjectGroups||{})){
        if(!group||group==='none'||advKey(getAssignedTeacherIdForClass(cls,key))==='excluded')continue;
        allClasses.filter(c=>cleanGradeNum(c.grade)===cleanGradeNum(cls.grade)&&c.combinedSubjectGroups?.[key]===group&&advKey(getAssignedTeacherIdForClass(c,key))!=='excluded').forEach(add);
      }
      for(const comb of (window.combinedCurriculumSubjects||window.combinedSubjects||[])){
        if(cleanGradeNum(comb.grade)!==cleanGradeNum(cls.grade))continue;
        const members=advIds(comb.targetClassIds||comb.classes||[]).map(advClass).filter(Boolean);
        if(members.includes(cls))members.forEach(add);
      }
    }
  }
  return allClasses.filter(c=>selected.has(advKey(c.id)));
}

// V5: reversible indexes. The legacy validator still decides every legal placement.
function v5ScheduleIndex(initial) {
  const byTime=new Map(), byClass=new Map(), byTeacher=new Map();
  const metadata=new WeakMap();
  const cid=id=>advKey(advClass(id)?.id||id);
  const time=(d,p)=>normalizeDayNumber(d)+':'+Number(p);
  function meta(s){if(!metadata.has(s))metadata.set(s,{time:time(s.day,s.period),cls:cid(s.classId),ids:advSlotIds(s).map(advKey)});return metadata.get(s);}
  function change(map,k,s,add){if(add){if(!map.has(k))map.set(k,new Set());map.get(k).add(s);}else{const a=map.get(k);if(a){a.delete(s);if(!a.size)map.delete(k);}}}
  function update(s,add){const m=meta(s);change(byTime,m.time,s,add);change(byClass,m.cls,s,add);m.ids.forEach(id=>change(byTeacher,id,s,add));}
  initial.forEach(s=>update(s,true));
  const info=new WeakMap();
  function taskInfo(t,d){let a=info.get(t);if(!a){a=new Map();info.set(t,a);}if(!a.has(d)){const plan=t.isBasket?unifiedBasketPlan(t,d):null;const ids=t.isBasket?(plan?advIds([...plan.values()].flatMap(items=>items.flatMap(advSlotIds))):[]):advTaskIds(t,d);a.set(d,{ids:ids.map(advKey),classes:(t.isBasket?(t.linkedClassIds||[t.classId]):[t.classId]).map(cid)});}return a.get(d);}
  function relevant(t,d,p){const m=taskInfo(t,d), out=new Set();const take=a=>{if(a)for(const s of a)out.add(s);};for(let i=0;i<t.chunkSize;i++)take(byTime.get(time(d,p+i)));m.classes.forEach(c=>take(byClass.get(c)));m.ids.forEach(id=>take(byTeacher.get(id)));return [...out];}
  function quickFree(t,d,p){const m=taskInfo(t,d);if(p<1||p+t.chunkSize-1>8||(p<=4&&p+t.chunkSize-1>=5))return false;for(let i=0;i<t.chunkSize;i++){for(const s of byTime.get(time(d,p+i))||[]){const x=meta(s);if(m.classes.includes(x.cls)||x.ids.some(id=>m.ids.includes(id)))return false;}}return true;}
  return {add:s=>update(s,true),remove:s=>update(s,false),relevant,quickFree,classSlots:id=>[...(byClass.get(cid(id))||[])],timeSlots:(d,p)=>[...(byTime.get(time(d,p))||[])]};
}
let v5GenerationActive=false;
function v5Progress(total){
  const el=document.createElement('div');el.style.cssText='position:fixed;inset:0;z-index:10000;background:#0f172acc;display:flex;align-items:center;justify-content:center;padding:16px';
  el.innerHTML='<div style="background:white;color:#172554;border-radius:16px;padding:24px;width:min(460px,100%);font:14px sans-serif"><strong>Timetable Generator V6</strong><p data-status>Preparing...</p><progress style="width:100%" max="100" value="0"></progress><p>Best candidate tasks (not saved until confirmed)</p><button type="button" style="background:#be123c;color:white;padding:10px 18px;border-radius:8px">Cancel</button></div>';
  let cancelled=false;el.querySelector('button').onclick=()=>{cancelled=true;el.querySelector('[data-status]').textContent='Cancelling…';};document.body.appendChild(el);
  return {get cancelled(){return cancelled;},update(mode,n,depth){el.querySelector('[data-status]').textContent=mode+' | '+n.toLocaleString()+' iterations | '+Math.max(0,depth)+' / '+total+' tasks';el.querySelector('progress').value=100*Math.max(0,depth)/Math.max(1,total);},close(){el.remove();}};
}
async function runAutomatedTimetableGenerator(mode = "FAST", targetClassId = null) {
  const fillRemaining=mode==="FILL_REMAINING";
  const fastMode=fillRemaining||mode==="FAST";
  if(v5GenerationActive){alert("Generator already running.");return;}
  let scheduleList = (typeof masterSchedule !== "undefined" && Array.isArray(masterSchedule)) 
    ? masterSchedule 
    : (window.masterSchedule || []);

  const allClasses = (typeof schoolClasses !== "undefined" && Array.isArray(schoolClasses)) 
    ? schoolClasses 
    : (window.schoolClasses || []);

  const isSingleClass = Boolean(targetClassId);
  let targetClasses = isSingleClass ? expandAutoFillScope(allClasses, targetClassId) : [...allClasses];
  if (!targetClasses.length) { alert("කරුණාකර පළමුව පන්තියක් තෝරන්න."); return; }
  if (isSingleClass && targetClasses.length > 1 && !confirm(
    'Combined Group නිසා පහත පන්ති එකට සකස් කළ යුතුය: '+targetClasses.map(c=>c.name||c.id).join(', ')+
    (fillRemaining?'\nපවතින සියලු වාර ආරක්ෂා වේ. හිස් වාර පමණක් පිරවීමට ඉදිරියට යන්නද?':'\nLocked periods වෙනස් නොවේ. මෙම පන්තිවල අනෙක් කාලච්ඡේද නැවත සකස් වේ. ඉදිරියට යන්නද?'))) return;
  const scope = new Set(targetClasses.map(c=>advKey(c.id)));
  // V30: retained slots are read-only; legacy medium metadata is checked below, not rewritten.
  const workingSchedule = scheduleList.filter(s=>fillRemaining || !scope.has(advKey(advClass(s.classId)?.id||s.classId)) || Boolean(s.isLocked));
  if (!isSingleClass) targetClasses.sort((a,b)=>cleanGradeNum(b.grade)-cleanGradeNum(a.grade));

  // 2. Task Queue එක සැකසීම
  let taskQueue; try { taskQueue = buildTimetableTaskQueue(targetClasses, workingSchedule); } catch(e) { alert(e.message); return; }
  if (workingSchedule.some(s=>{const cls=advClass(s.classId);if(Object.values(s.basketItems||{}).length)return Object.values(s.basketItems).some(b=>{const r=advRule(cls,b.subject);if(!r?.enabled)return false;const expected=resolveTeachersForDay(cls,b.subject,s.day);const actual=advSlotGroups(b).length?advSlotGroups(b):(Object.values(s.basketItems).length===1?advSlotGroups(s):[]);return !advRegistered(expected)||advSlotIds(b).map(advKey).sort().join(',')!==expected.map(advKey).sort().join(',')||(r.mode==='PARALLEL_MEDIUM'&&JSON.stringify(actual)!==JSON.stringify(advParallelGroups(cls,b.subject,s.day)));});const rule=advRule(cls,s.subject);return rule?.enabled && ((rule.mode==='PARALLEL_MEDIUM' && JSON.stringify(advSlotGroups(s))!==JSON.stringify(advParallelGroups(cls,s.subject,s.day))) || !advRegistered(resolveTeachersForDay(cls,s.subject,s.day)) || advSlotIds(s).map(advKey).sort().join(',')!==resolveTeachersForDay(cls,s.subject,s.day).map(advKey).sort().join(','));})) {alert('දැනට පවතින Advanced slots සහ නීති අතර නොගැළපීමක් ඇත. එම slots පරීක්ෂා කරන්න.');return;}

  for(const t of taskQueue.filter(t=>t.isBasket)) {
    const linked=t.linkedClassIds||[t.classId];
    const existing=workingSchedule.filter(s=>unifiedSameEvent(t,s));
    for(const s of existing){
      const plan=unifiedBasketPlan(t,normalizeDayNumber(s.day));
      if(!plan || linked.some(cid=>!existing.some(x=>advKey(x.classId)===advKey(cid)&&normalizeDayNumber(x.day)===normalizeDayNumber(s.day)&&Number(x.period)===Number(s.period)&&unifiedSignature(x.basketItems)===unifiedSignature(plan.get(advKey(cid)))))) {alert('Combined/Basket retained periods are incomplete or inconsistent. Use whole-school Auto-Fill after reviewing locked periods.');return;}
    }
  }
  if (taskQueue.length === 0) {
    alert("ℹ️ මෙම පන්තියේ සියලුම විෂය සීමාවන් දැනටමත් සම්පූර්ණයෙන් කාලසටහනට ඇතුළත් කර අවසන්!");
    return;
  }

  const days = [0, 1, 2, 3, 4];
  const periods = [1, 2, 3, 4, 5, 6, 7, 8];

  // V6: shared atomic placement; caller must validate against the full schedule.
  function placeTask(task,slot,tempSchedule,idx) {
        const newPlacedSlots = [];

        const targetLab = (typeof getRequiredLabForClassSubject === "function" && (task.chunkSize >= 2 || task.isPractical))
          ? getRequiredLabForClassSubject(task.subject, task.grade)
          : null;

        if (task.isBasket) {
          const linkedClasses = (task.linkedClassIds && task.linkedClassIds.length > 0)
            ? task.linkedClassIds
            : [task.classId];

          linkedClasses.forEach(cid => {
            const clsObj = allClasses.find(c => 
              String(c.id).trim().toLowerCase() === String(cid).trim().toLowerCase() ||
              String(c.name).trim().toLowerCase() === String(cid).trim().toLowerCase()
            );

            const basketItems = unifiedBasketPlan(task,slot.day).get(advKey(cid));

            for (let offset = 0; offset < task.chunkSize; offset++) {
              const alreadyExists = tempSchedule.some(s => 
                String(s.classId).trim().toLowerCase() === String(cid).trim().toLowerCase() &&
                Number(s.day) === Number(slot.day) &&
                Number(s.period) === Number(slot.period + offset)
              );

              if (!alreadyExists) {
                const slotObj = {
                  classId: cid,
                  day: slot.day,
                  period: slot.period + offset,
                  subject: task.subject,
                  teacherId: null,
                  isLocked: false,
                  isCombined: true,
                  isBasket: true,
                  combinedSubjectId: task.combinedSubjectId,
                  groupCode: task.groupCode,
                  basketItems: basketItems,
                  // Medium metadata belongs to individual basket items, not the parent slot.
                  teacherIds: advIds(basketItems.flatMap(advSlotIds)),
                  combinedWithClasses: linkedClasses.filter(x=>advKey(x)!==advKey(cid)),
                  labId: targetLab ? targetLab.id : null
                };
                newPlacedSlots.push(slotObj);
                tempSchedule.push(slotObj); idx.add(slotObj);
              }
            }
          });
        } else {
          for (let offset = 0; offset < task.chunkSize; offset++) {
            const slotObj = {
              classId: task.classId,
              day: slot.day,
              period: slot.period + offset,
              subject: task.subject,
              teacherId: advTaskIds(task,slot.day)[0] || null,
              ...(advRule(advClass(task.classId),task.subject)?.enabled ? advSlotFields(advClass(task.classId),task.subject,slot.day,advTaskIds(task,slot.day)) : {}),
              isLocked: false,
              isCombined: false,
              labId: targetLab ? targetLab.id : null
            };
            newPlacedSlots.push(slotObj);
            tempSchedule.push(slotObj); idx.add(slotObj);
          }
        }

    return newPlacedSlots;
  }
  // V6: bounded greedy scheduling, with retries from a fresh retained baseline.
  async function executeFast() {
    const started=Date.now(), deadline=started+12000;
    let best=null, attempts=0, processed=0, lastYield=0;
    const weight=t=>Number(t.chunkSize)*(t.isBasket?(t.linkedClassIds||[t.classId]).length:1);
    const constrained=t=>Boolean(t.isBasket||advRule(advClass(t.classId),t.subject)?.enabled);
    const totalWeight=taskQueue.reduce((n,t)=>n+weight(t),0);
    for(let pass=0;pass<3 && !progress.cancelled;pass++) {
      if(pass>0 && Date.now()>deadline)break;
      attempts++;
      const tempSchedule=[...workingSchedule], idx=v5ScheduleIndex(tempSchedule);
      const order=taskQueue.map((t,i)=>({t,i,j:pass?Math.random()*70:0})).sort((a,b)=>
        (Number(Boolean(b.t.isBasket))-Number(Boolean(a.t.isBasket))) ||
        (v30Priority(b.t)-v30Priority(a.t)) ||
        (Number(constrained(b.t))-Number(constrained(a.t))) ||
        (Number(b.t.chunkSize)-Number(a.t.chunkSize)) ||
        ((b.t.priority||0)+b.j-(a.t.priority||0)-a.j) || a.i-b.i).map(x=>x.t);
      const missed=[], placed=[];
      function choose(t) {
        let bestSlot=null,bestScore=-Infinity;
        const classSlots=idx.classSlots(t.classId);
        for(const day of days)for(const period of periods){
          if(!idx.quickFree(t,day,period)||!isPlacementValid(idx.relevant(t,day,period),t,day,period,isSingleClass))continue;
          const has=classSlots.some(s=>normalizeDayNumber(s.day)===day && (t.isBasket?s.combinedSubjectId===t.combinedSubjectId:!s.isCombined&&cleanSubjectKey(s.subject)===cleanSubjectKey(t.subject)));
          const score=(has?-300:1000)+getPedagogicalScore({...t,teacherId:advTaskIds(t,day)[0]||null},day,period,classSlots,tempSchedule)+v30Preference(t,day,period,tempSchedule)+(pass?Math.random()*90:0);
          if(score>bestScore){bestScore=score;bestSlot={day,period};}
        }
        if(bestSlot&&!isPlacementValid(tempSchedule,t,bestSlot.day,bestSlot.period,isSingleClass))return null;
        return bestSlot;
      }
      let placedWeight=0;
      for(let i=0;i<order.length;i++){
        if(progress.cancelled)return best;
        // Always complete the initial pass; later attempts stop at the soft time budget.
        if(pass>0&&Date.now()>deadline){missed.push(...order.slice(i));break;}
        const t=order[i],slot=choose(t);processed++;
        if(slot){const records=placeTask(t,slot,tempSchedule,idx);placed.push({t,records});placedWeight+=weight(t);}else missed.push(t);
        if(Date.now()-lastYield>50){progress.update('FAST · pass '+(pass+1),processed,Math.max(placed.length,best?.placedCount||0));await new Promise(r=>setTimeout(r,0));lastYield=Date.now();}
      }
      // Limited repair: move one generated block, never retained/locked periods.
      for(let i=0;i<missed.length && i<12 && Date.now()<deadline && !progress.cancelled;i++){
        const t=missed[i];
        const related=placed.filter(x=>x.records.some(s=>(t.linkedClassIds||[t.classId]).some(id=>advKey(advClass(id)?.id||id)===advKey(advClass(s.classId)?.id||s.classId)))).slice(-6);
        for(const entry of related){
          if(Date.now()>deadline)break;
          const remove=records=>{for(const r of records){tempSchedule.splice(tempSchedule.indexOf(r),1);idx.remove(r);}};
          const restore=records=>{for(const r of records){tempSchedule.push(r);idx.add(r);}};
          remove(entry.records);
          // Removing a middle block must not strand non-contiguous periods.
          const safeRemoval=entry.records.every(old=>{
            const ps=[...new Set(idx.classSlots(old.classId).filter(s=>normalizeDayNumber(s.day)===normalizeDayNumber(old.day) && (entry.t.isBasket?s.isCombined&&s.combinedSubjectId===entry.t.combinedSubjectId:!s.isCombined&&cleanSubjectKey(s.subject)===cleanSubjectKey(entry.t.subject))).map(s=>Number(s.period)))].sort((a,b)=>a-b);
            return ps.every((p,i)=>!i||(p===ps[i-1]+1&&p!==5));
          });
          if(!safeRemoval){restore(entry.records);continue;}
          const slot=choose(t);
          if(slot){const newRecords=placeTask(t,slot,tempSchedule,idx), moved=choose(entry.t);
            if(moved){entry.records=placeTask(entry.t,moved,tempSchedule,idx);placed.push({t,records:newRecords});placedWeight+=weight(t);missed.splice(i,1);i--;break;}
            remove(newRecords);
          }
          restore(entry.records);
        }
        await new Promise(r=>setTimeout(r,0));
      }
      if(!best||placedWeight>best.placedWeight)best={success:missed.length===0,resultSchedule:tempSchedule.slice(),unplaced:missed.slice(),placedCount:placed.length,placedWeight,totalWeight,iterationCount:processed,attempts};
      if(best.success)break;
    }
    return best;
  }

  // 3. Solver ශ්‍රිතය (Backtracking Core)
  async function executeSolver(currentMode) {
    let tempSchedule = [...workingSchedule];
    const idx=v5ScheduleIndex(tempSchedule);
    let iterationCount = 0;
    let lastYield=Date.now();
    let maxDepth=0;
    const MAX_ITERATIONS = 1000000;
    const deadline = Date.now()+120000;
    let limited=false, deepest=-1, blocked=null;
    const remaining = taskQueue.slice();
    function candidates(task, scored=false) {
      const cleanTaskCid = String(task.classId || '').trim().toLowerCase();
      const taskSubKey = typeof cleanSubjectKey === "function" ? cleanSubjectKey(task.subject) : String(task.subject || '').trim().toLowerCase();

      let candidateSlots = [];

      for (let d of days) {
        // 🔴 පරීක්ෂාව: මෙම දිනයේ අදාළ පන්තියට මෙම විෂය දැනටමත් තිබේද?
        const hasSubjectToday = idx.classSlots(task.classId).some(s => {
          if (!s || !s.subject) return false;
          if (String(s.classId || '').trim().toLowerCase() !== cleanTaskCid) return false;
          if (Number(s.day) !== Number(d)) return false;

          return task.isBasket
            ? (s.isCombined && ((task.combinedSubjectId && s.combinedSubjectId === task.combinedSubjectId) || s.subject === task.subject))
            : (!s.isCombined && (typeof cleanSubjectKey === "function" ? cleanSubjectKey(s.subject) : s.subject.trim().toLowerCase()) === taskSubKey);
        });

        for (let p of periods) {
          if (idx.quickFree(task,d,p) && isPlacementValid(idx.relevant(task,d,p), task, d, p, isSingleClass)) {
            if(!scored){candidateSlots.push({day:d,period:p});continue;}
            let score = 0;

            if (currentMode === "PEDAGOGICAL") {
              const currentClassSlots = idx.classSlots(task.classId);
              score = getPedagogicalScore({...task,teacherId:advTaskIds(task,d)[0] || null}, d, p, currentClassSlots, tempSchedule);
            } else {
              score = Math.random() * 100;
            }

            score += v30Preference(task,d,p,tempSchedule);

            // 🌟🌟🌟 රන් නීතිය (GOLDEN RULE): 
            // එම දිනයේ මෙම විෂය කිසිසේත්ම නැතිනම් (Zero-Day) +1000 ක ඉහළම ප්‍රමුඛතාවක් දෙයි!
            if (!hasSubjectToday) {
              score += 1000; 
            } else {
              // එම දිනයේ දැනටමත් තිබේ නම් ලකුණු අඩු කර එය අවසාන විකල්පය (Fallback) කරයි
              score -= 300; 
            }

            // Basket Snap Bonus
            if (task.isBasket) {
              const matchesExisting = idx.timeSlots(d,p).some(s => 
                s.isCombined && (s.combinedSubjectId === task.combinedSubjectId || s.subject === task.subject) &&
                Number(s.day) === Number(d) && Number(s.period) === Number(p)
              );
              if (matchesExisting) score += 400;
            }

            candidateSlots.push({ day: d, period: p, score: score });
          }
        }
      }

      return candidateSlots.sort((a,b)=>b.score-a.score);
    }
    async function solve(taskIndex) {
      maxDepth=Math.max(maxDepth,taskIndex);
      if(Date.now()-lastYield>60){progress.update(currentMode,iterationCount,maxDepth);await new Promise(r=>setTimeout(r,0));lastYield=Date.now();}
      if(progress.cancelled)return false;
      if (!remaining.length) return true;
      if (++iterationCount > MAX_ITERATIONS || Date.now()>deadline) {limited=true;return false;}
      let bestIndex=0, candidateSlots=null;
      // Bounded MRV: examine up to 12 distinct high-priority tasks, not repeated identical chunks.
      const seen=new Set();
      for(let i=0;i<remaining.length && seen.size<8;i++) {
        const t=remaining[i], k=JSON.stringify([t.classId,t.subject,t.combinedSubjectId,t.chunkSize]);
        if(seen.has(k))continue;seen.add(k);
        const options=candidates(t);
        if(!options.length){if(taskIndex>=deepest){deepest=taskIndex;blocked=t;}return false;}
        if(!candidateSlots || options.length<candidateSlots.length){bestIndex=i;candidateSlots=options;}
        if(Date.now()>deadline){limited=true;return false;}
      }
      const task=remaining.splice(bestIndex,1)[0];
      candidateSlots=candidates(task,true);
      for (let slot of candidateSlots) {
        if(!isPlacementValid(tempSchedule,task,slot.day,slot.period,isSingleClass))continue;
        const newPlacedSlots = placeTask(task,slot,tempSchedule,idx);

        if (await solve(taskIndex + 1)) return true;

        for (let placed of newPlacedSlots) {
          const at = tempSchedule.indexOf(placed);
          if (at > -1) tempSchedule.splice(at, 1);
          idx.remove(placed);
        }
        if(limited||progress.cancelled)break;
      }
      remaining.splice(bestIndex,0,task);
      return false;
    }

    const success = await solve(0);
    return { success, resultSchedule: tempSchedule, limited, iterationCount, deepest, blocked };
  }

  // 4. මුලින් PEDAGOGICAL ක්‍රමයට උත්සාහ කිරීම
  // Cheap necessary capacity check before starting the search.
  const capacityWarnings=[];
  for(const cls of targetClasses){
    const id=advKey(cls.id), occupied=new Set(workingSchedule.filter(s=>advKey(advClass(s.classId)?.id||s.classId)===id).map(s=>normalizeDayNumber(s.day)+':'+Number(s.period)));
    for(const e of (window.timetableConfig?.fixedSchoolEvents||[]))if(Number(e.day)>=0&&Number(e.day)<5&&Number(e.period)>=1&&Number(e.period)<=8)occupied.add(Number(e.day)+':'+Number(e.period));
    const demand=taskQueue.filter(t=>(t.linkedClassIds||[t.classId]).some(x=>advKey(advClass(x)?.id||x)===id)).reduce((n,t)=>n+Number(t.chunkSize),0);
    if(demand>40-occupied.size){capacityWarnings.push('Class '+cls.name+': '+demand+' remaining periods required, only '+(40-occupied.size)+' available.');}
  
  }
  if(capacityWarnings.length && (!fastMode || !confirm(capacityWarnings.join("\n")+"\nContinue with valid partial Auto-Fill?"))){if(!fastMode)alert(capacityWarnings.join("\n"));return;}
  const snapshot=()=>JSON.stringify([masterSchedule,schoolClasses,teachers,curriculumSubjects,window.combinedCurriculumSubjects,window.combinedSubjects,window.schoolLabs,window.timetableConfig,window.classSubjectAllocations]);
  const baseline=snapshot();
  v5GenerationActive=true;
  const progress=v5Progress(taskQueue.length);
  try {
  await new Promise(r=>setTimeout(r,0));
  let outcome = fastMode ? await executeFast() : await executeSolver(mode);

  // 5. තදබද වුවහොත් SHUFFLE මඟින් උත්සාහ කිරීම
  if (!progress.cancelled && !outcome.success && mode === "PEDAGOGICAL") {
    console.warn("Pedagogical mode සිරවිය. Shuffle Fallback මඟින් උත්සාහ කරයි...");
    outcome = await executeSolver("SHUFFLE");
  }

  if(progress.cancelled){alert('Generation cancelled. Existing timetable unchanged.');return;}
  if(snapshot()!==baseline){alert('School data changed during generation. Existing timetable unchanged. Please retry.');return;}
  // 6. ප්‍රතිඵල සුරැකීම
  if (fastMode && (!outcome || !outcome.placedCount)) {alert('No new valid periods found. Existing timetable unchanged.');return;}
  if (outcome.success || fastMode) {
    if(fastMode && !outcome.success){
      const report=new Map();
      for(const t of outcome.unplaced){for(const cid of (t.isBasket?(t.linkedClassIds||[t.classId]):[t.classId])){const k=cid+' / '+t.subject;report.set(k,(report.get(k)||0)+Number(t.chunkSize));}}
      const rows=[...report].map(([subject,periods])=>({subject,periods}));
      console.table(rows);
      const msg='Fast Auto-Fill: '+outcome.placedCount+' / '+taskQueue.length+' tasks.\nUnplaced periods (remain in tray):\n'+rows.map(r=>r.subject+': '+r.periods).join('\n');
      if(!confirm(msg+'\nSave this partial timetable? '+(fillRemaining?'Existing periods retained.':'Unlocked periods in selected scope will be replaced.'))){alert('Existing timetable unchanged.');return;}
      if(snapshot()!==baseline){alert('School data changed. Existing timetable unchanged.');return;}
    }
    if(!workingSchedule.every(s=>outcome.resultSchedule.includes(s))) {alert('Retained periods changed. Existing timetable unchanged.');return;}
    if (Array.isArray(scheduleList)) {
      scheduleList.length = 0;
      scheduleList.push(...outcome.resultSchedule);
    }
    if (typeof masterSchedule !== "undefined") masterSchedule = scheduleList;
    window.masterSchedule = scheduleList;

    if (typeof saveAllToStorage === "function") saveAllToStorage();
    if (typeof syncToFirebase === "function") syncToFirebase();
    if (typeof renderGradeTimetableGrid === "function") renderGradeTimetableGrid();
    if (typeof renderClassTimetableGrid === "function") renderClassTimetableGrid();
    if (typeof renderLabTimetableGrid === "function") renderLabTimetableGrid();
    if (typeof renderSubjectQuotaTray === "function" && targetClassId) renderSubjectQuotaTray(targetClassId);
    if (typeof refreshAllUI === "function") refreshAllUI();

    const scopeTitle = isSingleClass ? targetClasses.map(c=>c.name||c.id).join(", ") : `මුළු පාසලේම සියලු පන්ති`;
    alert(fastMode ? `Fast Auto-Fill: [${scopeTitle}] ${outcome.placedCount}/${taskQueue.length} tasks saved. ${outcome.success?"All tasks placed.":"Remaining subjects: check tray and console report."}` : `🎉 සාර්ථකයි! [${scopeTitle}] සඳහා කාලසටහන සකසා සුරකින ලදී.`);
  } else {
    const t=outcome.blocked;
    const report={searchLimitReached:outcome.limited, iterations:outcome.iterationCount, deepestBlockedDepth:outcome.deepest, totalTasks:taskQueue.length, blockedTask:t||null};
    console.warn('Timetable generation diagnostics',report);
    alert((outcome.limited?'⚠️ Solver search limit අවසන් විය. විසඳුමක් නොමැති බව තහවුරු වී නැත.':'⚠️ වත්මන් නීති යටතේ Solver එකට විසඳුමක් හමු නොවීය.')+
      '\nSearch iterations: '+outcome.iterationCount+'\n'+(t?'අවසන් ගැටලු සහිත Task: '+(t.linkedClassIds||[t.classId]).join(', ')+' / '+t.subject+' / '+t.chunkSize+' periods\n':'')+
      'ගුරු දින, 35 සීමාව, Locked periods, Lab/Room සහ විෂය සීමා පරීක්ෂා කරන්න.\nපැරණි කාලසටහන වෙනස් කර නැත.');
  }
  } catch(e){console.error('V5 generation error',e);alert('Generator error: '+e.message+' — check console.');}
  finally{progress.close();v5GenerationActive=false;}
}
window.runAutomatedTimetableGenerator = runAutomatedTimetableGenerator;


//window.runAutomatedTimetableGenerator = runAutomatedTimetableGenerator;

// =========================================================================
// 6. TRAY එකේ ආකාරයටම විෂයන් කියවන ශ්‍රිතය (BUILD TASK QUEUE)
// =========================================================================
 // =========================================================================
// 📋 ACCURATE & SYNCHRONIZED TIMETABLE TASK QUEUE BUILDER (BUG-FIXED)
// =========================================================================

// =========================================================================
// 📋 PEDAGOGICALLY BALANCED TASK QUEUE BUILDER (BUG-FIXED & OPTIMIZED)
// =========================================================================
function buildTimetableTaskQueue(targetClasses, workingSchedule) {
  const taskQueue = [];
  const handledCombinedKeys = new Set();

  targetClasses.forEach(cls => {
    const cleanClassId = String(cls.id).trim();
    const currentGrade = typeof cleanGradeNum === "function" ? cleanGradeNum(cls.grade) : Number(cls.grade);
    const currentClassName = cls.name || cleanClassId;

    // ---------------------------------------------------------------------
    // A. COMBINED / BASKET විෂයන් සැකසීම
    // ---------------------------------------------------------------------
    const relevantCombined = (window.combinedCurriculumSubjects || window.combinedSubjects || []).filter(comb => {
      const combGrade = typeof cleanGradeNum === "function" ? cleanGradeNum(comb.grade) : Number(comb.grade);
      if (combGrade !== currentGrade) return false;
      return (comb.targetClassIds || comb.classes || []).some(cid => 
        String(cid).trim().toLowerCase() === cleanClassId.toLowerCase() ||
        String(cid).trim().toLowerCase() === currentClassName.toLowerCase()
      );
    });

    const suppressedSubjects = new Set();
    relevantCombined.forEach(comb => {
      (comb.subjects || []).forEach(sub => {
        suppressedSubjects.add(typeof cleanSubjectKey === "function" ? cleanSubjectKey(sub) : sub.trim().toLowerCase());
      });
    });

    relevantCombined.forEach(comb => {
      const combKey = `${comb.id || comb.name}_GR${currentGrade}`;
      if (handledCombinedKeys.has(combKey)) return;
      handledCombinedKeys.add(combKey);

      // නියමිත කාලච්ඡේද ගණන (Default = 5)
      const max = Number(comb.maxWeekly || comb.weeklyPeriods || comb.periods) || 5;

      // දැනටමත් පිරවූ අනන්‍ය කාලච්ඡේද (Unique Slots Set)
      const allocatedSlots = new Set();
      (workingSchedule || []).forEach(s => {
        if (!s || !s.subject) return;
        const matchCls = (comb.targetClassIds || comb.classes || [cleanClassId]).some(cid => 
          String(s.classId).trim().toLowerCase() === String(cid).trim().toLowerCase()
        );
        const matchSub = comb.id ? s.combinedSubjectId === comb.id : s.subject === comb.name && s.isCombined;
        if (matchCls && matchSub) {
          allocatedSlots.add(`${normalizeDayNumber(s.day)}_${Number(s.period)}`);
        }
      });

      const remaining = Math.max(0, max - allocatedSlots.size);

      if (remaining > 0) {
        let chunks = [];
        let tempRem = remaining;

        // 🔴 විශේෂයෙන්ම "double" ලෙස සකසා ඇත්නම් පමණක් 1 Double Period (2) සාදයි
        // නැතහොත් පෙරනිමියෙන් දිනකට 1 බැගින් Single (1, 1, 1, 1, 1) ලෙස බෙදයි
        const basketType = String(comb.periodType || comb.type || "single").toLowerCase();
        const explicitlyWantsDouble = (basketType === "double" || comb.isPractical === true);
        if (basketType === "triple" && tempRem >= 3) { chunks.push(3); tempRem -= 3; }

        if (basketType !== "triple" && explicitlyWantsDouble && tempRem >= 2) {
          chunks.push(2);
          tempRem -= 2;
        }

        // ඉතිරි සියල්ල Single Chunks (1) ලෙස Queue එකට යවයි
        while (tempRem > 0) {
          chunks.push(1);
          tempRem -= 1;
        }

        const linkedClasses = (comb.targetClassIds && comb.targetClassIds.length > 0)
          ? comb.targetClassIds
          : (comb.classes || [cleanClassId]);

        chunks.forEach((chunkSize, idx) => {
          taskQueue.push({
            classId: cleanClassId,
            grade: currentGrade,
            subject: comb.name,
            teacherId: null,
            chunkSize: chunkSize,
            priority: 220 + (chunkSize === 2 ? 30 : 0) - idx,
            isBasket: true,
            isCombined: true,
            combinedSubjectId: comb.id,
            groupCode: comb.groupCode || comb.code || `GR${currentGrade}`,
            basketSubjects: comb.subjects || [],
            linkedClassIds: linkedClasses
          });
        });
      }
    });

    // ---------------------------------------------------------------------
    // B. සාමාන්‍ය තනි විෂයන් සැකසීම
    // ---------------------------------------------------------------------
    const rawQuotas = typeof calculateClassSubjectQuotas === "function" ? calculateClassSubjectQuotas(cleanClassId) : [];

    const filteredQuotas = rawQuotas.filter(q => {
      const sKey = typeof cleanSubjectKey === "function" ? cleanSubjectKey(q.subject) : q.subject.trim().toLowerCase();
      if (suppressedSubjects.has(sKey)) return false;
      if (typeof isSubjectExcludedForClass === "function" && isSubjectExcludedForClass(cleanClassId, q.subject)) return false;
      return true;
    });

    const finalQuotas = filteredQuotas.filter(q => {
      const sKey = typeof cleanSubjectKey === "function" ? cleanSubjectKey(q.subject) : q.subject.trim().toLowerCase();
      const assignedTid = typeof getAssignedTeacherIdForClass === "function"
        ? getAssignedTeacherIdForClass(cls, q.subject)
        : (cls && cls.subjectTeachers ? cls.subjectTeachers[sKey] : null);

      if (String(assignedTid).trim().toUpperCase() === "EXCLUDED") return false;
      if (cls && cls.subjectTeachers && String(cls.subjectTeachers[sKey]).trim().toUpperCase() === "EXCLUDED") return false;

      const cs = (window.curriculumSubjects || []).find(c => 
        (typeof cleanGradeNum === "function" ? cleanGradeNum(c.grade) : Number(c.grade)) === currentGrade &&
        (typeof cleanSubjectKey === "function" ? cleanSubjectKey(c.subject) : c.subject.trim().toLowerCase()) === sKey
      );
      if (cs && Array.isArray(cs.applicableClassIds) && cs.applicableClassIds.length > 0) {
        const isApplicable = cs.applicableClassIds.some(cid => 
          String(cid).trim().toLowerCase() === cleanClassId.toLowerCase() ||
          String(cid).trim().toLowerCase() === currentClassName.toLowerCase()
        );
        if (!isApplicable) return false;
      }
      return true;
    });

    finalQuotas.forEach(q => {
      const sKey = typeof cleanSubjectKey === "function" ? cleanSubjectKey(q.subject) : q.subject.trim().toLowerCase();

      const allocatedSlots = new Set();
      (workingSchedule || []).forEach(s => {
        if (!s || !s.subject) return;
        const slotKey = typeof cleanSubjectKey === "function" ? cleanSubjectKey(s.subject) : s.subject.trim().toLowerCase();
        if (String(s.classId).trim().toLowerCase() === cleanClassId.toLowerCase() && slotKey === sKey && (!s.isCombined || String(s.combinedSubjectId||'').startsWith('core-group:'))) {
          allocatedSlots.add(`${normalizeDayNumber(s.day)}_${Number(s.period)}`);
        }
      });

      const max = Number(q.maxWeekly) || 0;
      const remaining = Math.max(0, max - allocatedSlots.size);
      if (remaining <= 0) return;

      const cs = (window.curriculumSubjects || []).find(c => 
        (typeof cleanGradeNum === "function" ? cleanGradeNum(c.grade) : Number(c.grade)) === currentGrade &&
        (typeof cleanSubjectKey === "function" ? cleanSubjectKey(c.subject) : c.subject.trim().toLowerCase()) === sKey
      );
      const periodType = String(q.periodType || q.type || cs?.periodType || cs?.type || "single").toLowerCase();

      let teacherId = null;
      if (q.assignedTeacher && q.assignedTeacher.id) {
        teacherId = q.assignedTeacher.id;
      } else if (typeof getAssignedTeacherIdForClass === "function") {
        teacherId = getAssignedTeacherIdForClass(cls, q.subject);
      } else if (cls && cls.subjectTeachers) {
        teacherId = cls.subjectTeachers[sKey] || null;
      }
      if (teacherId === "NONE" || teacherId === "EXCLUDED") teacherId = null;

      let chunks = [];
      let tempRem = remaining;

      // 🔴 විද්‍යාගාර ප්‍රායෝගික විෂයන්ට පමණක් Double period එකක් අවශ්‍ය නම් ලබා දෙයි
      const isLabPractical = ["විද්‍යාව", "science", "තොරතුරු තාක්ෂණය", "ict"].some(k => q.subject.toLowerCase().includes(k));
      const explicitlyWantsDouble = (periodType === "double" || isLabPractical);
      if (periodType === "triple" && tempRem >= 3) { chunks.push(3); tempRem -= 3; }

      if (periodType !== "triple" && explicitlyWantsDouble && tempRem >= 2) {
        chunks.push(2);
        tempRem -= 2;
      }

      while (tempRem > 0) {
        chunks.push(1);
        tempRem -= 1;
      }

      chunks.forEach((chunkSize, idx) => {
        let priorityWeight = chunkSize >= 2 ? 90 + chunkSize : 30;

        if (teacherId && (typeof timetableConfig !== "undefined" && (timetableConfig.priorityTeacherIds || []).includes(teacherId))) {
          priorityWeight += 40;
        }
        if (typeof isReligiousSubject === "function" && isReligiousSubject(q.subject)) {
          priorityWeight += 35;
        }

        taskQueue.push({
          classId: cleanClassId,
          grade: currentGrade,
          subject: q.subject,
          teacherId: teacherId,
          chunkSize: chunkSize,
          priority: priorityWeight - idx,
          isBasket: false
        });
      });
    });
  });

  const groupTasks = new Map(), ordinary = [];
  for (const task of taskQueue) {
    const cls=advClass(task.classId), key=cleanSubjectKey(task.subject), group=cls?.combinedSubjectGroups?.[key];
    if(task.isBasket || !group || group==='none'){ordinary.push(task);continue;}
    const members=(schoolClasses||[]).filter(c=>cleanGradeNum(c.grade)===cleanGradeNum(cls.grade)&&c.combinedSubjectGroups?.[key]===group&&advKey(getAssignedTeacherIdForClass(c,task.subject))!=='excluded');
    if(members.length<2){ordinary.push(task);continue;}
    const id='core-group:'+JSON.stringify([cleanGradeNum(cls.grade),key,group]);
    if(!groupTasks.has(id))groupTasks.set(id,{members,byClass:new Map()});
    const bucket=groupTasks.get(id);const tasks=bucket.byClass.get(cls.id)||[];tasks.push(task);bucket.byClass.set(cls.id,tasks);
  }
  for(const [id,{members,byClass}] of groupTasks){
    const lists=members.map(c=>byClass.get(c.id)||[]);
    if(lists.some(l=>l.map(t=>t.chunkSize).join(',')!==lists[0].map(t=>t.chunkSize).join(','))) {
      const details=members.map((c,i)=>`${c.name||c.id}: ${lists[i].reduce((n,t)=>n+t.chunkSize,0)} remaining periods (${lists[i].map(t=>t.chunkSize).join('+')||'0'})`).join('\n');
      throw Error('Combined Group: '+id+'\n'+details+'\nඅදාළ පන්තිවල Locked Periods සහ weekly quotas සමාන කරන්න. කිසිදු කාලසටහනක් වෙනස් කර නැත.');
    }
    for(const t of lists[0])ordinary.push({...t,isBasket:true,isCombined:true,combinedSubjectId:id,groupCode:members[0].combinedSubjectGroups[cleanSubjectKey(t.subject)],basketSubjects:[t.subject],linkedClassIds:members.map(c=>c.id),priority:250+t.priority});
  }
  const priorities=new Map(ordinary.map(t=>[t,v30Priority(t)]));
  ordinary.sort((a,b)=>Number(Boolean(b.isBasket))-Number(Boolean(a.isBasket)) || priorities.get(b)-priorities.get(a) || b.priority-a.priority);
  return ordinary;
}


window.buildTimetableTaskQueue = buildTimetableTaskQueue;

// =========================================================================
// 7. බොත්තම් සඳහා WRAPPERS & GLOBAL EXPORTS
// =========================================================================


function triggerClassAutoFill(mode = 'FAST') {
  const select = document.getElementById("activeClassSelect") || 
                 document.getElementById("classTimetableSelectClass") || 
                 document.getElementById("classSelect");
  if (!select || !select.value) {
    alert("කරුණාකර පළමුව පන්තියක් තෝරන්න.");
    return;
  }
  runAutomatedTimetableGenerator(mode, select.value);
}

function triggerWholeSchoolAutoFill(mode = 'FAST') {
  const confirmMsg = confirm(
    `⚠️ අවවාදයයි: මුළු පාසලේම සියලු පන්ති සඳහා ස්වයංක්‍රීය කාලසටහන [${mode}] සකස් කිරීමට අවශ්‍ය බව තහවුරු කරන්නද?\n\n` +
    `• අගුළු ලූ (Locked) කාලච්ඡේද වෙනස් නොවේ.\n` +
    (mode==='FILL_REMAINING'?`• පවතින සියලු වාර ආරක්ෂා වේ.`:`• අගුළු නොදැමූ කාලච්ඡේද නැවත සකස් වේ.`)
  );
  if (!confirmMsg) return;
  runAutomatedTimetableGenerator(mode, null);
}

// Global Aliases
window.isReligiousSubject = isReligiousSubject;
window.calculateSubjectChunks = calculateSubjectChunks;
window.getPedagogicalScore = getPedagogicalScore;
window.isPlacementValid = isPlacementValid;
window.buildTimetableTaskQueue = buildTimetableTaskQueue;
window.runAutomatedTimetableGenerator = runAutomatedTimetableGenerator;
window.triggerClassAutoFill = triggerClassAutoFill;
window.triggerWholeSchoolAutoFill = triggerWholeSchoolAutoFill;



    // =========================================================================
    // AUTO FILL ENGINE
    // =========================================================================




   

    // Dragged Data State
    window.draggedSubjectData = null;



// =========================================================================
    // BULLETPROOF SUBJECT TRAY (SHOWS ALL SUBJECTS WITH OR WITHOUT TEACHERS)
    // =========================================================================

    // 1. පන්තියේ ශ්‍රේණියට හිමි සියලු විෂයන් සහ Quota ගණනය කිරීම
    function calculateClassSubjectQuotas(classId) {
      if (!classId) return [];

      // A. පන්තිය හඳුනාගැනීම (ID හෝ Name මඟින්)
      const cls = (schoolClasses || []).find(c => 
        String(c.id).trim() === String(classId).trim() || 
        String(c.name).trim() === String(classId).trim()
      );
      if (!cls) return [];

      // B. ශ්‍රේණි අංකය නිවැරදිව ලබාගැනීම (cls.grade හෝ cls.name තුළින්)
      let targetGrade = 0;
      if (cls.grade !== undefined && cls.grade !== null) {
        targetGrade = parseInt(String(cls.grade).replace(/\D/g, ""), 10);
      }
      if (!targetGrade && cls.name) {
        targetGrade = parseInt(String(cls.name).replace(/\D/g, ""), 10);
      }
      if (!targetGrade) return [];

      // C. curriculumSubjects Array එකක් බවට පත් කිරීම
      const currList = Array.isArray(curriculumSubjects) 
        ? curriculumSubjects 
        : Object.values(curriculumSubjects || {});

      // D. අදාළ ශ්‍රේණියේ සියලුම විෂයන් පෙරීම (ගුරුවරුන් සිටියත් නැතත් සියල්ලම)
      const gradeSubjects = currList.filter(c => {
        const cGrade = parseInt(String(c.grade || "").replace(/\D/g, ""), 10);
        return cGrade === targetGrade;
      });

      if (gradeSubjects.length === 0) return [];

      // E. එක් එක් විෂයට අදාළ Quota ගණනය කිරීම
      return gradeSubjects.map(cs => {
        const subjectTitle = cs.subject || cs.name || cs.subjectName || "විෂය";
        const subKey = typeof cleanSubjectKey === "function" 
          ? cleanSubjectKey(subjectTitle) 
          : String(subjectTitle).trim().toLowerCase();

        // masterSchedule තුළ මෙම පන්තියට දැනට වෙන් කර ඇති වාර ගණන
        let allocatedCount = 0;
        (masterSchedule || []).forEach(slot => {
          const isSameClass = (String(slot.classId).trim() === String(cls.id).trim() || String(slot.classId).trim() === String(cls.name).trim());
          if (isSameClass) {
            if (!slot.isBasket && slot.subject) {
              const slotSubKey = typeof cleanSubjectKey === "function" ? cleanSubjectKey(slot.subject) : String(slot.subject).trim().toLowerCase();
              if (slotSubKey === subKey) allocatedCount++;
            }
            if (slot.isBasket && Array.isArray(slot.basketItems)) {
              slot.basketItems.forEach(b => {
                const bSubKey = typeof cleanSubjectKey === "function" ? cleanSubjectKey(b.subject) : String(b.subject).trim().toLowerCase();
                if (bSubKey === subKey) allocatedCount++;
              });
            }
          }
        });

        const max = Number(cs.maxWeekly || cs.periods || cs.weeklyPeriods || 5);
        const remaining = Math.max(0, max - allocatedCount);

        // පන්තියට ගුරුවරයෙකු පවරා ඇත්දැයි බැලීම (නැතිනම් null වේ)
        let assignedTeacher = null;
        if (typeof getAssignedTeacherForClassSubject === "function") {
          assignedTeacher = getAssignedTeacherForClassSubject(cls.id || cls.name, subjectTitle);
        }

        return {
          subject: subjectTitle,
          maxWeekly: max,
          allocated: allocatedCount,
          remaining: remaining,
          isFull: allocatedCount >= max,
          assignedTeacher: assignedTeacher // ගුරුවරයා සිටියත් නැතත් විෂය Object එක පැමිණේ
        };
      });
    }


  
// =========================================================================
    // TIMETABLE SLOT MODAL CONTROLLER (GLOBAL SCOPE ATTACHED)
    // =========================================================================

    window.currentSlotEdit = { classId: null, day: null, period: null };

    // 1. කාලච්ඡේදය මත ක්ලික් කළ විට Modal එක විවෘත කිරීම
    function openTimetableSlotModal(classId, day, period) {
      window.currentSlotEdit = { classId: String(classId), day: Number(day), period: Number(period) };

      const cls = (schoolClasses || []).find(c => String(c.id) === String(classId));
      const days = ["සඳුදා", "අඟහරුවාදා", "බදාදා", "බ්‍රහස්පතින්දා", "සිකුරාදා"];

      const elTitle = document.getElementById("slotModalTitle");
      const elSubTitle = document.getElementById("slotModalSubTitle");
      if (elTitle) elTitle.innerText = `${cls ? cls.name : classId} - කාලච්ඡේදය වෙන් කිරීම`;
      if (elSubTitle) elSubTitle.innerText = `${days[day] || ''} | ${period} වන කාලච්ඡේදය`;

      // දැනට මෙම කාලච්ඡේදයට වෙන් කර ඇති දත්ත ලබාගැනීම
      const currentSlot = (masterSchedule || []).find(s => 
        String(s.classId) === String(classId) && 
        (typeof isSlotMatchingDay === "function" ? isSlotMatchingDay(s.day, day) : Number(s.day) === Number(day)) && 
        Number(s.period) === Number(period)
      );

      // විෂය Dropdown එක පිරවීම (එම ශ්‍රේණියේ විෂයන් පමණි)
      const selectSub = document.getElementById("slotSubjectSelect");
      if (selectSub) {
        selectSub.innerHTML = '<option value="">-- විෂය තෝරන්න --</option>';

        if (cls && curriculumSubjects && Array.isArray(curriculumSubjects)) {
          const gradeSubjects = curriculumSubjects.filter(c => Number(c.grade) === Number(cls.grade));
          gradeSubjects.forEach(cs => {
            const opt = document.createElement("option");
            opt.value = cs.subject;
            opt.textContent = `${cs.subject} (${cs.maxWeekly} Periods)`;
            if (currentSlot && currentSlot.subject && currentSlot.subject.trim().toLowerCase() === cs.subject.trim().toLowerCase()) {
              opt.selected = true;
            }
            selectSub.appendChild(opt);
          });
        }
      }

      // විෂය අනුව ගුරුවරයා සහ Clashes පරීක්ෂාව
      if (typeof onSlotSubjectChange === "function") {
        onSlotSubjectChange();
      }

      const modal = document.getElementById("timetableSlotModal");
      if (modal) modal.classList.remove("hidden");
    }

    // 2. Modal එක වැසීම
    function closeTimetableSlotModal() {
      const modal = document.getElementById("timetableSlotModal");
      if (modal) modal.classList.add("hidden");
      window.currentSlotEdit = { classId: null, day: null, period: null };
    }

    // 3. විෂය තේරූ විට ගුරුවරයා Lock කර Clashes පරීක්ෂා කිරීම
    function onSlotSubjectChange() {
      const selectSub = document.getElementById("slotSubjectSelect");
      const subjectName = selectSub ? selectSub.value.trim() : "";
      const { classId, day, period } = window.currentSlotEdit;

      const teacherNameSpan = document.getElementById("slotAssignedTeacherName");
      const teacherBadge = document.getElementById("slotTeacherStatusBadge");
      const lockedTeacherInput = document.getElementById("slotLockedTeacherId");
      const clashBox = document.getElementById("slotClashAlertBox");
      const clashMsg = document.getElementById("slotClashAlertMessage");
      const btnSave = document.getElementById("btnSaveSlot");

      if (clashBox) clashBox.classList.add("hidden");
      if (btnSave) btnSave.disabled = false;
      if (lockedTeacherInput) lockedTeacherInput.value = "";

      if (!subjectName) {
        if (teacherNameSpan) teacherNameSpan.innerHTML = '<span class="text-slate-400 italic">පළමුව විෂයයක් තෝරන්න</span>';
        if (teacherBadge) teacherBadge.classList.add("hidden");
        if (btnSave) btnSave.disabled = true;
        return;
      }

      // විෂයන් සහ සීමා මඟින් නියම කර ඇති ගුරුවරයා ලබාගැනීම
      const assignedTeacher = typeof getAssignedTeacherForClassSubject === "function" 
        ? getAssignedTeacherForClassSubject(classId, subjectName) 
        : null;

      if (!assignedTeacher) {
        if (teacherNameSpan) teacherNameSpan.innerHTML = '<span class="text-rose-600 font-bold"><i class="fa-solid fa-circle-exclamation mr-1"></i>මෙම විෂයට ගුරුවරයෙකු පවරා නැත</span>';
        if (teacherBadge) teacherBadge.classList.add("hidden");
        if (btnSave) btnSave.disabled = advKey(getAssignedTeacherIdForClass(advClass(classId),subjectName))==='excluded';
        return;
      }

      const no = assignedTeacher.schoolNo ? `[${assignedTeacher.schoolNo}]` : `[${assignedTeacher.id}]`;
      if (teacherNameSpan) teacherNameSpan.innerHTML = `<span class="text-indigo-950 font-bold"><i class="fa-solid fa-user-tie text-indigo-600 mr-1.5"></i>${assignedTeacher.name} ${no}</span>`;
      if (teacherBadge) teacherBadge.classList.remove("hidden");
      if (lockedTeacherInput) lockedTeacherInput.value = assignedTeacher.id;

      // කාලච්ඡේද ගැටුම් (Clash) පරීක්ෂාව
      const clash = typeof checkTeacherTimeClash === "function" 
        ? checkTeacherTimeClash(assignedTeacher.id, day, period, classId) 
        : null;

      if (clash) {
        if (clashMsg) clashMsg.innerText = `'${assignedTeacher.name}' ගුරුතුමා මෙම වේලාවේදී දැනටමත් ${clash.className} පන්තියේ (${clash.subject}) උගන්වයි. එබැවින් වෙන් කළ නොහැක.`;
        if (clashBox) clashBox.classList.remove("hidden");
        if (btnSave) btnSave.disabled = true;
      }
    }

    // 4. තෝරාගත් කාලච්ඡේදය සුරැකීම
    function saveCurrentSlot() {
      const { classId, day, period } = window.currentSlotEdit;
      const selectSub = document.getElementById("slotSubjectSelect");
      const subject = selectSub ? selectSub.value.trim() : "";
      const teacherId = document.getElementById("slotLockedTeacherId") ? document.getElementById("slotLockedTeacherId").value : "";

      const special=advRule(advClass(classId),subject)?.enabled;
      const ids=special?resolveTeachersForDay(advClass(classId),subject,day):advIds(teacherId);
      if(advRule(advClass(classId),subject)?.mode==='PARALLEL_MEDIUM' && !advRoomFree(masterSchedule,advParallelGroups(advClass(classId),subject,day),day,[Number(period)],masterSchedule.filter(s=>advClass(s.classId)===advClass(classId)&&normalizeDayNumber(s.day)===normalizeDayNumber(day)&&Number(s.period)===Number(period)&&!s.isLocked&&!s.isCombined))){alert('Parallel medium room conflict');return;}
      if(special && !advCanPlace(masterSchedule,ids,day,[Number(period)],masterSchedule.filter(s=>advClass(s.classId)===advClass(classId)&&normalizeDayNumber(s.day)===normalizeDayNumber(day)&&Number(s.period)===Number(period)))) {alert('Advanced teacher rule: ගුරුවරුන් නිදහස් නැත හෝ දිනයට පවරා නැත.');return;}
      if (!subject || advKey(getAssignedTeacherIdForClass(advClass(classId),subject))==='excluded') {
        alert("කරුණාකර පන්තියට අදාළ විෂයයක් තෝරන්න.");
        return;
      }

      // saveCurrentSlot සහ handleSlotDrop තුළ මුලින්ම පරීක්ෂා කෙරේ:
    if (!validateCurriculumSubjectForClass(classId, subject)) {
      alert(`දෝෂයකි! '${subject}' විෂය මෙම ශ්‍රේණියේ විෂය නිර්දේශයට (විෂයන් & සීමා) ඇතුළත් කර නොමැත. කාලසටහනට ඇතුළත් කළ නොහැක.`);
      return;
    }
      
      let slot = (masterSchedule || []).find(s => 
        String(s.classId) === String(classId) && 
        (typeof isSlotMatchingDay === "function" ? isSlotMatchingDay(s.day, day) : Number(s.day) === Number(day)) && 
        Number(s.period) === Number(period)
      );

      if (slot?.isLocked || slot?.isCombined || slot?.isBasket) { alert('Locked / Combined period: use the appropriate editor first.'); return; }
      if (!slot || cleanSubjectKey(slot.subject)!==cleanSubjectKey(subject)) { const quota=canAssignSubjectToSlot(classId,subject); if(!quota.allowed){alert(quota.reason);return;} }
      if (!special && advIds(getAssignedTeacherIdForClass(advClass(classId),subject)).length && (!advRegistered(ids) || coreCount(coreSubject(advClass(classId),subject))>1)) { alert('Check teacher allocation.'); return; }
      if (slot) {
        slot.subject = subject;
        slot.teacherId = ids[0] || null;
        delete slot.parallelGroups; if(special)Object.assign(slot,advSlotFields(advClass(classId),subject,day,ids));else delete slot.teacherIds;
        slot.isBasket = false;
      } else {
        masterSchedule.push({
          classId: classId,
          day: day,
          period: period,
          subject: subject,
          teacherId: ids[0] || null,
          ...(special?advSlotFields(advClass(classId),subject,day,ids):{}),
          isBasket: false
        });
      }

      saveAllToStorage();
      if (typeof renderClassTimetableGrid === "function") renderClassTimetableGrid();
      if (typeof renderIndividualTeacherSchedule === "function") renderIndividualTeacherSchedule();

      closeTimetableSlotModal();
    }

    // 5. කාලච්ඡේදය හිස් කිරීම
    function clearCurrentSlot() {
      const { classId, day, period } = window.currentSlotEdit;
      if (!confirm("මෙම කාලච්ඡේදය හිස් කිරීමට අවශ්‍ය බව තහවුරු කරන්න?")) return;

      masterSchedule = (masterSchedule || []).filter(s => 
        !(String(s.classId) === String(classId) && 
          (typeof isSlotMatchingDay === "function" ? isSlotMatchingDay(s.day, day) : Number(s.day) === Number(day)) && 
          Number(s.period) === Number(period))
      );

      saveAllToStorage();
      if (typeof renderClassTimetableGrid === "function") renderClassTimetableGrid();
      if (typeof renderIndividualTeacherSchedule === "function") renderIndividualTeacherSchedule();

      closeTimetableSlotModal();
    }

    // =========================================================================
    // GLOBAL EXPORTS (HTML inline onclick සඳහා window object එකට සම්බන්ධ කිරීම)
    // =========================================================================
    window.openTimetableSlotModal = openTimetableSlotModal;
    window.closeTimetableSlotModal = closeTimetableSlotModal;
    window.onSlotSubjectChange = onSlotSubjectChange;
    window.saveCurrentSlot = saveCurrentSlot;
    window.clearCurrentSlot = clearCurrentSlot;


    
  // =========================================================================
// 🔴 Combined & Single Clashes නිවැරදිව පෙන්වන යාවත්කාලීන Timetable Renderer
// =========================================================================


// =========================================================================
// 📅 පිරිසිදු, පැහැදිලි පෙනුම සහිත CLASS TIMETABLE GRID RENDERER (RESTORED)
// =========================================================================
function renderClassTimetableGrid() {
  if (typeof populateClassTimetableDropdown === "function") {
    populateClassTimetableDropdown();
  }

  const select = document.getElementById("activeClassSelect") || document.getElementById("classTimetableSelectClass");
  const tbody = document.getElementById("classTimetableGridBody");
  if (!tbody) return;
  tbody.innerHTML = "";

  if (!select || !select.value) {
    tbody.innerHTML = '<tr><td colspan="10" class="p-8 text-center text-slate-400 font-bold">කරුණාකර පන්තියක් තෝරන්න.</td></tr>';
    renderSubjectQuotaTray(null);
    const label = document.getElementById("classMasterTeacherName"); if(label) label.textContent="—";
    return;
  }

  const selectedClassId = select.value;

  // පන්තිභාර ගුරුතුමා පෙන්වීම
  const cls = (schoolClasses || []).find(c => 
    String(c.id).trim().toLowerCase() === String(selectedClassId).trim().toLowerCase() || 
    String(c.name).trim().toLowerCase() === String(selectedClassId).trim().toLowerCase()
  );

  const masterTeacherEl = document.getElementById("classMasterTeacherName");
  if (masterTeacherEl) {
    if (cls && cls.classTeacherId && cls.classTeacherId !== "NONE") {
      const ct = (teachers || []).find(t => String(t.id).trim().toLowerCase() === String(cls.classTeacherId).trim().toLowerCase());
      masterTeacherEl.innerText = ct ? ct.name : cls.classTeacherId;
    } else {
      masterTeacherEl.innerText = "පත් කර නැත";
    }
  }

  // Quota Tray යාවත්කාලීන කිරීම
  if (typeof renderSubjectQuotaTray === "function") {
    renderSubjectQuotaTray(selectedClassId);
  } else if (typeof renderClassSubjectQuota === "function") {
    renderClassSubjectQuota(selectedClassId);
  }

  const days = [
    { id: 0, short: "සඳුදා" },
    { id: 1, short: "අඟහරුවාදා" },
    { id: 2, short: "බදාදා" },
    { id: 3, short: "බ්‍රහස්පතින්දා" },
    { id: 4, short: "සිකුරාදා" }
  ];

  let isScheduleDirty = false;

  // -------------------------------------------------------------------------
  // සහායක ශ්‍රිත (Grade, Teachers, Group Check & Subject Match)
  // -------------------------------------------------------------------------
  function extractGradeNum(slot) {
    if (!slot) return null;
    if (slot.grade && !isNaN(parseInt(slot.grade))) return parseInt(slot.grade, 10);
    const match = String(slot.classId || '').match(/\d+/);
    return match ? parseInt(match[0], 10) : null;
  }

  function getTeachersFromSlotObj(s) {
    if (Array.isArray(s.teacherIds)||Object.values(s.basketItems||{}).length) return advSlotIds(s).map(advKey);
    const list = new Set();
    if (s.teacherId && s.teacherId !== "NONE" && s.teacherId !== "EXCLUDED") {
      list.add(String(s.teacherId).trim().toLowerCase());
    }
    if (Array.isArray(s.basketItems)) {
      s.basketItems.forEach(b => {
        if (b.teacherId && b.teacherId !== "NONE" && b.teacherId !== "EXCLUDED") {
          list.add(String(b.teacherId).trim().toLowerCase());
        }
      });
    } else if (s.basketItems && typeof s.basketItems === "object") {
      Object.values(s.basketItems).forEach(b => {
        if (b.teacherId && b.teacherId !== "NONE" && b.teacherId !== "EXCLUDED") {
          list.add(String(b.teacherId).trim().toLowerCase());
        }
      });
    }
    if (Array.isArray(s.teachers)) {
      s.teachers.forEach(t => {
        const tid = typeof t === "object" ? t.id : t;
        if (tid && tid !== "NONE" && tid !== "EXCLUDED") list.add(String(tid).trim().toLowerCase());
      });
    }
    return Array.from(list);
  }

// =========================================================================
// 🛡️ GLOBAL COMBINED GROUP VALIDATOR & RELIEF CHECKER
// =========================================================================

// ශ්‍රේණි අංකය නිස්සාරණය කිරීම
function extractGradeNumGlobal(slot) {
  if (!slot) return null;
  if (slot.grade && !isNaN(parseInt(slot.grade))) return parseInt(slot.grade, 10);
  const match = String(slot.classId || '').match(/\d+/);
  return match ? parseInt(match[0], 10) : null;
}

// එකම Group එකක්දැයි (GR1 -> 6A, 6B) නිවැරදිව පරීක්ෂා කිරීම
function isLegitimateSameGroupSession(s1, s2) {
  if (!s1 || !s2) return false;
  if (s1 === s2) return true;
  if(s1.combinedSubjectId && s2.combinedSubjectId) return s1.combinedSubjectId===s2.combinedSubjectId;

  const isComb1 = Boolean(s1.isCombined || s1.isBasket || s1.combinedSubjectId || s1.groupCode);
  const isComb2 = Boolean(s2.isCombined || s2.isBasket || s2.combinedSubjectId || s2.groupCode);
  if (!isComb1 || !isComb2) return false;

  const g1 = extractGradeNumGlobal(s1);
  const g2 = extractGradeNumGlobal(s2);
  if (g1 !== null && g2 !== null && g1 !== g2) return false;

  // Group Code එක සමාන නම් (උදා: GR1 සහ GR1) -> ගැටුමක් නොවේ!
  const grp1 = String(s1.groupCode || s1.groupId || s1.combinedGroupId || '').trim().toLowerCase();
  const grp2 = String(s2.groupCode || s2.groupId || s2.combinedGroupId || '').trim().toLowerCase();
  if (grp1 && grp2 && grp1 === grp2) return true;

  // Combined Configurations (window.combinedCurriculumSubjects) පරීක්ෂාව
  const c1 = String(s1.classId || '').trim().toLowerCase();
  const c2 = String(s2.classId || '').trim().toLowerCase();
  const configs = window.combinedCurriculumSubjects || window.combinedSubjects || [];

  if (Array.isArray(configs) && configs.length > 0) {
    for (let cfg of configs) {
      const cfgClasses = (cfg.classes || cfg.applicableClasses || cfg.targetClassIds || []).map(c => String(c).trim().toLowerCase());
      if (cfgClasses.includes(c1) && cfgClasses.includes(c2)) {
        const cfgGrp = String(cfg.groupCode || cfg.groupId || '').trim().toLowerCase();
        if (!grp1 || !cfgGrp || cfgGrp === grp1) return true;
      }
    }
  }

  if (s1.combinedSubjectId && s2.combinedSubjectId && String(s1.combinedSubjectId).trim() === String(s2.combinedSubjectId).trim()) {
    return true;
  }

  const sub1 = String(s1.subject || '').trim().toLowerCase();
  const sub2 = String(s2.subject || '').trim().toLowerCase();
  if (sub1 === sub2 && g1 !== null && g1 === g2) return true;

  return false;
}

window.isLegitimateSameGroupSession = isLegitimateSameGroupSession;
  
  function isMatchingSub(sub1, sub2) {
    if (!sub1 || !sub2) return false;
    const s1 = String(sub1).trim().toLowerCase();
    const s2 = String(sub2).trim().toLowerCase();
    return s1 === s2 || s1.includes(s2) || s2.includes(s1);
  }

  // -------------------------------------------------------------------------
  // කාලසටහන වගුව ඇඳීම
  // -------------------------------------------------------------------------
  days.forEach((d, dayIndex) => {
    let rowHtml = `<tr class="hover:bg-slate-50/60 transition border-b border-slate-200">`;
    
    // දිනය තීරුව
    rowHtml += `
      <td class="p-2.5 font-bold text-slate-800 bg-slate-100/70 border-r border-slate-200 whitespace-nowrap text-center">
        <span class="text-xs block text-indigo-900">${d.short}</span>
      </td>
    `;

    // කාලච්ඡේද 1 සිට 8 දක්වා
    for (let p = 1; p <= 8; p++) {

      // විවේකය තීරුව (Interval)
      if (p === 5 && dayIndex === 0) {
        rowHtml += `
          <td rowspan="5" class="bg-amber-50/90 border-r border-slate-200 text-amber-800 font-extrabold text-[11px] p-1 tracking-widest uppercase select-none shadow-inner" style="writing-mode: vertical-rl; text-orientation: mixed;">
            වි වේ ක ය
          </td>
        `;
      }

      // Slot එක සෙවීම
      const slot = (masterSchedule || []).find(s => 
        (String(s.classId).trim().toLowerCase() === String(selectedClassId).trim().toLowerCase() || (cls && String(s.classId).trim().toLowerCase() === String(cls.name).trim().toLowerCase())) && 
        (typeof isSlotMatchingDay === "function" ? isSlotMatchingDay(s.day, d.id) : Number(s.day) === Number(d.id)) && 
        Number(s.period) === Number(p)
      );

      if (slot && slot.subject) {
        let slotContentHtml = "";
        const isCombinedOrBasket = !!(slot.isCombined || slot.isBasket || slot.combinedSubjectId || slot.groupCode);
        const isLocked = Boolean(slot.isLocked);

        // Highlight පරීක්ෂාව
        let isSlotHighlighted = false;
        if (window.activeHighlightedSubject) {
          if (isMatchingSub(slot.subject, window.activeHighlightedSubject)) {
            isSlotHighlighted = true;
          } else if (Array.isArray(slot.basketItems)) {
            isSlotHighlighted = slot.basketItems.some(b => isMatchingSub(b.subject, window.activeHighlightedSubject));
          }
        }

        // ගුරුවරයා Settings සමඟ Dynamic Sync කිරීම
        const subKey = typeof cleanSubjectKey === "function" ? cleanSubjectKey(slot.subject) : String(slot.subject || '').trim().toLowerCase();
        if (!isCombinedOrBasket && cls && cls.subjectTeachers && !advRule(cls,slot.subject)?.enabled) {
          const configuredTid = cls.subjectTeachers[subKey];
          const cleanTid = (configuredTid && configuredTid !== "NONE") ? configuredTid : null;
          if (slot.teacherId !== cleanTid) {
            slot.teacherId = cleanTid;
            isScheduleDirty = true;
          }
        }

        // ගුරු ගැටුම් පරීක්ෂාව
        let hasClash = false;
        let clashingClassNames = [];
        let clashingTeacherNames = [];
        let clashingTeacherIds = new Set();
        let clashTipText = "";

        const slotTeachers = getTeachersFromSlotObj(slot);

        if (slotTeachers.length > 0) {
          const otherSlotsAtTime = (masterSchedule || []).filter(s => 
            s !== slot &&
            (typeof isSlotMatchingDay === "function" ? isSlotMatchingDay(s.day, d.id) : Number(s.day) === Number(d.id)) &&
            Number(s.period) === Number(p)
          );

          slotTeachers.forEach(tid => {
            otherSlotsAtTime.forEach(os => {
              const osTeachers = getTeachersFromSlotObj(os);
              if (osTeachers.includes(tid)) {
                const isLegitSameGroup = isLegitimateSameGroupSession(slot, os);

                if (!isLegitSameGroup) {
                  hasClash = true;
                  clashingTeacherIds.add(tid);

                  const matchedCls = (schoolClasses || []).find(c => 
                    String(c.id).trim().toLowerCase() === String(os.classId).trim().toLowerCase() ||
                    String(c.name).trim().toLowerCase() === String(os.classId).trim().toLowerCase()
                  );
                  const cName = matchedCls ? (matchedCls.name || matchedCls.id) : os.classId;
                  clashingClassNames.push(cName);

                  const tObj = (teachers || []).find(t => String(t.id).trim().toLowerCase() === tid);
                  clashingTeacherNames.push(tObj ? tObj.name : tid);
                }
              }
            });
          });

          if (hasClash) {
            clashingClassNames = [...new Set(clashingClassNames)];
            clashingTeacherNames = [...new Set(clashingTeacherNames)];

            clashTipText = `⚠️ අවවාදයයි: ගුරු ගැටුමකි!\n` +
                           `• ගුරුභවතා: ${clashingTeacherNames.join(", ")}\n` +
                           `• ගැටුම පවතින පන්ති: ${clashingClassNames.join(" සහ ")} සමඟ ගැටුමක් පවතී.\n` +
                           `• කාලය: ${d.short} - ${p} වන කාලච්ඡේදය`;
          }
        }

        // 🔴 පිරිසිදු, පැහැදිලි පසුබිම් වර්ණ පද්ධතිය (පෙර පැවති අලංකාර ක්‍රමය)
        let bgClass = "bg-indigo-50/40 hover:bg-indigo-100/60 border-r border-slate-200";

        if (hasClash) {
          bgClass = "bg-rose-50/95 hover:bg-rose-100 border-r border-rose-400 text-rose-950 ring-2 ring-rose-400 shadow-sm";
        } else if (isSlotHighlighted) {
          bgClass = "bg-sky-100 hover:bg-sky-200/80 border-r border-sky-400 text-sky-950 ring-2 ring-sky-500 shadow-md font-bold";
        } else if (isLocked) {
          bgClass = "bg-amber-50/90 hover:bg-amber-100/80 border-r border-amber-300 text-amber-950 ring-1 ring-amber-300 shadow-xs";
        } else if (isCombinedOrBasket) {
          bgClass = "bg-gradient-to-br from-indigo-50/70 to-emerald-50/60 border-r border-indigo-200";
        }

        const leftPaddingClass = isLocked ? "pl-5" : "";

        // BASKET සහ COMBINED විෂයන් පෙන්වීම
        if (isCombinedOrBasket) {
          let items = [];
          if (Array.isArray(slot.basketItems)) items = slot.basketItems;
          else if (slot.basketItems && typeof slot.basketItems === "object") items = Object.values(slot.basketItems);

          const miniList = items.map(it => {
            let tName = timetableTeacherHtml(advTeacherNames(it) || 'නැත');
            const isThisTeacherClashing = advSlotIds(it).some(id=>clashingTeacherIds.has(advKey(id)));
            const isItemHighlighted = window.activeHighlightedSubject && isMatchingSub(it.subject, window.activeHighlightedSubject);

            return `
              <div class="flex items-center justify-between text-[8.5px] py-0.5 border-b border-indigo-100/60 last:border-0 leading-tight ${isItemHighlighted ? 'bg-sky-200/80 font-black rounded px-1' : ''} ${isThisTeacherClashing ? 'bg-rose-100/70 rounded px-1' : ''}">
                <span class="font-bold text-indigo-950 truncate max-w-[55%]">${it.subject}</span>
                <span class="text-slate-600 min-w-0 max-w-[65%] text-left font-medium">${tName}</span>
              </div>
            `;
          }).join("");

          slotContentHtml = `
            <div class="${leftPaddingClass} flex items-center justify-between gap-1 pr-14 pb-0.5">
              <span class="font-black text-[10.5px] text-indigo-950 truncate">
                <i class="fa-solid fa-layer-group text-[9px] text-indigo-600"></i> ${slot.subject}
              </span>
              <span class="bg-indigo-200 text-indigo-800 text-[8px] px-1 py-0.2 rounded font-black shrink-0">${slot.groupCode || 'GRP'}</span>
            </div>
            <div class="mt-0.5 bg-white/70 rounded p-1 border border-indigo-100/80 ${leftPaddingClass}">
              ${miniList || '<span class="text-[8.5px] text-slate-400">ගුරුවරුන් නැත</span>'}
            </div>
          `;
        } else {
          // සාමාන්‍ය තනි විෂය
          let teacherBadge = '';
          const validTeacherId = slot.teacherId && String(slot.teacherId).trim() !== "" && slot.teacherId !== "NONE" && slot.teacherId !== "EXCLUDED";
          
          if (advSlotIds(slot).length) {
            const tch = (teachers || []).find(t => String(t.id).trim().toLowerCase() === String(slot.teacherId).trim().toLowerCase());
            const no = tch && tch.schoolNo ? `[${tch.schoolNo}]` : "";
            const tName = timetableTeacherHtml(advTeacherNames(slot));
            teacherBadge = `
              <div class="mt-1 flex items-center gap-1 text-[9px] font-semibold text-slate-700 bg-white/80 border border-slate-200/90 rounded px-1.5 py-0.5 w-fit max-w-full shadow-2xs">
                <i class="fa-solid fa-user text-[8px] text-indigo-500 shrink-0"></i>
                <span class="min-w-0 text-left">${tName}</span>
              </div>
            `;
          } else {
            teacherBadge = `
              <div class="mt-1 inline-flex items-center gap-1 text-[8.5px] font-bold text-amber-700 bg-amber-100/80 border border-amber-300/80 rounded px-1.5 py-0.5">
                <i class="fa-solid fa-circle-exclamation text-[8px] text-amber-600"></i> ගුරුවරයෙකු නැත
              </div>
            `;
          }

          slotContentHtml = `
            <div class="${leftPaddingClass} font-bold text-xs text-indigo-950 truncate pr-14" title="${slot.subject}">
              ${slot.subject}
            </div>
            <div class="${leftPaddingClass}">
              ${teacherBadge}
            </div>
          `;
        }

        // Clash අනතුරු ඇඟවීමේ Badge එක
        if (hasClash) {
          const classListStr = clashingClassNames.join(" සහ ");
          slotContentHtml += `
            <div title="${clashTipText}" 
                 class="mt-1 bg-rose-600 hover:bg-rose-700 text-white text-[8px] font-black px-1.5 py-0.5 rounded flex flex-col items-center justify-center gap-0.5 animate-pulse shadow-xs cursor-help transition">
              <div class="flex items-center gap-1">
                <i class="fa-solid fa-triangle-exclamation"></i> ගුරු ගැටුමකි!
              </div>
              <span class="text-[7.5px] font-semibold text-rose-100 truncate max-w-full">
                (${classListStr})
              </span>
            </div>
          `;
        }

        const cleanSub = String(slot.subject || '').replace(/'/g, "\\'");
        const cleanCombId = String(slot.combinedSubjectId || '').replace(/'/g, "\\'");

        // Slot Table Cell එක Render කිරීම
        rowHtml += `
          <td data-slot-cell="true"
              data-subject="${cleanSub}"
              data-has-clash="${hasClash}"
              data-is-locked="${isLocked}"
              data-is-combined="${isCombinedOrBasket}"
              ondragover="handleSlotDragOver(event)"
              ondragleave="handleSlotDragLeave(event)"
              ondrop="handleSlotDrop(event, '${selectedClassId}', ${d.id}, ${p})"
              onclick="handleSlotCellClick(event, '${selectedClassId}', ${d.id}, ${p}, '${cleanSub}')"
              ondblclick="triggerEditModal(event, '${selectedClassId}', ${d.id}, ${p})"
              title="ක්ලික් කරන්න: Highlight කිරීමට | දෙවරක් ක්ලික් කරන්න: සංස්කරණයට"
              class="p-1.5 cursor-pointer transition relative group select-none min-w-[105px] align-top ${bgClass}">
            
            <!-- Lock Icon (Amber) -->
            ${isLocked ? `
              <button type="button"
                      onclick="event.stopPropagation(); toggleSlotLock('${selectedClassId}', ${d.id}, ${p})"
                      title="අගුළු ලා ඇත (Unlock කිරීමට ඔබන්න)"
                      class="absolute top-1 left-1 w-4 h-4 rounded bg-amber-500 text-white flex items-center justify-center shadow-xs hover:bg-amber-600 transition cursor-pointer z-20">
                <i class="fa-solid fa-lock text-[8px]"></i>
              </button>
            ` : ''}

            <!-- Action Buttons on Hover -->
            <div class="absolute top-1 right-1 flex items-center gap-1 z-30 opacity-0 group-hover:opacity-100 transition">
              <button type="button"
                      onclick="triggerEditModal(event, '${selectedClassId}', ${d.id}, ${p})"
                      title="සංස්කරණය කරන්න"
                      class="w-6 h-6 rounded-md bg-white hover:bg-indigo-600 text-slate-700 hover:text-white border border-slate-300 hover:border-indigo-600 flex items-center justify-center shadow-sm transition cursor-pointer">
                <i class="fa-solid fa-pen text-[9px] pointer-events-none"></i>
              </button>

              <button type="button"
                      onclick="event.stopPropagation(); toggleSlotLock('${selectedClassId}', ${d.id}, ${p})"
                      title="${isLocked ? 'Unlock කරන්න' : 'අගුළු ලෑමට ඔබන්න'}"
                      class="w-6 h-6 rounded-md bg-white hover:bg-amber-500 text-amber-600 hover:text-white border border-slate-300 hover:border-amber-500 flex items-center justify-center shadow-sm transition cursor-pointer">
                <i class="fa-solid ${isLocked ? 'fa-lock' : 'fa-lock-open'} text-[9px] pointer-events-none"></i>
              </button>

              ${!isLocked ? `
                <button type="button"
                        onclick="event.stopPropagation(); removeSingleClassSlot('${selectedClassId}', ${d.id}, ${p}, '${cleanCombId}', '${cleanSub}')"
                        class="w-6 h-6 rounded-md bg-white hover:bg-rose-600 text-slate-500 hover:text-white border border-slate-300 hover:border-rose-600 flex items-center justify-center shadow-sm transition cursor-pointer"
                        title="කාලච්ඡේදය ඉවත් කරන්න">
                  <i class="fa-solid fa-xmark text-[11px] pointer-events-none"></i>
                </button>
              ` : ''}
            </div>

            ${slotContentHtml}
          </td>
        `;
      } else {
        // හිස් කොටුව
        rowHtml += `
          <td ondragover="handleSlotDragOver(event)"
              ondragleave="handleSlotDragLeave(event)"
              ondrop="handleSlotDrop(event, '${selectedClassId}', ${d.id}, ${p})"
              onclick="triggerEditModal(event, '${selectedClassId}', ${d.id}, ${p})" 
              class="p-2 border-r border-slate-200 cursor-pointer hover:bg-slate-100/80 transition text-slate-300 hover:text-indigo-600 group select-none min-w-[90px] text-center">
            <span class="text-xs group-hover:hidden">-</span>
            <span class="hidden group-hover:inline-flex items-center gap-0.5 text-[10px] font-bold text-indigo-600">
              <i class="fa-solid fa-plus text-[9px]"></i> එක් කරන්න
            </span>
          </td>
        `;
      }
    }

    rowHtml += `</tr>`;
    tbody.innerHTML += rowHtml;
  });

  if (isScheduleDirty && typeof saveAllToStorage === "function") {
    saveAllToStorage();
  }
}

window.renderClassTimetableGrid = renderClassTimetableGrid;


    
function removeSingleClassSlot(classId, day, period, combinedSubjectId, subjectName) {
  const cleanCid = String(classId).trim().toLowerCase();
  day = Number(day);
  period = Number(period);

  let scheduleList = (typeof masterSchedule !== "undefined" && Array.isArray(masterSchedule)) 
    ? masterSchedule 
    : (window.masterSchedule || []);

  const cls = (window.schoolClasses || []).find(c => 
    String(c.id).trim().toLowerCase() === cleanCid || 
    String(c.name).trim().toLowerCase() === cleanCid
  );

  const slotIndex = scheduleList.findIndex(s => 
    (String(s.classId).trim().toLowerCase() === cleanCid || (cls && String(s.classId).trim().toLowerCase() === String(cls.name).trim().toLowerCase())) &&
    (typeof isSlotMatchingDay === "function" ? isSlotMatchingDay(s.day, day) : Number(s.day) === day) &&
    Number(s.period) === period
  );

  if (slotIndex === -1) return;

  const targetSlot = scheduleList[slotIndex];

  // Lock කර ඇත්නම් වැළැක්වීම
  if (targetSlot.isLocked) {
    alert("⛔ මෙම කාලච්ඡේදය අගුළු ලා (Locked) ඇත! ඉවත් කිරීමට පෙර Unlock කරන්න.");
    return;
  }

  // අදාළ පන්තියේ Slot එක පමණක් ඉවත් කිරීම (අනෙක් පන්තිවල ගැටුණු විෂයන් එලෙසම පවතී)
  scheduleList.splice(slotIndex, 1);

  if (typeof masterSchedule !== "undefined") masterSchedule = scheduleList;
  window.masterSchedule = scheduleList;

  if (typeof saveAllToStorage === "function") saveAllToStorage();
  if (typeof renderClassTimetableGrid === "function") renderClassTimetableGrid();
  if (typeof renderSubjectQuotaTray === "function") renderSubjectQuotaTray(classId);
}

window.removeSingleClassSlot = removeSingleClassSlot;

    
// 🔴 Lock / Unlock ක්‍රියාවලිය පාලනය කරන ශ්‍රිතය
// 🔴 Basket සහ Combined විෂයන්හි සියලුම පන්ති එකවර Lock / Unlock කරන ශ්‍රිතය
function toggleSlotLock(classId, day, period) {
  const cleanCid = String(classId).trim().toLowerCase();
  day = Number(day);
  period = Number(period);

  let scheduleList = (typeof masterSchedule !== "undefined" && Array.isArray(masterSchedule)) 
    ? masterSchedule 
    : (window.masterSchedule || []);

  const cls = (window.schoolClasses || []).find(c => 
    String(c.id).trim().toLowerCase() === cleanCid || 
    String(c.name).trim().toLowerCase() === cleanCid
  );

  // 1. ක්ලික් කළ පන්තියේ අදාළ Slot එක සොයා ගැනීම
  const targetSlot = scheduleList.find(s => 
    (String(s.classId).trim().toLowerCase() === cleanCid || (cls && String(s.classId).trim().toLowerCase() === String(cls.name).trim().toLowerCase())) &&
    (typeof isSlotMatchingDay === "function" ? isSlotMatchingDay(s.day, day) : Number(s.day) === day) &&
    Number(s.period) === period
  );

  if (!targetSlot) return;

  // නව Lock තත්ත්වය (True <-> False)
  const newLockState = !Boolean(targetSlot.isLocked);
  
  // Basket හෝ Combined විෂයක්දැයි හඳුනාගැනීම
  const isCombinedOrBasket = !!(targetSlot.isCombined || targetSlot.isBasket || targetSlot.combinedSubjectId);

  if (isCombinedOrBasket) {
    // 🔴 2. Basket / Combined නම්: එකම වේලාවේ ඇති සියලුම පන්ති (6A, 6B, 6C...) එකවර Lock/Unlock කිරීම
    const combId = targetSlot.combinedSubjectId ? String(targetSlot.combinedSubjectId).trim() : null;
    const targetSubKey = typeof cleanSubjectKey === "function" 
      ? cleanSubjectKey(targetSlot.subject) 
      : String(targetSlot.subject || '').trim().toLowerCase();

    scheduleList.forEach(s => {
      const sMatchesDay = (typeof isSlotMatchingDay === "function" ? isSlotMatchingDay(s.day, day) : Number(s.day) === day);
      const sMatchesPeriod = Number(s.period) === period;

      if (sMatchesDay && sMatchesPeriod) {
        // ක්‍රමය A: combinedSubjectId එක සමාන නම්
        const sameCombId = combId && s.combinedSubjectId && String(s.combinedSubjectId).trim() === combId;
        
        // ක්‍රමය B: Basket/Combined වී එකම විෂය නම හෝ Basket Group එක ඇත්නම්
        const sSubKey = typeof cleanSubjectKey === "function" 
          ? cleanSubjectKey(s.subject) 
          : String(s.subject || '').trim().toLowerCase();
        const sameBasketSub = (s.isCombined || s.isBasket) && (sSubKey === targetSubKey);

        if (sameCombId || sameBasketSub) {
          s.isLocked = newLockState;
        }
      }
    });
  } else {
    // 🔴 3. සාමාන්‍ය තනි විෂයක් නම් අදාළ පන්තිය පමණක් Lock කිරීම
    targetSlot.isLocked = newLockState;
  }

  // මතකය (Memory) යාවත්කාලීන කිරීම
  if (typeof masterSchedule !== "undefined") masterSchedule = scheduleList;
  window.masterSchedule = scheduleList;

  // ස්ථිරව සුරැකීම සහ Grid එක Refresh කිරීම
  if (typeof saveAllToStorage === "function") saveAllToStorage();
  if (typeof renderClassTimetableGrid === "function") renderClassTimetableGrid();
}

window.toggleSlotLock = toggleSlotLock;


window.renderClassTimetableGrid = renderClassTimetableGrid;
    
    // 4. Drag & Drop Event Handlers
// =========================================================================
    // BULLETPROOF DRAG & DROP CONTROLLERS FOR TIMETABLE GRID
    // =========================================================================

// පන්තියක විෂයභාර ගුරුවරයා වෙනස් කළ විට Master Schedule එකෙහි පවතින සියලුම Slots ක්ෂණිකව යාවත්කාලීන කරන ශ්‍රිතය
function updateAssignedTeacherInSchedule(classId, subjectName, newTeacherId) {
  if (advRule(advClass(classId),subjectName)?.enabled) return;
  const cleanCid = String(classId).trim().toLowerCase();
  const subKey = typeof cleanSubjectKey === "function" ? cleanSubjectKey(subjectName) : subjectName.trim().toLowerCase();

  let scheduleList = (typeof masterSchedule !== "undefined" && Array.isArray(masterSchedule)) 
    ? masterSchedule 
    : (window.masterSchedule || []);

  // අදාළ පන්තියේ එම විෂය සහිත සියලුම Slots සොයා නව ගුරුවරයා ආදේශ කිරීම
  scheduleList.forEach(slot => {
    if (String(slot.classId).trim().toLowerCase() === cleanCid) {
      const currentSubKey = typeof cleanSubjectKey === "function" ? cleanSubjectKey(slot.subject) : slot.subject.trim().toLowerCase();
      
      // සාමාන්‍ය තනි විෂයක් නම්
      if (currentSubKey === subKey) {
        slot.teacherId = newTeacherId;
      }

      // Combined / Basket විෂයක් නම් ඒ තුළ ඇති අදාළ විෂය යාවත්කාලීන කිරීම
      if (slot.isCombined || slot.isBasket) {
        if (Array.isArray(slot.basketItems)) {
          slot.basketItems.forEach(item => {
            const itemKey = typeof cleanSubjectKey === "function" ? cleanSubjectKey(item.subject) : item.subject.trim().toLowerCase();
            if (itemKey === subKey) {
              item.teacherId = newTeacherId;
            }
          });
        }
      }
    }
  });

  // මතකය (Memory) යාවත්කාලීන කිරීම
  if (typeof masterSchedule !== "undefined") masterSchedule = scheduleList;
  window.masterSchedule = scheduleList;

  // ස්ථිරව සුරැකීම සහ අතුරුමුහුණත (UI) ක්ෂණිකව Refresh කිරීම
  if (typeof saveAllToStorage === "function") saveAllToStorage();
  if (typeof renderClassTimetableGrid === "function") renderClassTimetableGrid();
  if (typeof renderSubjectQuotaTray === "function") renderSubjectQuotaTray(classId);
}

window.updateAssignedTeacherInSchedule = updateAssignedTeacherInSchedule;

    
    // 1. Drop එකට ඉඩ ලබාදීම (Drag Over) - මෙය අනිවාර්ය වේ!
// 1. කොටුව මතට Drag කරගෙන එන විට Drop කිරීමට ඉඩ ලබාදීම (අනිවාර්ය වේ)
    function handleSlotDragOver(e) {
      e.preventDefault();
      if (e.dataTransfer) {
        e.dataTransfer.dropEffect = "copy";
      }
      e.currentTarget.classList.add("bg-indigo-100", "border-indigo-400");
    }
function validateCurriculumSubjectForClass(classId, subjectName) {
      const cls = (schoolClasses || []).find(c => String(c.id) === String(classId));
      if (!cls || !subjectName) return false;

      const subNorm = typeof normalizeSubjectString === "function" 
        ? normalizeSubjectString(subjectName) 
        : subjectName.trim().toLowerCase();

      return (curriculumSubjects || []).some(cs => 
        Number(cs.grade) === Number(cls.grade) && 
        (typeof normalizeSubjectString === "function" ? normalizeSubjectString(cs.subject) === subNorm : cs.subject.trim().toLowerCase() === subNorm)
      );
    }

    window.validateCurriculumSubjectForClass = validateCurriculumSubjectForClass;
    
    
 // 2. Drag ඉවත් වූ විට Style එක සාමාන්‍ය කිරීම (Drag Leave)
function handleSlotDragLeave(e) {
      e.currentTarget.classList.remove("bg-indigo-100", "border-indigo-400");
    }

// =========================================================================
    // ERROR-PROOF BASKET SETUP MODAL CONTROLLER
    // =========================================================================



    
    // Classes Checkboxes පිරවීමේ ආරක්ෂිත ශ්‍රිතය
    function populateBasketClassesCheckboxes() {
      const container = document.getElementById("basketClassesCheckboxContainer");
      if (!container) return;
      container.innerHTML = "";

      const classList = Array.isArray(schoolClasses) ? schoolClasses : [];
      if (classList.length === 0) {
        container.innerHTML = '<span class="text-xs text-amber-600 font-semibold">පන්ති කිසිවක් ලියාපදිංචි කර නැත.</span>';
        return;
      }

      classList.forEach(cls => {
        container.innerHTML += `
          <label class="inline-flex items-center gap-1.5 bg-slate-50 border border-slate-200 px-2 py-1 rounded-md text-xs font-semibold cursor-pointer hover:bg-violet-50">
            <input type="checkbox" value="${cls.id}" class="basket-class-checkbox accent-violet-600 rounded">
            <span>${cls.name} (G-${cls.grade})</span>
          </label>
        `;
      });
    }

// =========================================================================
    // GRADE-ISOLATED BASKET CONTROLLER & DEDUPLICATED WORKLOAD ENGINE
    // =========================================================================

    window.basketGroups = window.basketGroups || [];

    try {
      const savedBaskets = localStorage.getItem("sch_basket_groups_v1");
      if (savedBaskets) window.basketGroups = JSON.parse(savedBaskets);
    } catch (e) { window.basketGroups = []; }

    // 1. Modal එක විවෘත කිරීම
    function openBasketSetupModal() {
      const modal = document.getElementById("basketSetupModal");
      if (!modal) return;

      populateBasketGradesDropdown();
      onBasketGradeChange();
      renderExistingBasketsList();

      modal.classList.remove("hidden");
    }

    function closeBasketSetupModal() {
      const modal = document.getElementById("basketSetupModal");
      if (modal) modal.classList.add("hidden");
    }

    // 2. ශ්‍රේණි Dropdown එක පිරවීම
    function populateBasketGradesDropdown() {
      const gradeSelect = document.getElementById("basketGradeSelect");
      if (!gradeSelect) return;

      const grades = [...new Set((schoolClasses || []).map(c => cleanGradeNum(c.grade)))].filter(g => g > 0).sort((a, b) => a - b);
      gradeSelect.innerHTML = "";

      grades.forEach(g => {
        gradeSelect.innerHTML += `<option value="${g}">Grade ${g}</option>`;
      });

      // දැනට Active පන්තියේ ශ්‍රේණිය ඇත්නම් එය Default ලෙස තේරීම
      const activeSelect = document.getElementById("activeClassSelect") || document.getElementById("classTimetableSelectClass");
      if (activeSelect && activeSelect.value) {
        const activeCls = (schoolClasses || []).find(c => String(c.id) === String(activeSelect.value));
        if (activeCls) gradeSelect.value = cleanGradeNum(activeCls.grade);
      }
    }

   
// =========================================================================
// ⚡ PEDAGOGICAL BIDIRECTIONAL SMART GROUP SWAP CLASH RESOLVER (AI ENHANCED)
// (Zero-Day -> Contiguous Double Period -> User Confirmation Logic ඇතුළත් කර ඇත)
// =========================================================================
function autoResolveScheduleClashes() {
  if (advAnyRule()) {alert("Advanced rules තිබෙන විට legacy auto-clash mover භාවිත නොකරන්න. Main Auto Generator භාවිත කරන්න.");return;}
  let scheduleList = (typeof masterSchedule !== "undefined" && Array.isArray(masterSchedule)) 
    ? masterSchedule 
    : (window.masterSchedule || []);

  if (!scheduleList || scheduleList.length === 0) {
    alert("කාලසටහනේ කිසිදු දත්තයක් හමු නොවීය.");
    return;
  }

  const days = [0, 1, 2, 3, 4]; // සඳුදා - සිකුරාදා
  const periods = [1, 2, 3, 4, 5, 6, 7, 8];
  const sinhalaDayNames = ["සඳුදා", "අඟහරුවාදා", "බදාදා", "බ්‍රහස්පතින්දා", "සිකුරාදා"];

  let totalResolved = 0;
  let skippedLockedCount = 0;

  // -------------------------------------------------------------------------
  // 1. සහායක ශ්‍රිත (Helpers)
  // -------------------------------------------------------------------------
  function isSameDay(d1, d2) {
    if (typeof isSlotMatchingDay === "function") return isSlotMatchingDay(d1, d2);
    if (d1 === d2 || String(d1).trim() === String(d2).trim()) return true;
    const sinhalaDays = ["සඳුදා", "අඟහරුවාදා", "බදාදා", "බ්‍රහස්පතින්දා", "සිකුරාදා"];
    const idx1 = sinhalaDays.indexOf(String(d1).trim()) !== -1 ? sinhalaDays.indexOf(String(d1).trim()) : Number(d1);
    const idx2 = sinhalaDays.indexOf(String(d2).trim()) !== -1 ? sinhalaDays.indexOf(String(d2).trim()) : Number(d2);
    return !isNaN(idx1) && !isNaN(idx2) && idx1 === idx2;
  }

  function isClassMatch(c1, c2) {
    if (!c1 || !c2) return false;
    const str1 = String(typeof c1 === 'object' ? (c1.id || c1.name) : c1).trim().toLowerCase().replace(/[\s\-_]/g, '');
    const str2 = String(typeof c2 === 'object' ? (c2.id || c2.name) : c2).trim().toLowerCase().replace(/[\s\-_]/g, '');
    return str1 === str2;
  }

  function extractGrade(slot) {
    if (!slot) return null;
    if (slot.grade && !isNaN(parseInt(slot.grade))) return parseInt(slot.grade, 10);
    const match = String(slot.classId || '').match(/\d+/);
    return match ? parseInt(match[0], 10) : null;
  }

  function extractTeachersFromSlot(slot) {
    if (Array.isArray(slot.teacherIds)) return advSlotIds(slot).map(advKey);
    const tids = new Set();
    if (slot.teacherId && slot.teacherId !== "NONE" && slot.teacherId !== "EXCLUDED") {
      tids.add(String(slot.teacherId).trim().toLowerCase());
    }
    if (Array.isArray(slot.basketItems)) {
      slot.basketItems.forEach(b => {
        if (b.teacherId && b.teacherId !== "NONE") tids.add(String(b.teacherId).trim().toLowerCase());
      });
    }
    if (Array.isArray(slot.teachers)) {
      slot.teachers.forEach(t => {
        const tid = typeof t === "object" ? t.id : t;
        if (tid && tid !== "NONE") tids.add(String(tid).trim().toLowerCase());
      });
    }
    return Array.from(tids);
  }

  function getSafeSlotGroupId(slot) {
    if (!slot) return null;
    const cleanSub = String(slot.subject || '').trim().toLowerCase();
    const cleanCid = String(slot.classId || '').trim().toLowerCase();
    const grade = extractGrade(slot);

    const configs = window.combinedCurriculumSubjects || window.combinedSubjects || [];
    if (Array.isArray(configs)) {
      for (let i = 0; i < configs.length; i++) {
        const cfg = configs[i];
        const cfgClasses = (cfg.classes || cfg.applicableClasses || []).map(c => String(c).trim().toLowerCase());
        const cfgSubs = (cfg.subjects || []).map(s => String(s).trim().toLowerCase());
        const cfgName = String(cfg.name || '').trim().toLowerCase();

        const classMatches = cfgClasses.includes(cleanCid);
        if (!classMatches) continue;

        const subMatches = cfgSubs.some(s => cleanSub === s || cleanSub.includes(s) || s.includes(cleanSub)) ||
                           (cfgName && (cleanSub === cfgName || cleanSub.includes(cfgName) || cfgName.includes(cleanSub))) ||
                           (slot.isCombined && cfgSubs.length === 0);

        if (classMatches && subMatches) {
          const cfgId = cfg.id || cfg.groupId || `CFG_${i}_${cfg.name || ''}`;
          return `GR${grade || 'X'}_${cfgId}`;
        }
      }
    }

    if ((slot.isCombined || slot.isBasket) && (slot.combinedGroupId || slot.groupId)) {
      return `GR${grade || 'X'}_${slot.combinedGroupId || slot.groupId}`;
    }
    if (slot.isCombined || slot.isBasket) {
      return `GR${grade || 'X'}_COMB_${cleanSub}`;
    }
    return null;
  }

  function areSlotsInSameGroup(s1, s2) {
    if (!s1 || !s2) return false;
    if (s1 === s2) return true;
    const g1 = extractGrade(s1);
    const g2 = extractGrade(s2);
    if (g1 !== null && g2 !== null && g1 !== g2) return false;

    const gid1 = getSafeSlotGroupId(s1);
    const gid2 = getSafeSlotGroupId(s2);
    if (!gid1 || !gid2) return false;
    return gid1 === gid2;
  }

  function isTeacherFree(teacherId, day, period, currentBlockSlots = []) {
    if (!teacherId) return true;
    const tid = String(teacherId).trim().toLowerCase();
    const excludes = Array.isArray(currentBlockSlots) ? currentBlockSlots : [currentBlockSlots];

    return !scheduleList.some(s => {
      if (excludes.includes(s)) return false;
      if (!isSameDay(s.day, day) || Number(s.period) !== Number(period)) return false;

      const tList = extractTeachersFromSlot(s);
      if (!tList.includes(tid)) return false;

      const isPartOfSameGroup = currentBlockSlots.some(bs => areSlotsInSameGroup(bs, s));
      return !isPartOfSameGroup;
    });
  }

  function isClassSlotFree(classId, day, period, excludeSlots = []) {
    const excludes = Array.isArray(excludeSlots) ? excludeSlots : [excludeSlots];
    return !scheduleList.some(s => {
      if (excludes.includes(s)) return false;
      return isClassMatch(s.classId, classId) && isSameDay(s.day, day) && Number(s.period) === Number(period);
    });
  }

  // -------------------------------------------------------------------------
  // 🎓 2. අධ්‍යාපනික ප්‍රමුඛතා පරීක්ෂාව (Zero-Day -> Double Period -> Split)
  // -------------------------------------------------------------------------
  function evaluatePedagogicalPlacement(classId, targetDay, targetPeriod, subject, excludeSlots = []) {
    const excludes = Array.isArray(excludeSlots) ? excludeSlots : [excludeSlots];
    const cleanSub = String(subject || '').trim().toLowerCase();

    // අදාළ පන්තියේ targetDay දින දැනට පවතින මෙම විෂයේ කාලච්ඡේද සොයා ගැනීම
    const existingPeriods = [];
    scheduleList.forEach(s => {
      if (excludes.includes(s)) return;
      if (!s || !s.subject) return;
      if (!isClassMatch(s.classId, classId) || !isSameDay(s.day, targetDay)) return;

      const sSub = String(s.subject).trim().toLowerCase();
      if (sSub === cleanSub) {
        existingPeriods.push(Number(s.period));
      } else if (Array.isArray(s.basketItems) && s.basketItems.some(b => String(b.subject || '').trim().toLowerCase() === cleanSub)) {
        existingPeriods.push(Number(s.period));
      }
    });

    // 🌟 Tier 1: අදාළ දිනයේ මෙම විෂය කිසිසේත්ම නැත (Zero-Day Distribution)
    if (existingPeriods.length === 0) {
      return { tier: 1, score: 100, label: "Zero-Day (නව දිනයක්)", existingPeriods };
    }

    // 🌟 Tier 2: දැනටමත් 1ක් ඇති අතර, ඊට යාබදව ද්විත්ව කාලච්ඡේදයක් සාදයි
    if (existingPeriods.length === 1) {
      const adj = existingPeriods[0];
      const isAdjacent = Math.abs(Number(targetPeriod) - adj) === 1;
      
      // 🛑 විවේකය (Interval: 4 සහ 5 අතර) හරහා ද්විත්ව කාලච්ඡේද නොසෑදීම
      const isCrossingInterval = (Number(targetPeriod) === 4 && adj === 5) || (Number(targetPeriod) === 5 && adj === 4);

      if (isAdjacent && !isCrossingInterval) {
        return { tier: 2, score: 80, label: "Double Period (ද්විත්ව කාලච්ඡේදය)", pairedWith: adj, existingPeriods };
      }
    }

    // ⚠️ Tier 3: එකම දිනයේ වෙන්වූ කාලච්ඡේද (උදා: 1 සහ 5) හෝ කාලච්ඡේද 3ක් එකතු වීම
    return { tier: 3, score: 20, label: "Split/Isolated (වෙන් වූ කාලච්ඡේද)", existingPeriods };
  }

  // -------------------------------------------------------------------------
  // 🔴 3. තනි Slot එකක් හෝ Group එකක් බුද්ධිමත්ව මාරු කරන ප්‍රධාන එන්ජිම
  // -------------------------------------------------------------------------
  function tryMoveBlock(targetSlot, day, period) {
    if (!targetSlot || targetSlot.isLocked) return false;

    const blockSlots = scheduleList.filter(s => 
      isSameDay(s.day, day) && 
      Number(s.period) === Number(period) &&
      (s === targetSlot || areSlotsInSameGroup(s, targetSlot))
    );

    // Block එකේ කිසියම් කොටසක් Locked නම් මාරු නොකරයි
    if (blockSlots.some(s => s.isLocked)) {
      skippedLockedCount++;
      return false;
    }

    const blockClasses = Array.from(new Set(blockSlots.map(s => String(s.classId).trim().toLowerCase())));
    const blockTeachers = new Set();
    blockSlots.forEach(s => extractTeachersFromSlot(s).forEach(t => blockTeachers.add(t)));
    const blockTeachersList = Array.from(blockTeachers);

    // සියලුම සුදුසු අපේක්ෂිත ස්ථාන (Candidates) ලැයිස්තුගත කර ලකුණු ලබා දීම
    const candidateMoves = [];

    // -----------------------------------------------------------------------
    // ක්‍රමය A: හිස් කාලච්ඡේදයක් (Empty Slot) වෙත මාරු කිරීමේ හැකියාවන් සෙවීම
    // -----------------------------------------------------------------------
    for (let candDay of days) {
      for (let candPeriod of periods) {
        if (isSameDay(candDay, day) && candPeriod === period) continue;

        const classesFree = blockClasses.every(cid => isClassSlotFree(cid, candDay, candPeriod, blockSlots));
        const teachersFree = blockTeachersList.every(t => isTeacherFree(t, candDay, candPeriod, blockSlots));

        if (classesFree && teachersFree) {
          // Block එකේ පන්ති සඳහා අධ්‍යාපනික ගැලපීම බැලීම
          let worstTier = 1;
          let totalScore = 0;
          let sampleFit = null;

          blockSlots.forEach(bs => {
            const fit = evaluatePedagogicalPlacement(bs.classId, candDay, candPeriod, bs.subject, blockSlots);
            if (fit.tier > worstTier) worstTier = fit.tier;
            totalScore += fit.score;
            sampleFit = fit;
          });

          candidateMoves.push({
            type: "EMPTY",
            candDay,
            candPeriod,
            tier: worstTier,
            score: totalScore / blockSlots.length,
            fit: sampleFit,
            blockSlots
          });
        }
      }
    }

    // -----------------------------------------------------------------------
    // ක්‍රමය B: Multi-Class Synchronized Group Swap (අනෙක් Unlocked විෂයන් සමඟ හුවමාරුව)
    // -----------------------------------------------------------------------
    for (let candDay of days) {
      for (let candPeriod of periods) {
        if (isSameDay(candDay, day) && candPeriod === period) continue;

        const teachersFreeAtTarget = blockTeachersList.every(t => 
          isTeacherFree(t, candDay, candPeriod, blockSlots)
        );
        if (!teachersFreeAtTarget) continue;

        const targetSlotsToSwap = [];
        let canSwapAll = true;

        for (let cid of blockClasses) {
          const existing = scheduleList.find(s => 
            isClassMatch(s.classId, cid) &&
            isSameDay(s.day, candDay) &&
            Number(s.period) === candPeriod
          );

          // හුවමාරු වන අනෙක් විෂය Unlocked සහ වෙනත් Group එකකට අයත් නොවන තනි විෂයක් විය යුතුය
          if (!existing || existing.isLocked || getSafeSlotGroupId(existing) !== null) {
            canSwapAll = false;
            break;
          }

          // එම තනි ගුරුවරයාට මෙම පැරණි වේලාවට (day, period) ඒමට හැකිද?
          const exTeachers = extractTeachersFromSlot(existing);
          const canExCome = exTeachers.every(et => isTeacherFree(et, day, period, [existing, ...blockSlots]));
          if (!canExCome) {
            canSwapAll = false;
            break;
          }

          targetSlotsToSwap.push(existing);
        }

        if (canSwapAll && targetSlotsToSwap.length === blockClasses.length) {
          // 🔴 දෙපාර්ශවයටම අධ්‍යාපනික නීති පරීක්ෂා කිරීම:
          // 1. අපේ Block එක candDay, candPeriod වෙත යනවිට
          let worstTier = 1;
          let totalScore = 0;
          let sampleFit = null;

          blockSlots.forEach(bs => {
            const fit = evaluatePedagogicalPlacement(bs.classId, candDay, candPeriod, bs.subject, blockSlots);
            if (fit.tier > worstTier) worstTier = fit.tier;
            totalScore += fit.score;
            sampleFit = fit;
          });

          // 2. මෙහාට Swap වී එන Unlocked විෂයයන්ට (day, period) හිදී සිදුවන බලපෑම
          targetSlotsToSwap.forEach(ts => {
            const fitSwap = evaluatePedagogicalPlacement(ts.classId, day, period, ts.subject, [ts]);
            if (fitSwap.tier > worstTier) worstTier = fitSwap.tier;
            totalScore += fitSwap.score;
          });

          const avgScore = totalScore / (blockSlots.length + targetSlotsToSwap.length);

          candidateMoves.push({
            type: "SWAP",
            candDay,
            candPeriod,
            targetSlotsToSwap,
            tier: worstTier,
            score: avgScore - 2, // Empty slot වලට සුළු වැඩි ප්‍රමුඛතාවයක් ලබා දීමට
            fit: sampleFit,
            blockSlots
          });
        }
      }
    }

    if (candidateMoves.length === 0) return false;

    // ලකුණු වැඩිම (හොඳම අධ්‍යාපනික ගැලපීම ඇති) අපේක්ෂකයන් මුලට ගැනීම
    candidateMoves.sort((a, b) => b.score - a.score);

    const bestMove = candidateMoves[0];

    // -----------------------------------------------------------------------
    // 🌟 ක්‍රියාත්මක කිරීමේ තීරණය (Execution Decision):
    // -----------------------------------------------------------------------
    // 1. Tier 1 (Zero-Day) හෝ Tier 2 (Double Period) නම් -> ස්වයංක්‍රීයව මාරු කරයි!
    if (bestMove.tier <= 2) {
      applyMove(bestMove, day, period);
      return true;
    }

    // 2. Tier 3 (Isolated Period - උදා: 1 සහ 5 වෙන් වූ කාලච්ඡේද) නම් -> පරිශීලකයාගෙන් විමසයි!
    const candDayName = sinhalaDayNames[bestMove.candDay] || `දින ${bestMove.candDay}`;
    const mainSlot = blockSlots[0];
    const existingStr = (bestMove.fit && bestMove.fit.existingPeriods) ? bestMove.fit.existingPeriods.join(', ') : 'වෙනත්';

    const confirmMsg = 
      `⚠️ කාලසටහන් විමසීමකි (AI Clash Resolver):\n\n` +
      `[${mainSlot.classId}] පන්තියේ '${mainSlot.subject}' විෂය සඳහා වෙනත් දිනයක් (Zero-Day) හෝ යාබද ද්විත්ව කාලච්ඡේදයක් හමු නොවීය.\n\n` +
      `දැනට හමුවූ එකම විසඳුම වන්නේ ${candDayName} දින ${bestMove.candPeriod} වන කාලයට මාරු කිරීමයි.\n` +
      `(නමුත් එම දිනයේ දැනටමත් ${existingStr} වන කාලච්ඡේදයේ මෙම විෂය පවතී - වෙන් වූ කාලච්ඡේද 2ක් වේ)\n\n` +
      `ඔබ මෙම වෙනස්කමට එකඟද?`;

    const userAgreed = confirm(confirmMsg);
    if (userAgreed) {
      applyMove(bestMove, day, period);
      return true;
    }

    return false;
  }

  // දත්ත ගබඩාවේ මාරු කිරීම සැබෑ ලෙස සිදු කිරීම
  function applyMove(moveObj, origDay, origPeriod) {
    if (moveObj.type === "EMPTY") {
      moveObj.blockSlots.forEach(s => {
        s.day = moveObj.candDay;
        s.period = moveObj.candPeriod;
      });
    } else if (moveObj.type === "SWAP") {
      moveObj.blockSlots.forEach(s => {
        s.day = moveObj.candDay;
        s.period = moveObj.candPeriod;
      });
      moveObj.targetSlotsToSwap.forEach(ts => {
        ts.day = origDay;
        ts.period = origPeriod;
      });
    }
  }

  // -------------------------------------------------------------------------
  // 4. ප්‍රධාන ගැටුම් නිරාකරණ ලූපය (Bidirectional Checking)
  // -------------------------------------------------------------------------
  const maxPasses = 15;
  let remainingClashes = [];

  for (let pass = 1; pass <= maxPasses; pass++) {
    let resolvedInThisPass = 0;
    remainingClashes = [];

    
    for (let day of days) {
      for (let period of periods) {
        const slotsAtTime = scheduleList.filter(s => isSameDay(s.day, day) && Number(s.period) === Number(period));

        const teacherMap = {};
        slotsAtTime.forEach(s => {
          const tList = extractTeachersFromSlot(s);
          tList.forEach(tid => {
            if (!teacherMap[tid]) teacherMap[tid] = [];
            teacherMap[tid].push(s);
          });
        });

        for (let tid in teacherMap) {
          const slots = teacherMap[tid];
          if (slots.length <= 1) continue;

          let conflictingPair = null;
          for (let i = 0; i < slots.length; i++) {
            for (let j = i + 1; j < slots.length; j++) {
              if (!areSlotsInSameGroup(slots[i], slots[j])) {
                conflictingPair = [slots[i], slots[j]];
                break;
              }
            }
            if (conflictingPair) break;
          }

          if (conflictingPair) {
            const slotA = conflictingPair[0];
            const slotB = conflictingPair[1];

            let moved = false;

            const isAGroup = getSafeSlotGroupId(slotA) !== null;
            const isBGroup = getSafeSlotGroupId(slotB) !== null;

            let firstCandidate = slotB;
            let secondCandidate = slotA;

            if (!isAGroup && isBGroup) {
              firstCandidate = slotA;
              secondCandidate = slotB;
            }

            // උත්සාහය 1: පළමු පාර්ශවය මාරු කිරීම
            if (!firstCandidate.isLocked) {
              moved = tryMoveBlock(firstCandidate, day, period);
            }

            // උත්සාහය 2: දෙවන පාර්ශවය මාරු කිරීම
            if (!moved && !secondCandidate.isLocked) {
              moved = tryMoveBlock(secondCandidate, day, period);
            }

            if (moved) {
              resolvedInThisPass++;
              totalResolved++;
            } else {
              remainingClashes.push({
                teacher: tid, day, period,
                desc: `${slotA.classId} (${slotA.subject}) සහ ${slotB.classId} (${slotB.subject})`
              });
            }
          }
        }
      }
    }

    if (resolvedInThisPass === 0) break;
  }

  // -------------------------------------------------------------------------
  // 5. සුරැකීම සහ අතුරුමුහුණත යාවත්කාලීන කිරීම
  // -------------------------------------------------------------------------
  if (typeof masterSchedule !== "undefined") masterSchedule = scheduleList;
  window.masterSchedule = scheduleList;

  if (typeof saveAllToStorage === "function") saveAllToStorage();
  if (typeof syncToFirebase === "function") syncToFirebase();
  if (typeof renderGradeTimetableGrid === "function") renderGradeTimetableGrid();
  if (typeof renderClassTimetableGrid === "function") renderClassTimetableGrid();
  if (typeof renderLabTimetableGrid === "function") renderLabTimetableGrid();

  const uniqueUnresolved = [];
  const seenClashKeys = new Set();
  remainingClashes.forEach(c => {
    const k = `${c.teacher}_${c.day}_${c.period}`;
    if (!seenClashKeys.has(k)) {
      seenClashKeys.add(k);
      uniqueUnresolved.push(c);
    }
  });

  if (totalResolved > 0 && uniqueUnresolved.length === 0) {
    alert(`🎉 සාර්ථකයි! ගුරු ගැටුම් ${totalResolved} ක් අධ්‍යාපනික ප්‍රමුඛතා අනුව (Zero-Day සහ Double Periods මූලධර්ම භාවිතයෙන්) සාර්ථකව නිරාකරණය කරන ලදී.`);
  } else if (uniqueUnresolved.length > 0) {
    let msg = `⚠️ විසඳිය නොහැකි වූ ගුරු ගැටුම් ${uniqueUnresolved.length} ක් හමු විය:\n\n`;
    uniqueUnresolved.forEach((c, i) => {
      const dName = sinhalaDayNames[c.day] || `දින ${c.day}`;
      msg += `${i + 1}. ගුරු [${c.teacher}]: ${c.desc} (${dName} - ${c.period} වන කාලච්ඡේදය)\n`;
    });
    msg += `\nමෙම කොටස් Locked කර ඇත්දැයි පරීක්ෂා කරන්න, නැතහොත් වෙනත් හිස් කාලච්ඡේද නොමැති නම් අතින් (Manual) සුදුසු කාලච්ඡේදයක් තෝරන්න.`;
    alert(msg);
  } else if (skippedLockedCount > 0) {
    alert(`⛔ ගැටුම් ඇති කොටස් Locked කර ඇති බැවින් මාරු කළ නොහැකි විය.`);
  } else {
    alert("✅ කාලසටහන තුළ කිසිදු ගුරු ගැටුමක් හමු නොවීය!");
  }
}

window.autoResolveScheduleClashes = autoResolveScheduleClashes;


    
    // 4. විෂය පේළියක් එක් කිරීම (එම ශ්‍රේණියේ විෂයන් පමණක් Dropdown එකේ ඇත, ගුරු තේරීමක් නැත)
    function addBasketSubjectRow(selectedSubjectName = "") {
      const container = document.getElementById("basketSubjectsContainer");
      const gradeSelect = document.getElementById("basketGradeSelect");
      if (!container || !gradeSelect) return;

      const selectedGrade = cleanGradeNum(gradeSelect.value);
      const gradeSubjects = (curriculumSubjects || []).filter(cs => cleanGradeNum(cs.grade) === selectedGrade);

      let optionsHtml = '<option value="">-- විෂය තෝරන්න --</option>';
      gradeSubjects.forEach(cs => {
        const isSel = cleanSubjectKey(cs.subject) === cleanSubjectKey(selectedSubjectName) ? "selected" : "";
        optionsHtml += `<option value="${cs.subject}" ${isSel}>${cs.subject} (${cs.maxWeekly} Periods)</option>`;
      });

      const rowId = `brow_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`;
      const row = document.createElement("div");
      row.id = rowId;
      row.className = "flex items-center gap-2 p-2 bg-white border border-slate-200 rounded-lg";

      row.innerHTML = `
        <div class="flex-1">
          <select class="basket-sub-select w-full p-2 border border-slate-300 rounded-lg text-xs font-bold bg-white outline-none focus:border-violet-600">
            ${optionsHtml}
          </select>
        </div>
        <div class="text-[11px] text-slate-500 font-semibold px-2 flex items-center gap-1">
          <i class="fa-solid fa-wand-magic-sparkles text-violet-500"></i>
          <span>ගුරුවරයා ස්වයංක්‍රීයව සම්බන්ධ වේ</span>
        </div>
        <button type="button" onclick="document.getElementById('${rowId}').remove()" class="text-rose-500 hover:text-rose-700 p-1.5 text-xs font-bold">
          <i class="fa-solid fa-trash-can"></i>
        </button>
      `;

      container.appendChild(row);
    }

    function resetBasketForm() {
      const editId = document.getElementById("basketEditId");
      if (editId) editId.value = "";
      const nameInput = document.getElementById("basketNameInput");
      if (nameInput) nameInput.value = "";
      const periodsInput = document.getElementById("basketPeriodsInput");
      if (periodsInput) periodsInput.value = "3";
      document.querySelectorAll(".basket-class-checkbox").forEach(cb => cb.checked = false);
      const container = document.getElementById("basketSubjectsContainer");
      if (container) container.innerHTML = "";
      addBasketSubjectRow();
    }

    // 5. Basket එක සුරැකීම
    function saveBasketGroup() {
      const editId = document.getElementById("basketEditId").value.trim();
      const gradeSelect = document.getElementById("basketGradeSelect");
      const grade = cleanGradeNum(gradeSelect ? gradeSelect.value : 0);
      const name = document.getElementById("basketNameInput").value.trim();
      const periods = parseInt(document.getElementById("basketPeriodsInput").value, 10) || 3;

      if (!name) {
        alert("කරුණාකර කාණ්ඩයේ නම ඇතුළත් කරන්න.");
        return;
      }

      const selectedClassIds = [];
      document.querySelectorAll(".basket-class-checkbox:checked").forEach(cb => {
        selectedClassIds.push(cb.value);
      });

      if (selectedClassIds.length === 0) {
        alert("කරුණාකර මෙම ශ්‍රේණියෙන් අවම වශයෙන් එක් පන්තියක්වත් තෝරන්න.");
        return;
      }

      // තේරූ විෂයන් ලබාගැනීම
      const items = [];
      const subSelects = document.querySelectorAll(".basket-sub-select");
      subSelects.forEach(sel => {
        const val = sel.value.trim();
        if (val && !items.some(i => cleanSubjectKey(i.subject) === cleanSubjectKey(val))) {
          items.push({ subject: val });
        }
      });

      if (items.length === 0) {
        alert("කරුණාකර අවම වශයෙන් එක් විෂයක්වත් තෝරන්න.");
        return;
      }

      const basketObj = {
        id: editId || `bg_${Date.now()}`,
        grade: grade,
        name: name,
        periodsWeekly: periods,
        targetClassIds: selectedClassIds,
        items: items
      };

      if (editId) {
        const idx = window.basketGroups.findIndex(b => b.id === editId);
        if (idx > -1) window.basketGroups[idx] = basketObj;
      } else {
        window.basketGroups.push(basketObj);
      }

      try {
        localStorage.setItem("sch_basket_groups_v1", JSON.stringify(window.basketGroups));
      } catch (e) {}

      if (typeof saveAllToStorage === "function") saveAllToStorage();

      renderExistingBasketsList();
      resetBasketForm();

      const activeSelect = document.getElementById("activeClassSelect") || document.getElementById("classTimetableSelectClass");
      if (activeSelect && activeSelect.value) {
        renderSubjectQuotaTray(activeSelect.value);
      }

      alert("සාර්ථකයි! කාණ්ඩය සුරකින ලදි. අදාළ පන්තිය තේරූ විට එය Tray එකේ දිස්වේ.");
    }

    // 6. පවතින කාණ්ඩ පෙන්වීම
    function renderExistingBasketsList() {
      const container = document.getElementById("existingBasketsListContainer");
      if (!container) return;
      container.innerHTML = "";

      if (!window.basketGroups || window.basketGroups.length === 0) {
        container.innerHTML = '<span class="text-xs text-slate-400 italic">තවමත් කිසිදු කාණ්ඩයක් සාදා නැත.</span>';
        return;
      }

      window.basketGroups.forEach(bg => {
        const classNames = (bg.targetClassIds || []).map(cid => {
          const c = (schoolClasses || []).find(sc => String(sc.id) === String(cid));
          return c ? c.name : cid;
        }).join(", ");

        const subsText = (bg.items || []).map(i => i.subject).join(", ");

        container.innerHTML += `
          <div class="p-3 bg-white border border-slate-200 rounded-xl flex items-center justify-between gap-3 shadow-xs">
            <div>
              <div class="font-bold text-xs text-violet-950 flex items-center gap-1.5">
                <i class="fa-solid fa-layer-group text-violet-600"></i>
                <span>${bg.name}</span>
                <span class="bg-violet-100 text-violet-800 text-[10px] px-2 py-0.5 rounded-full font-bold">Grade ${bg.grade} | ${bg.periodsWeekly} Periods</span>
              </div>
              <div class="text-[11px] text-slate-600 font-semibold mt-0.5">
                <b>පන්ති:</b> ${classNames}
              </div>
              <div class="text-[10px] text-slate-400 font-semibold">
                <b>විෂයන්:</b> ${subsText}
              </div>
            </div>
            <div class="flex items-center gap-1 whitespace-nowrap">
              <button type="button" onclick="editBasketGroup('${bg.id}')" class="text-indigo-600 hover:text-indigo-800 font-bold text-xs px-2 py-1">Edit</button>
              <button type="button" onclick="deleteBasketGroup('${bg.id}')" class="text-rose-600 hover:text-rose-800 font-bold text-xs px-2 py-1">Delete</button>
            </div>
          </div>
        `;
      });
    }

    function editBasketGroup(id) {
      const bg = (window.basketGroups || []).find(b => b.id === id);
      if (!bg) return;

      document.getElementById("basketEditId").value = bg.id;
      document.getElementById("basketGradeSelect").value = bg.grade;
      onBasketGradeChange();

      document.getElementById("basketNameInput").value = bg.name;
      document.getElementById("basketPeriodsInput").value = bg.periodsWeekly;

      document.querySelectorAll(".basket-class-checkbox").forEach(cb => {
        cb.checked = (bg.targetClassIds || []).includes(cb.value);
      });

      const container = document.getElementById("basketSubjectsContainer");
      if (container) container.innerHTML = "";
      (bg.items || []).forEach(it => {
        addBasketSubjectRow(it.subject);
      });
    }

    function deleteBasketGroup(id) {
      if (!confirm("මෙම කාණ්ඩය මකා දැමීමට අවශ්‍ය බව තහවුරු කරන්නද?")) return;
      window.basketGroups = (window.basketGroups || []).filter(b => b.id !== id);
      try {
        localStorage.setItem("sch_basket_groups_v1", JSON.stringify(window.basketGroups));
      } catch (e) {}
      if (typeof saveAllToStorage === "function") saveAllToStorage();
      renderExistingBasketsList();

      const activeSelect = document.getElementById("activeClassSelect") || document.getElementById("classTimetableSelectClass");
      if (activeSelect && activeSelect.value) renderSubjectQuotaTray(activeSelect.value);
    }

    // =========================================================================
    // 7. ගුරුවරයාගේ සැබෑ වැඩ ප්‍රමාණය ගණනය කිරීම (COMBINED DEDUPLICATION)
    // =========================================================================
    // ඒකාබද්ධ පන්ති 2ක එකම වේලාවේ ඉගැන්වුවද ගණනය වන්නේ තනි කාලච්ඡේදයක් ලෙස පමණි!



// 1. Modal එක තුළ පන්ති වෙන්කිරීම (Exclude Option) සහ සියලු විශේෂ කොන්දේසි සහිත ශ්‍රිතය

function openSubjectTeachersModal(arg1, arg2) {
  let cs = null;

  if (arg2 !== undefined && arg2 !== null && String(arg2) !== "undefined") {
    const grade = cleanGradeNum(arg1);
    const subName = cleanSubjectKey(decodeURIComponent(String(arg2)));
    cs = (curriculumSubjects || []).find(c => cleanGradeNum(c.grade) === grade && cleanSubjectKey(c.subject) === subName);
  }

  if (!cs && arg1 !== undefined && arg1 !== null) {
    const targetId = String(arg1).trim();
    cs = (curriculumSubjects || []).find(c => c.id && String(c.id).trim() === targetId);
  }

  if (!cs) {
    alert("විෂය දත්ත හඳුනාගත නොහැකි විය. කරුණාකර පිටුව Refresh කරන්න.");
    return;
  }

  window.currentEditingSubject = cs;
  window.currentSubjectGrade = cleanGradeNum(cs.grade);
  window.currentSubjectName = String(cs.subject).trim();

  const grade = window.currentSubjectGrade;
  const section = typeof getSectionOfGrade === "function" ? getSectionOfGrade(grade) : "All";
  const subjectPeriods = Number(cs.maxWeekly) || 0;

  document.getElementById("subModalSubjectName").innerText = cs.subject;
  document.getElementById("subModalGradeSection").innerText = `(Grade ${grade} | අංශය: ${section})`;
  document.getElementById("subModalPeriodsBadge").innerText = `${subjectPeriods} Periods / සතියට`;

  const classesOfGrade = (schoolClasses || []).filter(c => cleanGradeNum(c.grade) === grade).sort(v7ClassSort);
  const container = document.getElementById("subModalClassList");
  if (!container) return;
  container.innerHTML = "";

  if (classesOfGrade.length === 0) {
    container.innerHTML = `
      <div class="p-4 text-center text-xs text-amber-700 bg-amber-50 rounded-lg">
        ⚠️ Grade ${grade} සඳහා පන්ති කිසිවක් පද්ධතියේ ලියාපදිංචි කර නොමැත.
      </div>
    `;
    return;
  }

  const targetSubNorm = cleanSubjectKey(cs.subject);

  // LocalStorage Backup එක කියවා ගැනීම
  let clusterStorage = {};
  try {
    clusterStorage = JSON.parse(localStorage.getItem("sch_cluster_groups_v1") || "{}");
  } catch (e) { clusterStorage = {}; }

 classesOfGrade.forEach(cls => {
    const classIdentifier = String(cls.id || cls.name).trim();

    // 1. පන්තියෙන් හෝ Helper එකෙන් පවතින අගය තනි වරක් කියවා ගැනීම
    const directAssigned = cls.subjectTeachers ? cls.subjectTeachers[targetSubNorm] : null;
    const assignedFromHelper = typeof getAssignedTeacherIdForClass === "function" 
      ? getAssignedTeacherIdForClass(cls, cs.subject) 
      : null;
    
    const rawAssignedVal = assignedFromHelper || directAssigned || "";

    // 2. පන්තියට විෂය අදාළ නොවේ (EXCLUDED) ද යන්න තහවුරු කිරීම (තනි වරක්)
    const isExcluded = String(rawAssignedVal).trim().toUpperCase() === "EXCLUDED" ||
                       String(directAssigned).trim().toUpperCase() === "EXCLUDED";

    // 3. Excluded නම් ගුරුවරයෙක් නැත (""), නැතිනම් ගුරු ID එක ලබාගැනීම (තනි වරක්)
    const currentTeacherId = isExcluded ? "" : String(rawAssignedVal).trim();

    // 4. සුරකින ලද Group එක කියවා ගැනීම
    let currentGroup = "none";
    const storageKey = `${classIdentifier}___${targetSubNorm}`;
    if (cls.combinedSubjectGroups && cls.combinedSubjectGroups[targetSubNorm]) {
      currentGroup = cls.combinedSubjectGroups[targetSubNorm];
    } else if (clusterStorage[storageKey]) {
      currentGroup = clusterStorage[storageKey];
      cls.combinedSubjectGroups = cls.combinedSubjectGroups || {};
      cls.combinedSubjectGroups[targetSubNorm] = currentGroup;
    }
   
    // ගුරු ලැයිස්තු වර්ගීකරණය
    const primaryTeachers = (teachers || []).filter(t => teacherMatchesSubject(t,targetSubNorm)).sort(v7TeacherSort);
    const sectionTeachers = (teachers || []).filter(t => !teacherMatchesSubject(t,targetSubNorm) && (typeof isTeacherInTargetSection === "function" ? isTeacherInTargetSection(t, section) : true));
    const otherTeachers = (teachers || []).filter(t => !primaryTeachers.some(pt => pt.id === t.id) && !sectionTeachers.some(st => st.id === t.id)).sort(v7TeacherSort);
    sectionTeachers.sort(v7TeacherSort);

    const buildOption = (t) => {
      const isSelected = !isExcluded && (advKey(t.id) === advKey(currentTeacherId) || advRuleIds(advRule(cls,cs.subject)).some(id=>advKey(id)===advKey(t.id)));
      const currentLoad = typeof getTeacherWorkloadCount === "function" ? getTeacherWorkloadCount(t.id, classIdentifier, cs.subject) : 0;
      const projectedLoad = currentLoad + subjectPeriods;
      const no = String(t.schoolNo ?? '').trim() || '—';
      const teacherLabel = `[${no}] ${t.name} [${currentLoad}]`;

      let labelText = teacherLabel;
      let isDisabled = false;

      if (currentLoad >= 40) {
        labelText = `${teacherLabel} ⛔ (40 සීමාව පිරී ඇත)`;
        if (!isSelected) isDisabled = true;
      } else if (currentLoad >= 35 || projectedLoad > 35) {
        if (projectedLoad > 40 && !isSelected) {
          labelText = `${teacherLabel} ⛔ (+${subjectPeriods}=${projectedLoad} > 40 සීමාව ඉක්මවයි)`;
          isDisabled = true;
        } else {
          labelText = `${teacherLabel} ⚠️ (විශේෂ අවසර 40 දක්වා)`;
        }
      }

      return `<option value="${t.id}" style="font-weight: normal;" ${(!isExcluded && advKey(t.id) === advKey(currentTeacherId)) ? "selected" : ""} ${isDisabled ? "disabled class='text-slate-400 bg-slate-100'" : ""}>${labelText}</option>`;
    };

    const isNoneSelected = (!currentTeacherId || currentTeacherId === "NONE" || currentTeacherId === "") ? "selected" : "";

    let optionsHtml = `<option value="NONE" ${isNoneSelected}>— No teacher / පසුව පවරන්න —</option>`;
   
    if (primaryTeachers.length > 0) {
      optionsHtml += `<optgroup label="⭐ ${cs.subject} ප්‍රධාන විෂය වන ගුරුවරුන්" style="font-weight: 800;">`;
      primaryTeachers.forEach(t => optionsHtml += buildOption(t));
      optionsHtml += `</optgroup>`;
    }
    if (sectionTeachers.length > 0) {
      optionsHtml += `<optgroup label="👥 ${section} අංශයේ අනෙකුත් ගුරුවරුන්" style="font-weight: 800;">`;
      sectionTeachers.forEach(t => optionsHtml += buildOption(t));
      optionsHtml += `</optgroup>`;
    }
    if (otherTeachers.length > 0) {
      optionsHtml += `<optgroup label="🏫 පාසලේ අනෙකුත් ගුරුවරුන්" style="font-weight: 800;">`;
      otherTeachers.forEach(t => optionsHtml += buildOption(t));
      optionsHtml += `</optgroup>`;
    }

    const row = document.createElement("div");
    row.className = "sub-teacher-row p-2.5 flex items-center justify-between gap-3 hover:bg-white rounded-xl transition border-b border-slate-100 last:border-b-0";
    row.innerHTML = `
      <div class="w-16 shrink-0">
        <span class="font-extrabold text-xs text-slate-800 block">${cls.name}</span>
        <span class="text-[10px] text-slate-400 font-semibold">${section} අංශය</span>
      </div>

      <!-- Group Select Dropdown -->
      <div class="w-20 shrink-0">
        <select data-class-identifier="${classIdentifier}" data-class-id="${classIdentifier}" onchange="onClusterGroupChange('${grade}', '${targetSubNorm}', this)" class="sub-cluster-group-select w-full py-1.5 px-2 border border-slate-300 rounded-lg text-[11px] font-bold bg-slate-50 text-slate-700 outline-none focus:border-indigo-600 ${isExcluded ? 'opacity-40 cursor-not-allowed pointer-events-none' : ''}">
          <option value="none" ${currentGroup === 'none' ? 'selected' : ''}>— නැත —</option>
          <option value="group_1" ${currentGroup === 'group_1' ? 'selected' : ''} class="text-indigo-700 font-bold">Grp 1</option>
          <option value="group_2" ${currentGroup === 'group_2' ? 'selected' : ''} class="text-emerald-700 font-bold">Grp 2</option>
          <option value="group_3" ${currentGroup === 'group_3' ? 'selected' : ''} class="text-violet-700 font-bold">Grp 3</option>
          <option value="group_4" ${currentGroup === 'group_4' ? 'selected' : ''} class="text-amber-700 font-bold">Grp 4</option>
          <option value="group_5" ${currentGroup === 'group_5' ? 'selected' : ''} class="text-rose-700 font-bold">Grp 5</option>
        </select>
      </div>

      <!-- Teacher Select Dropdown -->
      <div class="flex-1 min-w-[200px]">
        <select data-class-identifier="${classIdentifier}" onchange="syncClusterTeachers('${targetSubNorm}', this)" class="sub-teacher-assign-select w-full p-2 border border-slate-300 rounded-lg text-xs font-semibold bg-white outline-none focus:border-indigo-600 focus:ring-1 focus:ring-indigo-600 ${isExcluded ? 'opacity-40 cursor-not-allowed bg-slate-100 pointer-events-none' : ''}">
          ${optionsHtml}
        </select>
      </div>

      <!-- 🔴 අලුතින් එක් කළ Exclude Checkbox එක -->
      <div class="shrink-0">
        <label class="inline-flex items-center gap-1.5 px-2.5 py-1.5 bg-rose-50 border border-rose-200 rounded-lg text-[11px] font-bold text-rose-700 cursor-pointer hover:bg-rose-100 select-none transition" title="මෙම පන්තියට මෙම විෂය උගන්වන්නේ නැතිනම් සලකුණු කරන්න">
          <input type="checkbox" 
                 data-class-identifier="${classIdentifier}" 
                 ${isExcluded ? 'checked' : ''} 
                 onchange="onSubjectTeacherExcludeToggle(this)" 
                 class="sub-exclude-class-chk w-3.5 h-3.5 accent-rose-600 rounded">
          <span>අදාළ නොවේ</span>
        </label>
      </div>
    `;
    const advancedButton = document.createElement('button');
    advancedButton.type = 'button';
    advancedButton.className = 'text-xs text-indigo-700 font-bold px-2 py-1';
    advancedButton.textContent = advRule(advClass(classIdentifier), cs.subject)?.enabled ? 'Advanced ✓' : 'Advanced';
    advancedButton.addEventListener('click', () => editAdvancedTeacherRule(classIdentifier, cs.subject));
    row.appendChild(advancedButton);
    coreBuildRow(row,cls,cs);
    const mmButton=document.createElement("button");mmButton.type="button";mmButton.className="text-xs font-bold text-blue-800 bg-blue-50 border border-blue-200 rounded-lg px-2 py-1";mmButton.textContent=advRule(cls,cs.subject)?.mode==="PARALLEL_MEDIUM"?"Medium ✓":"Medium";mmButton.onclick=()=>mmOpen(cls.id,cs.id);row.appendChild(mmButton);
    if(advRule(cls,cs.subject)?.mode==='PARALLEL_MEDIUM') {
      const first=row.querySelector('.sub-teacher-assign-select');first.style.display='none';
      const summary=document.createElement('div');summary.className='text-[11px] text-blue-900 font-semibold space-y-1';
      let number=0;
      for(const g of Object.values(advRule(cls,cs.subject).groups||{})){
        for(const id of advIds(g.teacherIds||Object.values(g.dayTeachers||{}).flatMap(advIds))){const line=document.createElement('div');line.textContent='Teacher '+(++number)+' ('+g.medium+'): '+(teachers.find(t=>advKey(t.id)===advKey(id))?.name||id);summary.append(line);}
      }
      first.parentElement.append(summary);row.querySelector('.sub-cluster-group-select').disabled=true;advancedButton.style.display='none';
    }
    container.appendChild(row);
    onSubjectTeacherExcludeToggle(row.querySelector(".sub-exclude-class-chk"));
    if(advRule(cls,cs.subject)?.mode==='PARALLEL_MEDIUM')row.querySelector('.sub-cluster-group-select').disabled=true;
  });

  const modal = document.getElementById("subjectTeachersModal");
  if (modal) modal.classList.remove("hidden");
}

// =========================================================================
// 2. "අදාළ නොවේ" CHECKBOX එක වෙනස් වන විට ක්‍රියාත්මක වන HANDLER එක
// =========================================================================

    // 🔴 නිවැරදි කළ onSubjectTeacherExcludeToggle ශ්‍රිතය:
function onSubjectTeacherExcludeToggle(chk) {
  const row=chk?.closest('.sub-teacher-row'); if(!row)return;
  const excluded=chk.checked;
  const selects=coreRowSelects(row);
  const group=row.querySelector('.sub-cluster-group-select');
  const details=row.querySelector('.core-days-details');
  const controls=[selects[0]?.parentElement,group?.parentElement,details,...Array.from(row.children).filter(x=>x.tagName==='BUTTON')].filter(Boolean);
  controls.forEach(el=>{el.hidden=excluded;el.classList.toggle('hidden',excluded);});
  [...selects,group].filter(Boolean).forEach(el=>{el.disabled=excluded;el.classList.remove('opacity-40','cursor-not-allowed','bg-slate-100','pointer-events-none');});
  if(excluded){selects.forEach(el=>el.value='NONE');if(group)group.value='none';if(details)details.open=false;row.querySelectorAll('.core-day').forEach(c=>c.checked=false);}
  else if(row.dataset.v7Excluded==='1'){row.querySelectorAll('.core-day').forEach(c=>c.checked=true);}
  row.dataset.v7Excluded=excluded?'1':'0';
}

window.onSubjectTeacherExcludeToggle = onSubjectTeacherExcludeToggle;
    

    // 2. එකම කණ්ඩායම තෝරාගත් පන්ති අතර ගුරුවරයා ස්වයංක්‍රීයව Sync වීම
function coreRowSelects(row) { return [...row.querySelectorAll('.sub-teacher-assign-select, .core-extra-select')]; }
function coreCopyRow(source,target) {
  const values=coreRowSelects(source).map(s=>s.value);
  coreRowSelects(target).forEach((s,i)=>{s.value=values[i]||'NONE';});
  const days=[...source.querySelectorAll('.core-day')];
  target.querySelectorAll('.core-day').forEach((c,i)=>{if(days[i])c.checked=days[i].checked;});
}
function coreSyncGroup(row) {
  const group=row?.querySelector('.sub-cluster-group-select')?.value;
  if(!group||group==='none'||row.querySelector('.sub-exclude-class-chk')?.checked)return;
  document.querySelectorAll('#subModalClassList > div').forEach(other=>{
    if(other!==row&&other.querySelector('.sub-cluster-group-select')?.value===group&&!other.querySelector('.sub-exclude-class-chk')?.checked)coreCopyRow(row,other);
  });
}
function syncClusterTeachers(subKey,changedSelect) { coreSyncGroup(changedSelect.closest('.sub-teacher-row')); }
function onClusterGroupChange(grade,subKey,changedGroupSelect) {
  const row=changedGroupSelect.closest('.sub-teacher-row');
  const group=changedGroupSelect.value;
  if(!row||group==='none')return;
  const peers=[...document.querySelectorAll('#subModalClassList > div')].filter(other=>other!==row&&other.querySelector('.sub-cluster-group-select')?.value===group&&!other.querySelector('.sub-exclude-class-chk')?.checked);
  if(peers.some(other=>!other.dataset.coreManaged)){changedGroupSelect.value='none';alert('Save group membership before configuring Medium. Remove the group Medium first to change membership.');return;}
  const source=peers.find(other=>coreRowSelects(other).some(s=>advIds(s.value).length));
  if(source)coreCopyRow(source,row);else coreSyncGroup(row);
}

    window.syncClusterTeachers = syncClusterTeachers;
    window.onClusterGroupChange = onClusterGroupChange;
    
    // 3. පන්ති කීයක් එකතු කළද තනි වාරයක් ලෙස ගණනය වන නිරවද්‍ය Workload Engine
    function getTeacherWorkloadCount(teacherId) {
      if (!teacherId) return 0;
      const targetTId = String(teacherId).trim().toLowerCase();

      const uniqueCombinedGroups = new Set();
      let standaloneCount = 0;

      (schoolClasses || []).forEach(cls => {
        const grade = cleanGradeNum(cls.grade);

        if (cls.subjectTeachers && typeof cls.subjectTeachers === "object") {
          Object.keys(cls.subjectTeachers).forEach(subKey => {
            const assignedTId = String(cls.subjectTeachers[subKey] || "").trim().toLowerCase();

            const rule=advRule(cls,subKey);
            if(rule?.enabled){
              const cs=(curriculumSubjects||[]).find(c=>cleanGradeNum(c.grade)===grade&&cleanSubjectKey(c.subject)===subKey);
              if(['CO_TEACHING','PARALLEL_MEDIUM'].includes(rule.mode) && advRuleIds(rule).some(id=>advKey(id)===targetTId)) {const group=cls.combinedSubjectGroups?.[subKey];const periods=Number(cs?.maxWeekly)||0;if(group&&group!=='none')uniqueCombinedGroups.add(`${grade}___${subKey}___${group}___${periods}`);else standaloneCount+=periods;}
              else if(rule.mode==='DAY_BASED') standaloneCount+=new Set((masterSchedule||[]).filter(s=>advClass(s.classId)===cls&&cleanSubjectKey(s.subject)===subKey&&advHasTeacher(s,targetTId)).map(s=>`${normalizeDayNumber(s.day)}-${s.period}`)).size;
              return;
            }
            if (assignedTId === targetTId) {
              const group = (cls.combinedSubjectGroups && cls.combinedSubjectGroups[subKey]) ? cls.combinedSubjectGroups[subKey] : "none";

              const cs = (curriculumSubjects || []).find(c => 
                cleanGradeNum(c.grade) === grade && cleanSubjectKey(c.subject) === subKey
              );
              const periods = cs ? (Number(cs.maxWeekly) || 0) : 0;

              if (group !== "none") {
                // පන්ති 2ක්, 3ක් හෝ 5ක් එකම කණ්ඩායමේ තිබුණද Key එක සමාන බැවින් Set එකට වැටෙන්නේ එකක් පමණි!
                const groupKey = `${grade}___${subKey}___${group}___${periods}`;
                uniqueCombinedGroups.add(groupKey);
              } else {
                // තනි පන්තියක් නම් වෙන වෙනම එකතු වේ
                standaloneCount += periods;
              }
            }
          });
        }
      });

      let combinedPeriodsTotal = 0;
      uniqueCombinedGroups.forEach(k => {
        const parts = k.split("___");
        combinedPeriodsTotal += (Number(parts[3]) || 0);
      });

      return standaloneCount + combinedPeriodsTotal;
    }


    
    // 4. කාලසටහනට ඇද දැමූ විට එම කණ්ඩායමේ සියලු පන්ති එකවර කාලසටහන්ගත වීම (Auto-Sync to Grid)
// "අදාළ නොවේ" ටික් කළ විට Select එක Disable/Enable කිරීම
function toggleExcludeClass(classId) {
  const chk = document.getElementById(`exclude_chk_${classId}`);
  const sel = document.getElementById(`teacher_select_${classId}`);
  if (!chk || !sel) return;

  if (chk.checked) {
    sel.value = "";
    sel.disabled = true;
    sel.classList.add("opacity-40", "cursor-not-allowed", "bg-slate-100");
  } else {
    sel.disabled = false;
    sel.classList.remove("opacity-40", "cursor-not-allowed", "bg-slate-100");
  }
}

// =========================================================================
// COMBINED SUBJECT MULTI-CLASS SYNCHRONIZATION ENGINE
// =========================================================================

/**
 * 1. කාලසටහනට විෂයක් Drop කිරීම (Drag & Drop Handler)
 * ඒකාබද්ධ විෂයයක් ඕනෑම පන්තියකට දැමූ විට කාණ්ඩයේ සියලු පන්තිවලට එකම වේලාවට යෙදේ.
 */

    /**
 * කාලසටහනට විෂයක් Drop කිරීමේ ශ්‍රිතය
 */

function handleSlotDrop(event, targetClassId, day, period) {
  if (event) event.preventDefault();
  const dragData = window.draggedSubjectData;
  if (!dragData) return;

  day = Number(day);
  period = Number(period);
  const cleanCurrentClassId = String(targetClassId).trim();

  let scheduleList = (typeof masterSchedule !== "undefined" && Array.isArray(masterSchedule)) 
    ? masterSchedule 
    : (window.masterSchedule || []);

  const newSubjectName = dragData.subject || "නව විෂය";
  const specialRule=advRule(advClass(targetClassId),newSubjectName);
  const specialIds=specialRule?.enabled?resolveTeachersForDay(advClass(targetClassId),newSubjectName,day):[];
  if(advRule(advClass(targetClassId),newSubjectName)?.mode==='PARALLEL_MEDIUM' && !advRoomFree(scheduleList,advParallelGroups(advClass(targetClassId),newSubjectName,day),day,[period],scheduleList.filter(s=>advClass(s.classId)===advClass(targetClassId)&&normalizeDayNumber(s.day)===normalizeDayNumber(day)&&Number(s.period)===Number(period)&&!s.isLocked&&!s.isCombined))){alert('Parallel medium room conflict');return;}
  if(specialRule?.enabled && !advCanPlace(scheduleList,specialIds,day,[period],scheduleList.filter(s=>advClass(s.classId)===advClass(targetClassId)&&normalizeDayNumber(s.day)===normalizeDayNumber(day)&&Number(s.period)===period&&!s.isCombined&&!s.isLocked))){alert('Advanced rule: දිනයට ගුරුවරුන් පවරා නැත හෝ කාර්යබහුලයි.');return;}

  // =========================================================================
  // 🔴 පරීක්ෂාව 1: මෙම කොටුව දැනටමත් LOCK කර ඇත්දැයි බැලීම (සියල්ලටම පෙර)
  // =========================================================================
  const existingSlot = scheduleList.find(s => 
    String(s.classId).trim().toLowerCase() === cleanCurrentClassId.toLowerCase() &&
    Number(s.day) === day &&
    Number(s.period) === period
  );

  if (existingSlot && existingSlot.isLocked) {
    alert("⛔ මෙම කාලච්ඡේදය අගුළු ලා (Locked) ඇත! වෙනස් කිරීමට පෙර Lock එක ඉවත් කරන්න.");
    return;
  }

  // =========================================================================
  // 1. අලුතින් දමන්නේ COMBINED SUBJECT එකක් නම් (Drop Combined Subject)
  // =========================================================================
  if (dragData.isCombined || dragData.type === "COMBINED_SUBJECT") {
    const comb = (window.combinedCurriculumSubjects || []).find(c => c.id === dragData.combinedId);
    if (!comb) return;

    const targetClasses = (comb.targetClassIds || []).map(id => String(id).trim());
    try { const proposed = targetClasses.map(cId=>({classId:cId,day,period,subject:comb.name,combinedSubjectId:comb.id,groupCode:comb.groupCode,isCombined:true,basketItems:(comb.subjects||[]).map(sub=>v12BasketItem(advClass(cId),sub,day))})); v12ValidateBasketChanges(scheduleList.filter(s=>!targetClasses.some(c=>advClass(c)===advClass(s.classId))||normalizeDayNumber(s.day)!==day||Number(s.period)!==period).concat(proposed),proposed,scheduleList); } catch(e){alert(e.message);return;}

    // කාණ්ඩයේ කිසියම් හෝ පන්තියක මෙම වේලාවේ දැනටමත් විෂයන් ඇත්දැයි සෙවීම
    const conflictingSlots = [];
    let hasLockedSlotInPeer = false;

    targetClasses.forEach(cId => {
      const slotInPeer = scheduleList.find(s => 
        String(s.classId).trim().toLowerCase() === cId.toLowerCase() &&
        Number(s.day) === day &&
        Number(s.period) === period
      );
      if (slotInPeer) {
        if (slotInPeer.isLocked) {
          hasLockedSlotInPeer = true;
        }
        const clsObj = (window.schoolClasses || []).find(c => 
          String(c.id).trim().toLowerCase() === cId.toLowerCase() ||
          String(c.name).trim().toLowerCase() === cId.toLowerCase()
        );
        conflictingSlots.push(`${clsObj ? clsObj.name : cId}: '${slotInPeer.subject}'${slotInPeer.isLocked ? ' (Locked)' : ''}`);
      }
    });

    if (hasLockedSlotInPeer) {
      alert("⛔ කාණ්ඩයේ අනෙක් පන්තියක මෙම කාලච්ඡේදය අගුළු ලා (Locked) ඇත! වෙනස් කළ නොහැක.");
      return;
    }

    // ගැටුම් පවතී නම් Confirmation Alert එකක් ලබාගැනීම
    if (conflictingSlots.length > 0) {
      const confirmMsg = `අවවාදයයි!\nමෙම කාලච්ඡේදයේ පහත පන්තිවල දැනටමත් විෂයන් පවතී:\n\n` +
                         conflictingSlots.map(cs => `• ${cs}`).join("\n") +
                         `\n\nඑම විෂයන් ඉවත් කර '${comb.name}' ඒකාබද්ධ විෂය කාණ්ඩයේ සියලුම පන්ති සඳහා යෙදීමට අවශ්‍ය බව තහවුරු කරන්නද?`;
      if (!confirm(confirmMsg)) return;
    }

    // කාණ්ඩයේ සියලුම පන්ති සඳහා එකවර Slot එක යෙදීම
    targetClasses.forEach(cId => {
      const cls = (window.schoolClasses || []).find(c => 
        String(c.id).trim().toLowerCase() === cId.toLowerCase() || 
        String(c.name).trim().toLowerCase() === cId.toLowerCase()
      );

      const actualClassId = cls ? String(cls.id || cls.name).trim() : cId;

      // පැරණි Slot එක ඉවත් කිරීම
      scheduleList = scheduleList.filter(s => 
        !(String(s.classId).trim().toLowerCase() === actualClassId.toLowerCase() && 
          Number(s.day) === day && 
          Number(s.period) === period)
      );

      // ගුරුවරුන් ස්වයංක්‍රීයව හඳුනාගැනීම
      const basketItems = (comb.subjects || []).map(subName => {
        return v12BasketItem(cls,subName,day);
      });

      scheduleList.push({
        classId: actualClassId,
        day: day,
        period: period,
        subject: comb.name,
        combinedSubjectId: comb.id,
        groupCode: comb.groupCode,
        isCombined: true,
        basketItems: basketItems,
        isLocked: false
      });
    });

  } else {
    // =========================================================================
    // 2. අලුතින් දමන්නේ සාමාන්‍ය තනි විෂයක් නම් (Drop Regular Subject)
    // =========================================================================
    if (advKey(getAssignedTeacherIdForClass(advClass(targetClassId),newSubjectName))==='excluded') { alert('Subject excluded from class.'); return; }
    const isSameSubjectInSlot = existingSlot && existingSlot.subject === newSubjectName;

    // 🔴 පරීක්ෂාව 2: සතිපතා සීමාව (QUOTA) ඉක්මවා ඇත්දැයි බැලීම
    if (!isSameSubjectInSlot && typeof canAssignSubjectToSlot === "function") {
      const check = canAssignSubjectToSlot(cleanCurrentClassId, newSubjectName);
      if (!check.allowed) {
        alert("⛔ " + check.reason);
        return;
      }
    }

    if (existingSlot) {
      // A. පවතින විෂය Combined එකක් නම්
      if (existingSlot.isCombined || existingSlot.combinedSubjectId) {
        const confirmMsg = `අවවාදයයි!\nමෙම කාලච්ඡේදයේ දැනට පවතින්නේ '${existingSlot.subject}' නමැති ඒකාබද්ධ විෂයයකි.\n\n` +
                           `මෙය වෙනස් කළහොත් කාණ්ඩයේ සෙසු පන්තිවලින්ද එම ඒකාබද්ධ විෂය ඉවත් වී '${newSubjectName}' ආදේශ වේ.\n\n` +
                           `ඉදිරියට යාමට අවශ්‍ය බව තහවුරු කරන්නද?`;
        if (!confirm(confirmMsg)) return;

        if (typeof removeScheduleSlot === "function") {
          removeScheduleSlot(cleanCurrentClassId, day, period, existingSlot.combinedSubjectId, existingSlot.subject);
          scheduleList = (typeof masterSchedule !== "undefined" && Array.isArray(masterSchedule)) 
            ? masterSchedule 
            : (window.masterSchedule || []);
        }
      } else {
        // B. පවතින විෂය සාමාන්‍ය තනි විෂයක් නම් (වෙනස් විෂයක් නම් පමණක් confirm අසයි)
        if (!isSameSubjectInSlot) {
          const confirmMsg = `මෙම කාලච්ඡේදයේ දැනටමත් '${existingSlot.subject}' විෂය පවතී.\n\n` +
                             `එය ඉවත් කර '${newSubjectName}' ආදේශ කිරීමට අවශ්‍ය බව තහවුරු කරන්නද?`;
          if (!confirm(confirmMsg)) return;
        }
      }
    }

    // පැරණි Slot එක ඉවත් කිරීම
    scheduleList = scheduleList.filter(s => 
      !(String(s.classId).trim().toLowerCase() === cleanCurrentClassId.toLowerCase() && 
        Number(s.day) === day && 
        Number(s.period) === period)
    );

    const curCls = (window.schoolClasses || []).find(c => 
      String(c.id).trim().toLowerCase() === cleanCurrentClassId.toLowerCase() || 
      String(c.name).trim().toLowerCase() === cleanCurrentClassId.toLowerCase()
    );
    const subKey = typeof cleanSubjectKey === "function" ? cleanSubjectKey(dragData.subject) : dragData.subject.trim().toLowerCase();
    const assignedTid = advIds(getAssignedTeacherIdForClass(curCls,dragData.subject))[0] || null;

    scheduleList.push({
      classId: cleanCurrentClassId,
      day: day,
      period: period,
      subject: dragData.subject,
      teacherId: specialRule?.enabled ? specialIds[0] : assignedTid,
      ...(specialRule?.enabled ? advSlotFields(advClass(targetClassId),newSubjectName,day,specialIds) : {}),
      isCombined: false,
      isLocked: false
    });
  }

  // =========================================================================
  // 3. මතකය (Memory) යාවත්කාලීන කිරීම
  // =========================================================================
  if (typeof masterSchedule !== "undefined") masterSchedule = scheduleList;
  window.masterSchedule = scheduleList;

  // =========================================================================
  // 4. Firebase සහ LocalStorage වෙත සුරැකීම
  // =========================================================================
  if (typeof saveAllToStorage === "function") saveAllToStorage();

  // =========================================================================
  // 5. UI, Grid සහ Drag Tray යාවත්කාලීන කිරීම
  // =========================================================================
  if (typeof renderClassTimetableGrid === "function") renderClassTimetableGrid();
  if (typeof renderSubjectQuotaTray === "function") renderSubjectQuotaTray(cleanCurrentClassId);
  if (typeof renderIndividualTeacherSchedule === "function") renderIndividualTeacherSchedule();
}

window.handleSlotDrop = handleSlotDrop;
/**
 * 2. කාලසටහනෙන් විෂයක් ඉවත් කිරීම (Delete / Clear Slot Handler)
 * කාණ්ඩයේ එක් පන්තියකින් ඉවත් කළ විට සෙසු සියලු පන්තිවලින්ද එකවර ඉවත් වේ.
 */


   /**
 * කාලසටහනෙන් විෂයක් ඉවත් කිරීම (Delete / Clear Slot)
 * Combined විෂයක් නම් කාණ්ඩයේ සියලුම පන්තිවලින් එකවර ඉවත් වේ.
 */
/**
 * කාලසටහනෙන් විෂයක් ඉවත් කිරීම (Bulletproof Direct Peer Propagation)
 * 6-A, 6-B, 6-C අතුරින් ඕනෑම පන්තියකින් ඉවත් කළ විට කාණ්ඩයේ සියලු පන්තිවලින් එකවර මැකී යයි.
 */

// =========================================================================
// 🌐 GRADE & MASTER TIMETABLE CONTROLLER (WITH TEACHER/SUBJECT HIGHLIGHTER)
// =========================================================================

// ගෝලීය තත්ත්වයන් (Filter States)
window.gradeViewActiveGrade = "ALL"; // "ALL" හෝ ශ්‍රේණි අංකය (උදා: 6)
window.gradeViewFilterType = "NONE"; // "NONE", "SUBJECT", "TEACHER"
window.gradeViewSelectedValue = ""; // තෝරාගත් විෂය හෝ ගුරු ID

// 1. ශ්‍රේණි තෝරන Dropdown එක පිරවීම
function populateGradeDropdown() {
  const select = document.getElementById("gradeSelectFilter");
  if (!select) return;

  const currentVal = select.value || "ALL";
  select.innerHTML = `<option value="ALL">සම්පූර්ණ පාසලම (All Classes)</option>`;

  const grades = new Set();
  (window.schoolClasses || []).forEach(c => {
    const g = typeof cleanGradeNum === "function" ? cleanGradeNum(c.grade) : parseInt(c.grade);
    if (g) grades.add(g);
  });

  Array.from(grades).sort((a, b) => a - b).forEach(g => {
    select.innerHTML += `<option value="${g}">ශ්‍රේණිය ${g}</option>`;
  });

  select.value = currentVal;
}
    
/*function handleGradeFilterTypeChange() {
  const typeSelect = document.getElementById("gradeHighlightTypeSelect");
  const valueSelect = document.getElementById("gradeHighlightValueSelect");
  const countBadge = document.getElementById("gradeHighlightCountBadge");
  if (!typeSelect || !valueSelect) return;

  const type = typeSelect.value;
  window.gradeViewFilterType = type;
  valueSelect.innerHTML = `<option value="">-- තෝරන්න --</option>`;

  if (type === "SUBJECT") {
    valueSelect.disabled = false;
    const subs = new Set();
    (window.masterSchedule || []).forEach(s => {
      if (s.subject && String(s.subject).trim() !== "") subs.add(s.subject.trim());
      if (Array.isArray(s.basketItems)) {
        s.basketItems.forEach(b => { if (b.subject) subs.add(b.subject.trim()); });
      }
    });
    Array.from(subs).sort().forEach(sub => {
      valueSelect.innerHTML += `<option value="${sub}">${sub}</option>`;
    });

} else if (type === "TEACHER") {
    valueSelect.disabled = false;
    // schoolNo ඇති window.teachers ලැයිස්තුවට ප්‍රමුඛතාව දීම
    const teacherList = (window.teachers && window.teachers.length > 0 ? window.teachers : (window.schoolTeachers || [])).slice();

    teacherList.sort((a, b) => {
      const numA = parseInt(getTeacherDisplayNumber(a), 10);
      const numB = parseInt(getTeacherDisplayNumber(b), 10);
      if (!isNaN(numA) && !isNaN(numB)) return numA - numB;
      return String(a.name || "").localeCompare(String(b.name || ""));
    });

    teacherList.forEach(t => {
      if (!t || !t.id) return;
      const sNo = getTeacherDisplayNumber(t);
      const no = sNo ? `[${sNo}] ` : "";
      valueSelect.innerHTML += `<option value="${t.id}">${no}${t.name}</option>`;
    });
  }

  else {
    valueSelect.disabled = true;
    window.gradeViewSelectedValue = "";
    if (countBadge) countBadge.classList.add("hidden");
  }

  renderGradeTimetableGrid();
}
*/
// 3. නිශ්චිත අගයක් (Subject හෝ Teacher) තේරූ විට
function handleGradeHighlightValueChange() {
  const valueSelect = document.getElementById("gradeHighlightValueSelect");
  window.gradeViewSelectedValue = valueSelect ? valueSelect.value : "";
  renderGradeTimetableGrid();
}

// 4. සක්‍රීය පන්ති පෙරීම (Grade අනුව)
function getFilteredClassesForGradeView() {
  const g = window.gradeViewActiveGrade;
  if (!g || g === "ALL") {
    return (window.schoolClasses || []).slice().sort((a, b) => {
      const gA = parseInt(a.grade) || 0;
      const gB = parseInt(b.grade) || 0;
      return gA !== gB ? gA - gB : String(a.name || a.id).localeCompare(String(b.name || b.id));
    });
  }
  return (window.schoolClasses || []).filter(c => {
    const gradeNum = typeof cleanGradeNum === "function" ? cleanGradeNum(c.grade) : parseInt(c.grade);
    return gradeNum === parseInt(g);
  }).sort((a, b) => String(a.name || a.id).localeCompare(String(b.name || b.id)));
}

// =========================================================================
// 🔴 ප්‍රධාන GRADE / MASTER TIMETABLE RENDERER
// =========================================================================


    // =========================================================================
// 🌐 GRADE & MASTER TIMETABLE RENDERER (FULLY FIXED & ROBUST)
// =========================================================================
function renderGradeTimetableGrid() {
  const thead = document.getElementById("gradeTimetableHead");
  const tbody = document.getElementById("gradeTimetableBody");
  if (!thead || !tbody) return;

  // 🛡️ 1. පන්ති ලැයිස්තුව ආරක්ෂිතව ලබාගැනීම සහ Normalize කිරීම (Cannot read properties of undefined වැළැක්වීම)
  let rawClasses = typeof getFilteredClassesForGradeView === "function" 
    ? getFilteredClassesForGradeView() 
    : (window.schoolClasses || []);

  if (!Array.isArray(rawClasses)) rawClasses = [];

  let targetClasses = rawClasses
    .filter(c => c !== null && c !== undefined && c !== "")
    .map(c => {
      if (typeof c === "object") return c;
      return { id: String(c), name: String(c) };
    });

  targetClasses.sort(v7ClassSort);
  if (targetClasses.length === 0) {
    thead.innerHTML = "";
    tbody.innerHTML = `<tr><td class="p-8 text-center text-slate-400 font-bold">පන්ති හමු නොවීය.</td></tr>`;
    return;
  }

  const days = [
    { id: 0, name: "සඳුදා" },
    { id: 1, name: "අඟහරුවාදා" },
    { id: 2, name: "බදාදා" },
    { id: 3, name: "බ්‍රහස්පතින්දා" },
    { id: 4, name: "සිකුරාදා" }
  ];

  // -------------------------------------------------------------------------
  // 🔗 2. පන්ති නම් නිවැරදිව සැසඳීමේ සහායක ශ්‍රිතය (6B, 6-B, 6 B සියල්ල ගළපයි)
  // -------------------------------------------------------------------------
  function isClassMatch(slotClassId, cls) {
    if (!slotClassId || !cls) return false;
    const sCls = String(slotClassId).trim().toLowerCase().replace(/[\s\-_]/g, '');
    const cId = String(cls.id || '').trim().toLowerCase().replace(/[\s\-_]/g, '');
    const cName = String(cls.name || '').trim().toLowerCase().replace(/[\s\-_]/g, '');
    return (cId && sCls === cId) || (cName && sCls === cName);
  }

  function isValidTeacherId(tid) {
    if (!tid) return false;
    const s = String(tid).trim().toUpperCase();
    return s !== "" && s !== "NONE" && s !== "EXCLUDED" && s !== "NO_TEACHER" && s !== "NULL" && s !== "UNDEFINED" && s !== "-";
  }

  // -------------------------------------------------------------------------
  // 🔍 3. තනි සහ Combined විෂයන්හි ගුරු තොරතුරු එකම තැනකින් පරීක්ෂා කිරීම
  // -------------------------------------------------------------------------
  function inspectSlotTeacher(slot, cls) {
    if (!slot || !slot.subject || String(slot.subject).trim() === "") {
      return { hasSubject: false, hasTeacher: false, text: "-", isRelief: false, isPendingRelief: false };
    }

    const isComb = Boolean(slot.isCombined || slot.isBasket || slot.combinedSubjectId);
    const isRelief = Boolean(
      slot.isRelief || 
      slot.reliefTeacherId || 
      slot.isSubstituted || 
      (slot.originalTeacherId && slot.teacherId !== slot.originalTeacherId)
    );
    const isPendingRelief = typeof isSlotPendingRelief === "function" ? isSlotPendingRelief(slot) : false;

    // A. ආදේශක ගුරුවරයෙකු සිටී නම්
    if (isValidTeacherId(slot.reliefTeacherId)) {
      const rt = (window.teachers || []).find(t => t && String(t.id).toLowerCase() === String(slot.reliefTeacherId).toLowerCase());
      const rNo = rt && rt.schoolNo ? `[${rt.schoolNo}]` : "";
      return {
        hasSubject: true,
        hasTeacher: true,
        text: timetableTeacherLabel(slot.reliefTeacherId),
        isRelief: true,
        isPendingRelief: false
      };
    }

    // B. Combined / Basket විෂයන් පරීක්ෂාව
    if (isComb) {
      let items = [];
      if (Array.isArray(slot.basketItems)) items = slot.basketItems;
      else if (slot.basketItems && typeof slot.basketItems === "object") items = Object.values(slot.basketItems);

      if (items.length > 0) {
        const teacherTokens = [];
        let hasAnyMissingTeacherInBasket = false;

        items.forEach(b => {
          const ids=advSlotIds(b);
          if(!advRegistered(ids))hasAnyMissingTeacherInBasket=true;
          ids.forEach(id=>{const t=(teachers||[]).find(x=>advKey(x.id)===advKey(id));teacherTokens.push(timetableTeacherLabel(id));});
        });

        const displayTxt = teacherTokens.length > 0 ? advTeacherNames(slot) : (slot.groupCode ? `[${slot.groupCode}]` : "ගුරු නැත");
        return {
          hasSubject: true,
          hasTeacher: !hasAnyMissingTeacherInBasket && teacherTokens.length > 0,
          text: displayTxt,
          isRelief,
          isPendingRelief
        };
      }
    }

    if (!isComb && Array.isArray(slot.teacherIds)) return {hasSubject:true,hasTeacher:advRegistered(advSlotIds(slot)),text:advTeacherNames(slot),isRelief,isPendingRelief};
    // C. සාමාන්‍ය තනි විෂය පරීක්ෂාව
    const subKey = typeof cleanSubjectKey === "function" ? cleanSubjectKey(slot.subject) : String(slot.subject || '').trim().toLowerCase();
    let tid = slot.teacherId;

    if (!isValidTeacherId(tid) && cls && cls.subjectTeachers && cls.subjectTeachers[subKey]) {
      tid = cls.subjectTeachers[subKey];
    }

    if (isValidTeacherId(tid)) {
      const tObj = (window.teachers || []).find(t => t && String(t.id).toLowerCase() === String(tid).toLowerCase());
      const no = tObj && tObj.schoolNo ? `[${tObj.schoolNo}]` : "";
      const name = tObj ? tObj.name : tid;
      return {
        hasSubject: true,
        hasTeacher: true,
        text: timetableTeacherLabel(tid),
        isRelief,
        isPendingRelief
      };
    }

    // D. ගුරුවරයෙකු නැති බව තහවුරු වූ විට
    return {
      hasSubject: true,
      hasTeacher: false,
      text: slot.groupCode ? `[${slot.groupCode}]` : "ගුරු නැත",
      isRelief,
      isPendingRelief
    };
  }

  // -------------------------------------------------------------------------
  // 🔴 4. පන්ති තත්ත්ව පෙරහන (Filter: INCOMPLETE < 40 | NO_TEACHER | ALL)
  // -------------------------------------------------------------------------
  const statusFilterEl = document.getElementById("gradeReliefStatusFilter");
  const statusFilter = statusFilterEl ? statusFilterEl.value : "ALL";

if (statusFilter === "INCOMPLETE") {
    targetClasses = targetClasses.filter(cls => {
      const allocatedSlots = new Set();
      (window.masterSchedule || []).forEach(s => {
        if (s && isClassMatch(s.classId, cls) && s.subject && String(s.subject).trim() !== "") {
          const d = Number(s.day);
          const p = Number(s.period);
          if (!isNaN(d) && d >= 0 && d <= 4 && !isNaN(p) && p >= 1 && p <= 8) {
            allocatedSlots.add(`${d}_${p}`);
          }
        }
      });
      return allocatedSlots.size < 40;
    });
  }
  else if (statusFilter === "NO_TEACHER") {
    targetClasses = targetClasses.filter(cls => {
      return (window.masterSchedule || []).some(s => {
        if (!isClassMatch(s.classId, cls)) return false;
        const info = inspectSlotTeacher(s, cls);
        return info.hasSubject && !info.hasTeacher;
      });
    });
  }

  // කිසිදු පන්තියක් නොමැති විට පණිවිඩය
  if (targetClasses.length === 0) {
    thead.innerHTML = "";
    let emptyMsg = "තෝරාගත් නිර්ණායකයට අදාළ පන්ති හමු නොවීය.";
    if (statusFilter === "INCOMPLETE") {
      emptyMsg = "🎉 සුබපැතුම්! පාසලේ සියලුම පන්තිවල කාලසටහන් (40/40) සම්පූර්ණයෙන්ම සකසා අවසන් කර ඇත.";
    } else if (statusFilter === "NO_TEACHER") {
      emptyMsg = "🎉 විශිෂ්ටයි! සියලුම විෂයන් සඳහා ගුරුවරුන් සම්පූර්ණ කර ඇත. (ගුරු පුරප්පාඩු නොමැත)";
    }
    tbody.innerHTML = `<tr><td class="p-8 text-center text-emerald-800 bg-emerald-50 font-bold border border-emerald-200 rounded-2xl shadow-xs">${emptyMsg}</td></tr>`;
    return;
  }

  let totalHighlightMatchCount = 0;

  // -------------------------------------------------------------------------
  // 5. විෂය වර්ණ පද්ධතිය (Pastel Palette)
  // -------------------------------------------------------------------------
  const SUBJECT_COLOR_MAP = {
    "ගණිතය":            { bg: "#e0f2fe", border: "#7dd3fc", text: "#0369a1" },
    "විද්‍යාව":           { bg: "#dcfce7", border: "#86efac", text: "#15803d" },
    "සිංහල":             { bg: "#ffedd5", border: "#fdba74", text: "#c2410c" },
    "ඉංග්‍රීසි":          { bg: "#ede9fe", border: "#c4b5fd", text: "#6d28d9" },
    "බුද්ධ ධර්මය":        { bg: "#fef9c3", border: "#fde047", text: "#a16207" },
    "ආගම":              { bg: "#fef9c3", border: "#fde047", text: "#a16207" },
    "ඉතිහාසය":           { bg: "#ffe4e6", border: "#fda4af", text: "#be123c" },
    "භූගෝල විද්‍යාව":     { bg: "#ccfbf1", border: "#5eead4", text: "#0f766e" },
    "පුරවැසි අධ්‍යාපනය":  { bg: "#ecfccb", border: "#bef264", text: "#4d7c0f" },
    "සෞඛ්‍යය":           { bg: "#fce7f3", border: "#f472b6", text: "#be185d" },
    "තොරතුරු තාක්ෂණය":   { bg: "#e0e7ff", border: "#a5b4fc", text: "#4338ca" },
    "දෙමළ":              { bg: "#fed7aa", border: "#fb923c", text: "#9a3412" },
    "චිත්‍ර":             { bg: "#fae8ff", border: "#f0abfc", text: "#a21caf" },
    "සංගීතය":            { bg: "#cffafe", border: "#67e8f9", text: "#0e7490" },
    "නැටුම්":             { bg: "#fef08a", border: "#facc15", text: "#854d0e" },
    "නාට්‍ය":             { bg: "#d1fae5", border: "#6ee7b7", text: "#065f46" },
    "සාහිත්‍යය":          { bg: "#f5d0fe", border: "#e879f9", text: "#86198f" },
    "වාණිජ":             { bg: "#f1f5f9", border: "#cbd5e1", text: "#334155" }
  };

  const DYNAMIC_FALLBACK_COLORS = [
    { bg: "#fef3c7", border: "#fcd34d", text: "#92400e" },
    { bg: "#e0e7ff", border: "#818cf8", text: "#3730a3" },
    { bg: "#f3e8ff", border: "#d8b4fe", text: "#6b21a8" },
    { bg: "#ffe4e6", border: "#f43f5e", text: "#9f1239" },
    { bg: "#ecfeff", border: "#a5f3fc", text: "#155e75" }
  ];

  function getSubjectVisual(subName) {
    if (!subName || String(subName).trim() === "") {
      return { bg: "#ffffff", border: "#e2e8f0", text: "#1e293b" };
    }
    const clean = String(subName).trim().toLowerCase();
    for (const [key, val] of Object.entries(SUBJECT_COLOR_MAP)) {
      const k = key.toLowerCase();
      if (clean === k || clean.includes(k) || k.includes(clean)) return val;
    }
    let hash = 0;
    for (let i = 0; i < clean.length; i++) {
      hash = clean.charCodeAt(i) + ((hash << 5) - hash);
    }
    return DYNAMIC_FALLBACK_COLORS[Math.abs(hash) % DYNAMIC_FALLBACK_COLORS.length];
  }

  function extractTeachersFromSlot(s) {
    if (Array.isArray(s.teacherIds)||Object.values(s.basketItems||{}).length) return advSlotIds(s).map(advKey);
    const list = new Set();
    if (s.teacherId && s.teacherId !== "NONE" && s.teacherId !== "EXCLUDED") {
      list.add(String(s.teacherId).trim().toLowerCase());
    }
    if (Array.isArray(s.basketItems)) {
      s.basketItems.forEach(b => {
        if (b.teacherId && b.teacherId !== "NONE" && b.teacherId !== "EXCLUDED") {
          list.add(String(b.teacherId).trim().toLowerCase());
        }
      });
    }
    return Array.from(list);
  }

  function checkSlotHasClash(slot, dayId, period) {
    if (!slot || !slot.subject) return false;
    const tids = extractTeachersFromSlot(slot);
    if (tids.length === 0) return false;

    return (window.masterSchedule || []).some(os => {
      if (!os || os === slot) return false;
      const matchDay = typeof isSlotMatchingDay === "function" ? isSlotMatchingDay(os.day, dayId) : Number(os.day) === dayId;
      if (!matchDay || Number(os.period) !== period) return false;

      const osTids = extractTeachersFromSlot(os);
      const hasCommon = tids.some(t => osTids.includes(t));
      if (!hasCommon) return false;

      if (typeof isLegitimateSameGroupSession === "function") {
        return !isLegitimateSameGroupSession(slot, os);
      }
      return true;
    });
  }

  // -------------------------------------------------------------------------
  // 6. HEADER පේළි 2 සකස් කිරීම
  // -------------------------------------------------------------------------
  let headHtml = `
    <tr>
      <th rowspan="2" class="sticky left-0 top-0 z-40 bg-slate-900 text-white p-2 text-xs font-black border-r border-b border-slate-700 min-w-[135px] max-w-[135px] text-center shadow-md">
        පන්තිය / ප්‍රගතිය
      </th>
  `;

  days.forEach(d => {
    headHtml += `
      <th colspan="8" class="sticky top-0 z-30 p-1.5 border-r border-b border-indigo-900 bg-indigo-950 text-white text-[11px] font-black text-center tracking-wider select-none shadow-xs">
        ${d.name}
      </th>
    `;
  });
  headHtml += `</tr>`;

  headHtml += `<tr>`;
  days.forEach(d => {
    for (let p = 1; p <= 8; p++) {
      headHtml += `
        <th class="sticky top-[28px] z-30 p-1 border-r border-b border-slate-300 bg-slate-100 text-slate-700 text-[10px] font-black min-w-[70px] max-w-[85px] text-center select-none">
          ${p}
        </th>
      `;
    }
  });
  headHtml += `</tr>`;
  thead.innerHTML = headHtml;

  // -------------------------------------------------------------------------
  // 7. BODY සකස් කිරීම
  // -------------------------------------------------------------------------
  let bodyHtml = "";

  targetClasses.forEach(cls => {
    if (!cls) return;

    const cId = String(cls.id || cls.name || '').trim();
    const className = String(cls.name || cls.id || cId);

 // 🔴 මෙම පන්තියේ සැබෑ ලෙස පිරවූ අනන්‍ය කාලච්ඡේද (Unique Slots) පමණක් ගණනය කිරීම
    const allocatedSlots = new Set();
    (window.masterSchedule || []).forEach(s => {
      if (s && isClassMatch(s.classId, cls) && s.subject && String(s.subject).trim() !== "") {
        const d = Number(s.day);
        const p = Number(s.period);
        if (!isNaN(d) && d >= 0 && d <= 4 && !isNaN(p) && p >= 1 && p <= 8) {
          allocatedSlots.add(`${d}_${p}`);
        }
      }
    });
    const allocated = allocatedSlots.size;

    const isDone = allocated >= 40;



    let rowHtml = `<tr class="hover:bg-slate-50/70 transition border-b border-slate-200">`;

    // වම් පස Sticky තීරුව (Clickable to redirect)
    rowHtml += `
      <td class="sticky left-0 z-20 bg-slate-50 hover:bg-indigo-50 border-r border-slate-300 p-2 text-center select-none shadow-xs min-w-[135px] max-w-[135px] cursor-pointer transition group"
          onclick="redirectToClassSchedule('${cId}')"
          title="ක්ලික් කරන්න: ${className} පන්ති කාලසටහන වෙත කෙළින්ම යන්න">
        
        <div class="font-black text-xs text-indigo-950 group-hover:text-indigo-600 flex items-center justify-center gap-1">
          <span class="truncate">${className}</span>
          <i class="fa-solid fa-arrow-up-right-from-square text-[9px] opacity-0 group-hover:opacity-100 transition"></i>
        </div>

        <div class="mt-1 inline-flex items-center gap-1 text-[9px] font-black px-2 py-0.5 rounded-md border ${
          isDone ? 'bg-emerald-100 text-emerald-800 border-emerald-300 shadow-2xs' : 'bg-amber-50 text-amber-800 border-amber-300 font-bold'
        }">
          <span>${allocated}/40</span>
          ${isDone ? '<i class="fa-solid fa-check text-[8px] text-emerald-600"></i>' : '<i class="fa-solid fa-hourglass-half text-[7px] text-amber-600"></i>'}
        </div>
      </td>
    `;

    days.forEach(d => {
      for (let p = 1; p <= 8; p++) {
        const slot = (window.masterSchedule || []).find(s => {
          const matchClass = isClassMatch(s.classId, cls);
          const matchDay = typeof isSlotMatchingDay === "function" ? isSlotMatchingDay(s.day, d.id) : Number(s.day) === d.id;
          return matchClass && matchDay && Number(s.period) === p;
        });

        const teacherInfo = inspectSlotTeacher(slot, cls);
        const isMissingTeacher = teacherInfo.hasSubject && !teacherInfo.hasTeacher;

        // 🔴 NO_TEACHER පෙරහන සක්‍රිය නම් ගුරුවරුන් සිටින කොටු සඟවයි (Audit Mode)
        let shouldRenderSlot = Boolean(slot && slot.subject);
        if (shouldRenderSlot && statusFilter === "NO_TEACHER") {
          if (!isMissingTeacher) shouldRenderSlot = false;
        }

        if (shouldRenderSlot) {
          const isLocked = Boolean(slot.isLocked);
          const isComb = Boolean(slot.isCombined || slot.isBasket || slot.combinedSubjectId);
          const hasClash = checkSlotHasClash(slot, d.id, p);

          const isReliefSlot = teacherInfo.isRelief;
          const isPendingReliefSlot = teacherInfo.isPendingRelief;

          // Highlighter පරීක්ෂාව
          let isHighlighted = false;
          if (window.gradeViewFilterType === "SUBJECT" && window.gradeViewSelectedValue) {
            const val = window.gradeViewSelectedValue.toLowerCase();
            if (String(slot.subject).toLowerCase().includes(val)) isHighlighted = true;
            if (Array.isArray(slot.basketItems) && slot.basketItems.some(b => String(b.subject).toLowerCase().includes(val))) {
              isHighlighted = true;
            }
          } else if (window.gradeViewFilterType === "TEACHER" && window.gradeViewSelectedValue) {
            const tid = window.gradeViewSelectedValue.toLowerCase();
            if (advHasTeacher(slot,tid) || String(slot.reliefTeacherId).toLowerCase() === tid) {
              isHighlighted = true;
            }
            if (Array.isArray(slot.basketItems) && slot.basketItems.some(b => String(b.teacherId).toLowerCase() === tid)) {
              isHighlighted = true;
            }
          }

          if (isHighlighted) totalHighlightMatchCount++;

          // වර්ණ තීරණය කිරීම (Clash > Highlight > Missing Teacher > Pending Relief > Relief > Gradient > Pastel)
          let cellInlineStyle = "";
          let cellClassNames = "p-1 border-r text-center relative group select-none transition min-w-[70px] max-w-[85px] h-[52px] align-middle";

          if (hasClash) {
            cellInlineStyle = "background-color: #b91c1c !important; border-color: #ef4444 !important; color: #ffffff !important;";
            cellClassNames += " ring-2 ring-rose-400 shadow-md font-black animate-pulse z-10";
          } else if (isHighlighted) {
            cellInlineStyle = "background-color: #1e40af !important; border-color: #2563eb !important; color: #ffffff !important;";
            cellClassNames += " ring-2 ring-sky-400 shadow-md font-black z-10";
          } else if (isMissingTeacher) {
            cellInlineStyle = "background-color: #ffe4e6 !important; border-color: #f43f5e !important; color: #9f1239 !important;";
            cellClassNames += " ring-2 ring-rose-400 shadow-xs font-black animate-pulse";
          } else if (isPendingReliefSlot) {
            cellInlineStyle = "background-color: #fef3c7 !important; border-color: #f59e0b !important; color: #78350f !important;";
            cellClassNames += " ring-2 ring-amber-400 shadow-xs font-bold animate-pulse";
          } else if (isReliefSlot) {
            cellInlineStyle = "background-color: #faf5ff; border-color: #c084fc; color: #581c87;";
            cellClassNames += " ring-2 ring-purple-400 shadow-xs font-bold";
          } else if (isComb) {
            let subList = [];
            if (Array.isArray(slot.basketItems) && slot.basketItems.length > 0) {
              subList = slot.basketItems.map(b => b.subject).filter(Boolean);
            } else if (Array.isArray(slot.subList) && slot.subList.length > 0) {
              subList = slot.subList;
            }

            if (subList.length === 0 && window.combinedCurriculumSubjects) {
              const cfg = window.combinedCurriculumSubjects.find(c => 
                c.id === slot.combinedSubjectId || c.name === slot.subject
              );
              if (cfg && Array.isArray(cfg.subjects)) subList = cfg.subjects;
            }

            if (subList.length >= 2) {
              const c1 = getSubjectVisual(subList[0]);
              const c2 = getSubjectVisual(subList[1]);
              cellInlineStyle = `background: linear-gradient(135deg, ${c1.bg} 0%, ${c1.bg} 46%, #ffffff 50%, ${c2.bg} 54%, ${c2.bg} 100%); border-color: ${c1.border}; color: #0f172a;`;
            } else {
              const singleV = getSubjectVisual(slot.subject);
              cellInlineStyle = `background: linear-gradient(135deg, ${singleV.bg} 0%, #ffffff 100%); border-color: ${singleV.border}; color: ${singleV.text};`;
            }
            cellClassNames += isLocked ? " ring-1 ring-amber-400 shadow-xs" : " shadow-2xs";
          } else {
            const singleV = getSubjectVisual(slot.subject);
            cellInlineStyle = `background-color: ${singleV.bg}; border-color: ${singleV.border}; color: ${singleV.text};`;
            cellClassNames += isLocked ? " ring-1 ring-amber-400 shadow-xs" : " shadow-2xs";
          }

          const cleanSubEsc = String(slot.subject).replace(/'/g, "\\'");

          rowHtml += `
            <td style="${cellInlineStyle}"
                class="${cellClassNames}"
                onclick="handleGradeCellQuickHighlight('${cleanSubEsc}', '${slot.teacherId || slot.reliefTeacherId || ''}')"
                title="${hasClash ? '⚠️ ගුරු ගැටුමකි!' : (isMissingTeacher ? '❌ ගුරුවරයෙකු නැත!' : 'ක්ලික් කරන්න: Highlight කිරීමට')} | දින: ${d.name} (${p} වන කාලය)">
              
              <!-- Lock ලාංඡනය -->
              ${isLocked ? `
                <span class="absolute top-0.5 left-0.5 ${hasClash || isHighlighted ? 'text-amber-300 bg-black/30' : 'text-amber-600 bg-amber-100/90'} text-[8px] rounded px-0.5 pointer-events-none">
                  <i class="fa-solid fa-lock"></i>
                </span>
              ` : ''}

              <!-- ❌ Delete බොත්තම -->
              <button type="button" 
                      onclick="event.stopPropagation(); handleGradeSlotDelete('${cId}', ${d.id}, ${p}, ${isLocked})"
                      title="${isLocked ? 'අගුළු ලා ඇත (ඉවත් කිරීමට පෙර Unlock කරන්න)' : 'මෙම කොටුව ඉවත් කරන්න'}"
                      class="absolute top-0.5 right-0.5 w-4 h-4 rounded bg-white hover:bg-rose-600 text-slate-400 hover:text-white border border-slate-200 hover:border-rose-600 flex items-center justify-center text-[8px] opacity-0 group-hover:opacity-100 transition shadow-2xs cursor-pointer">
                <i class="fa-solid fa-xmark pointer-events-none"></i>
              </button>

              <div class="text-[10px] font-black leading-tight truncate px-0.5 ${hasClash || isHighlighted ? 'text-white' : ''}">
                ${slot.subject}
              </div>

              <div class="text-[8.5px] font-semibold mt-0.5 flex items-center justify-center gap-0.5 ${
                hasClash ? 'text-rose-100 font-bold' : (isHighlighted ? 'text-blue-100 font-bold' : (isMissingTeacher ? 'text-rose-700 font-black' : (isReliefSlot ? 'text-purple-900 font-extrabold' : 'opacity-85')))
              }">
                ${isMissingTeacher ? '<span class="bg-rose-600 text-white text-[7px] px-1 py-0.1 rounded font-black shrink-0">ගුරු නැත</span>' : ''}
                ${isReliefSlot ? '<span class="bg-purple-600 text-white text-[7px] px-1 py-0.1 rounded font-black shrink-0">ආදේශ</span>' : ''}
                <span class="min-w-0 text-left" title="${advEscape(teacherInfo.text)}">${timetableTeacherHtml(teacherInfo.text)}</span>
              </div>
            </td>
          `;
        } else {
          // හිස් කොටුව
          rowHtml += `
            <td class="p-1 border-r border-slate-200 bg-slate-50/50 hover:bg-slate-100 text-center text-slate-300 text-[10px] font-bold cursor-pointer transition select-none min-w-[70px] max-w-[85px] h-[52px]"
                onclick="redirectToClassSchedule('${cId}')"
                title="විෂයන් ඇතුළත් කිරීමට ${className} පන්ති කාලසටහන වෙත යන්න">
              -
            </td>
          `;
        }
      }
    });

    rowHtml += `</tr>`;
    bodyHtml += rowHtml;
  });

  tbody.innerHTML = bodyHtml;

  // Highlight Occurrence Count Badge එක යාවත්කාලීන කිරීම
  const countBadge = document.getElementById("gradeHighlightCountBadge");
  if (countBadge) {
    if (window.gradeViewSelectedValue && totalHighlightMatchCount > 0) {
      countBadge.classList.remove("hidden");
      countBadge.className = "self-end mb-0.5 text-xs font-black bg-blue-800 text-white border border-blue-600 px-2.5 py-1.5 rounded-xl shadow-xs animate-pulse";
      countBadge.innerHTML = `<i class="fa-solid fa-bullseye mr-1 text-sky-300"></i>හමු වූ වාර ගණන: ${totalHighlightMatchCount}`;
    } else {
      countBadge.classList.add("hidden");
    }
  }
}

window.renderGradeTimetableGrid = renderGradeTimetableGrid;
    
// 6. Slot එකක් ඉවත් කිරීම (Delete Logic with Lock Protection)
function handleGradeSlotDelete(classId, day, period, isLocked) {
  if (isLocked) {
    alert("⛔ මෙම කාලච්ඡේදය අගුළු ලා (Locked) ඇත! එය ඉවත් කිරීමට අවශ්‍ය නම් කරුණාකර අදාළ පන්ති කාලසටහනට ගොස් Unlock කරන්න.");
    return;
  }

  if (!confirm(`මෙම කාලච්ඡේදය (${classId} - කාලය: ${period}) ඉවත් කිරීමට ඔබට විශ්වාසද?`)) {
    return;
  }

  // masterSchedule එකෙන් ඉවත් කිරීම
  window.masterSchedule = (window.masterSchedule || []).filter(s => {
    const scId = String(s.classId || '').trim().toLowerCase();
    const matchClass = (scId === String(classId).trim().toLowerCase());
    const matchDay = typeof isSlotMatchingDay === "function" ? isSlotMatchingDay(s.day, day) : Number(s.day) === day;
    const matchPeriod = Number(s.period) === period;
    return !(matchClass && matchDay && matchPeriod);
  });

  if (typeof masterSchedule !== "undefined") masterSchedule = window.masterSchedule;

  if (typeof saveAllToStorage === "function") saveAllToStorage();

  // Grid එක සහ Count එක ක්ෂණිකව යාවත්කාලීන කිරීම (Instant 34/40 Refresh)
  renderGradeTimetableGrid();
}

// 7. හිස් කොටුවක් එබූ විට පන්ති කාලසටහනට මාරු වීම
function redirectToClassSchedule(classId) {
  const classSelect = document.getElementById("activeClassSelect") || document.getElementById("classTimetableSelectClass");
  if (classSelect) {
    classSelect.value = classId;
    if (typeof renderClassTimetableGrid === "function") renderClassTimetableGrid();
  }
  // පන්ති කාලසටහන් Tab එක සක්‍රිය කිරීම (ඔබේ UI Tab Switcher ශ්‍රිතය අමතන්න)
  if (typeof switchTab === "function") {
    switchTab("class-timetable");
  } else {
    alert(`විෂයන් ඇතුළත් කිරීම සඳහා ${classId} පන්තියේ කාලසටහන වෙත යන්න.`);
  }
}

window.renderGradeTimetableGrid = renderGradeTimetableGrid;
window.handleGradeSlotDelete = handleGradeSlotDelete;
window.handleGradeFilterTypeChange = handleGradeFilterTypeChange;
window.handleGradeHighlightValueChange = handleGradeHighlightValueChange;
window.handleGradeCellQuickHighlight = handleGradeCellQuickHighlight;


    


    


// 🔴 Basket නම් සියලුම පන්තිවලින්ද, තනි විෂයක් නම් අදාළ පන්තියෙන් පමණක්ද ඉවත් කරන ශ්‍රිතය
function removeScheduleSlot(classId, day, period, combinedSubjectId, subjectName) {
  const cleanCid = String(classId).trim().toLowerCase();
  day = Number(day);
  period = Number(period);

  let scheduleList = (typeof masterSchedule !== "undefined" && Array.isArray(masterSchedule)) 
    ? masterSchedule 
    : (window.masterSchedule || []);

  const cls = (window.schoolClasses || []).find(c => 
    String(c.id).trim().toLowerCase() === cleanCid || 
    String(c.name).trim().toLowerCase() === cleanCid
  );

  // 1. ඉවත් කිරීමට උත්සාහ කරන අදාළ Slot එක සොයා ගැනීම
  const targetSlot = scheduleList.find(s => 
    (String(s.classId).trim().toLowerCase() === cleanCid || (cls && String(s.classId).trim().toLowerCase() === String(cls.name).trim().toLowerCase())) &&
    (typeof isSlotMatchingDay === "function" ? isSlotMatchingDay(s.day, day) : Number(s.day) === day) &&
    Number(s.period) === period
  );

  if (!targetSlot) return;

  // 2. අගුළු ලා (Locked) ඇත්නම් ඉවත් කිරීම වැළැක්වීම
  if (targetSlot.isLocked) {
    alert("⛔ මෙම කාලච්ඡේදය අගුළු ලා (Locked) ඇත! ඉවත් කිරීමට පෙර Unlock කරන්න.");
    return;
  }

  // 3. Basket හෝ Combined විෂයක්දැයි හඳුනාගැනීම
  const isCombinedOrBasket = !!(targetSlot.isCombined || targetSlot.isBasket || targetSlot.combinedSubjectId || combinedSubjectId);

  if (isCombinedOrBasket) {
    // 🔴 A. Basket / Combined නම්: සම්බන්ධ සියලුම පන්ති (6A, 6B, 6C...) එකවර ඉවත් කිරීම
    const combId = (targetSlot.combinedSubjectId || combinedSubjectId) ? String(targetSlot.combinedSubjectId || combinedSubjectId).trim() : null;
    const targetSubKey = typeof cleanSubjectKey === "function" 
      ? cleanSubjectKey(targetSlot.subject || subjectName) 
      : String(targetSlot.subject || subjectName || '').trim().toLowerCase();

    // අදාළ පන්ති අතරින් එකක් හෝ Lock කර ඇත්දැයි බැලීම
    const anyLocked = scheduleList.some(s => {
      const sMatchesDay = (typeof isSlotMatchingDay === "function" ? isSlotMatchingDay(s.day, day) : Number(s.day) === day);
      const sMatchesPeriod = Number(s.period) === period;
      if (!sMatchesDay || !sMatchesPeriod) return false;

      const sameCombId = combId && s.combinedSubjectId && String(s.combinedSubjectId).trim() === combId;
      const sSubKey = typeof cleanSubjectKey === "function" 
        ? cleanSubjectKey(s.subject) 
        : String(s.subject || '').trim().toLowerCase();
      const sameBasketSub = (s.isCombined || s.isBasket) && (sSubKey === targetSubKey);

      return (sameCombId || sameBasketSub) && s.isLocked;
    });

    if (anyLocked) {
      alert("⛔ මෙම කාණ්ඩයට (Basket) අයත් වෙනත් පන්තියක කාලච්ඡේදයක් අගුළු ලා (Locked) ඇත! සියලු පන්තිවලින් ඉවත් කිරීමට පෙර Unlock කරන්න.");
      return;
    }

    // සම්බන්ධ සියලුම පන්තිවලින් අදාළ කාලච්ඡේදය ඉවත් කිරීම
    scheduleList = scheduleList.filter(s => {
      const sMatchesDay = (typeof isSlotMatchingDay === "function" ? isSlotMatchingDay(s.day, day) : Number(s.day) === day);
      const sMatchesPeriod = Number(s.period) === period;
      if (!sMatchesDay || !sMatchesPeriod) return true;

      const sameCombId = combId && s.combinedSubjectId && String(s.combinedSubjectId).trim() === combId;
      const sSubKey = typeof cleanSubjectKey === "function" 
        ? cleanSubjectKey(s.subject) 
        : String(s.subject || '').trim().toLowerCase();
      const sameBasketSub = (s.isCombined || s.isBasket) && (sSubKey === targetSubKey);

      // ගැලපෙන සියලුම පන්තිවල slots ඉවත් කරයි
      return !(sameCombId || sameBasketSub);
    });

  } else {
    // 🔴 B. සාමාන්‍ය තනි විෂයක් නම්: මෙම පන්තියෙන් පමණක් ඉවත් කිරීම
    const slotIndex = scheduleList.findIndex(s => 
      (String(s.classId).trim().toLowerCase() === cleanCid || (cls && String(s.classId).trim().toLowerCase() === String(cls.name).trim().toLowerCase())) &&
      (typeof isSlotMatchingDay === "function" ? isSlotMatchingDay(s.day, day) : Number(s.day) === day) &&
      Number(s.period) === period
    );

    if (slotIndex !== -1) {
      scheduleList.splice(slotIndex, 1);
    }
  }

  // 4. මතකය (Memory) යාවත්කාලීන කිරීම
  if (typeof masterSchedule !== "undefined") masterSchedule = scheduleList;
  window.masterSchedule = scheduleList;

  // 5. Storage සුරැකීම සහ UI Refresh කිරීම
  if (typeof saveAllToStorage === "function") saveAllToStorage();
  if (typeof renderClassTimetableGrid === "function") renderClassTimetableGrid();
  if (typeof renderSubjectQuotaTray === "function") renderSubjectQuotaTray(classId);
}

// පැරණි නාමකරණයන් හරහා කැඳවුවද මෙම ශ්‍රිතයම ක්‍රියාත්මක වීමට Aliases සැකසීම:
window.removeScheduleSlot = removeScheduleSlot;
window.removeSingleClassSlot = removeScheduleSlot;
window.removeTimetableSlot = removeScheduleSlot;
/**
 * 3. කාලසටහනේ කොටුවක් ඇතුළත Combined Subject පෙන්වීම (Timetable Grid Cell Render)
 */

function getSlotDisplayHtml(slot) {
  if (!slot) return "";

  // 🔴 1. Combined විෂයක්දැයි ආරක්ෂිතව තහවුරු කිරීම (isCombined හෝ combinedSubjectId තිබේ නම්)
  const isCombinedSlot = !!(slot.isCombined || slot.combinedSubjectId || (slot.basketItems && Object.keys(slot.basketItems).length > 0));

  if (isCombinedSlot) {
    // Array එකක් හෝ Firebase Object එකක් ආවද ආරක්ෂිතව කියවා ගැනීම
    let items = [];
    if (Array.isArray(slot.basketItems)) {
      items = slot.basketItems;
    } else if (slot.basketItems && typeof slot.basketItems === "object") {
      items = Object.values(slot.basketItems);
    }

    const teachersList = items.map(item => {
      const t = (teachers || []).find(tc => String(tc.id).trim() === String(item.teacherId).trim());
      const tName = timetableTeacherHtml(advTeacherNames(item) || "නැත");
      return `<div class="text-[9px] text-slate-600"><b>${advEscape(item.subject)}:</b> ${tName}</div>`;
    }).join("");

    const displayTeachers = teachersList || `<div class="text-[9px] text-slate-400 italic">ගුරුවරුන් සම්බන්ධ කර ඇත</div>`;
    const cleanSub = String(slot.subject || '').replace(/'/g, "\\'"); // තනි කෝට්ස් දෝෂ වැළැක්වීම
    const cleanCombId = String(slot.combinedSubjectId || '').replace(/'/g, "\\'");

    return `
      <div class="h-full w-full p-1 bg-gradient-to-br from-indigo-50 to-emerald-50 border-l-4 border-indigo-600 rounded flex flex-col justify-between select-none">
        <div>
          <div class="text-[10px] font-black text-indigo-950 flex items-center justify-between">
            <span class="truncate">${slot.subject}</span>
            <span class="bg-indigo-200 text-indigo-800 text-[8px] px-1 rounded font-bold">${slot.groupCode || 'GRP'}</span>
          </div>
          <div class="mt-0.5 space-y-0.5 border-t border-indigo-100 pt-0.5">
            ${displayTeachers}
          </div>
        </div>
        <button type="button" 
                onclick="event.stopPropagation(); removeScheduleSlot('${slot.classId}', ${slot.day}, ${slot.period}, '${cleanCombId}', '${cleanSub}')" 
                class="self-end text-rose-500 hover:text-rose-700 hover:bg-rose-100 p-0.5 rounded transition text-[11px]" 
                title="කාණ්ඩයේ සියලුම පන්තිවලින් ඉවත් කරන්න">
          <i class="fa-solid fa-xmark"></i>
        </button>
      </div>
    `;
  }

  // -------------------------------------------------------------------------
  // සාමාන්‍ය තනි විෂය Slot HTML
  // -------------------------------------------------------------------------
  const t = (teachers || []).find(tc => String(tc.id).trim() === String(slot.teacherId).trim());
  const cleanSubRegular = String(slot.subject || '').replace(/'/g, "\\'");

  return `
    <div class="h-full w-full p-1 bg-white border border-slate-200 rounded flex flex-col justify-between select-none">
      <div>
        <div class="text-[10px] font-bold text-slate-800 truncate">${slot.subject}</div>
        <div class="text-[9px] text-indigo-600 font-semibold">${timetableTeacherHtml(advTeacherNames(slot) || 'ගුරුවරයෙකු නැත')}</div>
      </div>
      <button type="button" 
              onclick="event.stopPropagation(); removeScheduleSlot('${slot.classId}', ${slot.day}, ${slot.period}, '', '${cleanSubRegular}')" 
              class="self-end text-slate-400 hover:text-rose-500 p-0.5 text-[10px]" 
              title="ඉවත් කරන්න">
        <i class="fa-solid fa-xmark"></i>
      </button>
    </div>
  `;
}

    
// Window Global Binding
window.handleSlotDrop = handleSlotDrop;
window.removeScheduleSlot = removeScheduleSlot;
window.getSlotDisplayHtml = getSlotDisplayHtml;
    
    // =========================================================================
    // SMART DRAG & DROP CONTROLLER (AUTO-SYNCS COMBINED GROUPS ACROSS CLASSES)
    // =========================================================================


// =========================================================================
// CLASS-SPECIFIC COMBINED SUBJECTS CONTROLLER (SINGLE CLASS ONLY)
// =========================================================================

   // =========================================================================
// CLASS-SPECIFIC COMBINED SUBJECTS CONTROLLER (WITH EDIT & DELETE)
// =========================================================================

window.editingClassCombinedId = null; // සංස්කරණය කරන විෂයේ ID එක

/**
 * Modal එක විවෘත කිරීම
 */
function openClassSpecificCombinedModal() {
  const select = document.getElementById("activeClassSelect") || document.getElementById("classTimetableSelectClass");
  const selectedClassId = select ? select.value : window.currentSelectedClassId;

  if (!selectedClassId) {
    alert("කරුණාකර පළමුව පන්තියක් තෝරන්න.");
    return;
  }

  const cls = (schoolClasses || []).find(c => 
    String(c.id).trim() === String(selectedClassId).trim() || 
    String(c.name).trim() === String(selectedClassId).trim()
  );
  const actualClassId = cls ? String(cls.id || cls.name).trim() : String(selectedClassId).trim();

  const classNameSpan = document.getElementById("clsCombCurrentClassName");
  if (classNameSpan) classNameSpan.innerText = cls ? cls.name : selectedClassId;

  // අදාළ ශ්‍රේණියේ විෂයන් ලබාගැනීම
  const gradeNum = cls ? (typeof cleanGradeNum === "function" ? cleanGradeNum(cls.grade) : cls.grade) : 0;
  const subjectsOfGrade = (curriculumSubjects || []).filter(cs => 
    (typeof cleanGradeNum === "function" ? cleanGradeNum(cs.grade) : cs.grade) === gradeNum
  );

  const container = document.getElementById("clsCombSubjectsList");
  cancelEditingClassSpecificCombined();

  if (container) {
    if (subjectsOfGrade.length === 0) {
      container.innerHTML = `<span class="text-xs text-slate-400">විෂයන් ලියාපදිංචි කර නොමැත.</span>`;
    } else {
      container.innerHTML = subjectsOfGrade.map(cs => `
        <label class="inline-flex items-center gap-1.5 px-2.5 py-1 bg-white hover:bg-violet-50 border border-slate-200 rounded-lg text-xs font-bold text-slate-700 cursor-pointer select-none transition">
          <input type="checkbox" value="${cs.subject}" onchange="autoSuggestClassCombName()" class="cls-comb-sub-checkbox accent-violet-600 rounded">
          ${cs.subject}
        </label>
      `).join("");
    }
  }

  renderClassSpecificSavedList(actualClassId);

  const modal = document.getElementById("classSpecificCombinedModal");
  if (modal) modal.classList.remove("hidden");
}

function closeClassSpecificCombinedModal() {
  cancelEditingClassSpecificCombined();
  const modal = document.getElementById("classSpecificCombinedModal");
  if (modal) modal.classList.add("hidden");
}

function autoSuggestClassCombName() {
  if (window.editingClassCombinedId) return; // Edit කරන විට නම වෙනස් නොකරන්න
  const checkedBoxes = document.querySelectorAll(".cls-comb-sub-checkbox:checked");
  const nameInput = document.getElementById("clsCombCustomNameInput");
  if (!nameInput) return;

  const selectedSubs = Array.from(checkedBoxes).map(cb => cb.value.trim());
  nameInput.value = selectedSubs.length > 0 ? selectedSubs.join(" / ") : "";
}

/**
 * 💾 සුරැකීම හෝ යාවත්කාලීන කිරීම (Create / Update)
 */
function saveClassSpecificCombinedSubject() {
  const select = document.getElementById("activeClassSelect") || document.getElementById("classTimetableSelectClass");
  const selectedClassId = select ? select.value : window.currentSelectedClassId;

  const cls = (schoolClasses || []).find(c => 
    String(c.id).trim() === String(selectedClassId).trim() || 
    String(c.name).trim() === String(selectedClassId).trim()
  );
  const actualClassId = cls ? String(cls.id || cls.name).trim() : String(selectedClassId).trim();
  const gradeNum = cls ? (typeof cleanGradeNum === "function" ? cleanGradeNum(cls.grade) : cls.grade) : 0;

  const checkedBoxes = document.querySelectorAll(".cls-comb-sub-checkbox:checked");
  const selectedSubjects = Array.from(checkedBoxes).map(cb => cb.value.trim());
  const customName = document.getElementById("clsCombCustomNameInput").value.trim();

  if (selectedSubjects.length < 2) {
    alert("ඒකාබද්ධ කිරීම සඳහා අවම වශයෙන් විෂයන් 2ක් වත් තෝරන්න (උදා: බුද්ධ ධර්මය සහ කතෝලික ධර්මය).");
    return;
  }
  if (!customName) {
    alert("කරුණාකර ඒකාබද්ධ විෂය සඳහා නමක් ඇතුළත් කරන්න.");
    return;
  }

  const firstSub = (curriculumSubjects || []).find(cs => 
    (typeof cleanGradeNum === "function" ? cleanGradeNum(cs.grade) : cs.grade) === gradeNum && 
    cs.subject === selectedSubjects[0]
  );
  const defaultWeekly = firstSub ? Number(firstSub.maxWeekly) || 2 : 2;

  window.combinedCurriculumSubjects = window.combinedCurriculumSubjects || [];

  if (window.editingClassCombinedId) {
    // ✏️ UPDATE
    const targetIdx = window.combinedCurriculumSubjects.findIndex(c => c.id === window.editingClassCombinedId);
    if (targetIdx !== -1) {
      window.combinedCurriculumSubjects[targetIdx].name = customName;
      window.combinedCurriculumSubjects[targetIdx].subjects = selectedSubjects;
      window.combinedCurriculumSubjects[targetIdx].maxWeekly = defaultWeekly;
    }
    alert(`සාර්ථකයි! '${customName}' යාවත්කාලීන කරන ලදි.`);
  } else {
    // ➕ CREATE NEW
    const newClassCombined = {
      id: `cls_comb_${Date.now()}`,
      grade: gradeNum,
      name: customName,
      groupCode: "CLASS",
      targetClassIds: [actualClassId],
      subjects: selectedSubjects,
      maxWeekly: defaultWeekly,
      isCombined: true,
      isClassSpecific: true
    };
    window.combinedCurriculumSubjects.push(newClassCombined);
    alert(`සාර්ථකයි! ${cls ? cls.name : actualClassId} පන්තිය සඳහා '${customName}' සාදන ලදි.`);
  }

  // LocalStorage සහ Firebase වෙත Save කිරීම
  try {
    localStorage.setItem("sch_combined_subjects_v1", JSON.stringify(window.combinedCurriculumSubjects));
  } catch(e) {}

  if (typeof saveAllToStorage === "function") saveAllToStorage();

  cancelEditingClassSpecificCombined();
  renderClassSpecificSavedList(actualClassId);

  // Drag Tray සහ Grid Refresh කිරීම
  if (typeof renderSubjectQuotaTray === "function") renderSubjectQuotaTray(actualClassId);
  if (typeof renderClassTimetableGrid === "function") renderClassTimetableGrid();
}

/**
 * ✏️ සංස්කරණයට තොරතුරු පෝරමයට පැටවීම (Edit)
 */
function editClassSpecificCombinedSubject(id) {
  const item = (window.combinedCurriculumSubjects || []).find(c => c.id === id);
  if (!item) return;

  window.editingClassCombinedId = item.id;
  document.getElementById("clsCombCustomNameInput").value = item.name;

  // Checkboxes සක්‍රීය කිරීම
  const chks = document.querySelectorAll(".cls-comb-sub-checkbox");
  chks.forEach(chk => {
    chk.checked = (item.subjects || []).includes(chk.value.trim());
  });

  const saveBtn = document.getElementById("clsCombSaveBtn");
  const cancelBtn = document.getElementById("clsCombCancelBtn");
  if (saveBtn) saveBtn.innerHTML = '<i class="fa-solid fa-pen-to-square text-[10px]"></i> යාවත්කාලීන කරන්න';
  if (cancelBtn) cancelBtn.classList.remove("hidden");
}

function cancelEditingClassSpecificCombined() {
  window.editingClassCombinedId = null;
  const nameInput = document.getElementById("clsCombCustomNameInput");
  if (nameInput) nameInput.value = "";

  document.querySelectorAll(".cls-comb-sub-checkbox").forEach(chk => chk.checked = false);

  const saveBtn = document.getElementById("clsCombSaveBtn");
  const cancelBtn = document.getElementById("clsCombCancelBtn");
  if (saveBtn) saveBtn.innerHTML = '<i class="fa-solid fa-link text-[10px]"></i> ඒකාබද්ධ කරන්න';
  if (cancelBtn) cancelBtn.classList.add("hidden");
}

/**
 * 🗑️ ඉවත් කිරීම සහ තනි විෂයන් නැවත Tray එකට ලබා ගැනීම (Delete & Restore)
 */
function deleteClassSpecificCombinedSubject(id) {
  const item = (window.combinedCurriculumSubjects || []).find(c => c.id === id);
  if (!item) return;

  const confirmMsg = `ඔබට '${item.name}' ඒකාබද්ධ විෂය ඉවත් කිරීමට අවශ්‍ය බව තහවුරු කරන්නද?\n\n` +
                     `• මෙහි අඩංගු (${item.subjects.join(", ")}) තනි විෂයන් නැවත මෙම පන්තියේ Drag Tray එකට ලැබෙනු ඇත.\n` +
                     `• කාලසටහනේ මෙම විෂය යොදා ඇත්නම් එම කොටුද ඉවත් වේ.`;

  if (!confirm(confirmMsg)) return;

  const select = document.getElementById("activeClassSelect") || document.getElementById("classTimetableSelectClass");
  const selectedClassId = select ? select.value : window.currentSelectedClassId;
  const cls = (schoolClasses || []).find(c => 
    String(c.id).trim() === String(selectedClassId).trim() || 
    String(c.name).trim() === String(selectedClassId).trim()
  );
  const actualClassId = cls ? String(cls.id || cls.name).trim() : String(selectedClassId).trim();

  // 1. කාලසටහනෙන් (masterSchedule) අදාළ Slots ඉවත් කිරීම
  if (Array.isArray(window.masterSchedule)) {
    window.masterSchedule = window.masterSchedule.filter(s => s.combinedSubjectId !== id);
  }

  // 2. ලැයිස්තුවෙන් ඉවත් කිරීම
  window.combinedCurriculumSubjects = window.combinedCurriculumSubjects.filter(c => c.id !== id);

  // 3. LocalStorage සහ Firebase වෙත ලිවීම
  try {
    localStorage.setItem("sch_combined_subjects_v1", JSON.stringify(window.combinedCurriculumSubjects));
  } catch(e) {}

  if (typeof saveAllToStorage === "function") saveAllToStorage();

  cancelEditingClassSpecificCombined();
  renderClassSpecificSavedList(actualClassId);

  // 4. තිරය Refresh කිරීම (තනි විෂයන් ක්ෂණිකව Drag Tray එකට ලැබේ)
  if (typeof renderSubjectQuotaTray === "function") renderSubjectQuotaTray(actualClassId);
  if (typeof renderClassTimetableGrid === "function") renderClassTimetableGrid();
  if (typeof renderIndividualTeacherSchedule === "function") renderIndividualTeacherSchedule();

  alert(`'${item.name}' සාර්ථකව ඉවත් කරන ලදි. තනි විෂයන් නැවත Drag Tray එකට ලැබී ඇත.`);
}

/**
 * මෙම පන්තියට අදාළ ඒකාබද්ධ විෂයන් ලැයිස්තුව වගුවේ ඇඳීම
 */
function renderClassSpecificSavedList(actualClassId) {
  const tbody = document.getElementById("clsCombSavedTableBody");
  if (!tbody) return;

  const cleanCid = String(actualClassId).trim().toLowerCase();

  // මෙම පන්තියට පමණක් අදාළ combined subjects පෙරීම
  const classItems = (window.combinedCurriculumSubjects || []).filter(c => 
    c.isClassSpecific && (c.targetClassIds || []).some(id => String(id).trim().toLowerCase() === cleanCid)
  );

  if (classItems.length === 0) {
    tbody.innerHTML = `<tr><td colspan="3" class="p-3 text-center text-slate-400 text-xs">මෙම පන්තිය සඳහා දැනට ඒකාබද්ධ විෂයන් සකසා නැත.</td></tr>`;
    return;
  }

  tbody.innerHTML = classItems.map(item => `
    <tr class="border-b border-slate-100 hover:bg-slate-50 transition">
      <td class="p-2 font-extrabold text-slate-800">
        <span class="text-violet-600 mr-1"><i class="fa-solid fa-code-merge"></i></span>${item.name}
      </td>
      <td class="p-2 font-semibold text-slate-600 text-[11px]">
        ${item.subjects.join(", ")}
      </td>
      <td class="p-2 text-center flex items-center justify-center gap-1.5">
        <button type="button" onclick="editClassSpecificCombinedSubject('${item.id}')" class="text-amber-500 hover:text-amber-600 p-1" title="සංස්කරණය">
          <i class="fa-solid fa-pen-to-square text-xs"></i>
        </button>
        <button type="button" onclick="deleteClassSpecificCombinedSubject('${item.id}')" class="text-rose-500 hover:text-rose-700 p-1" title="ඉවත් කරන්න (Delete)">
          <i class="fa-solid fa-trash-can text-xs"></i>
        </button>
      </td>
    </tr>
  `).join("");
}

// Window Global Bindings
window.openClassSpecificCombinedModal = openClassSpecificCombinedModal;
window.closeClassSpecificCombinedModal = closeClassSpecificCombinedModal;
window.autoSuggestClassCombName = autoSuggestClassCombName;
window.saveClassSpecificCombinedSubject = saveClassSpecificCombinedSubject;
window.editClassSpecificCombinedSubject = editClassSpecificCombinedSubject;
window.cancelEditingClassSpecificCombined = cancelEditingClassSpecificCombined;
window.deleteClassSpecificCombinedSubject = deleteClassSpecificCombinedSubject;
window.renderClassSpecificSavedList = renderClassSpecificSavedList; 

    
/**
 * පන්ති-මට්ටමේ ඒකාබද්ධ විෂය Modal එක විවෘත කිරීම
 */



/**
 * විෂයන් තේරූ විට ස්වයංක්‍රීයව නමක් යෝජනා කිරීම
 */

/**
 * අදාළ පන්තියට පමණක් ඒකාබද්ධ විෂය සුරැකීම
 */


// Window Global Bindings
window.openClassSpecificCombinedModal = openClassSpecificCombinedModal;
window.closeClassSpecificCombinedModal = closeClassSpecificCombinedModal;
window.autoSuggestClassCombName = autoSuggestClassCombName;
window.saveClassSpecificCombinedSubject = saveClassSpecificCombinedSubject;
    
    
    
// =========================================================================
    // BASKET & COMBINED CLASSES ENGINE (PERSISTENT & MULTI-CLASS SYNC)
    // =========================================================================

    window.basketGroups = window.basketGroups || [];

    // LocalStorage එකෙන් Basket දත්ත ආරම්භයේදීම කියවා ගැනීම
    try {
      const savedBaskets = localStorage.getItem("sch_basket_groups_v1");
      if (savedBaskets) {
        window.basketGroups = JSON.parse(savedBaskets);
      }
    } catch (e) { window.basketGroups = []; }

    // 1. Modal එක විවෘත කිරීම

    

    // =========================================================================
    // 2. TRAY RENDER CONTROLLER (INCLUDES BOTH REGULAR & BASKET SUBJECTS)
    // =========================================================================

// =========================================================================
// 📦 Drag & Drop, Filtering, Completed Color සහ Highlighting සහිත Quota Tray
// =========================================================================

    // =========================================================================
// 📦 34/40 ප්‍රගති පුවරුව (Progress Banner) සහිත සම්පූර්ණ Quota Tray ශ්‍රිතය
// =========================================================================
function renderSubjectQuotaTray(classId) {
  const tray = document.getElementById("classSubjectQuotaTray") || document.getElementById("classSubjectQuotaStatus");
  if (!tray) return;
  tray.innerHTML = "";

  if (!classId) {
    tray.innerHTML = '<span class="text-xs text-slate-400 font-bold p-2">කරුණාකර පන්තියක් තෝරන්න.</span>';
    return;
  }

  const cleanClassId = String(classId).trim();

  const currentCls = (schoolClasses || []).find(c => 
    String(c.id).trim().toLowerCase() === cleanClassId.toLowerCase() || 
    String(c.name).trim().toLowerCase() === cleanClassId.toLowerCase()
  );
  const currentGrade = currentCls ? (typeof cleanGradeNum === "function" ? cleanGradeNum(currentCls.grade) : currentCls.grade) : 0;
  const currentClassName = currentCls ? currentCls.name : cleanClassId;

  // =========================================================================
  // 🔴 0. සතියේ මුළු කාලච්ඡේද 40 න් සම්පූර්ණ වූ ප්‍රමාණය සහ Progress Banner එක
  // =========================================================================
  const totalWeeklyPeriods = 40; // සතියේ මුළු කාලච්ඡේද ගණන
  
  // මෙම පන්තියට දැනට masterSchedule තුළ යොදා ඇති සියලුම කාලච්ඡේද ගණන
  const allocatedClassSlots = (masterSchedule || []).filter(s => {
    const cid = String(s.classId || '').trim().toLowerCase();
    const isTargetClass = (cid === cleanClassId.toLowerCase() || cid === currentClassName.toLowerCase());
    return isTargetClass && s.subject && String(s.subject).trim() !== "";
  });

  const totalAllocated = allocatedClassSlots.length;
  const isFullyCompleted = totalAllocated >= totalWeeklyPeriods;
  const remainingPeriods = Math.max(0, totalWeeklyPeriods - totalAllocated);
  const progressPercent = Math.min(100, Math.round((totalAllocated / totalWeeklyPeriods) * 100));

  // ප්‍රගති පුවරුව (Progress Banner Card)
  const progressBanner = document.createElement("div");
  progressBanner.className = `w-full p-3 mb-3 rounded-2xl border transition select-none shadow-2xs ${
    isFullyCompleted
      ? "bg-gradient-to-r from-emerald-600 to-teal-700 text-white border-emerald-500 shadow-emerald-200"
      : "bg-white border-slate-200 text-slate-800"
  }`;

  progressBanner.innerHTML = `
    <div class="flex items-center justify-between gap-3 mb-2">
      <div class="flex items-center gap-2">
        <div class="w-8 h-8 rounded-xl flex items-center justify-center font-black ${
          isFullyCompleted ? 'bg-white/20 text-white' : 'bg-indigo-100 text-indigo-700'
        }">
          <i class="fa-solid ${isFullyCompleted ? 'fa-circle-check text-base text-emerald-200' : 'fa-chart-pie text-sm'}"></i>
        </div>
        <div>
          <h4 class="font-extrabold text-xs leading-tight ${isFullyCompleted ? 'text-white' : 'text-slate-900'}">
            ${isFullyCompleted ? '🎉 දැනටමත් ඔබගේ කටයුතු අවසානයි!' : 'පන්තියේ කාලසටහන් ප්‍රගතිය'}
          </h4>
          <p class="text-[10px] font-semibold mt-0.5 ${isFullyCompleted ? 'text-emerald-100' : 'text-slate-500'}">
            ${isFullyCompleted ? 'මෙම පන්තියේ සියලුම කාලච්ඡේද සාර්ථකව සම්පූර්ණ කර ඇත.' : `තවත් කාලච්ඡේද ${remainingPeriods}ක් ඇතුළත් කිරීමට ඉතිරිව ඇත.`}
          </p>
        </div>
      </div>

      <!-- 34 / 40 හෝ 40 / 40 Badge එක -->
      <div class="flex items-center gap-1.5">
        <span class="text-xs font-black px-2.5 py-1 rounded-xl border tracking-wide ${
          isFullyCompleted
            ? 'bg-white text-emerald-800 border-white shadow-xs'
            : 'bg-indigo-50 text-indigo-700 border-indigo-200'
        }">
          ${totalAllocated} / ${totalWeeklyPeriods}
        </span>
      </div>
    </div>

    <!-- Progress Bar (ප්‍රගති තීරුව) -->
    <div class="w-full h-2 rounded-full overflow-hidden ${isFullyCompleted ? 'bg-black/20' : 'bg-slate-100'}">
      <div class="h-full rounded-full transition-all duration-500 ${
        isFullyCompleted ? 'bg-emerald-300' : 'bg-gradient-to-r from-indigo-500 to-indigo-600'
      }" style="width: ${progressPercent}%"></div>
    </div>
  `;

  tray.appendChild(progressBanner);

  // =========================================================================
  // 1. මෙම පන්තිය අයත් COMBINED SUBJECTS හඳුනාගැනීම
  // =========================================================================
  const relevantCombined = (window.combinedCurriculumSubjects || []).filter(comb => {
    if ((typeof cleanGradeNum === "function" ? cleanGradeNum(comb.grade) : comb.grade) !== currentGrade) return false;
    return (comb.targetClassIds || []).some(cid => 
      String(cid).trim().toLowerCase() === cleanClassId.toLowerCase() ||
      String(cid).trim().toLowerCase() === currentClassName.toLowerCase()
    );
  });

  const suppressedSubjects = new Set();
  relevantCombined.forEach(comb => {
    (comb.subjects || []).forEach(sub => suppressedSubjects.add(typeof cleanSubjectKey === "function" ? cleanSubjectKey(sub) : sub.trim().toLowerCase()));
  });

  // =========================================================================
  // 2. COMBINED SUBJECT CARDS (ඉහළින්ම දිස්වීම)
  // =========================================================================
  relevantCombined.forEach(comb => {
    let allocatedCount = 0;
    (masterSchedule || []).forEach(s => {
      if (String(s.classId).trim().toLowerCase() === cleanClassId.toLowerCase() && (s.subject === comb.name || s.combinedSubjectId === comb.id)) {
        allocatedCount++;
      }
    });

    const max = Number(comb.maxWeekly) || 2;
    const remaining = Math.max(0, max - allocatedCount);
    const isCompleted = allocatedCount >= max;

    const isHighlighted = window.activeHighlightedSubject && typeof isMatchingSubjectName === "function" 
      && isMatchingSubjectName(comb.name, window.activeHighlightedSubject);

    let cardStyle = "bg-gradient-to-r from-indigo-50 to-emerald-50 border-indigo-400 text-indigo-950 hover:shadow-md cursor-grab active:cursor-grabbing";
    let badgeStyle = "bg-indigo-100 text-indigo-800 border-indigo-300";

    if (isHighlighted) {
      cardStyle = "bg-sky-100 border-2 border-sky-500 text-sky-950 ring-2 ring-sky-400 shadow-md scale-102";
      badgeStyle = "bg-sky-600 text-white font-black border-sky-600";
    } else if (isCompleted) {
      cardStyle = "bg-emerald-50/90 border-2 border-emerald-400 text-emerald-950 shadow-2xs";
      badgeStyle = "bg-emerald-200 text-emerald-900 border-emerald-400 font-black";
    }

    const card = document.createElement("div");
    card.className = `p-2.5 rounded-xl border-2 shadow-sm transition flex items-center justify-between gap-3 select-none mb-1.5 ${cardStyle}`;

    card.addEventListener("click", () => {
      if (typeof toggleSubjectHighlight === "function") {
        toggleSubjectHighlight(comb.name);
      }
    });

    if (remaining > 0) {
      card.draggable = true;
      card.title = `ක්ලික් කරන්න: Highlight කිරීමට | ඇදගෙන ගොස් කාලසටහනට දමන්න (ඉතිරි: ${remaining})`;
      card.addEventListener("dragstart", (e) => {
        window.draggedSubjectData = {
          type: "COMBINED_SUBJECT",
          isCombined: true,
          combinedId: comb.id,
          subject: comb.name,
          subList: comb.subjects,
          sourceClassId: cleanClassId
        };
        e.dataTransfer.setData("text/plain", comb.name);
        e.dataTransfer.effectAllowed = "copy";
      });
    } else {
      card.title = `ක්ලික් කරන්න: කාලසටහන තුළ Highlight කිරීමට (සම්පූර්ණයි)`;
    }

    const subNames = (comb.subjects || []).join(", ");

    card.innerHTML = `
      <div>
        <div class="font-extrabold text-xs flex items-center gap-1.5 text-indigo-950">
          <i class="fa-solid fa-layer-group text-indigo-600"></i>
          <span>${comb.name}</span>
          <span class="text-[9px] bg-indigo-100 text-indigo-700 px-1.5 py-0.2 rounded font-black border border-indigo-200">${comb.groupCode || 'GRP'}</span>
          ${isCompleted ? '<i class="fa-solid fa-circle-check text-emerald-600 text-[11px] ml-0.5"></i>' : ''}
        </div>
        <div class="text-[10px] text-slate-500 font-semibold truncate max-w-[140px] mt-0.5" title="${subNames}">
          ${subNames}
        </div>
      </div>
      <div class="flex flex-col items-end gap-0.5">
        <span class="text-[10px] font-black px-2 py-0.5 rounded-md border ${badgeStyle}">
          ${allocatedCount} / ${max} ${isCompleted ? '✓' : ''}
        </span>
        <span class="text-[9px] font-bold ${remaining > 0 ? 'text-indigo-600' : 'text-emerald-700 font-black'}">
          ${remaining > 0 ? `ඉතිරි: ${remaining}` : 'සම්පූර්ණයි'}
        </span>
      </div>
    `;

    tray.appendChild(card);
  });

  // =========================================================================
  // 3. සාමාන්‍ය තනි විෂයන් (REGULAR SUBJECTS)
  // =========================================================================
  const quotas = typeof calculateClassSubjectQuotas === "function" ? calculateClassSubjectQuotas(cleanClassId) : [];

  const filteredQuotas = quotas.filter(q => {
    const sKey = typeof cleanSubjectKey === "function" ? cleanSubjectKey(q.subject) : q.subject.trim().toLowerCase();
    return !suppressedSubjects.has(sKey);
  });

  const finalTrayQuotas = filteredQuotas.filter(q => {
    const sKey = typeof cleanSubjectKey === "function" ? cleanSubjectKey(q.subject) : q.subject.trim().toLowerCase();

    if (typeof isSubjectExcludedForClass === "function" && isSubjectExcludedForClass(cleanClassId, q.subject)) {
      return false;
    }

    const assignedTid = typeof getAssignedTeacherIdForClass === "function"
      ? getAssignedTeacherIdForClass(currentCls, q.subject)
      : (currentCls && currentCls.subjectTeachers ? currentCls.subjectTeachers[sKey] : null);

    if (String(assignedTid).trim().toUpperCase() === "EXCLUDED") {
      return false;
    }

    if (currentCls && currentCls.subjectTeachers && String(currentCls.subjectTeachers[sKey]).trim().toUpperCase() === "EXCLUDED") {
      return false;
    }

    const cs = (curriculumSubjects || []).find(c => 
      (typeof cleanGradeNum === "function" ? cleanGradeNum(c.grade) : Number(c.grade)) === currentGrade &&
      (typeof cleanSubjectKey === "function" ? cleanSubjectKey(c.subject) : c.subject.trim().toLowerCase()) === sKey
    );
    if (cs && Array.isArray(cs.applicableClassIds) && cs.applicableClassIds.length > 0) {
      const isApplicable = cs.applicableClassIds.some(cid => 
        String(cid).trim().toLowerCase() === cleanClassId.toLowerCase() ||
        String(cid).trim().toLowerCase() === currentClassName.toLowerCase()
      );
      if (!isApplicable) return false;
    }

    return true;
  });

  finalTrayQuotas.forEach(q => {
    const isCompleted = q.allocated >= q.maxWeekly;

    const isHighlighted = window.activeHighlightedSubject && typeof isMatchingSubjectName === "function" 
      && isMatchingSubjectName(q.subject, window.activeHighlightedSubject);

    let cardStyle = "bg-white border-slate-200 text-slate-800 hover:border-indigo-400";
    let badgeStyle = "bg-indigo-50 text-indigo-700 border-indigo-200";

    if (isHighlighted) {
      cardStyle = "bg-sky-100 border-2 border-sky-500 text-sky-950 ring-2 ring-sky-400 shadow-md scale-102";
      badgeStyle = "bg-sky-600 text-white font-black border-sky-600";
    } else if (isCompleted) {
      cardStyle = "bg-emerald-50/90 border-2 border-emerald-400 text-emerald-950 shadow-2xs";
      badgeStyle = "bg-emerald-200 text-emerald-900 border-emerald-400 font-black";
    }

    let teacherDisplayHtml = "";
    if (q.assignedTeacher && q.assignedTeacher.name) {
      const no = q.assignedTeacher.schoolNo ? `[${q.assignedTeacher.schoolNo}]` : "";
      teacherDisplayHtml = `
        <div class="text-[10px] text-indigo-900 font-bold truncate max-w-[130px]" title="${q.assignedTeacher.name}">
          <i class="fa-solid fa-user-tie text-[9px] mr-1 text-indigo-600"></i>${q.assignedTeacher.name} ${no}
        </div>
      `;
    } else {
      teacherDisplayHtml = `
        <div class="text-[10px] text-rose-600 font-bold truncate max-w-[130px]">
          <i class="fa-solid fa-circle-exclamation text-[9px] mr-1 text-rose-500"></i>ගුරුවරයෙකු නැත
        </div>
      `;
    }

    const card = document.createElement("div");
    card.className = `p-2.5 rounded-xl border shadow-sm transition flex items-center justify-between gap-3 select-none mb-1.5 ${cardStyle} ${
      q.remaining > 0 ? "cursor-grab active:cursor-grabbing hover:shadow-md" : "cursor-pointer"
    }`;

    card.addEventListener("click", () => {
      if (typeof toggleSubjectHighlight === "function") {
        toggleSubjectHighlight(q.subject);
      }
    });

    if (q.remaining > 0) {
      card.draggable = true;
      card.title = `ක්ලික් කරන්න: Highlight කිරීමට | ඇදගෙන ගොස් කාලසටහනට දමන්න (ඉතිරි: ${q.remaining})`;
      card.addEventListener("dragstart", (e) => {
        window.draggedSubjectData = {
          type: "NEW_SUBJECT",
          subject: q.subject,
          sourceClassId: cleanClassId
        };
        e.dataTransfer.setData("text/plain", q.subject);
        e.dataTransfer.effectAllowed = "copy";
      });
    } else {
      card.title = `ක්ලික් කරන්න: කාලසටහන තුළ Highlight කිරීමට (සම්පූර්ණයි)`;
    }

    card.innerHTML = `
      <div>
        <div class="font-bold text-xs flex items-center gap-1.5">
          <span>${q.subject}</span>
          ${isCompleted ? '<i class="fa-solid fa-circle-check text-emerald-600 text-[11px]"></i>' : ''}
        </div>
        <div class="mt-0.5">
          ${teacherDisplayHtml}
        </div>
      </div>
      <div class="flex flex-col items-end gap-0.5">
        <span class="text-[10px] font-black px-2 py-0.5 rounded-md border ${badgeStyle}">
          ${q.allocated} / ${q.maxWeekly} ${isCompleted ? '✓' : ''}
        </span>
        <span class="text-[9px] font-bold ${q.remaining > 0 ? 'text-indigo-600' : 'text-emerald-700 font-black'}">
          ${q.remaining > 0 ? `ඉතිරි: ${q.remaining}` : 'සම්පූර්ණයි'}
        </span>
      </div>
    `;

    tray.appendChild(card);
  });
}

window.renderSubjectQuotaTray = renderSubjectQuotaTray;

// =========================================================================
// INTELLIGENT AUTO-FILL ENGINE WITH PRIORITY & CONSTRAINTS
// =========================================================================

window.autoFillMode = "ALL_SCHOOL"; // ALL_SCHOOL or CURRENT_CLASS

function openAutoFillModal(mode) {
  window.autoFillMode = mode;
  const label = document.getElementById("autoFillTargetLabel");
  const selClassId = document.getElementById("activeClassSelect")?.value;

  if (mode === "CURRENT_CLASS") {
    const cls = (schoolClasses || []).find(c => String(c.id) === String(selClassId));
    if (label) label.innerText = `ඉලක්කය: ${cls ? cls.name : selClassId} පන්තිය පමණි`;
  } else {
    if (label) label.innerText = `ඉලක්කය: පාසලේ සියලුම පන්ති`;
  }

  // Populate Priority Lists
  populatePriorityTrays();

  const modal = document.getElementById("legacyAutoFillConfigModal");
  if (modal) modal.classList.remove("hidden");
}

function closeAutoFillModal() {
  const modal = document.getElementById("legacyAutoFillConfigModal");
  if (modal) modal.classList.add("hidden");
}

function togglePrioritySection() {
  const chk = document.getElementById("chkEnablePriority");
  const box = document.getElementById("priorityOptionsContainer");
  if (box) {
    box.style.display = chk.checked ? "block" : "none";
    if (chk.checked && typeof populatePriorityTrays === "function") {
      populatePriorityTrays();
    }
  }
}
    
    function populatePriorityTrays() {
  // 1. Teachers (පාසල් අංකය අනුපිළිවෙළට සකසා [අංකය] නම ලෙස පෙන්වීම)
  const tTray = document.getElementById("priorityTeachersTray");
  if (tTray) {
    const teacherList = (window.teachers && window.teachers.length > 0 ? window.teachers : (teachers || [])).slice();
    teacherList.sort((a, b) => {
      const numA = typeof getTeacherDisplayNumber === "function" ? parseInt(getTeacherDisplayNumber(a), 10) : NaN;
      const numB = typeof getTeacherDisplayNumber === "function" ? parseInt(getTeacherDisplayNumber(b), 10) : NaN;
      if (!isNaN(numA) && !isNaN(numB)) return numA - numB;
      return String(a.name || "").localeCompare(String(b.name || ""));
    });

    tTray.innerHTML = teacherList.map(t => {
      const label = typeof formatTeacherLabel === "function" ? formatTeacherLabel(t) : t.name;
      return `
        <label class="inline-flex items-center gap-1 text-[11px] bg-slate-100 hover:bg-slate-200 px-2 py-1 rounded cursor-pointer">
          <input type="checkbox" value="${t.id}" class="pri-teacher-chk accent-indigo-600"> ${label}
        </label>
      `;
    }).join("");
  }

  // 2. Subjects
  const sTray = document.getElementById("prioritySubjectsTray");
  if (sTray) {
    const uniqueSubs = [...new Set((typeof curriculumSubjects !== "undefined" ? curriculumSubjects : []).map(cs => cs.subject))].filter(Boolean);
    sTray.innerHTML = uniqueSubs.map(sub => `
      <label class="inline-flex items-center gap-1 text-[11px] bg-slate-100 hover:bg-slate-200 px-2 py-1 rounded cursor-pointer">
        <input type="checkbox" value="${sub}" class="pri-subject-chk accent-indigo-600"> ${sub}
      </label>
    `).join("");
  }

  // 3. Classes
  const cTray = document.getElementById("priorityClassesTray");
  if (cTray) {
    cTray.innerHTML = (typeof schoolClasses !== "undefined" ? schoolClasses : []).map(c => `
      <label class="inline-flex items-center gap-1 text-[11px] bg-slate-100 hover:bg-slate-200 px-2 py-1 rounded cursor-pointer">
        <input type="checkbox" value="${c.id}" class="pri-class-chk accent-indigo-600"> ${c.name}
      </label>
    `).join("");
  }
}
 /* 
function populatePriorityTrays() {
  // 1. Teachers
  const tTray = document.getElementById("priorityTeachersTray");
  if (tTray) {
    tTray.innerHTML = (teachers || []).map(t => `
      <label class="inline-flex items-center gap-1 text-[11px] bg-slate-100 hover:bg-slate-200 px-2 py-1 rounded cursor-pointer">
        <input type="checkbox" value="${t.id}" class="pri-teacher-chk accent-indigo-600"> ${t.name}
      </label>
    `).join("");
  }

  // 2. Subjects
  const sTray = document.getElementById("prioritySubjectsTray");
  if (sTray) {
    const uniqueSubs = [...new Set((curriculumSubjects || []).map(cs => cs.subject))];
    sTray.innerHTML = uniqueSubs.map(sub => `
      <label class="inline-flex items-center gap-1 text-[11px] bg-slate-100 hover:bg-slate-200 px-2 py-1 rounded cursor-pointer">
        <input type="checkbox" value="${sub}" class="pri-subject-chk accent-indigo-600"> ${sub}
      </label>
    `).join("");
  }

  // 3. Classes
  const cTray = document.getElementById("priorityClassesTray");
  if (cTray) {
    cTray.innerHTML = (schoolClasses || []).map(c => `
      <label class="inline-flex items-center gap-1 text-[11px] bg-slate-100 hover:bg-slate-200 px-2 py-1 rounded cursor-pointer">
        <input type="checkbox" value="${c.id}" class="pri-class-chk accent-indigo-600"> ${c.name}
      </label>
    `).join("");
  }
}
*/
/**
 * ප්‍රධාන Auto-Fill ක්‍රියාවලිය ක්‍රියාත්මක කිරීම
 */
 /**
 * INTELLIGENT AUTO-FILL ENGINE (TRAY-AWARE & COMBINED-FIRST)
 * පන්තියේ Tray එකේ පවතින විෂයන් පමණක් යොදාගනිමින් කාලසටහන සම්පූර්ණ කරයි.
 */
function executeAutoFillProcess() {
  if (advAnyRule()) {alert("Advanced rules සඳහා Main Auto Generator භාවිත කරන්න.");return;}
  closeAutoFillModal();

  const isPriorityEnabled = document.getElementById("chkEnablePriority")?.checked ?? true;
  const isClassTeacherMorning = document.getElementById("chkClassTeacherMorning")?.checked ?? true;
  const isPreserveExisting = document.getElementById("chkPreserveExisting")?.checked ?? true;

  const priTeacherIds = isPriorityEnabled ? Array.from(document.querySelectorAll(".pri-teacher-chk:checked")).map(c => c.value) : [];
  const priSubjects = isPriorityEnabled ? Array.from(document.querySelectorAll(".pri-subject-chk:checked")).map(c => c.value) : [];
  const priClassIds = isPriorityEnabled ? Array.from(document.querySelectorAll(".pri-class-chk:checked")).map(c => c.value) : [];

  let targetClasses = [];
  if (window.autoFillMode === "CURRENT_CLASS") {
    const selClassId = document.getElementById("activeClassSelect")?.value;
    targetClasses = (schoolClasses || []).filter(c => String(c.id) === String(selClassId));
  } else {
    targetClasses = [...(schoolClasses || [])];
  }

  // ප්‍රමුඛතා පන්ති පළමුව තැබීම
  targetClasses.sort((a, b) => {
    const aPri = priClassIds.includes(String(a.id));
    const bPri = priClassIds.includes(String(b.id));
    return (bPri ? 1 : 0) - (aPri ? 1 : 0);
  });

  let schedule = isPreserveExisting ? [...(window.masterSchedule || masterSchedule || [])] : [];
  const clashList = [];

  function isTeacherFree(teacherId, day, period) {
    if (!teacherId) return true;
    return !schedule.some(s => {
      if (Number(s.day) !== day || Number(s.period) !== period) return false;
      if (s.teacherId && String(s.teacherId).trim() === String(teacherId).trim()) return true;
      if (s.basketItems && Array.isArray(s.basketItems)) {
        return s.basketItems.some(bi => bi.teacherId && String(bi.teacherId).trim() === String(teacherId).trim());
      }
      return false;
    });
  }

  function isClassSlotFree(classId, day, period) {
    const cleanCid = String(classId).trim().toLowerCase();
    return !schedule.some(s => 
      String(s.classId).trim().toLowerCase() === cleanCid && 
      Number(s.day) === day && 
      Number(s.period) === period
    );
  }

  // -------------------------------------------------------------------------
  // STEP 1: පන්තිභාර ගුරුතුමා Period 1 වෙත යෙදීම
  // -------------------------------------------------------------------------
  if (isClassTeacherMorning) {
    targetClasses.forEach(cls => {
      if (!cls.classTeacherId) return;

      const subEntries = Object.entries(cls.subjectTeachers || {});
      const ctEntry = subEntries.find(([subKey, tId]) => String(tId) === String(cls.classTeacherId));

      if (ctEntry) {
        const subName = ctEntry[0];
        for (let d = 0; d < 5; d++) {
          if (isClassSlotFree(cls.id, d, 1) && isTeacherFree(cls.classTeacherId, d, 1)) {
            schedule.push({
              classId: cls.id,
              day: d,
              period: 1,
              subject: subName,
              teacherId: cls.classTeacherId,
              isCombined: false
            });
            break;
          }
        }
      }
    });
  }

  // -------------------------------------------------------------------------
  // STEP 2: COMBINED SUBJECTS පළමුව පිරවීම (6A, 6B, 6C සමගාමීව Sync කිරීම)
  // -------------------------------------------------------------------------
  const allCombinedDefs = window.combinedCurriculumSubjects || [];
  const appliedCombinedIds = new Set();

  targetClasses.forEach(cls => {
    const gradeNum = typeof cleanGradeNum === "function" ? cleanGradeNum(cls.grade) : cls.grade;
    const cleanCid = String(cls.id || cls.name).trim().toLowerCase();

    const classCombList = allCombinedDefs.filter(c => {
      if ((typeof cleanGradeNum === "function" ? cleanGradeNum(c.grade) : c.grade) !== gradeNum) return false;
      return (c.targetClassIds || []).some(id => String(id).trim().toLowerCase() === cleanCid);
    });

    classCombList.forEach(comb => {
      if (appliedCombinedIds.has(comb.id)) return;
      appliedCombinedIds.add(comb.id);

      const targetPeerClasses = (comb.targetClassIds || []).map(id => String(id).trim());
      const maxWeekly = Number(comb.maxWeekly) || 2;

      const currentAllocated = schedule.filter(s => 
        String(s.classId).trim().toLowerCase() === targetPeerClasses[0]?.toLowerCase() && 
        (s.combinedSubjectId === comb.id || s.subject === comb.name)
      ).length;

      let needed = maxWeekly - currentAllocated;
      if (needed <= 0) return;

      for (let p = 1; p <= 8; p++) {
        for (let d = 0; d < 5; d++) {
          if (needed <= 0) break;

          const allClassesFree = targetPeerClasses.every(cId => isClassSlotFree(cId, d, p));
          if (!allClassesFree) continue;

          let allTeachersFree = true;
          const classBasketMap = {};

          for (const cId of targetPeerClasses) {
            const classObj = (schoolClasses || []).find(sc => 
              String(sc.id).trim().toLowerCase() === cId.toLowerCase() || 
              String(sc.name).trim().toLowerCase() === cId.toLowerCase()
            );

            const basketItems = (comb.subjects || []).map(subName => {
              const subKey = typeof cleanSubjectKey === "function" ? cleanSubjectKey(subName) : subName.trim().toLowerCase();
              try { const item=v12BasketItem(classObj,subName,d); if(advSlotIds(item).some(id=>!isTeacherFree(id,d,p)))allTeachersFree=false; return item; } catch(e){allTeachersFree=false;return {subject:subName,teacherId:null};}
            });

            classBasketMap[cId] = basketItems;
          }

          if (allTeachersFree) {
            targetPeerClasses.forEach(cId => {
              schedule.push({
                classId: cId,
                day: d,
                period: p,
                subject: comb.name,
                combinedSubjectId: comb.id,
                groupCode: comb.groupCode,
                isCombined: true,
                basketItems: classBasketMap[cId]
              });
            });
            needed--;
          }
        }
      }

      if (needed > 0) {
        clashList.push({
          className: targetPeerClasses.join(", "),
          classId: targetPeerClasses[0],
          subject: comb.name + ` (${comb.groupCode || 'COMBINED'})`,
          teacherName: "බහු ගුරුවරුන් (Parallel Group)",
          unassigned: needed
        });
      }
    });
  });

  // -------------------------------------------------------------------------
  // STEP 3: සාමාන්‍ය තනි විෂයන් පිරවීම (TRAY QUOTAS ONLY - SUPPRESSED EXCLUDED)
  // -------------------------------------------------------------------------
  targetClasses.forEach(cls => {
    const cleanCid = String(cls.id || cls.name).trim().toLowerCase();
    const gradeNum = typeof cleanGradeNum === "function" ? cleanGradeNum(cls.grade) : cls.grade;

    // මෙම පන්තියට අදාළ Combined Subject වලට අයත් විෂයන් ඉවත් කිරීම (Suppression Rule)
    const classCombines = allCombinedDefs.filter(c => 
      (typeof cleanGradeNum === "function" ? cleanGradeNum(c.grade) : c.grade) === gradeNum &&
      (c.targetClassIds || []).some(id => String(id).trim().toLowerCase() === cleanCid)
    );

    const suppressedSubjectKeys = new Set();
    classCombines.forEach(c => {
      (c.subjects || []).forEach(s => {
        suppressedSubjectKeys.add(typeof cleanSubjectKey === "function" ? cleanSubjectKey(s) : s.trim().toLowerCase());
      });
    });

    let activeTraySubjects = (curriculumSubjects || []).filter(cs => {
      if ((typeof cleanGradeNum === "function" ? cleanGradeNum(cs.grade) : cs.grade) !== gradeNum) return false;
      const sKey = typeof cleanSubjectKey === "function" ? cleanSubjectKey(cs.subject) : cs.subject.trim().toLowerCase();
      return !suppressedSubjectKeys.has(sKey);
    });

    activeTraySubjects.sort((a, b) => {
      const aPri = priSubjects.includes(a.subject);
      const bPri = priSubjects.includes(b.subject);
      return (bPri ? 1 : 0) - (aPri ? 1 : 0);
    });

    
    activeTraySubjects.forEach(cs => {
      const subKey = typeof cleanSubjectKey === "function" ? cleanSubjectKey(cs.subject) : cs.subject.trim().toLowerCase();

      const teacherId = cls.subjectTeachers ? cls.subjectTeachers[subKey] : null;
if (teacherId === "EXCLUDED") return; // 🔴 මෙම පන්තියට අදාළ නැතිනම් Auto-fill නොකර මඟහරින්න
      
     // const teacherId = cls.subjectTeachers ? cls.subjectTeachers[subKey] : null;

      const currentAllocated = schedule.filter(s => 
        String(s.classId).trim().toLowerCase() === cleanCid && 
        s.subject === cs.subject && 
        !s.isCombined
      ).length;

      let needed = (Number(cs.maxWeekly) || 0) - currentAllocated;
      if (needed <= 0) return;

      for (let p = 1; p <= 8; p++) {
        for (let d = 0; d < 5; d++) {
          if (needed <= 0) break;

          if (isClassSlotFree(cls.id, d, p) && isTeacherFree(teacherId, d, p)) {
            schedule.push({
              classId: cls.id,
              day: d,
              period: p,
              subject: cs.subject,
              teacherId: teacherId,
              isCombined: false
            });
            needed--;
          }
        }
      }

      if (needed > 0) {
        const tObj = (teachers || []).find(t => String(t.id).trim() === String(teacherId).trim());
        clashList.push({
          className: cls.name || cls.id,
          classId: cls.id,
          subject: cs.subject,
          teacherName: tObj ? tObj.name : "ගුරුවරයෙකු නැත",
          unassigned: needed
        });
      }
    });
  });

  // -------------------------------------------------------------------------
  // STEP 4: දත්ත සුරැකීම සහ අතුරුමුහුණත යාවත්කාලීන කිරීම
  // -------------------------------------------------------------------------
  if (typeof masterSchedule !== "undefined") masterSchedule = schedule;
  window.masterSchedule = schedule;

  if (typeof saveAllToStorage === "function") saveAllToStorage();
  if (typeof renderClassTimetableGrid === "function") renderClassTimetableGrid();
  
  const activeClassId = document.getElementById("activeClassSelect")?.value || (schoolClasses && schoolClasses[0] ? schoolClasses[0].id : null);
  if (activeClassId && typeof renderSubjectQuotaTray === "function") {
    renderSubjectQuotaTray(activeClassId);
  }
  if (typeof renderIndividualTeacherSchedule === "function") {
    renderIndividualTeacherSchedule();
  }

  if (clashList.length > 0) {
    if (typeof showClashReportModal === "function") {
      showClashReportModal(clashList);
    } else {
      alert(`Auto-Fill අවසන් විය. නමුත් ගැටුම් ${clashList.length} ක් හඳුනාගන්නා ලදි.`);
    }
  } else {
    alert("සාර්ථකයි! Tray එකේ ඇති සියලුම විෂයන් (Combined විෂයන් ඇතුළුව) නිවැරදිව Auto-Fill කරන ලදි.");
  }
}

window.executeAutoFillProcess = executeAutoFillProcess;
    
/**
 * Crash Report පෙන්වීම
 */
function showClashReportModal(clashList) {
  const tbody = document.getElementById("clashReportTableBody");
  if (tbody) {
    tbody.innerHTML = clashList.map(c => `
      <tr class="border-b border-slate-100 hover:bg-rose-50/50">
        <td class="p-2 font-bold text-slate-800">${c.className}</td>
        <td class="p-2 font-bold text-indigo-700">${c.subject}</td>
        <td class="p-2 text-slate-600">${c.teacherName}</td>
        <td class="p-2 font-bold text-rose-600 text-center">${c.unassigned}</td>
        <td class="p-2 text-center">
          <button type="button" onclick="goToManualClassEdit('${c.classId}')" class="px-2 py-1 bg-indigo-600 hover:bg-indigo-700 text-white rounded text-[10px] font-bold">
            Manual Edit
          </button>
        </td>
      </tr>
    `).join("");
  }

  const modal = document.getElementById("clashReportModal");
  if (modal) modal.classList.remove("hidden");
}

function closeClashReportModal() {
  const modal = document.getElementById("clashReportModal");
  if (modal) modal.classList.add("hidden");
}

function goToManualClassEdit(classId) {
  closeClashReportModal();
  const select = document.getElementById("activeClassSelect") || document.getElementById("classTimetableSelectClass");
  if (select) {
    select.value = classId;
    if (typeof renderClassTimetableGrid === "function") renderClassTimetableGrid();
  }
}

// Global Bindings
window.openAutoFillModal = openAutoFillModal;
window.closeAutoFillModal = closeAutoFillModal;
window.togglePrioritySection = togglePrioritySection;
window.executeAutoFillProcess = executeAutoFillProcess;
window.closeClashReportModal = closeClashReportModal;
window.goToManualClassEdit = goToManualClassEdit;


    

    
// කාලසටහන් කොටුවෙන් විෂය ඉවත් කිරීමේ ශ්‍රිතය
function removeTimetableSlot(classId, day, period) {
  const cleanClassId = String(classId).trim();
  const numDay = Number(day);
  const numPeriod = Number(period);

  // masterSchedule අරාවෙන් අදාළ කොටුව ඉවත් කිරීම
  masterSchedule = (masterSchedule || []).filter(s => {
    const isMatch = (String(s.classId).trim() === cleanClassId) && 
                    (typeof isSlotMatchingDay === "function" ? isSlotMatchingDay(s.day, numDay) : Number(s.day) === numDay) && 
                    (Number(s.period) === numPeriod);
    return !isMatch;
  });

  // Storage එකට Save කිරීම
  if (typeof saveAllToStorage === "function") {
    saveAllToStorage();
  }

  // කාලසටහන සහ විෂය සංචිතය (Tray) Re-render කිරීම
  if (typeof renderClassTimetableGrid === "function") {
    renderClassTimetableGrid();
  }
  if (typeof renderSubjectQuotaTray === "function") {
    renderSubjectQuotaTray(cleanClassId);
  } else if (typeof renderClassSubjectQuota === "function") {
    renderClassSubjectQuota(cleanClassId);
  }
  if (typeof renderIndividualTeacherSchedule === "function") {
    renderIndividualTeacherSchedule();
  }
}

window.removeTimetableSlot = removeTimetableSlot;
    
    
  

    

    // 5. කාලච්ඡේදයක් එක ක්ලික් එකකින් ඉවත් කිරීම (Quick Remove)
    function quickRemoveSlot(classId, day, period) {
      masterSchedule = (masterSchedule || []).filter(s => 
        !(String(s.classId) === String(classId) && isSlotMatchingDay(s.day, day) && Number(s.period) === Number(period))
      );

      saveAllToStorage();
      renderClassTimetableGrid();
      if (typeof renderIndividualTeacherSchedule === "function") renderIndividualTeacherSchedule();
    }

    window.calculateClassSubjectQuotas = calculateClassSubjectQuotas;
    window.renderSubjectQuotaTray = renderSubjectQuotaTray;
    window.renderClassTimetableGrid = renderClassTimetableGrid;
    window.handleSlotDragOver = handleSlotDragOver;
    window.handleSlotDragLeave = handleSlotDragLeave;
    window.handleSlotDrop = handleSlotDrop;
    window.quickRemoveSlot = quickRemoveSlot;
    




    

    

    // පන්ති Dropdown එක පිරවීම
    function populateClassTimetableDropdown() {
      const select = document.getElementById("classTimetableSelectClass");
      if (!select) return;

      const currentVal = select.value;
      select.innerHTML = "";

      if (!schoolClasses || schoolClasses.length === 0) {
        select.innerHTML = '<option value="">පන්ති හමු නොවීය</option>';
        return;
      }

      // ශ්‍රේණිය සහ නම අනුව පිළිවෙළට සකස් කිරීම
      const sortedClasses = schoolClasses.filter(c => gradeSettings.some(g => g.enabled && Number(g.grade) === Number(c.grade))).sort((a, b) => Number(a.grade) - Number(b.grade) || a.name.localeCompare(b.name));

      sortedClasses.forEach(c => {
        const opt = document.createElement("option");
        opt.value = c.id;
        opt.textContent = `${c.name} (Grade ${c.grade})`;
        if (c.id === currentVal) opt.selected = true;
        select.appendChild(opt);
      });
    }

// =========================================================================
    // 5-DAY UNIFIED CLASS TIMETABLE GRID CONTROLLER (FIXED ID & DUAL DAY MATCH)
    // =========================================================================

    // දිනය අංකයක් (0-4) හෝ වචනයක් ("Monday") වුවද නිවැරදිව ගළපන Helper ශ්‍රිතය
    function isSlotMatchingDay(slotDay, targetDayIndex) {
      if (slotDay === undefined || slotDay === null) return false;
      const s = String(slotDay).trim().toLowerCase();
      
      const dayAliases = {
        0: ["0", 0, "monday", "mon", "සඳුදා"],
        1: ["1", 1, "tuesday", "tue", "අඟහරුවාදා"],
        2: ["2", 2, "wednesday", "wed", "බදාදා"],
        3: ["3", 3, "thursday", "thu", "බ්‍රහස්පතින්දා"],
        4: ["4", 4, "friday", "fri", "සිකුරාදා"]
      };

      const validList = dayAliases[targetDayIndex] || [];
      return validList.some(v => String(v).toLowerCase() === s);
    }

    // පන්ති Dropdown එක පිරවීම (activeClassSelect භාවිතයෙන්)
    function populateClassTimetableDropdown() {
      // HTML හි ඇති නිවැරදි ID එක: activeClassSelect
      const select = document.getElementById("activeClassSelect") || document.getElementById("classTimetableSelectClass");
      if (!select) return;

      const currentVal = select.value;
      
      // Dropdown එක දැනටමත් පිරී ඇත්නම් නැවත නැවත Options හැදීම වැළැක්වීම
      if (select.options.length > 0 && currentVal) {
        return;
      }

      select.innerHTML = "";

      if (!schoolClasses || schoolClasses.length === 0) {
        select.innerHTML = '<option value="">පන්ති හමු නොවීය</option>';
        return;
      }

      const sortedClasses = [...schoolClasses].sort((a, b) => Number(a.grade) - Number(b.grade) || a.name.localeCompare(b.name));

      sortedClasses.forEach((c, idx) => {
        const opt = document.createElement("option");
        opt.value = c.id;
        opt.textContent = `${c.name} (Grade ${c.grade})`;
        if (c.id === currentVal || (!currentVal && idx === 0)) {
          opt.selected = true;
        }
        select.appendChild(opt);
      });
    }



    
    function renderClassSubjectQuota(clsId, grade) {
      const container = document.getElementById("classSubjectQuotaStatus");
      if (!container) return;
      container.innerHTML = `<span class="font-bold text-slate-700">සතිපතා විෂය කාලච්ඡේද සීමා:</span>`;
      const list = curriculumSubjects.filter(c => c.grade === grade);
      if (list.length === 0) { container.innerHTML += `<span class="text-slate-400 italic">විෂයන් නැත.</span>`; return; }
      list.forEach(cur => {
        const used = getClassScheduledSubjectCount(clsId, cur.subject);
        const badgeStyle = used === cur.maxWeekly ? "bg-emerald-100 text-emerald-800 font-bold" : (used > cur.maxWeekly ? "bg-red-100 text-red-800 font-bold" : "bg-white text-indigo-800");
        container.innerHTML += `<span class="px-2 py-0.5 rounded-md text-[11px] border ${badgeStyle}">${cur.subject}: <b>${used}/${cur.maxWeekly}</b></span>`;
      });
    }

    function openGradeSlotModal(grade, day, period) {
      currentGradeModalSlot = { grade, day, period };
      document.getElementById("modalGradeSlotTitle").innerText = `Grade ${grade} | ${DAY_LABELS[day]} - Period ${period}`;

      const gradeCurriculum = curriculumSubjects.filter(c => c.grade === grade);
      const existing = gradeMasterSchedule.find(s => s.grade === grade && s.day === day && s.period === period);

      const singleSel = document.getElementById("modalGradeSingleSubject");
      singleSel.innerHTML = '<option value="">-- විෂයක් තෝරන්න --</option>';
      gradeCurriculum.forEach(cs => {
        const isSelected = existing && !existing.isBasket && existing.subject === cs.subject;
        singleSel.innerHTML += `<option value="${cs.subject}" ${isSelected ? 'selected' : ''}>${cs.subject} (Max: ${cs.maxWeekly})</option>`;
      });

      const chkContainer = document.getElementById("gradeBasketCheckboxesContainer");
      chkContainer.innerHTML = "";
      gradeCurriculum.forEach(cs => {
        const isChecked = existing && existing.isBasket && existing.basketSubjects && existing.basketSubjects.includes(cs.subject);
        chkContainer.innerHTML += `<label class="flex items-center gap-1.5 p-1.5 bg-slate-50 border rounded text-xs font-semibold cursor-pointer hover:bg-purple-50"><input type="checkbox" value="${cs.subject}" ${isChecked ? 'checked' : ''} class="grade-basket-sub-chk w-4 h-4 text-purple-600 rounded"><span>${cs.subject}</span></label>`;
      });

      if (existing && existing.isBasket) setGradeSlotModalMode('basket');
      else setGradeSlotModalMode('single');
      document.getElementById("gradeSlotModal").classList.remove("hidden");
    }

    function closeGradeSlotModal() { document.getElementById("gradeSlotModal").classList.add("hidden"); currentGradeModalSlot = null; }

    function setGradeSlotModalMode(mode) {
      gradeModalMode = mode;
      const isBasket = mode === 'basket';
      document.getElementById("gradeModalSingleSection").classList.toggle("hidden", isBasket);
      document.getElementById("gradeModalBasketSection").classList.toggle("hidden", !isBasket);
      document.getElementById("btnGradeModalSingle").className = !isBasket ? "flex-1 py-1.5 text-xs font-bold border-b-2 border-indigo-600 text-indigo-600" : "flex-1 py-1.5 text-xs font-bold text-slate-500 hover:text-indigo-600";
      document.getElementById("btnGradeModalBasket").className = isBasket ? "flex-1 py-1.5 text-xs font-bold border-b-2 border-indigo-600 text-indigo-600" : "flex-1 py-1.5 text-xs font-bold text-slate-500 hover:text-indigo-600";
    }

    function saveGradeSlotModalData() {
      if (!currentGradeModalSlot) return;
      const { grade, day, period } = currentGradeModalSlot;
      gradeMasterSchedule = gradeMasterSchedule.filter(s => !(s.grade === grade && s.day === day && s.period === period));

      if (gradeModalMode === 'single') {
        const subject = document.getElementById("modalGradeSingleSubject").value;
        if (subject) {
          const curObj = curriculumSubjects.find(cs => cs.grade === grade && cs.subject.toLowerCase() === subject.toLowerCase());
          if (curObj && getGradeScheduledSubjectCount(grade, subject) >= curObj.maxWeekly) {
            alert(`සීමාව ඉක්මවා ඇත!`);
            return;
          }
          gradeMasterSchedule.push({ grade, day, period, isBasket: false, subject });
        }
      } else {
        const checkedSubs = [];
        document.querySelectorAll(".grade-basket-sub-chk:checked").forEach(chk => checkedSubs.push(chk.value));
        if (checkedSubs.length === 0) { alert("අවම වශයෙන් එක් කාණ්ඩ විෂයක් තෝරන්න."); return; }
        gradeMasterSchedule.push({ grade, day, period, isBasket: true, basketSubjects: checkedSubs });
      }

      saveAllToStorage();
      closeGradeSlotModal();
      renderGradeMasterGrid();
    }

    function clearGradeSlotModalData() { if (!currentGradeModalSlot) return; clearGradeMasterPeriod(currentGradeModalSlot.grade, currentGradeModalSlot.day, currentGradeModalSlot.period); closeGradeSlotModal(); }
    function clearGradeMasterPeriod(grade, day, period) { gradeMasterSchedule = gradeMasterSchedule.filter(s => !(s.grade === grade && s.day === day && s.period === period)); saveAllToStorage(); renderGradeMasterGrid(); }

    function applyGradeMasterToAllClasses() {
      const select = document.getElementById("gradeMasterSelect");
      if (!select) return;
      const grade = parseInt(select.value);
      const day = document.getElementById("gradeMasterDaySelect").value;
      const classesOfGrade = schoolClasses.filter(c => c.grade === grade);

      if (classesOfGrade.length === 0) { alert("මෙම ශ්‍රේණිය සඳහා පන්ති නොමැත."); return; }
      if (!confirm(`Grade ${grade} පන්ති සඳහා කාලසටහන සමමුහුර්ත කිරීමට අවශ්‍යද?`)) return;

      for (let p = 1; p <= 8; p++) {
        const gradeSlot = gradeMasterSchedule.find(s => s.grade === grade && s.day === day && s.period === p);
        classesOfGrade.forEach(cls => {
          let existingSlot = masterSchedule.find(s => s.classId === cls.id && s.day === day && s.period === p);
          if (gradeSlot) {
            if (gradeSlot.isBasket) {
              const basketItems = (gradeSlot.basketSubjects || []).map(sub => v12BasketItem(cls,sub,day));
              if (existingSlot) { existingSlot.isBasket = true; existingSlot.basketItems = basketItems; }
              else { masterSchedule.push({ classId: cls.id, day, period: p, isBasket: true, basketItems, isCombined: false, combinedWithClasses: [] }); }
            } else if (gradeSlot.subject) {
              if (existingSlot) { existingSlot.isBasket = false; existingSlot.subject = gradeSlot.subject; }
              else { masterSchedule.push({ classId: cls.id, day, period: p, isBasket: false, subject: gradeSlot.subject, teacherId: null, isCombined: false, combinedWithClasses: [] }); }
            }
          }
        });
      }
      saveAllToStorage();
      alert("සාර්ථකව සමමුහුර්ත කරන ලදි!");
      renderClassTimetableGrid();
    }

    function setSlotModalMode(mode) {
      modalMode = mode;
      const isBasket = mode === 'basket';
      document.getElementById("singleSubjectSection").classList.toggle("hidden", isBasket);
      document.getElementById("basketSubjectSection").classList.toggle("hidden", !isBasket);
      document.getElementById("btnModalSingle").className = !isBasket ? "flex-1 py-2 text-xs font-bold border-b-2 border-indigo-600 text-indigo-600" : "flex-1 py-2 text-xs font-bold text-slate-500 hover:text-indigo-600";
      document.getElementById("btnModalBasket").className = isBasket ? "flex-1 py-2 text-xs font-bold border-b-2 border-indigo-600 text-indigo-600" : "flex-1 py-2 text-xs font-bold text-slate-500 hover:text-indigo-600";
    }

    function openClassSlotModal(classId, day, period) {
      currentModalEditingSlot = { classId, day, period };
      document.getElementById("modalSlotDayPeriod").innerText = `${DAY_LABELS[day]} - Period ${period} (${classId})`;
      const currentClassObj = schoolClasses.find(c => c.id === classId);
      const grade = currentClassObj ? currentClassObj.grade : 10;
      const section = getSectionOfGrade(grade);
      const existing = masterSchedule.find(s => s.classId === classId && s.day === day && s.period === period);

      const singleSub = document.getElementById("modalSingleSubject");
      singleSub.innerHTML = '<option value="">-- විෂය තෝරන්න --</option>';
      curriculumSubjects.filter(c => c.grade === grade).forEach(cs => {
        const isSelected = existing && !existing.isBasket && existing.subject && existing.subject.toLowerCase() === cs.subject.toLowerCase();
        singleSub.innerHTML += `<option value="${cs.subject}" ${isSelected ? 'selected' : ''}>${cs.subject} (Max: ${cs.maxWeekly})</option>`;
      });

      const chkContainer = document.getElementById("combinedClassesCheckboxes");
      chkContainer.innerHTML = "";
      schoolClasses.filter(c => c.grade === grade && c.id !== classId).forEach(c => {
        chkContainer.innerHTML += `<label class="flex items-center gap-1.5 p-1.5 bg-white border border-amber-300 rounded cursor-pointer"><input type="checkbox" value="${c.id}" class="combined-cls-chk w-3.5 h-3.5 text-amber-600 rounded"><span class="font-bold text-slate-700">${c.name}</span></label>`;
      });

      document.getElementById("basketItemsList").innerHTML = "";

      if (existing) {
        if (existing.isBasket) {
          setSlotModalMode('basket');
          (existing.basketItems || []).forEach(item => addBasketItemRow(item.subject, item.teacherId, grade, section));
        } else {
          setSlotModalMode('single');
          singleSub.value = existing.subject || "";
          onModalSubjectChanged(existing.subject, existing.teacherId);
        }
        if (existing.isCombined && existing.combinedWithClasses) {
          document.getElementById("modalCombinedCheckbox").checked = true;
          document.querySelectorAll(".combined-cls-chk").forEach(chk => { if (existing.combinedWithClasses.includes(chk.value)) chk.checked = true; });
        } else { document.getElementById("modalCombinedCheckbox").checked = false; }
      } else {
        setSlotModalMode('single');
        document.getElementById("modalCombinedCheckbox").checked = false;
        if (singleSub.options.length > 1) { singleSub.selectedIndex = 1; onModalSubjectChanged(singleSub.value); }
        addBasketItemRow("", "", grade, section);
        addBasketItemRow("", "", grade, section);
      }

      toggleCombinedClassSelector();
      document.getElementById("classSlotModal").classList.remove("hidden");
    }

    function onModalSubjectChanged(selectedSubject, selectedTeacherId = null) {
      if (!currentModalEditingSlot) return;
      const c = schoolClasses.find(x => x.id === currentModalEditingSlot.classId);
      const section = c ? getSectionOfGrade(c.grade) : "General";

      const singleTch = document.getElementById("modalSingleTeacher");
      singleTch.innerHTML = '<option value="">-- ගුරුවරයා තෝරන්න --</option>';
      if (!selectedSubject) return;

      teachers.filter(t => isTeacherInTargetSection(t, section) && teacherMatchesSubject(t,selectedSubject)).forEach(t => {
        singleTch.innerHTML += `<option value="${t.id}" ${t.id === selectedTeacherId ? 'selected' : ''}>${t.name} (${t.subject})</option>`;
      });

      const otherSectionTeachers = teachers.filter(t => !isTeacherInTargetSection(t, section) && teacherMatchesSubject(t,selectedSubject));
      if (otherSectionTeachers.length > 0) {
        let optGroup = document.createElement("optgroup"); optGroup.label = "වෙනත් අංශවල ගුරුවරුන්";
        otherSectionTeachers.forEach(t => { optGroup.innerHTML += `<option value="${t.id}" ${t.id === selectedTeacherId ? 'selected' : ''}>${t.name} (${t.subject}) - [${(t.sections||[]).join(', ')}]</option>`; });
        singleTch.appendChild(optGroup);
      }
    }

    function addBasketItemRow(selectedSub = "", selectedTch = "", grade = null, section = null) {
      if (!grade && currentModalEditingSlot) { const c = schoolClasses.find(x => x.id === currentModalEditingSlot.classId); grade = c ? c.grade : 10; section = getSectionOfGrade(grade); }
      const container = document.getElementById("basketItemsList");
      const row = document.createElement("div");
      row.className = "flex items-center gap-2 bg-slate-50 p-2 rounded-lg border border-slate-200 basket-row";
      let subOptions = '<option value="">-- විෂය --</option>';
      curriculumSubjects.filter(c => c.grade === grade).forEach(cs => { subOptions += `<option value="${cs.subject}" ${cs.subject === selectedSub ? 'selected' : ''}>${cs.subject}</option>`; });
      let tchOptions = '<option value="">-- ගුරුවරයා --</option>';
      teachers.filter(t => isTeacherInTargetSection(t, section)).forEach(t => { tchOptions += `<option value="${t.id}" ${t.id === selectedTch ? 'selected' : ''}>${t.name} (${t.subject})</option>`; });
      row.innerHTML = `<select class="basket-subject-sel flex-1 p-1.5 border rounded bg-white text-xs font-semibold">${subOptions}</select><select class="basket-teacher-sel flex-1 p-1.5 border rounded bg-white text-xs font-semibold">${tchOptions}</select><button type="button" onclick="this.parentElement.remove()" class="text-red-500 hover:text-red-700 p-1 text-xs"><i class="fa-solid fa-trash"></i></button>`;
      container.appendChild(row);
    }

    function closeClassSlotModal() { document.getElementById("classSlotModal").classList.add("hidden"); currentModalEditingSlot = null; }
    function toggleCombinedClassSelector() { document.getElementById("combinedClassesListDiv").classList.toggle("hidden", !document.getElementById("modalCombinedCheckbox").checked); }

    function saveClassSlotModalData() {
      if (!currentModalEditingSlot) return;
      const { classId, day, period } = currentModalEditingSlot;
      const isCombined = document.getElementById("modalCombinedCheckbox").checked;
      let selectedCombinedClasses = [];
      if (isCombined) document.querySelectorAll(".combined-cls-chk:checked").forEach(chk => { selectedCombinedClasses.push(chk.value); });
      const allSessionClasses = [classId, ...selectedCombinedClasses];

      if (modalMode === 'single') {
        const subject = document.getElementById("modalSingleSubject").value;
        const special=advRule(advClass(classId),subject)?.enabled;
        if(allSessionClasses.length>1 && allSessionClasses.some(cid=>advRule(advClass(cid),subject)?.enabled)){alert('Advanced rules දැනට standalone විෂයන් සඳහා පමණි.');return;}
        const ids=special?resolveTeachersForDay(advClass(classId),subject,day):[];
        if(advRule(advClass(classId),subject)?.mode==='PARALLEL_MEDIUM' && !advRoomFree(masterSchedule,advParallelGroups(advClass(classId),subject,day),day,[Number(period)],masterSchedule.filter(s=>advClass(s.classId)===advClass(classId)&&normalizeDayNumber(s.day)===normalizeDayNumber(day)&&Number(s.period)===Number(period)&&!s.isLocked&&!s.isCombined))){alert('Parallel medium room conflict');return;}
        if(special && !advCanPlace(masterSchedule,ids,day,[Number(period)],masterSchedule.filter(s=>advClass(s.classId)===advClass(classId)&&normalizeDayNumber(s.day)===normalizeDayNumber(day)&&Number(s.period)===Number(period)&&!s.isLocked&&!s.isCombined))){alert('Advanced teacher rule: දිනයට ගුරුවරුන් නැත හෝ කාර්යබහුලයි.');return;}
        const teacherId = special ? ids[0] : document.getElementById("modalSingleTeacher").value;
        if (!subject) { alert("විෂය තෝරන්න."); return; }
        if (teacherId) {
          if (isTeacherClashing(teacherId, day, period, allSessionClasses)) { alert("ගුරුවරයා වෙනත් පන්තියක කාර්යබහුලයි."); return; }
          if (!validateWorkloadAllowance(teacherId, day, period)) return;
        }
        masterSchedule = masterSchedule.filter(s => !(allSessionClasses.includes(s.classId) && s.day === day && s.period === period));
        allSessionClasses.forEach(cls => { const others = allSessionClasses.filter(c => c !== cls); masterSchedule.push({ classId: cls, day, period, isBasket: false, subject, teacherId: teacherId || null, ...(special?advSlotFields(advClass(classId),subject,day,ids):{}), isCombined: others.length > 0, combinedWithClasses: others }); });
      } else {
        const rows = document.querySelectorAll(".basket-row");
        let basketItems = []; let teacherSet = new Set();
        for (let row of rows) {
          const sub = row.querySelector(".basket-subject-sel").value;
          const tch = row.querySelector(".basket-teacher-sel").value;
          if (sub) {
            if (tch) {
              if (teacherSet.has(tch)) { alert("එකම කාලච්ඡේදයේ එක් ගුරුවරයෙකුට විෂයන් දෙකක් පැවරිය නොහැක."); return; }
              teacherSet.add(tch);
              if (isTeacherClashing(tch, day, period, allSessionClasses)) { alert("ගුරුවරයෙකු වෙනත් පන්තියක කාර්යබහුලයි."); return; }
              if (!validateWorkloadAllowance(tch, day, period)) return;
            }
            basketItems.push({ subject: sub, teacherId: tch || null });
          }
        }
        if (basketItems.length === 0) { alert("අවම වශයෙන් එක් කාණ්ඩ විෂයක් තෝරන්න."); return; }
        let v12ManualPlan; try { v12ManualPlan=allSessionClasses.map(cid=>({classId:cid,day,period,isBasket:true,isCombined:allSessionClasses.length>1,combinedWithClasses:allSessionClasses.filter(c=>c!==cid),basketItems:basketItems.map(b=>v12BasketItem(advClass(cid),b.subject,day,b.teacherId))})); const old=masterSchedule.filter(s=>allSessionClasses.some(c=>advClass(c)===advClass(s.classId))&&normalizeDayNumber(s.day)===normalizeDayNumber(day)&&Number(s.period)===Number(period)); if(old.some(s=>s.isLocked))throw Error('Locked period'); v12ValidateBasketChanges(masterSchedule.filter(s=>!old.includes(s)).concat(v12ManualPlan),v12ManualPlan,masterSchedule); }catch(e){alert(e.message);return;}
        masterSchedule = masterSchedule.filter(s => !(allSessionClasses.includes(s.classId) && s.day === day && s.period === period));
        masterSchedule.push(...v12ManualPlan);
      }

      saveAllToStorage();
      closeClassSlotModal();
      renderClassTimetableGrid();
    }

    function isTeacherClashing(teacherId, day, period, allowedClasses = []) {
      return masterSchedule.find(s => {
        if (s.day !== day || s.period !== period) return false;
        if (allowedClasses.includes(s.classId)) return false;
        if (advHasTeacher(s,teacherId)) return true;
        if (s.isBasket && s.basketItems && s.basketItems.some(b => b.teacherId === teacherId)) return true;
        return false;
      });
    }

    function validateWorkloadAllowance(teacherId, day, period) {
      const t = teachers.find(x => x.id === teacherId);
      const currentWorkload = calculateTeacherWeeklyWorkload(teacherId);
      const isAlreadyOccupiedHere = masterSchedule.some(s => {
        if (s.day !== day || s.period !== period) return false;
        if (advHasTeacher(s,teacherId)) return true;
        if (s.isBasket && s.basketItems && s.basketItems.some(b => b.teacherId === teacherId)) return true;
        return false;
      });
      if (!isAlreadyOccupiedHere && currentWorkload >= 35 && !t.allowOver35) { alert("ගුරුවරයාගේ සතිපතා කාලච්ඡේද 35 සීමාව ඉක්මවා ඇත."); return false; }
      return true;
    }

    function deleteSingleSlotDirect(classId, day, period) {
      if (!confirm("මෙම කාලච්ඡේදය හිස් කිරීමට අවශ්‍ය බව තහවුරු කරන්න?")) return;
      const slot = masterSchedule.find(s => s.classId === classId && s.day === day && s.period === period);
      if (slot && slot.isCombined && slot.combinedWithClasses) { slot.combinedWithClasses.forEach(cls => { masterSchedule = masterSchedule.filter(s => !(s.classId === cls && s.day === day && s.period === period)); }); }
      masterSchedule = masterSchedule.filter(s => !(s.classId === classId && s.day === day && s.period === period));
      saveAllToStorage();
      renderClassTimetableGrid();
    }

    function deleteClassSlotModalData() { if (!currentModalEditingSlot) return; deleteSingleSlotDirect(currentModalEditingSlot.classId, currentModalEditingSlot.day, currentModalEditingSlot.period); closeClassSlotModal(); }



    
    // =========================================================================
    // 9. CLASSES & TEACHERS MANAGEMENT
    // =========================================================================
    function handleSaveClass(e) {
      if (e) e.preventDefault();
      const editId = document.getElementById("editClassId").value;
      const gradeVal = document.getElementById("newClassGradeSelect").value;
      if (!gradeVal) { alert("කරුණාකර ශ්‍රේණියක් තෝරන්න."); return; }
      const grade = parseInt(gradeVal);
      const section = document.getElementById("newClassSectionName").value.trim();
      if (!section) { alert("කරුණාකර පන්තියේ නම/අකුර ඇතුළත් කරන්න."); return; }
      const teacherId = document.getElementById("newClassTeacherSelect").value || null;
      const name = `${grade}-${section}`;

      if (teacherId) {
        const assignedClasses = schoolClasses.filter(c => c.classTeacherId === teacherId && c.id !== editId);
        if (assignedClasses.length >= 1 && !assignedClasses.some(c => c.allowSecondClass)) {
          alert("අවවාදයයි! මෙම ගුරුවරයා දැනටමත් පන්තියක් භාරව සිටී. විශේෂ අවසරය නොමැතිව තවත් පන්තියක් ලබාදිය නොහැක.");
          return;
        }
      }

      if (schoolClasses.some(c=>c.id!==editId && (advKey(c.name)===advKey(name)||advKey(c.id)===advKey(name)))){alert('Class already exists.');return;}
      if (editId) {
        const cls = schoolClasses.find(c => c.id === editId);
        if (cls) {
          if(Number(cls.grade)!==grade && v32ClassHasRefs(cls)){alert('This class has subject assignments or scheduled periods. Clear them before moving it to another grade.');return;}
          if(Number(cls.grade)!==grade){for(const cs of curriculumSubjects)if(Array.isArray(cs.applicableClassIds))cs.applicableClassIds=cs.applicableClassIds.filter(id=>id!==cls.id&&id!==cls.name);}
          // Keep the immutable ID on a rename; older name-based records are migrated.
          const oldName=cls.name;
          if(oldName!==name && oldName!==cls.id && v32ClassHasRefs(cls)){alert('This renamed class has existing references. Review assignments before renaming again.');return;}
          const moved=Number(cls.grade)!==grade;cls.grade = grade; cls.name = name; cls.classTeacherId = teacherId;
          if(moved)v32AddClassApplicability(cls);
        }
        cancelClassEdit();
      } else {
        if (schoolClasses.some(c => c.name.toLowerCase() === name.toLowerCase())) { alert("මෙම පන්තිය දැනටමත් පද්ධතියේ පවතී."); return; }
        schoolClasses.push({ id: name, grade, name, classTeacherId: teacherId, allowSecondClass: false });
        v32AddClassApplicability(schoolClasses[schoolClasses.length-1]);
        document.getElementById("newClassSectionName").value = "";
      }

      saveAllToStorage();
      renderClassesList();
      populateClassSelects();
      renderClassTimetableGrid();
      v32RefreshClassDependents();
      alert("පන්තිය සාර්ථකව සුරකින ලදි!");
    }

    function editClass(id) {
      const cls = schoolClasses.find(c => c.id === id);
      if (!cls) return;
      document.getElementById("editClassId").value = cls.id;
      document.getElementById("newClassGradeSelect").value = cls.grade;
      const parts = cls.name.split("-");
      document.getElementById("newClassSectionName").value = parts.length > 1 ? parts.slice(1).join("-") : cls.name;
      populateClassTeacherSelect(cls.id);
      document.getElementById("newClassTeacherSelect").value = cls.classTeacherId || "";
      document.getElementById("classFormHeading").innerText = "පන්තිය සංස්කරණය කිරීම (Edit Class)";
      document.getElementById("classSubmitBtn").innerHTML = '<i class="fa-solid fa-check"></i> යාවත්කාලීන කරන්න';
      document.getElementById("classCancelEditBtn").classList.remove("hidden");
    }

    function cancelClassEdit() {
      document.getElementById("editClassId").value = "";
      document.getElementById("newClassSectionName").value = "";
      document.getElementById("classFormHeading").innerText = "නව පන්තියක් ඇතුළත් කිරීම";
      document.getElementById("classSubmitBtn").innerHTML = '<i class="fa-solid fa-plus"></i> පන්තිය එක් කරන්න';
      document.getElementById("classCancelEditBtn").classList.add("hidden");
      populateClassTeacherSelect();
    }

    function handleDeleteClass(id) {
      if (!confirm("මෙම පන්තිය සහ ඊට අදාළ කාලසටහන් දත්ත ඉවත් කිරීමට අවශ්‍ය බව තහවුරු කරන්න?")) return;
      const cls=schoolClasses.find(c=>c.id===id);
      if(cls&&v32ClassHasRefs(cls)){alert("Clear existing subject assignments and periods before deleting this class.");return;}
      if(cls)for(const cs of curriculumSubjects)if(Array.isArray(cs.applicableClassIds))cs.applicableClassIds=cs.applicableClassIds.filter(x=>x!==cls.id&&x!==cls.name);
      schoolClasses = schoolClasses.filter(c => c.id !== id);
      masterSchedule = masterSchedule.filter(s => s.classId !== id);
      saveAllToStorage();
      renderClassesList();
      populateClassSelects();
      renderClassTimetableGrid();
      v32RefreshClassDependents();
    }

    function renderGradeToggles() {
      const root=document.getElementById('dynamicGradeGroups'); if(!root)return;
      root.replaceChildren();
      for(const group of [...currentGradeGroups().filter(g=>!g.hidden),...(gradeSettings.some(g=>g.groupDeleted)?[{label:'Unassigned'}]:[])]) {
        const box=document.createElement('div'); box.className='p-3 rounded-xl border bg-slate-50';
        const title=document.createElement('h3'); title.className='font-bold text-xs text-indigo-700 mb-2'; title.textContent='Grades '+group.label; box.append(title);
        const wrap=document.createElement('div'); wrap.className='flex flex-wrap gap-1.5'; box.append(wrap);
        for(const g of gradeSettings.filter(x=>getSectionOfGrade(x.grade)===group.label)) {
          const b=document.createElement('button'); b.type='button'; b.onclick=()=>toggleGradeStatus(g.grade); b.className='px-2.5 py-1 rounded-lg text-xs font-bold border '+(g.enabled?'bg-indigo-600 text-white':'bg-white text-slate-400'); b.textContent='G'+g.grade+(g.enabled?' ✓':' ✕'); wrap.append(b);
        } root.append(box);
      }
      const sel=document.getElementById('newClassGradeSelect'); if(sel){const old=sel.value; sel.replaceChildren(...gradeSettings.filter(g=>g.enabled).map(g=>new Option('Grade '+g.grade+' ('+getSectionOfGrade(g.grade)+')',g.grade))); if([...sel.options].some(o=>o.value===old))sel.value=old;}
      renderDynamicTeacherSections(); populateClassTeacherSelect();
    }

    function toggleGradeStatus(gradeNum) {
      const g = gradeSettings.find(x => x.grade === gradeNum);
      if (g) {
        g.enabled = !g.enabled;
        saveAllToStorage();
        renderGradeToggles();
        renderClassesList();
        populateClassSelects();
        populateCurriculumGradesDropdown();
        populateGradeMasterSelect();
        renderCurriculumTable();
        renderClassTimetableGrid();
        renderGradeMasterGrid();
        renderIndividualTeacherSchedule();
      }
    }

  /*  function populateClassTeacherSelect(editClassId = null) {
  const sel = document.getElementById("newClassTeacherSelect");
  if (!sel) return;
  const curVal = sel.value;
  sel.innerHTML = '<option value="">-- පන්තිභාර ගුරුතුමා තෝරන්න --</option>';

  const teacherList = (window.teachers && window.teachers.length > 0 ? window.teachers : (typeof teachers !== 'undefined' ? teachers : [])).slice();

  // පාසල් අංකය (1, 2, 3...) අනුපිළිවෙළට සකස් කිරීම
  teacherList.sort((a, b) => {
    const numA = parseInt(getTeacherDisplayNumber(a), 10);
    const numB = parseInt(getTeacherDisplayNumber(b), 10);
    if (!isNaN(numA) && !isNaN(numB)) return numA - numB;
    return String(a.name || "").localeCompare(String(b.name || ""));
  });

  teacherList.forEach(t => {
    if (!t || !t.id) return;
    const tnum = getTeacherDisplayNumber(t);
    const noPrefix = tnum ? `[${tnum}] ` : "";

    const assignedCount = schoolClasses.filter(c => c.classTeacherId === t.id && c.id !== editClassId).length;
    if (assignedCount === 0) {
      sel.innerHTML += `<option value="${t.id}">${noPrefix}${t.name} (${t.subject})</option>`;
    } else if (schoolClasses.some(c => c.classTeacherId === t.id && c.allowSecondClass) && assignedCount < 2) {
      sel.innerHTML += `<option value="${t.id}">${noPrefix}${t.name} (${t.subject}) [2 වන පන්තිය]</option>`;
    }
  });

  if (curVal) sel.value = curVal;
}*/

    function renderClassesList() {
      const tbody = document.getElementById("classesListTableBody");
      if (!tbody) return;
      tbody.innerHTML = "";
      const rows = [];

      const gradeFilter = v7FilterOptions("classManagementGrade", classContactGrades().map(g=>[String(g),"Grade "+g]));
      const gradePdfButton = document.getElementById("classSelectedGradePdfBtn");
      if (gradePdfButton) gradePdfButton.disabled = !gradeFilter || !schoolClasses.some(c=>Number(c.grade)===Number(gradeFilter));
      schoolClasses.filter(c=>!gradeFilter || Number(c.grade)===Number(gradeFilter)).sort(v7ClassSort).forEach(c => {
        const teacher = teachers.find(t => advKey(t.id) === advKey(c.classTeacherId));
        rows.push(`
          <tr class="border-b hover:bg-slate-50">
            <td class="p-2.5 font-bold text-slate-800">${c.name}</td>
            <td class="p-2.5 text-slate-600">Grade ${c.grade}</td>
            <td class="p-2.5 font-bold text-indigo-700">${getSectionOfGrade(c.grade)}</td>
            <td class="p-2.5 font-semibold text-slate-800">
              ${teacher ? `[${advEscape(teacher.schoolNo || "—")}] ${advEscape(teacher.name)}` : '<span class="text-slate-400 italic">පත් කර නොමැත</span>'}
            </td>
            <td class="p-2.5">
              <label class="flex items-center gap-1.5 cursor-pointer">
                <input type="checkbox" ${c.allowSecondClass ? 'checked' : ''} onchange="toggleSecondClassAllowance('${c.id}', this.checked)" class="w-4 h-4 text-amber-600 rounded">
                <span class="text-[11px] font-bold">Allow 2nd Class</span>
              </label>
            </td>
            <td class="p-2.5 text-center flex justify-center gap-2">
              <button type="button" onclick="editClass('${c.id}')" class="text-indigo-600 hover:text-indigo-800 font-bold text-[11px]">Edit</button>
              <button type="button" onclick="handleDeleteClass('${c.id}')" class="text-red-600 hover:text-red-800 font-bold text-[11px]">මකන්න</button>
            </td>
          </tr>
        `);
      });
      tbody.innerHTML = rows.join("") || '<tr><td colspan="6" class="p-4 text-center text-slate-500">No classes</td></tr>';
      populateClassTeacherSelect(document.getElementById("editClassId")?.value || null);
    }

    function toggleSecondClassAllowance(classId, allowed) {
      const cls = schoolClasses.find(c => c.id === classId);
      if (cls) {
        cls.allowSecondClass = allowed;
        saveAllToStorage();
        renderClassesList();
      }
    }


/*
    
function handleSaveTeacher(e) {
      if (e) e.preventDefault();
      const editId = document.getElementById("editTeacherId").value;
      const schoolNo = document.getElementById("newTeacherSchoolNo").value.trim();
      const name = document.getElementById("newTeacherName").value.trim();
      const phone = document.getElementById("newTeacherPhone").value.trim();
      const subject = document.getElementById("newTeacherSubjectSelect").value;
      const isAll = document.querySelector(".tch-sec-chk-all").checked;

      let sections = [];
      if (isAll) sections = ["All"];
      else document.querySelectorAll(".tch-sec-chk:checked").forEach(chk => { sections.push(chk.value); });

      if (!schoolNo) { alert("කරුණාකර පාසල් ගුරු අංකය ඇතුළත් කරන්න."); return; }
      if (!name) { alert("කරුණාකර ගුරු නම ඇතුළත් කරන්න."); return; }
      if (sections.length === 0) { alert("අංශයක් තෝරන්න."); return; }
      if (!subject) { alert("ප්‍රධාන විෂය තෝරන්න."); return; }

      // එකම පාසල් ගුරු අංකය වෙනත් ගුරුවරයෙකුට ලබා දී ඇත්දැයි පරීක්ෂාව
      const duplicateSchoolNo = teachers.find(t => t.schoolNo && t.schoolNo.toLowerCase() === schoolNo.toLowerCase() && t.id !== editId);
      if (duplicateSchoolNo) {
        if (!confirm(`අවවාදයයි: '${schoolNo}' ගුරු අංකය දැනටමත් '${duplicateSchoolNo.name}' සඳහා ලබා දී ඇත. මෙම අංකයම සුරැකීමට අවශ්‍යද?`)) {
          return;
        }
      }

      if (editId) {
        const t = teachers.find(x => x.id === editId);
        if (t) {
          t.schoolNo = schoolNo;
          t.name = name;
          t.phone = phone;
          t.subject = subject;
          t.sections = sections;
        }
        cancelTeacherEdit();
      } else {
        const id = "T" + String(teachers.length + 1).padStart(2, '0');
        teachers.push({
          id,
          schoolNo,
          name,
          phone,
          subject,
          sections,
          leaveStatus: "present",
          isExempt: false,
          allowOver35: false
        });
        document.getElementById("newTeacherSchoolNo").value = "";
        document.getElementById("newTeacherName").value = "";
        document.getElementById("newTeacherPhone").value = "";
      }

      saveAllToStorage();
      renderTeachersMasterList();
      renderGradeToggles();
      populateClassTeacherSelect();
      renderReliefAttendance();
      alert("ගුරු විස්තර සාර්ථකව සුරකින ලදි!");
    }
*/

function handleSaveTeacher(e) {
  if (e) e.preventDefault();
  const editId = document.getElementById("editTeacherId").value;
  const schoolNo = document.getElementById("newTeacherSchoolNo").value.trim();
  const name = document.getElementById("newTeacherName").value.trim();
  const phone = document.getElementById("newTeacherPhone").value.trim();
  const subject = document.getElementById("newTeacherSubjectSelect").value;
  const second = document.getElementById("newTeacherSubject2Select").value;
  const subjects = [subject,second].filter(Boolean);
  const isAll = document.querySelector(".tch-sec-chk-all").checked;

  let sections = [];
  if (isAll) sections = ["All"];
  else document.querySelectorAll(".tch-sec-chk:checked").forEach(chk => { sections.push(chk.value); });

  if (!schoolNo) { alert("කරුණාකර පාසල් ගුරු අංකය ඇතුළත් කරන්න."); return; }
  if (!name) { alert("කරුණාකර ගුරු නම ඇතුළත් කරන්න."); return; }
  if (sections.length === 0) { alert("අංශයක් තෝරන්න."); return; }
  if ((!subject && (second || !adminOnlyTeacher({sections}))) || (second && cleanSubjectKey(subject)===cleanSubjectKey(second))) { alert("ප්‍රධාන විෂය තෝරන්න."); return; }

  // 🟢 එකම පාසල් ගුරු අංකය වෙනත් ගුරුවරයෙකුට ලබා දී ඇත්නම් නැවැත්වීම
  const duplicateSchoolNo = teachers.find(
    t => t.schoolNo && String(t.schoolNo).trim().toLowerCase() === schoolNo.toLowerCase() && t.id !== editId
  );
  if (duplicateSchoolNo) {
    alert(`⚠️ දෝෂයකි: '${schoolNo}' පාසල් ගුරු අංකය දැනටමත් '${duplicateSchoolNo.name}' සඳහා ලබා දී ඇත. කරුණාකර වෙනත් අංකයක් ඇතුළත් කරන්න.`);
    return;
  }

  const media=mmRead("mm-teacher-medium");
  if(editId && mmTeacherMediumInUse(editId,media)){alert("Remove affected medium assignments before changing teacher qualifications.");return;}
  if (editId) {
    const t = teachers.find(x => x.id === editId);
    if (t) {
      t.schoolNo = schoolNo;
      t.name = name;
      t.phone = phone;
      t.subject = subject;
      t.subjects = subjects;
      t.sections = sections;
      t.teachingMediums = media;
    }
    if (Array.isArray(window.schoolTeachers)) {
      const st = window.schoolTeachers.find(x => x.id === editId);
      if (st) st.schoolNo = schoolNo;
    }
    cancelTeacherEdit();
  } else {
    // 🟢 නොගැටෙන අලුත් ID එකක් සෑදීම
    const id = generateNextTeacherId();
    const newTeacherObj = {
      id,
      schoolNo,
      name,
      phone,
      subject,
      subjects,
      teachingMediums: media,
      sections,
      leaveStatus: "present",
      isExempt: false,
      allowOver35: false
    };
    teachers.push(newTeacherObj);
    if (Array.isArray(window.schoolTeachers) && window.schoolTeachers !== teachers) {
      window.schoolTeachers.push({ ...newTeacherObj, subjects });
    }
    document.getElementById("newTeacherSchoolNo").value = "";
    document.getElementById("newTeacherName").value = "";
    document.getElementById("newTeacherPhone").value = "";
  }

  mmSet("mm-teacher-medium",[]);
  window.teachers = teachers;
  syncTeachersToRelief();
  if (typeof saveAllToStorage === "function") saveAllToStorage();
  if (typeof renderTeachersMasterList === "function") renderTeachersMasterList();
  if (typeof renderGradeToggles === "function") renderGradeToggles();
  if (typeof populateClassTeacherSelect === "function") populateClassTeacherSelect();
  if (typeof renderReliefAttendance === "function") renderReliefAttendance();
  alert("ගුරු විස්තර සාර්ථකව සුරකින ලදි!");
}
    
    
    function editTeacher(id) {
      const t = teachers.find(x => String(x.id) === String(id));
      if (!t) return;

      document.getElementById("editTeacherId").value = t.id;
      mmSet("mm-teacher-medium",advMediums(t));
      renderDynamicTeacherSections();
      document.getElementById("newTeacherSchoolNo").value = t.schoolNo || "";
      document.getElementById("newTeacherName").value = t.name || "";
      document.getElementById("newTeacherPhone").value = t.phone || "";

      // 1. අංශ Checkboxes සලකුණු කිරීම
      const isAll = t.sections && (t.sections.includes("All") || t.sections.length === 0);
      const allChk = document.querySelector(".tch-sec-chk-all");
      if (allChk) allChk.checked = isAll;

      document.querySelectorAll(".tch-sec-chk").forEach(chk => {
        chk.checked = !isAll && t.sections && t.sections.includes(chk.value);
      });

      // 2. තෝරාගත් අංශවලට පමණක් විෂය Dropdown එක පිරවීම
      populateTeacherSubjectDropdown();

      // 3. ගුරුවරයාගේ ප්‍රධාන විෂය Dropdown එක තුළ Select කිරීම
      const subSelect = document.getElementById("newTeacherSubjectSelect");
      if (subSelect && t.subject) {
        subSelect.value = t.subject;
      }

      const second = document.getElementById("newTeacherSubject2Select");
      populateTeacherSubjectDropdown();
      if(second) second.value = teacherSubjectList(t)[1] || "";
      document.getElementById("teacherCancelEditBtn").classList.remove("hidden");
      const btnSave = document.getElementById("teacherSubmitBtn");
      if (btnSave) btnSave.innerHTML = '<i class="fa-solid fa-pen-to-square mr-1"></i> යාවත්කාලීන කරන්න';
    }

    

    function cancelTeacherEdit() {
      mmSet("mm-teacher-medium",[]);
      document.getElementById("editTeacherId").value = "";
      renderDynamicTeacherSections();
      document.getElementById("newTeacherSchoolNo").value = "";
      document.getElementById("newTeacherName").value = "";
      document.getElementById("newTeacherPhone").value = "";
      document.getElementById("teacherSubmitBtn").innerHTML = '<i class="fa-solid fa-user-plus"></i> ගුරුවරයා එක් කරන්න';
      document.getElementById("teacherCancelEditBtn").classList.add("hidden");
      document.getElementById("newTeacherSubjectSelect").value="";
      document.getElementById("newTeacherSubject2Select").value="";
      populateTeacherSubjectDropdown();
    }

function renderTeachersMasterList() {
  const tbody = document.getElementById("teachersMasterTableBody");
  if (!tbody) return;
  tbody.innerHTML = "";
      const rows = [];

  // 🟢 1. පාසල් අංකය (1, 2, 3...) අනුපිළිවෙළට ලැයිස්තුව සකස් කිරීම
  const sortedTeachers = (teachers || []).slice().sort(v7TeacherSort);

  const workload = v3WorkloadIndex(masterSchedule);
  sortedTeachers.forEach(t => {
    const load = workload.weekly(t.id);
    const isCapped = load >= 35;
    const sectionsBadges = (t.sections || []).map(s => `<span class="px-1.5 py-0.2 rounded text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200 mr-1">${s==='NO_GROUP'?'Unassigned':s}</span>`).join('');
    
    // 🟢 2. පාසල් ගුරු අංකය පමණක් පෙන්වීම (නොමැති නම් '-' ලෙස පෙන්වයි)
    const sNo = typeof getTeacherDisplayNumber === "function" ? getTeacherDisplayNumber(t) : (t.schoolNo || "");
    const displaySchoolNo = sNo
      ? `<span class="font-black text-indigo-900 bg-indigo-50 px-2 py-0.5 rounded border border-indigo-200">${sNo}</span>`
      : `<span class="text-slate-400 italic text-xs">-</span>`;

    rows.push(`
      <tr class="border-b hover:bg-slate-50">
        <td class="p-2.5 text-center">${displaySchoolNo}</td>
        <td class="p-2.5 font-bold text-slate-800">${t.name}</td>
        <td class="p-2.5 text-slate-600 font-semibold">${t.phone || '-'}</td>
        <td class="p-2.5">${advEscape(teacherSubjectList(t).join(" / ") || "—")}</td>
        <td class="p-2.5">${sectionsBadges}</td>
        <td class="p-2.5 font-black ${isCapped ? 'text-amber-600' : 'text-slate-800'}">${load} / 35</td>
        <td class="p-2.5"><label class="flex items-center gap-1 cursor-pointer"><input type="checkbox" ${t.allowOver35 ? 'checked' : ''} onchange="toggleOver35Allowance('${t.id}', this.checked)" class="w-4 h-4 text-indigo-600 rounded"><span class="text-[11px] font-semibold">Over 35 Allow</span></label></td>
        <td class="p-2.5"><button type="button" data-teacher-id="${advEscape(t.id)}" aria-pressed="${Boolean(t.isExempt)}" title="Relief Exempt / Active මාරු කරන්න" onclick="toggleReliefExemption(this.dataset.teacherId, this.getAttribute('aria-pressed') !== 'true')" class="inline-flex items-center gap-1 px-2 py-1 text-[10px] font-bold rounded-lg border cursor-pointer transition ${t.isExempt ? 'bg-amber-100 text-amber-800 border-amber-300 hover:bg-amber-200' : 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'}"><i class="fa-solid ${t.isExempt ? 'fa-toggle-on' : 'fa-toggle-off'}" aria-hidden="true"></i> ${t.isExempt ? 'Exempt' : 'Active'}</button></td>
        <td class="p-2.5 text-center flex justify-center gap-2">
          <button type="button" onclick="editTeacher('${t.id}')" class="text-indigo-600 hover:text-indigo-800 font-bold text-[11px]">Edit</button>
          <button type="button" onclick="handleDeleteTeacher('${t.id}')" class="text-red-600 hover:text-red-800 font-bold text-[11px]">මකන්න</button>
        </td>
      </tr>
    `);
  });
      tbody.innerHTML = rows.join("");
}


    
    function toggleOver35Allowance(id, allowed) {
      const t = teachers.find(x => x.id === id);
      if (t) { t.allowOver35 = allowed; saveAllToStorage(); renderTeachersMasterList(); }
    }

    function handleDeleteTeacher(id) {
      if (!confirm("මෙම ගුරුවරයා ඉවත් කිරීමට අවශ්‍ය බව තහවුරු කරන්න?")) return;
      teachers = teachers.filter(t => t.id !== id);
      masterSchedule = masterSchedule.filter(s => {
        if (!s.isBasket) return s.teacherId !== id;
        s.basketItems = s.basketItems.filter(b => b.teacherId !== id);
        return s.basketItems.length > 0;
      });
      schoolClasses.forEach(c => { if (c.classTeacherId === id) c.classTeacherId = null; });
      saveAllToStorage();
      renderTeachersMasterList();
      renderClassesList();
      renderReliefAttendance();
    }

// =========================================================================
    // TEACHER SECTION CHECKBOXES CONTROLLER
    // =========================================================================
    function onTeacherSectionCheckboxesChange(target) {
      const allChk = document.querySelector(".tch-sec-chk-all") || document.getElementById("tchSecAll");
      const sectionChks = document.querySelectorAll(".tch-sec-chk");

      if (!target && window.event) {
        target = window.event.target;
      }

      // "සියල්ල (All)" තේරූ විට අනෙකුත් සියලුම අංශ Uncheck කිරීම
      if (target === allChk || (target && target.value === "All") || (target && target.classList && target.classList.contains("tch-sec-chk-all"))) {
        if (allChk && allChk.checked) {
          sectionChks.forEach(chk => { chk.checked = false; });
        }
      } else {
        // විශේෂිත අංශයක් (1-5, 6-7, ආදී) තේරූ විට "All" යන්න Uncheck කිරීම
        if (target && target.checked && allChk) {
          allChk.checked = false;
        }

        // කිසිදු විශේෂිත අංශයක් තෝරා නැතිනම් ස්වයංක්‍රීයව "All" සක්‍රීය කිරීම
        const anyChecked = Array.from(sectionChks).some(chk => chk.checked);
        if (!anyChecked && allChk) {
          allChk.checked = true;
        }
      }
    }

    // Global scope එකට සම්බන්ධ කිරීම (Inline HTML Event handlers සඳහා)
    window.onTeacherSectionCheckboxesChange = onTeacherSectionCheckboxesChange;
    

// =========================================================================
    // CLASSES BULK UPLOAD, VALIDATION & EXPORT ENGINE
    // =========================================================================

    // 1. දැනට පද්ධතියේ ආදේශ කර ඇති පන්ති ලැයිස්තුව CSV ලෙස බාගත කිරීම
    function exportClassesToCSV() {
      if (!schoolClasses || schoolClasses.length === 0) {
        alert("බාගත කිරීමට පන්ති කිසිවක් පද්ධතියේ නොමැත.");
        return;
      }

      const headers = ["Grade", "Section", "Full Class Name", "Class Teacher Name", "Teacher ID", "Allow 2nd Class", "School No"];
      const rows = [];

      schoolClasses.forEach(c => {
        const teacher = teachers.find(t => t.id === c.classTeacherId);
        const grade = c.grade;
        const parts = String(c.name).split("-");
        const section = parts.length > 1 ? parts.slice(1).join("-") : c.name;
        const teacherName = teacher ? `"${teacher.name.replace(/"/g, '""')}"` : `""`;
        const teacherId = teacher ? teacher.id : "-";
        const allowSecond = c.allowSecondClass ? "Yes" : "No";

        rows.push([grade, `"${section}"`, `"${c.name}"`, teacherName, teacherId, allowSecond, `"${String(teacher?.schoolNo ?? "").replace(/"/g, '""')}"`].join(","));
      });

      const csvContent = "\uFEFF" + [headers.join(","), ...rows].join("\n");
      const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
      const link = document.createElement("a");
      const today = new Date().toISOString().slice(0, 10);

      link.href = URL.createObjectURL(blob);
      link.setAttribute("download", `Classes_Master_List_${today}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    }

    // 2. පන්ති ඇතුළත් කිරීමේ Template ගොනුව බාගත කිරීම
    function downloadClassCSVTemplate() {
      const headers = "Grade,Section,ClassTeacherName,AllowSecondClass";
      const sampleRow1 = "10,A,\"කමල් පෙරේරා\",No";
      const sampleRow2 = "10,B,\"නිමල් සිල්වා\",No";
      const sampleRow3 = "6,A,\"මාලිනී ෆොන්සේකා\",No";

      const csvContent = "\uFEFF" + [headers, sampleRow1, sampleRow2, sampleRow3].join("\n");
      const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
      const link = document.createElement("a");

      link.href = URL.createObjectURL(blob);
      link.setAttribute("download", "Classes_Upload_Template.csv");
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    }

    // 3. File Input Trigger
    function triggerClassCSVUpload() {
      const input = document.getElementById("classCsvFileInput");
      if (input) {
        input.value = "";
        input.click();
      }
    }

    // 4. CSV කියවීම, ගුරුවරුන් පරීක්ෂාව සහ පන්ති Update / Add කිරීම
    // V23: School number lookup is exact first, then numeric leading-zero fallback.
    function v23TeacherLookup(value, allowName=false) {
      const key=advKey(value);
      if(!key || /^(n\/?a|none|no|-)$/i.test(key)) return null;
      let matches=teachers.filter(t=>advKey(t.schoolNo)===key);
      if(!matches.length && /^\d+$/.test(key)) matches=teachers.filter(t=>/^\d+$/.test(String(t.schoolNo??'').trim()) && String(t.schoolNo).trim().replace(/^0+(?=\d)/,'')===key.replace(/^0+(?=\d)/,''));
      if(!matches.length && allowName) matches=teachers.filter(t=>advKey(t.name)===key);
      if(matches.length!==1) throw Error(value+': '+(matches.length?'Duplicate teacher number/name':'Teacher not found'));
      if(matches[0].isActive===false) throw Error(value+': inactive teacher');
      return matches[0];
    }
    function v23ValidateAssignments(rows) {
      const groups=new Map();
      for(const c of rows) if(c.classTeacherId){const k=advKey(c.classTeacherId);if(!groups.has(k))groups.set(k,[]);groups.get(k).push(c);}
      for(const list of groups.values()) if(list.length>1 && !list.some(c=>c.allowSecondClass)) throw Error(list.map(c=>c.name).join(', ')+': Allow 2nd Class permission required.');
    }
    function v23RefreshClasses(){saveAllToStorage();renderClassesList();populateClassSelects();renderClassTimetableGrid();v32RefreshClassDependents();}
    function handleClassCSVUpload(event) {
      const file=event.target.files[0];if(!file)return;
      const reader=new FileReader();reader.onload=e=>{
        try {
          const lines=String(e.target.result).replace(/^\uFEFF/,'').split(/\r?\n/).filter(l=>l.trim());
          const headers=parseCSVLine(lines.shift()||'').map(v=>advKey(v).replace(/[^a-z0-9]/g,''));
          const col=(...keys)=>headers.findIndex(h=>keys.includes(h));
          const g=col('grade'),sec=col('section'),no=col('schoolno','schoolnumber','teacherschoolno','teacherschoolnumber','classteacherschoolno'),nm=col('classteachername','teachername','teacher'),allow=col('allow2ndclass','allowsecondclass');
          if(g<0||sec<0||(no<0&&nm<0))throw Error('Required CSV headers: Grade, Section, School No (or ClassTeacherName).');
          if(!lines.length)throw Error('CSV is empty.');
          const proposed=schoolClasses.map(c=>({...c})), seen=new Set();let added=0,updated=0;
          for(const [i,line] of lines.entries()){
            const a=parseCSVLine(line), grade=Number(String(a[g]||'').replace(/^grade\s*/i,'').trim()), section=String(a[sec]||'').trim();
            if(!Number.isInteger(grade)||grade<1||grade>13||!section)throw Error('Row '+(i+2)+': invalid grade or section');
            const name=grade+'-'+section, key=advKey(name);if(seen.has(key))throw Error('Duplicate class: '+name);seen.add(key);
            const number=String(a[no]??'').trim(), oldName=String(a[nm]??'').trim();
            const t=v23TeacherLookup(no>=0?number:oldName,no<0);
            let c=proposed.find(c=>advKey(c.name)===key||advKey(c.id)===key);
            const flag=allow>=0?['yes','true','1','ඔව්'].includes(advKey(a[allow])):Boolean(c?.allowSecondClass);
            if(c){Object.assign(c,{grade,name,classTeacherId:t?.id||null,allowSecondClass:flag});updated++;}else{proposed.push({id:name,grade,name,classTeacherId:t?.id||null,allowSecondClass:flag});added++;}
          }
          v23ValidateAssignments(proposed);
          if(!confirm('Add '+added+' / Update '+updated+' classes?'))return;
          const oldIds=new Set(schoolClasses.map(c=>c.id));schoolClasses=proposed;for(const c of schoolClasses)if(!oldIds.has(c.id))v32AddClassApplicability(c);
          v23RefreshClasses();alert('CSV saved: '+added+' added, '+updated+' updated.');
        }catch(err){alert(err.message+' — No changes saved.');}
      };reader.readAsText(file,'UTF-8');
    }
    function openBulkClassTeacherNumbers(){
      const old=document.getElementById('v23ClassNumbers');if(old)old.remove();
      const d=document.createElement('dialog');d.id='v23ClassNumbers';d.className='rounded-2xl p-4 w-[95vw] max-w-2xl shadow-xl border border-slate-200 backdrop:bg-slate-900/60';
      const baseline=JSON.stringify(schoolClasses);const list=[...schoolClasses].sort(v7ClassSort);
      d.innerHTML='<h3 class="font-bold text-indigo-900 mb-2">පන්තිභාර ගුරුවරුන් එකවර වෙනස් කරන්න</h3><p class="text-xs mb-2">පාසල් ගුරු අංකය ඇතුළත් කරන්න. හිස් අංකයක් = පැවරීම ඉවත් කිරීම.</p><div class="max-h-[60vh] overflow-auto"><table class="w-full text-xs"><thead><tr class="bg-slate-100"><th class="p-2 text-left">පන්තිය</th><th class="p-2 text-left">School No</th><th class="p-2 text-left">ගුරු නම</th></tr></thead><tbody></tbody></table></div><div class="flex justify-end gap-2 mt-3"><button type="button" data-cancel class="border rounded-lg px-3 py-2 text-xs">Cancel</button><button type="button" data-save class="bg-indigo-600 text-white rounded-lg px-3 py-2 text-xs font-bold">Save All</button></div>';
      const inputs=[];for(const c of list){const tr=document.createElement('tr');tr.className='border-b';const t=teachers.find(t=>advKey(t.id)===advKey(c.classTeacherId));const td=document.createElement('td');td.className='p-2 font-bold';td.textContent=c.name;const cell=document.createElement('td');const inp=document.createElement('input');inp.type='text';inp.className='border rounded-lg p-1.5 w-28';inp.value=String(t?.schoolNo??'');cell.append(inp);const name=document.createElement('td');name.className='p-2';const initial=inp.value;const refresh=()=>{try{name.textContent=inp.value===initial?(t?.name||'—'):(v23TeacherLookup(inp.value)?.name||'—');name.classList.remove('text-red-600');}catch(e){name.textContent=e.message;name.classList.add('text-red-600');}};inp.addEventListener('input',refresh);refresh();tr.append(td,cell,name);d.querySelector('tbody').append(tr);inputs.push({c,inp,initial});}
      d.querySelector('[data-cancel]').onclick=()=>d.close();d.addEventListener('close',()=>d.remove());
      d.querySelector('[data-save]').onclick=()=>{try{if(JSON.stringify(schoolClasses)!==baseline)throw Error('Class data changed. Close and reopen this window.');const plan=schoolClasses.map(c=>({...c}));for(const {c,inp,initial} of inputs){if(inp.value===initial)continue;plan.find(x=>x.id===c.id).classTeacherId=v23TeacherLookup(inp.value)?.id||null;}v23ValidateAssignments(plan);if(!confirm('Save all class teacher changes?'))return;schoolClasses=plan;d.close();v23RefreshClasses();}catch(e){alert(e.message+' — No changes saved.');}};
      document.body.append(d);d.showModal();
    }

// =========================================================================
    // BULK ANNUAL SCHOOL NUMBERS MANAGER
    // =========================================================================

function openSchoolNoManagerModal() {
  const tbody = document.getElementById("schoolNoManagerTableBody");
  if (!tbody) return;
  tbody.innerHTML = "";

  if (!teachers || teachers.length === 0) {
    alert("පද්ධතියේ ලියාපදිංචි ගුරුවරුන් නොමැත.");
    return;
  }

  teachers.forEach((t) => {
    const currentVal = t.schoolNo || "";
    tbody.innerHTML += `
      <tr class="border-b hover:bg-slate-50 transition">
        <td class="p-2.5 text-center font-bold text-slate-400">${t.id}</td>
        <td class="p-2.5 font-bold text-slate-800">${t.name}</td>
        <td class="p-2.5 text-slate-600">${t.subject}</td>
        <td class="p-2 text-center">
          <input type="text" data-teacher-id="${t.id}" value="${currentVal}" placeholder="අංකය"
            oninput="validateDuplicateSchoolNumbers()"
            class="bulk-school-no-input w-28 p-1.5 border border-slate-300 rounded-lg text-xs font-black text-center text-indigo-950 focus:border-indigo-600 focus:bg-indigo-50/30 outline-none">
        </td>
      </tr>
    `;
  });

  document.getElementById("schoolNoManagerModal").classList.remove("hidden");
  validateDuplicateSchoolNumbers();
}

function validateDuplicateSchoolNumbers() {
  const inputs = Array.from(document.querySelectorAll(".bulk-school-no-input"));
  const counts = {};

  inputs.forEach(inp => {
    const val = inp.value.trim().toLowerCase();
    if (val !== "") counts[val] = (counts[val] || 0) + 1;
  });

  let hasDuplicates = false;
  inputs.forEach(inp => {
    const val = inp.value.trim().toLowerCase();
    if (val !== "" && counts[val] > 1) {
      hasDuplicates = true;
      inp.classList.add("border-red-500", "bg-red-100", "text-red-700");
      inp.classList.remove("border-slate-300", "text-indigo-950");
      inp.title = "⚠️ මෙම අංකය වෙනත් ගුරුවරයෙකුටත් ඇතුළත් කර ඇත!";
    } else {
      inp.classList.remove("border-red-500", "bg-red-100", "text-red-700");
      inp.classList.add("border-slate-300", "text-indigo-950");
      inp.title = "";
    }
  });

  return !hasDuplicates;
}

function saveAllSchoolNumbersBulk() {
  if (!validateDuplicateSchoolNumbers()) {
    alert("⚠️ එකම පාසල් අංකය ගුරුවරුන් කිහිප දෙනෙකුට ලබා දී ඇත. රතු පැහැයෙන් සලකුණු කර ඇති අංක නිවැරදි කර නැවත උත්සාහ කරන්න.");
    return;
  }

  const inputs = document.querySelectorAll(".bulk-school-no-input");
  const updatedMap = {};
  let updatedCount = 0;

  inputs.forEach(input => {
    const tId = String(input.getAttribute("data-teacher-id") || "").trim();
    if (tId) updatedMap[tId] = input.value.trim();
  });

  teachers.forEach(t => {
    if (t && updatedMap.hasOwnProperty(t.id)) {
      t.schoolNo = updatedMap[t.id];
      updatedCount++;
    }
  });

  window.teachers = teachers;
  if (Array.isArray(window.schoolTeachers)) {
    window.schoolTeachers.forEach(st => {
      if (st && updatedMap.hasOwnProperty(st.id)) st.schoolNo = updatedMap[st.id];
    });
  }

  if (typeof saveAllToStorage === "function") saveAllToStorage();
  if (typeof saveToFirebase === "function") saveToFirebase();
  if (typeof renderTeachersMasterList === "function") renderTeachersMasterList();
  if (typeof populateClassTeacherSelect === "function") populateClassTeacherSelect();
  if (typeof handleGradeFilterTypeChange === "function") handleGradeFilterTypeChange();

  closeSchoolNoManagerModal();
  alert(`සාර්ථකයි! ගුරුවරුන් ${updatedCount} දෙනෙකුගේ පාසල් අංක යාවත්කාලීන කරන ලදි.`);
}

    
/* function openSchoolNoManagerModal() {
  const tbody = document.getElementById("schoolNoManagerTableBody");
  if (!tbody) return;
  tbody.innerHTML = "";

  if (!teachers || teachers.length === 0) {
    alert("පද්ධතියේ ලියාපදිංචි ගුරුවරුන් නොමැත.");
    return;
  }

  teachers.forEach((t, idx) => {
    const currentVal = t.schoolNo || "";
    tbody.innerHTML += `
      <tr class="border-b hover:bg-slate-50 transition">
        <td class="p-2.5 text-center font-bold text-slate-400">${t.id}</td>
        <td class="p-2.5 font-bold text-slate-800">${t.name}</td>
        <td class="p-2.5 text-slate-600">${t.subject}</td>
        <td class="p-2 text-center">
          <input type="text" data-teacher-id="${t.id}" value="${currentVal}" placeholder="අංකය"
            oninput="validateDuplicateSchoolNumbers()"
            class="bulk-school-no-input w-28 p-1.5 border border-slate-300 rounded-lg text-xs font-black text-center text-indigo-950 focus:border-indigo-600 focus:bg-indigo-50/30 outline-none">
        </td>
      </tr>
    `;
  });

  document.getElementById("schoolNoManagerModal").classList.remove("hidden");
  validateDuplicateSchoolNumbers(); // Modal එක විවෘත වන විටද පරීක්ෂා කිරීම
}

// 🟢 එකම අංකය ඇතුළත් කර ඇත්දැයි සජීවීව පරීක්ෂා කර රතු පැහැයෙන් පෙන්වන ශ්‍රිතය
function validateDuplicateSchoolNumbers() {
  const inputs = Array.from(document.querySelectorAll(".bulk-school-no-input"));
  const counts = {};

  // සියලුම අගයන් ගණන් කිරීම
  inputs.forEach(inp => {
    const val = inp.value.trim();
    if (val !== "") {
      counts[val] = (counts[val] || 0) + 1;
    }
  });

  let hasDuplicates = false;

  inputs.forEach(inp => {
    const val = inp.value.trim();
    if (val !== "" && counts[val] > 1) {
      hasDuplicates = true;
      inp.classList.add("border-red-500", "bg-red-100", "text-red-700");
      inp.classList.remove("border-slate-300", "text-indigo-950");
      inp.title = "⚠️ මෙම අංකය වෙනත් ගුරුවරයෙකුටත් ඇතුළත් කර ඇත!";
    } else {
      inp.classList.remove("border-red-500", "bg-red-100", "text-red-700");
      inp.classList.add("border-slate-300", "text-indigo-950");
      inp.title = "";
    }
  });

  return !hasDuplicates; // Duplicate නොමැති නම් true ලබා දෙයි
}*/
    

    function closeSchoolNoManagerModal() {
      document.getElementById("schoolNoManagerModal").classList.add("hidden");
    }

    // සියලුම කොටු එකවර හිස් කිරීම
    function clearAllSchoolNoInputs() {
      if (!confirm("සියලුම ගුරුවරුන්ගේ අංක කොටු හිස් කිරීමට අවශ්‍ය බව තහවුරු කරන්න?")) return;
      document.querySelectorAll(".bulk-school-no-input").forEach(input => {
        input.value = "";
      });
    }

    // 01, 02, 03... ලෙස ස්වයංක්‍රීයව අංක පිරවීම
    function autoAssignSchoolNumbers() {
      if (!confirm("ලැයිස්තුවේ පිළිවෙළට 01, 02, 03... ලෙස අංක ස්වයංක්‍රීයව පිරවීමට අවශ්‍යද?")) return;
      const inputs = document.querySelectorAll(".bulk-school-no-input");
      inputs.forEach((input, index) => {
        input.value = String(index + 1).padStart(2, '0');
      });
    }

    // වෙනස් කළ සියලුම අංක එකවර පද්ධතියට සහ Firebase වෙත සුරැකීම
/*
function saveAllSchoolNumbersBulk() {
  if (typeof validateDuplicateSchoolNumbers === "function" && !validateDuplicateSchoolNumbers()) {
    alert("⚠️ එකම පාසල් අංකය ගුරුවරුන් කිහිප දෙනෙකුට ලබා දී ඇත. රතු පැහැයෙන් සලකුණු කර ඇති අංක නිවැරදි කර නැවත උත්සාහ කරන්න.");
    return;
  }

  const inputs = document.querySelectorAll(".bulk-school-no-input");
  let updatedCount = 0;

  // යාවත්කාලීන කරන ලද අංක සිතියමක් (Map) ලෙස තබා ගැනීම
  const updatedMap = {};
  inputs.forEach(input => {
    const tId = String(input.getAttribute("data-teacher-id") || "").trim();
    const newVal = input.value.trim();
    if (tId) {
      updatedMap[tId] = newVal;
    }
  });

  // 1. ප්‍රධාන teachers විචල්‍යය යාවත්කාලීන කිරීම
  if (typeof teachers !== "undefined" && Array.isArray(teachers)) {
    teachers.forEach(t => {
      if (t && updatedMap.hasOwnProperty(t.id)) {
        t.schoolNo = updatedMap[t.id];
        updatedCount++;
      }
    });
  }

  // 2. window.teachers යාවත්කාලීන කිරීම (වෙනම පිටපතක් නම්)
  if (Array.isArray(window.teachers) && window.teachers !== teachers) {
    window.teachers.forEach(t => {
      if (t && updatedMap.hasOwnProperty(t.id)) {
        t.schoolNo = updatedMap[t.id];
      }
    });
  } else if (typeof teachers !== "undefined") {
    window.teachers = teachers;
  }

  // 3. window.schoolTeachers යාවත්කාලීන කිරීම
  if (Array.isArray(window.schoolTeachers)) {
    window.schoolTeachers.forEach(t => {
      if (t && updatedMap.hasOwnProperty(t.id)) {
        t.schoolNo = updatedMap[t.id];
      }
    });
  }

  // 4. LocalStorage සහ Cloud (ඇත්නම්) වෙත සුරැකීම
  if (typeof saveAllToStorage === "function") saveAllToStorage();
  if (typeof saveToFirebase === "function") saveToFirebase();
  if (typeof syncDataToCloud === "function") syncDataToCloud();

  // 5. තිරයේ ඇති සියලුම වගු සහ Dropdowns නැවත පූරණය (Refresh) කිරීම
  if (typeof renderTeachersMasterList === "function") renderTeachersMasterList();
  if (typeof populateClassTeacherSelect === "function") populateClassTeacherSelect();
  if (typeof handleGradeFilterTypeChange === "function") handleGradeFilterTypeChange();

  closeSchoolNoManagerModal();
  alert(`සාර්ථකයි! ගුරුවරුන් ${updatedCount} දෙනෙකුගේ පාසල් අංක යාවත්කාලීන කරන ලදි.`);
}
    */
    // =========================================================================
    // TEACHERS BULK UPLOAD & CSV TEMPLATE ENGINE
    // =========================================================================
   // 1. Template එක බාගත කිරීම (Excel එකට Text ලෙස බලකිරීම සඳහා ="..." යොදා ඇත)

// =========================================================================
    // TEACHERS BULK UPLOAD & CSV TEMPLATE (WITH SCHOOL NO SUPPORT)
    // =========================================================================

   // 1. Template එක බාගත කිරීම
    function downloadTeacherCSVTemplate() {
      const headers = "SchoolNo,Name,Phone,Subject,Sections,AllowOver35,IsExempt";
      const sampleRow1 = `01,කමල් පෙරේරා,0712345671,ICT,"${currentGradeGroups()[0]?.label || "All"}",No,No`;
      const sampleRow2 = `02,සුනිල් ශාන්ත,0712345672,Music,"${currentGradeGroups().slice(0,2).map(g=>g.label).join(", ") || "All"}",No,No`;
      const sampleRow3 = "=\"03\",මාලිනී ෆොන්සේකා,=\"0712345673\",Science,All,Yes,No";

      const csvContent = "\uFEFF" + [headers, sampleRow1, sampleRow2, sampleRow3].join("\n");
      const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.setAttribute("download", "Teachers_Upload_Template.csv");
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    }

    // 2. File Dialog එක විවෘත කිරීම (HTML එකේ input එක නොමැති වුවද ස්වයංක්‍රීයව සාදා ගනී)
    function triggerTeacherCSVUpload() {
      let input = document.getElementById("teacherCsvFileInput");
      if (!input) {
        input = document.createElement("input");
        input.type = "file";
        input.id = "teacherCsvFileInput";
        input.accept = ".csv, text/csv";
        input.style.display = "none";
        document.body.appendChild(input);
      }
      input.value = "";
      input.onchange = handleTeacherCSVUpload;
      input.click();
    }

    // 3. CSV පේළි කියවීමේ ශ්‍රිතය (Embedded CSV Parser)
    function parseCSVLine(textLine, delimiter = ',') {
      const result = [];
      let cur = '';
      let inQuotes = false;
      for (let i = 0; i < textLine.length; i++) {
        const char = textLine[i];
        if (char === '"') {
          inQuotes = !inQuotes;
        } else if (char === delimiter && !inQuotes) {
          result.push(cur.trim());
          cur = '';
        } else {
          cur += char;
        }
      }
      result.push(cur.trim());
      return result.map(v => v.replace(/^"|"$/g, '').trim());
    }

    // 4. Excel මඟින් Date එකක් බවට හැරවූ අංශ යථා තත්ත්වයට පත් කිරීම
    function sanitizeExcelSection(raw) {
      if (!raw) return null;
      let s = raw.trim().replace(/^[="'\s]+|[="'\s]+$/g, '').trim();

      if (/^all$/i.test(s) || s === "සියල්ල") return "All";
      if(currentGradeGroups().some(g=>g.label===s)) return s;
      if (/^(grade|sec|section)?\s*1[-_ ]5$/i.test(s) || s === "1 to 5") return "1-5";
      if (/^(grade|sec|section)?\s*6[-_ ]7$/i.test(s) || s === "6 to 7") return "6-7";
      if (/^(grade|sec|section)?\s*8[-_ ]11$/i.test(s) || s === "8 to 11") return "8-11";
      if (/^(grade|sec|section)?\s*12[-_ ]13$/i.test(s) || s === "12 to 13") return "12-13";

      // Excel Date Strings Recovery (1-May, 6-Jul, 8-Nov ආදිය 1-5, 6-7, 8-11 බවට හැරවීම)
      if (/^(0?1[-/]0?5|0?5[-/]0?1|0?1[- ]?may|0?5[- ]?jan)/i.test(s) || /[-/]0?5[-/]0?1|[-/]0?1[-/]0?5/.test(s)) return "1-5";
      if (/^(0?6[-/]0?7|0?7[-/]0?6|0?6[- ]?jul|0?7[- ]?jun)/i.test(s) || /[-/]0?7[-/]0?6|[-/]0?6[-/]0?7/.test(s)) return "6-7";
      if (/^(0?8[-/]11|11[-/]0?8|0?8[- ]?nov|11[- ]?aug)/i.test(s) || /[-/]11[-/]0?8|[-/]0?8[-/]11/.test(s)) return "8-11";
      if (/^(12[-/]13|13[-/]12|12[- ]?dec|13[- ]?dec)/i.test(s) || /[-/]12[-/]13|[-/]13[-/]12/.test(s)) return "12-13";

      return null;
    }

    // 5. CSV Upload පාලනය සහ දත්ත පද්ධතියට ඇතුළත් කිරීම
    function handleTeacherCSVUpload(event) {
      const file = event.target ? event.target.files[0] : null;
      if (!file) return;

      const reader = new FileReader();
      reader.onload = function(e) {
        try {
          const content = e.target.result;
          const lines = content.split(/\r?\n/).map(l => l.trim()).filter(l => l.length > 0);

          if (lines.length <= 1) {
            alert("CSV ගොනුවේ ගුරු විස්තර කිසිවක් හමු නොවීය.");
            return;
          }

          // කොමා (,) හෝ Semicolon (;) Delimiter එක ස්වයංක්‍රීයව හඳුනාගැනීම
          const firstLine = lines[0];
          const delimiter = (firstLine.includes(';') && !firstLine.includes(',')) ? ';' : ',';

          // Header පේළිය හඳුනාගැනීම
          const headerCols = parseCSVLine(lines[0], delimiter).map(h => h.replace(/^[="'\s]+|[="'\s]+$/g, '').toLowerCase());

          let colIdx = {
            schoolNo: headerCols.findIndex(h => h.includes("school") || h.includes("no") || h.includes("අංක")),
            name: headerCols.findIndex(h => h.includes("name") || h.includes("නම")),
            phone: headerCols.findIndex(h => h.includes("phone") || h.includes("whatsapp") || h.includes("දුරකථන")),
            subject: headerCols.findIndex(h => h.includes("subject") || h.includes("විෂය")),
            sections: headerCols.findIndex(h => h.includes("section") || h.includes("අංශ")),
            allowOver35: headerCols.findIndex(h => h.includes("over35") || h.includes("35")),
            isExempt: headerCols.findIndex(h => h.includes("exempt") || h.includes("නිදහස්"))
          };

          // Header හමු නොවූ විට තීරු අනුපිළිවෙළට අනුව සැකසීම
          if (colIdx.name === -1) {
            if (headerCols.length >= 7) {
              colIdx = { schoolNo: 0, name: 1, phone: 2, subject: 3, sections: 4, allowOver35: 5, isExempt: 6 };
            } else {
              colIdx = { schoolNo: -1, name: 0, phone: 1, subject: 2, sections: 3, allowOver35: 4, isExempt: 5 };
            }
          }

          const cleanVal = (cols, idx) => (idx !== -1 && cols && cols[idx] !== undefined) ? cols[idx].replace(/^[="'\s]+|[="'\s]+$/g, '').trim() : "";

          let maxId = 0;
          teachers.forEach(t => {
            const num = parseInt(String(t.id).replace(/\D/g, ''));
            if (!isNaN(num) && num > maxId) maxId = num;
          });

          let validTeachersToAdd = [];
          let errorReport = [];

          for (let i = 1; i < lines.length; i++) {
            const rowNumber = i + 1;
            const cols = parseCSVLine(lines[i], delimiter);
            if (cols.length < 2) continue;

            const schoolNo = cleanVal(cols, colIdx.schoolNo);
            const name = cleanVal(cols, colIdx.name);
            let phone = cleanVal(cols, colIdx.phone).replace(/[\s\-]/g, '');
            const subject = cleanVal(cols, colIdx.subject);
            const sectionsRaw = cleanVal(cols, colIdx.sections) || "All";
            const allowOver35Raw = cleanVal(cols, colIdx.allowOver35) || "No";
            const isExemptRaw = cleanVal(cols, colIdx.isExempt) || "No";

            if (!name) {
              errorReport.push(`පේළිය ${rowNumber}: ගුරු නම හිස්ව පවතී.`);
              continue;
            }

            if (!subject) {
              errorReport.push(`පේළිය ${rowNumber} (${name}): ප්‍රධාන විෂය හිස්ව පවතී.`);
              continue;
            }

            // දත්ත සමුදායේ (Curriculum) විෂය පවතීදැයි පරීක්ෂා කිරීම (Strict Subject Validation)
            const subjectExists = curriculumSubjects.some(cs => cs.subject.trim().toLowerCase() === subject.toLowerCase());
            if (!subjectExists) {
              errorReport.push(`පේළිය ${rowNumber} (${name}): '${subject}' නමින් විෂයක් පද්ධතියේ විෂය නිර්දේශය (Curriculum) තුළ නොමැත.`);
              continue;
            }

            // Duplicate Check
            const isDuplicate = teachers.some(t => t.name.trim().toLowerCase() === name.toLowerCase()) ||
                                validTeachersToAdd.some(t => t.name.trim().toLowerCase() === name.toLowerCase());
            if (isDuplicate) {
              errorReport.push(`පේළිය ${rowNumber} (${name}): මෙම නමින් ගුරුවරයෙකු දැනටමත් ලියාපදිංචි කර ඇත.`);
              continue;
            }

            // Phone Number (අංකය හිස් වුවද හෝ වැරදි ආකෘතියක තිබුණද Upload එක නොනවත්වා හිස් කරයි)
            if (phone) {
              if (/^(n\/?a|none|no|-)$/i.test(phone)) {
                phone = "";
              } else {
                if (/^7\d{8}$/.test(phone)) phone = "0" + phone;
                const isValidPhone = /^(07\d{8}|947\d{8})$/.test(phone);
                if (!isValidPhone) phone = "";
              }
            }

            // Sections Validation
            let sections = [];
            if (sectionsRaw.toLowerCase() === "all" || sectionsRaw === "සියල්ල") {
              sections = ["All"];
            } else {
              const rawParts = sectionsRaw.split(/[,;|]/).map(s => s.trim()).filter(Boolean);
              for (let part of rawParts) {
                const cleanSec = sanitizeExcelSection(part);
                if (cleanSec && currentGradeGroups().some(g=>g.label===cleanSec) && !sections.includes(cleanSec)) {
                  sections.push(cleanSec);
                }
              }
              if (rawParts.some(part=>!currentGradeGroups().some(g=>g.label===sanitizeExcelSection(part))) || sections.length===0) { errorReport.push(`Row ${rowNumber}: Invalid grade group. Use current group labels.`); continue; }
            }

            const allowOver35 = ["yes", "true", "1", "ඔව්"].includes(allowOver35Raw.toLowerCase());
            const isExempt = ["yes", "true", "1", "ඔව්"].includes(isExemptRaw.toLowerCase());

            maxId++;
            const teacherId = "T" + String(maxId).padStart(2, '0');

            validTeachersToAdd.push({
              id: teacherId,
              schoolNo: schoolNo,
              name: name,
              phone: phone,
              subject: subject,
              sections: sections,
              leaveStatus: "present",
              isExempt: isExempt,
              allowOver35: allowOver35
            });
          }

          if (errorReport.length > 0) {
            const showCount = Math.min(errorReport.length, 5);
            const errSummary = errorReport.slice(0, showCount).join("\n• ");
            const moreCount = errorReport.length - showCount;
            alert(`⚠️ පහත පේළි මඟහරින ලදි:\n\n• ${errSummary}${moreCount > 0 ? `\n...සහ තවත් ගැටලු ${moreCount} ක්` : ''}`);
          }

          if (validTeachersToAdd.length > 0) {
            teachers.push(...validTeachersToAdd);
            saveAllToStorage();
            renderTeachersMasterList();
            renderGradeToggles();
            populateClassTeacherSelect();
            renderReliefAttendance();
            alert(`✅ සාර්ථකයි! පාසල් අංක සහිතව ගුරුවරුන් ${validTeachersToAdd.length} දෙනෙකු පද්ධතියට එක් කරන ලදි.`);
          } else if (errorReport.length === 0) {
            alert("ගොනුවේ කිසිදු නව ගුරු වාර්තාවක් හමු නොවීය.");
          }
        } catch (err) {
          console.error("CSV Upload Error:", err);
          alert("CSV ගොනුව කියවීමේදී දෝෂයක් හටගැනිණි.");
        }
      };

      reader.readAsText(file, "UTF-8");
    }
    
    
   
// =========================================================================
    // EXPORT ALL CURRENT TEACHERS TO CSV
    // =========================================================================
    function exportTeachersToCSV() {
      if (!teachers || teachers.length === 0) {
        alert("බාගත කිරීමට ගුරු විස්තර කිසිවක් පද්ධතියේ නොමැත.");
        return;
      }

      // තීරු ශීර්ෂ (Headers)
      const headers = ["Teacher ID", "Name", "WhatsApp Phone", "Main Subject", "Sections", "Weekly Workload", "Allow Over 35", "Relief Exempt"];
      const rows = [];

      teachers.forEach(t => {
        const id = t.id || "";
        const name = `"${(t.name || "").replace(/"/g, '""')}"`;
        
        // Excel මඟින් මුල බිංදුව හැලීම වැළැක්වීමට ="07XXXXXXXX" ලෙස සකසයි
        const phone = t.phone ? `="${t.phone}"` : `"-"`;
        const subject = `"${(t.subject || "").replace(/"/g, '""')}"`;
        
        // Excel මඟින් දිනයක් බවට පත් කිරීම වැළැක්වීමට ="8-11" ලෙස සකසයි
        const sectionsStr = Array.isArray(t.sections) ? t.sections.join(", ") : (t.sections || "All");
        const sections = `="${sectionsStr}"`;
        
        // සතිපතා කාලච්ඡේද ගණන
        const load = typeof calculateTeacherWeeklyWorkload === "function" ? calculateTeacherWeeklyWorkload(t.id) : 0;
        const allowOver35 = t.allowOver35 ? "Yes" : "No";
        const isExempt = t.isExempt ? "Yes" : "No";

        rows.push([id, name, phone, subject, sections, `${load} / 35`, allowOver35, isExempt].join(","));
      });

      // සිංහල යුනිකෝඩ් නිවැරදිව පෙන්වීමට UTF-8 BOM (\uFEFF)
      const csvContent = "\uFEFF" + [headers.join(","), ...rows].join("\n");
      const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
      const link = document.createElement("a");
      const today = new Date().toISOString().slice(0, 10);
      
      link.href = URL.createObjectURL(blob);
      link.setAttribute("download", `Teachers_Master_List_${today}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    }

    

// =========================================================================
    // TOGGLE ALL SECTIONS CHECKBOX CONTROLLER
    // =========================================================================

// =========================================================================
    // STRICT SECTION-BASED TEACHER SUBJECT CONTROLLER
    // =========================================================================

    // 1. පෝරමයේ දැනට සලකුණු කර ඇති අංශ නිවැරදිව ලබාගැනීම
    function getSelectedTeacherSections() {
      const allChk = document.querySelector(".tch-sec-chk-all") || document.getElementById("tchSecAll");
      const sectionChks = document.querySelectorAll(".tch-sec-chk:checked");
      
      // විශේෂිත අංශ තෝරා ඇත්නම් ඒවා පමණක් ලබාගනී
      if (sectionChks.length > 0) {
        return Array.from(sectionChks).map(chk => chk.value.trim());
      }
      
      // "සියල්ල (All)" තෝරා ඇත්නම් පමණක් "All" ලබාදේ
      if (allChk && allChk.checked) {
        return ["All"];
      }

      // කිසිවක් තෝරා නැත
      return [];
    }

    // 2. විෂයක් අදාළ අංශයට අයත් දැයි තහවුරු කිරීමේ Helper ශ්‍රිතය
    function isSubjectInSpecificSection(cs, selectedSections) { return !!cs && (selectedSections.includes('All') || selectedSections.includes(getSectionOfGrade(cs.grade))); }

    // 3. තෝරාගත් අංශයට පමණක් අදාළ විෂයන් Dropdown එකට පිරවීම
    function populateTeacherSubjectDropdown() {
      const first=document.getElementById('newTeacherSubjectSelect'), second=document.getElementById('newTeacherSubject2Select'); if(!first||!second)return;
      const sections=getSelectedTeacherSections(), a=first.value,b=second.value;
      const options=[...new Set((curriculumSubjects||[]).filter(c=>isSubjectInSpecificSection(c,sections)).map(c=>c.subject).filter(Boolean))].sort(v7Collator.compare);
      first.replaceChildren(new Option('-- 1ST Subject --',''),...options.map(s=>new Option(s,s))); first.value=options.includes(a)?a:'';
      const rest=options.filter(s=>cleanSubjectKey(s)!==cleanSubjectKey(first.value));
      second.replaceChildren(new Option('None — Optional',''),...rest.map(s=>new Option(s,s))); second.value=rest.includes(b)&&first.value?b:'';
      first.disabled=!options.length; second.disabled=!first.value;
    }

    // 4. "සියල්ල (All)" Checkbox වෙනස් වන විට
    function toggleAllSectionsCheckbox(master) {
      const allChk = master || document.querySelector(".tch-sec-chk-all") || document.getElementById("tchSecAll");
      const sectionChks = document.querySelectorAll(".tch-sec-chk");

      if (allChk && allChk.checked) {
        sectionChks.forEach(chk => { chk.checked = false; });
      }

      // විෂය Dropdown එක අලුත් කිරීම
      populateTeacherSubjectDropdown();
    }

    // 5. තනි අංශ Checkboxes (1-5, 6-7, 8-11, 12-13) වෙනස් වන විට
    function onTeacherSectionCheckboxesChange(target) {
      const allChk = document.querySelector(".tch-sec-chk-all") || document.getElementById("tchSecAll");
      const sectionChks = document.querySelectorAll(".tch-sec-chk");

      if (target && target.checked && allChk) {
        allChk.checked = false;
      }

      // සියලු තනි අංශ Uncheck කළහොත් ස්වයංක්‍රීයව කිසිවක් තෝරා නොමැති තත්ත්වයට පත් වේ
      populateTeacherSubjectDropdown();
    }

    window.getSelectedTeacherSections = getSelectedTeacherSections;
    window.isSubjectInSpecificSection = isSubjectInSpecificSection;
    window.populateTeacherSubjectDropdown = populateTeacherSubjectDropdown;
    window.toggleAllSectionsCheckbox = toggleAllSectionsCheckbox;
    window.onTeacherSectionCheckboxesChange = onTeacherSectionCheckboxesChange;

    


// =========================================================================
    // SORT TEACHERS BY SCHOOL NUMBER (EMPTY NUMBERS TO BOTTOM)
    // =========================================================================
    function sortTeachersBySchoolNo() {
      if (!teachers || teachers.length === 0) {
        alert("පෙළගැස්වීමට ගුරුවරුන් පද්ධතියේ නොමැත.");
        return;
      }

      teachers.sort((a, b) => {
        const noA = (a.schoolNo || "").trim();
        const noB = (b.schoolNo || "").trim();

        // 1. අංක නොමැති (හිස්) අය ලැයිස්තුවේ අවසානයට යැවීම
        if (!noA && !noB) return 0;
        if (!noA) return 1;
        if (!noB) return -1;

        // 2. ස්වභාවික සංඛ්‍යාත්මක පෙළගැස්ම (Natural numeric sort: 1, 2, 05, 10, 100...)
        return noA.localeCompare(noB, undefined, { numeric: true, sensitivity: 'base' });
      });

      // වෙනස් වූ පිළිවෙළ LocalStorage සහ Firebase වෙත සුරැකීම
      saveAllToStorage();
      
      // තිරයේ ලැයිස්තුව නැවත පෙන්වීම
      renderTeachersMasterList();
      populateClassTeacherSelect();
      renderReliefAttendance();

      alert("ගුරුවරුන් පාසල් අංකය අනුව සාර්ථකව පෙළගස්වන ලදි! (අංක රහිත අය ලැයිස්තුවේ අවසානයට යොමු කරන ලදි)");
    }

    // =========================================================================
    // 10. CURRICULUM MANAGEMENT
    // =========================================================================


function toggleSelectAllCurriculumGrades(masterChk) {
      document.querySelectorAll(".curriculum-grade-chk").forEach(chk => {
        chk.checked = masterChk.checked;
      });
    }

    function populateCurriculumGradesDropdown() {
      const filterSel = document.getElementById("curriculumFilterGradeSelect");
      if (filterSel) {
        const curFilterVal = filterSel.value;
        filterSel.innerHTML = '<option value="All">සියලුම ශ්‍රේණි (All)</option>';
        gradeSettings.filter(g => g.enabled).forEach(g => {
          filterSel.innerHTML += `<option value="${g.grade}">Grade ${g.grade}</option>`;
        });
        filterSel.value = [...filterSel.options].some(o=>o.value===curFilterVal) ? curFilterVal : "All";
      }

      const container = document.getElementById("curriculumGradesCheckboxContainer");
      if (container) {
        const selectedGrades=new Set([...container.querySelectorAll("input:checked")].map(el=>el.value));
        container.innerHTML = "";
        gradeSettings.filter(g => g.enabled).forEach(g => {
          container.innerHTML += `
            <label class="flex items-center gap-1.5 text-xs font-bold text-slate-700 cursor-pointer bg-slate-50 hover:bg-indigo-50 px-2.5 py-1.5 rounded-lg border border-slate-200 transition">
              <input type="checkbox" value="${g.grade}" ${selectedGrades.has(String(g.grade))?"checked":""} class="curriculum-grade-chk w-4 h-4 text-indigo-600 rounded">
              <span>Grade ${g.grade}</span>
            </label>
          `;
        });
      }
    }

// V3.2: preserve ordinary assignment references on subject rename; reject ambiguous migrations.
function v32SubjectClasses(cs) { return schoolClasses.filter(c=>cleanGradeNum(c.grade)===cleanGradeNum(cs.grade)); }
function v32SubjectRefs(cs) {
  const key=cleanSubjectKey(cs.subject), classes=v32SubjectClasses(cs);
  const slots=masterSchedule.filter(s=>classes.some(c=>advClass(s.classId)===c) && (cleanSubjectKey(s.subject)===key || Object.values(s.basketItems||{}).some(b=>cleanSubjectKey(b.subject)===key)));
  const advanced=classes.some(c=>c.advancedTeacherRules?.[key]?.enabled || (c.combinedSubjectGroups?.[key] && c.combinedSubjectGroups[key]!=="none")) || (window.combinedCurriculumSubjects||[]).some(b=>cleanGradeNum(b.grade)===cleanGradeNum(cs.grade) && (b.subjects||[]).some(x=>cleanSubjectKey(x)===key)) || slots.some(s=>s.isBasket||s.combinedSubjectId||advSlotGroups(s).length);
  const gradeSlots=gradeMasterSchedule.filter(s=>cleanGradeNum(s.grade)===cleanGradeNum(cs.grade)&&cleanSubjectKey(s.subject)===key);
  const assigned=classes.some(c=>getAssignedTeacherIdForClass(c,cs.subject)) || advIds(cs.teacherIds).length>0;
  return {classes,slots,gradeSlots,advanced,assigned};
}
function v32RenameSubject(cs,name,refs) {
  const old=cleanSubjectKey(cs.subject), next=cleanSubjectKey(name);
  const memory={...(window.classSubjectAllocations||{})};
  const backup={...v3ReadAllocations()};
  for(const c of refs.classes){
    const ids=new Set([c.id,c.name].filter(Boolean));
    for(const id of ids){for(const map of [memory,backup]){
      const from=[`${id}___${old}`,makeAllocKey(id,old)], to=[`${id}___${next}`,makeAllocKey(id,next)];
      if(old!==next && from.some(k=>Object.hasOwn(map,k)) && to.some(k=>Object.hasOwn(map,k)&&!from.includes(k)))throw Error('Existing allocation for the new subject name. Review assignments first.');
    }}
    if(old!==next && c.subjectTeachers && Object.hasOwn(c.subjectTeachers,next))throw Error('Existing class assignment for the new subject name.');
  }
  if(old!==next)for(const c of refs.classes){
    for(const map of [memory,backup])for(const id of new Set([c.id,c.name].filter(Boolean))){
      const from=[`${id}___${old}`,makeAllocKey(id,old)], to=[`${id}___${next}`,makeAllocKey(id,next)];
      const value=from.map(k=>map[k]).find(v=>v!==undefined); if(value!==undefined){from.forEach(k=>delete map[k]);to.forEach(k=>map[k]=value);}
    }
    for(const field of ['subjectTeachers','advancedTeacherRules','combinedSubjectGroups']){const m=c[field];if(m&&Object.hasOwn(m,old)){m[next]=m[old];delete m[old];}}
  }
  for(const slot of [...refs.slots,...refs.gradeSlots])slot.subject=name;
  window.classSubjectAllocations={...backup,...memory};
  localStorage.setItem('sch_permanent_allocations_v1',JSON.stringify(window.classSubjectAllocations));v3AllocationRaw=undefined;
}
function v32RefreshClassDependents(){renderCurriculumTable();renderGradeMasterGrid();renderIndividualTeacherSchedule();}
function v32AddClassApplicability(cls){for(const cs of curriculumSubjects){if(cleanGradeNum(cs.grade)===cleanGradeNum(cls.grade)&&Array.isArray(cs.applicableClassIds)&&cs.applicableClassIds.length&&!cs.applicableClassIds.includes(cls.id))cs.applicableClassIds.push(cls.id);}}
function v32ClassHasRefs(c){return masterSchedule.some(s=>advClass(s.classId)===c)||Object.keys(c.subjectTeachers||{}).length||Object.keys(c.advancedTeacherRules||{}).length||Object.keys(c.combinedSubjectGroups||{}).length||curriculumSubjects.some(cs=>v32SubjectClasses(cs).includes(c)&&getAssignedTeacherIdForClass(c,cs.subject))||(window.combinedCurriculumSubjects||[]).some(b=>(b.targetClassIds||[]).some(id=>advClass(id)===c));}

    function handleSaveCurriculumSubject(e) {
      e.preventDefault();
      const editId = document.getElementById("curriculumEditId").value;
      const subject = document.getElementById("curriculumSubjectName").value.trim();
      const maxWeekly = parseInt(document.getElementById("curriculumMaxPeriods").value);

      const checkedGrades = Array.from(document.querySelectorAll(".curriculum-grade-chk:checked")).map(c => parseInt(c.value));
      if (checkedGrades.length === 0) {
        alert("කරුණාකර අවම වශයෙන් එක් ශ්‍රේණියක්වත් තෝරන්න.");
        return;
      }

      // 🔴 1. selectedPeriodType මෙතැනදී නිර්වචනය කරන්න
  const pTypeSelect = document.getElementById("curriculumPeriodTypeSelect");
  const selectedPeriodType = pTypeSelect ? pTypeSelect.value : "SINGLE";
      
      if (editId) {
        // Edit mode - updates the specific subject record
        const existing = curriculumSubjects.find(cs => cs.id === editId);
        if (existing) {
          const selectedGrade = checkedGrades[0];
          const isDuplicate = curriculumSubjects.some(cs => cs.id !== editId && cs.grade === selectedGrade && cs.subject.trim().toLowerCase() === subject.toLowerCase());
          if (isDuplicate) {
            alert(`Grade ${selectedGrade} සඳහා '${subject}' විෂය දැනටමත් පවතී.`);
            return;
          }
          const refs=v32SubjectRefs(existing);
          const nextMode=document.getElementById('curriculumTeacherMode').value;
          if(nextMode!==(existing.teacherMode||'SINGLE') && refs.classes.some(c=>advRule(c,existing.subject)?.enabled)){alert('Remove or review existing advanced teacher assignments before changing Teacher Type.');return;}
          const moved=cleanGradeNum(existing.grade)!==selectedGrade;
          const renamed=existing.subject!==subject;
          if(moved&&(refs.assigned||refs.slots.length||refs.gradeSlots.length||refs.advanced||(existing.applicableClassIds||[]).length)){alert('This subject has existing assignments or periods. Clear them before moving it to another grade.');return;}
          if(renamed&&refs.advanced){alert('This subject uses combined or advanced teaching. Review and remove those rules before renaming.');return;}
          if(renamed&&!moved){try{v32RenameSubject(existing,subject,refs);}catch(err){alert(err.message);return;}}
          existing.grade = selectedGrade;
          existing.subject = subject;
          existing.maxWeekly = maxWeekly;
          // 🔴 මෙම පේළිය අනිවාර්යයෙන්ම එක් කරන්න:
    existing.periodType = selectedPeriodType;

    existing.teacherMode = document.getElementById('curriculumTeacherMode').value;
        }
        cancelCurriculumEdit();
      } else {
        // Add mode - adds the subject to ALL checked grades simultaneously
        let addedCount = 0;
        let skippedGrades = [];

        checkedGrades.forEach(grade => {
          const alreadyExists = curriculumSubjects.some(cs => cs.grade === grade && cs.subject.trim().toLowerCase() === subject.toLowerCase());
 if (!alreadyExists) {
            // Dropdown එකෙන් periodType අගය ලබා ගැනීම (නැතහොත් 'SINGLE' ලෙස තැබීම)
            const periodTypeSelect = document.getElementById("curriculumPeriodTypeSelect");
            const selectedPeriodType = periodTypeSelect ? periodTypeSelect.value : "SINGLE";

            curriculumSubjects.push({
              id: "CS" + Date.now().toString().slice(-4) + Math.floor(Math.random() * 1000),
              grade: grade,
              subject: subject,
              maxWeekly: maxWeekly,
              teacherMode: document.getElementById('curriculumTeacherMode').value,

              periodType: selectedPeriodType, // 🔴 මෙම පේළිය අලුතින් එක් කරන්න
              teacherIds: [] // ගුරු හැඳුනුම්පත් අරාව හිස්ව ආරම්භ කිරීම
            });
            addedCount++;
          } else {
            // දැනටමත් විෂය පවතී නම්, එහි periodType එක පමණක් Update කිරීමට අවශ්‍ය නම් මෙතැනටද යෙදිය හැක:
            const existingItem = curriculumSubjects.find(cs => cs.grade === grade && cs.subject === subject);
            if (existingItem) {
              const periodTypeSelect = document.getElementById("curriculumPeriodTypeSelect");
              if (periodTypeSelect) existingItem.periodType = periodTypeSelect.value;
            }

            skippedGrades.push("Grade " + grade);
          }
        });

        document.getElementById("curriculumSubjectName").value = "";
        document.querySelectorAll(".curriculum-grade-chk").forEach(c => c.checked = false);
        const selectAll = document.getElementById("curriculumSelectAllGrades");
        if (selectAll) selectAll.checked = false;

        if (skippedGrades.length > 0) {
          alert(`විෂය එක් කරන ලදි. (${skippedGrades.join(', ')} තුළ මෙම විෂය දැනටමත් තිබූ බැවින් මඟහරින ලදි).`);
        }
      }

      saveAllToStorage();
      renderCurriculumTable();
      onTeacherSectionCheckboxesChange();
      renderGradeMasterGrid();
      renderClassTimetableGrid();
      renderIndividualTeacherSchedule();
    }

    function editCurriculumSubject(id) {
      const cs = curriculumSubjects.find(c => c.id === id);
      if (!cs) return;
      document.getElementById("curriculumEditId").value = cs.id;
      document.getElementById('curriculumTeacherMode').value = cs.teacherMode || 'SINGLE';

      document.getElementById("curriculumSubjectName").value = cs.subject;
      document.getElementById("curriculumMaxPeriods").value = cs.maxWeekly;

      // 🔴 අලුතින් එක් කළ කොටස: පවතින Period Type අගය Dropdown එකට ලබාදීම
  const pTypeSelect = document.getElementById("curriculumPeriodTypeSelect");
  if (pTypeSelect) {
    pTypeSelect.value = cs.periodType || "SINGLE";
  }
      // Uncheck all and check only this record's grade
      document.querySelectorAll(".curriculum-grade-chk").forEach(chk => {
        chk.checked = (parseInt(chk.value) === cs.grade);
      });
      const selectAll = document.getElementById("curriculumSelectAllGrades");
      if (selectAll) selectAll.checked = false;

      document.getElementById("curriculumSubmitBtn").innerHTML = '<i class="fa-solid fa-check"></i> යාවත්කාලීන කරන්න';
      document.getElementById("curriculumCancelEditBtn").classList.remove("hidden");
    }

    function cancelCurriculumEdit() {

      document.getElementById("curriculumTeacherMode").value = "SINGLE";
      document.getElementById("curriculumEditId").value = "";
      document.getElementById("curriculumSubjectName").value = "";
      document.getElementById("curriculumMaxPeriods").value = 5;
      document.querySelectorAll(".curriculum-grade-chk").forEach(chk => chk.checked = false);
      const selectAll = document.getElementById("curriculumSelectAllGrades");
      if (selectAll) selectAll.checked = false;

      document.getElementById("curriculumSubmitBtn").innerHTML = '<i class="fa-solid fa-plus"></i> විෂය එක් කරන්න';
      document.getElementById("curriculumCancelEditBtn").classList.add("hidden");
    }


    // =========================================================================
    // පියවර 2: SUBJECT TEACHERS POOL, CURRICULUM TABLE & DELETE CONTROLLER
    // =========================================================================

    // SyntaxError (Duplicate declaration) වැළැක්වීම සඳහා window object එක භාවිත කර ඇත
    window.currentSubjectCurriculumId = window.currentSubjectCurriculumId || null;
    window.tempAssignedTeacherIds = window.tempAssignedTeacherIds || [];

    // 1. Firebase Object / Array දෝෂ නිරාකරණය කිරීමේ Helper ශ්‍රිතය
    function getNormalizedTeacherIds(teacherIds) {
      if (!teacherIds) return [];
      if (Array.isArray(teacherIds)) return teacherIds.filter(Boolean);
      if (typeof teacherIds === "object") return Object.values(teacherIds).filter(Boolean);
      return [];
    }

    // 2. සෑම විෂයකටම නොවෙනස් වන Unique ID එකක් තහවුරු කිරීම
    function getSubjectUniqueId(cs, fallbackIdx = 0) {
      if (cs.id && cs.id !== "undefined" && String(cs.id).trim().length > 0) {
        return String(cs.id);
      }
      const safeSub = String(cs.subject || "sub").trim().toLowerCase().replace(/[^a-z0-9]/g, "_");
      return `cs_${cs.grade}_${safeSub}_${fallbackIdx}`;
    }

    function ensureCurriculumSubjectIds() {
      if (!curriculumSubjects || !Array.isArray(curriculumSubjects)) return;
      curriculumSubjects.forEach((cs, idx) => {
        cs.id = getSubjectUniqueId(cs, idx);
        cs.teacherIds = getNormalizedTeacherIds(cs.teacherIds);
      });
    }

    // =========================================================================
    // INTELLIGENT TEACHER RESOLVER (RECOVERS TIMETABLE & MASTER DATA)
    // =========================================================================

    function getSubjectUniqueId(cs, fallbackIdx = 0) {
      if (cs.id && cs.id !== "undefined" && String(cs.id).trim().length > 0) {
        return String(cs.id);
      }
      const safeSub = encodeURIComponent(String(cs.subject || "sub").trim()).replace(/%/g, "_");
      return `cs_${cs.grade}_${safeSub}_${fallbackIdx}`;
    }

    // කලින් කාලසටහනෙන්, ගුරු ලැයිස්තුවෙන් සහ Modal එකෙන් ගුරුවරුන් ස්වයංක්‍රීයව ලබාගැනීම
    function resolveTeachersForSubject(cs) {
      if (!cs) return [];
      const assignedTeacherMap = new Map(); // Duplicates වැළැක්වීමට Map එකක් භාවිත වේ

      // 1. Modal එක මඟින් Save කළ ගුරුවරුන් (Saved IDs)
      const directIds = getNormalizedTeacherIds(cs.teacherIds);
      directIds.forEach(id => {
        const t = teachers.find(tch => String(tch.id).trim().toLowerCase() === id.toLowerCase());
        if (t) assignedTeacherMap.set(String(t.id).toLowerCase(), t);
      });

      const targetSub = String(cs.subject || "").trim().toLowerCase();
      const section = typeof getSectionOfGrade === "function" ? getSectionOfGrade(cs.grade) : "All";

      // 2. කලින් පන්ති කාලසටහනේ (masterSchedule) මෙම ශ්‍රේණියට හා විෂයට පවරා ඇති ගුරුවරුන් ස්වයංක්‍රීයව Recovery කිරීම
      if (typeof masterSchedule !== "undefined" && Array.isArray(masterSchedule) && typeof schoolClasses !== "undefined") {
        const gradeClasses = schoolClasses.filter(c => Number(c.grade) === Number(cs.grade)).map(c => c.id);
        masterSchedule.forEach(slot => {
          if (gradeClasses.includes(slot.classId) && slot.subject && String(slot.subject).trim().toLowerCase() === targetSub && slot.teacherId) {
            const t = teachers.find(tch => String(tch.id).trim().toLowerCase() === String(slot.teacherId).trim().toLowerCase());
            if (t) assignedTeacherMap.set(String(t.id).toLowerCase(), t);
          }
        });
      }

      // 3. ගුරු ලැයිස්තුවේ (Teachers) මෙම විෂය උගන්වන ගුරුවරුන්
      teachers.forEach(t => {
        const tSub = String(t.subject || "").trim().toLowerCase();
        const isSubMatch = teacherMatchesSubject(t,targetSub) || (tSub && targetSub && (tSub.includes(targetSub) || targetSub.includes(tSub)));
        const inSec = typeof isTeacherInTargetSection === "function" ? isTeacherInTargetSection(t, section) : true;

        if (isSubMatch && inSec) {
          assignedTeacherMap.set(String(t.id).toLowerCase(), t);
        }
      });

      return Array.from(assignedTeacherMap.values());
    }


    // =========================================================================
    // 100% FAIL-SAFE SUBJECT TEACHERS CONTROLLER & TABLE RENDERER
    // =========================================================================

    window.currentEditingSubject = null;
    window.currentSubjectGrade = null;
    window.currentSubjectName = null;
    window.currentSubjectCurriculumId = null;

   
   
    // =========================================================================
    // BULLETPROOF SECTION CHECKER & TEACHER ASSIGNMENT CONTROLLER
    // =========================================================================

    // 1. ගුරුවරයෙකු අදාළ අංශයට අයත් දැයි නිවැරදිව පරීක්ෂා කරන ශ්‍රිතය
    function isTeacherInTargetSection(teacher, targetSection) {
      if (!teacher || (teacher.sections||[]).includes('NO_GROUP')) return false;
      if (!targetSection || targetSection === "All") return true;

      // ගුරුවරයාට sections සකසා නැතිනම් පෙරනිමියෙන් ඕනෑම අංශයකට වලංගු වේ
      if (!teacher.sections || !Array.isArray(teacher.sections) || teacher.sections.length === 0) {
        return true;
      }

      if (teacher.sections.includes("All")) return true;
      return teacher.sections.some(s => String(s).trim().toLowerCase() === String(targetSection).trim().toLowerCase());
    }


    

    
   

    // 2. Modal එක වැසීම
    function closeSubjectTeachersModal() {
      const modal = document.getElementById("subjectTeachersModal");
      if (modal) modal.classList.add("hidden");
      window.currentEditingSubject = null;
      window.currentSubjectGrade = null;
      window.currentSubjectName = null;
      window.currentSubjectCurriculumId = null;
    }
// =========================================================================
    // FULLY INDEPENDENT CLASS-SUBJECT TEACHER ASSIGNMENT CONTROLLER
    // =========================================================================

// Drop කිරීමේදී හෝ විෂයක් එක් කිරීමේදී පරීක්ෂා කරන කොටස:
function canAssignSubjectToSlot(classId, subjectName) {
  const cls = (schoolClasses || []).find(c => String(c.id).trim() === String(classId).trim());
  if (!cls) return { allowed: false, reason: "පන්තිය හමු නොවීය." };

  const grade = typeof cleanGradeNum === "function" ? cleanGradeNum(cls.grade) : Number(cls.grade);
  const subKey = typeof cleanSubjectKey === "function" ? cleanSubjectKey(subjectName) : subjectName.trim().toLowerCase();

  // විෂය නිර්දේශයේ උපරිම සීමාව (maxWeekly) සොයා ගැනීම
  const cs = (curriculumSubjects || []).find(c => 
    (typeof cleanGradeNum === "function" ? cleanGradeNum(c.grade) : Number(c.grade)) === grade &&
    (typeof cleanSubjectKey === "function" ? cleanSubjectKey(c.subject) : c.subject.trim().toLowerCase()) === subKey
  );

  const maxWeekly = cs ? (Number(cs.maxWeekly) || 0) : 0;

  // දැනට කාලසටහනේ වෙන් කර ඇති ගණන
  const currentCount = (masterSchedule || []).filter(s => 
    String(s.classId).trim().toLowerCase() === String(classId).trim().toLowerCase() &&
    (typeof cleanSubjectKey === "function" ? cleanSubjectKey(s.subject) : s.subject.trim().toLowerCase()) === subKey &&
    !s.isCombined
  ).length;

  if (currentCount >= maxWeekly) {
    return { 
      allowed: false, 
      reason: `'${subjectName}' විෂය සඳහා සතිපතා නියමිත උපරිම කාලච්ඡේද ප්‍රමාණය (${maxWeekly}) දැනටමත් සම්පූර්ණයි!` 
    };
  }

  return { allowed: true };
}
  
// =========================================================================
    // UNASSIGNED CLASSES DETECTOR & CURRICULUM TABLE CONTROLLER
    // =========================================================================

    // 1. සිංහල ZWJ සහ හිස්තැන් ඉවත් කර පිරිසිදු කරන Helper ශ්‍රිතය
    function cleanSubjectKey(str) {
      if (!str) return "";
      return String(str)
        .replace(/[\u200B-\u200D\uFEFF]/g, "") // Invisible characters ඉවත් කිරීම
        .replace(/\s+/g, " ")
        .trim()
        .toLowerCase();
    }

    // 2. ශ්‍රේණි අංකය නිවැරදිව ලබාගැනීම (උදා: "Grade 10", 10, "10" -> 10)
// ආරක්ෂිත cleanGradeNum ශ්‍රිතය
function cleanGradeNum(g) {
  if (g === undefined || g === null) return 0;
  const digits = String(g).replace(/[^0-9]/g, "");
  return digits ? parseInt(digits, 10) : 0;
}

    // ආරක්ෂිත cleanSubjectKey ශ්‍රිතය
function cleanSubjectKey(str) {
  if (!str) return "";
  return String(str).trim().toLowerCase();
}

    // 3. පන්තියකට අදාළ විෂය ගුරුවරයාගේ ID එක ස්ථිරව සොයාගැනීම (Multi-layer Fallback)
let v3AllocationRaw, v3AllocationParsed, v3ReadScope = 0;
function v3ReadAllocations() {
  if (v3ReadScope && v3AllocationRaw !== undefined) return v3AllocationParsed;
  const raw = localStorage.getItem("sch_permanent_allocations_v1") || "{}";
  if (raw !== v3AllocationRaw) {
    const parsed = JSON.parse(raw);
    v3AllocationRaw = raw;
    v3AllocationParsed = parsed;
  }
  return v3AllocationParsed;
}
   function getAssignedTeacherIdForClass(cls, subjectName) {
  if (!cls || !subjectName) return null;

  const subKey = typeof cleanSubjectKey === "function" ? cleanSubjectKey(subjectName) : String(subjectName).trim().toLowerCase();
  const classIdStr = String(cls.id || cls.name || "").trim();
  const classNameStr = String(cls.name || "").trim();
  const gradeNum = typeof cleanGradeNum === "function" ? cleanGradeNum(cls.grade) : Number(cls.grade);

  // ස්ථරය 1: පන්ති වස්තුව (Class Object) තුළම සෘජුව පරීක්ෂාව (ප්‍රධානම ස්ථිර ක්‍රමය)
  if (cls.subjectTeachers && typeof cls.subjectTeachers === "object") {
    const directVal = cls.subjectTeachers[subKey];
    if (directVal !== undefined && directVal !== null) {
      const strVal = String(directVal).trim();
      // 🔴 'EXCLUDED' අගය ඇත්නම් කිසිදු බාධාවකින් තොරව සෘජුවම ලබාදීම
      if (strVal.toUpperCase() === "EXCLUDED") return "EXCLUDED";
      if (strVal !== "") return strVal;
    }
  }

  // ස්ථරය 1.5 (අමතර ආරක්ෂාව): Curriculum Subject එකෙහි applicableClassIds පරීක්ෂාව
  // (Firebase හෝ LocalStorage ප්‍රමාදයකදී වුවද අදාළ නොවන පන්තියක් නම් නිවැරදිව EXCLUDED ලබාදෙයි)
  if (typeof curriculumSubjects !== "undefined" && Array.isArray(curriculumSubjects)) {
    const cs = curriculumSubjects.find(c => 
      (typeof cleanGradeNum === "function" ? cleanGradeNum(c.grade) : Number(c.grade)) === gradeNum &&
      (typeof cleanSubjectKey === "function" ? cleanSubjectKey(c.subject) : String(c.subject).trim().toLowerCase()) === subKey
    );
    if (cs && Array.isArray(cs.applicableClassIds) && cs.applicableClassIds.length > 0) {
      const isIncluded = cs.applicableClassIds.some(id => 
        String(id).trim().toLowerCase() === classIdStr.toLowerCase() || 
        String(id).trim().toLowerCase() === classNameStr.toLowerCase()
      );
      if (!isIncluded) return "EXCLUDED";
    }
  }

  // ස්ථරය 2: LocalStorage Dedicated Backup එකෙන් පරීක්ෂාව
  try {
    const localBackup = v3ReadAllocations();
    const k1 = `${classIdStr}___${subKey}`;
    const k2 = `${classNameStr}___${subKey}`;
    const bVal = localBackup[k1] || localBackup[k2];
    if (bVal) {
      if (String(bVal).trim().toUpperCase() === "EXCLUDED") return "EXCLUDED";
      return bVal;
    }
  } catch (e) {}

  // ස්ථරය 3: window.classSubjectAllocations මතකයෙන්
  if (window.classSubjectAllocations) {
    const k1 = `${classIdStr}___${subKey}`;
    const k2 = `${classNameStr}___${subKey}`;
    const memVal = window.classSubjectAllocations[k1] || window.classSubjectAllocations[k2];
    if (memVal) {
      if (String(memVal).trim().toUpperCase() === "EXCLUDED") return "EXCLUDED";
      return memVal;
    }
  }

  // ස්ථරය 4: masterSchedule කාලසටහන තුළ දැනටමත් ඇත්නම්
  // (පන්තිය Exclude කර ඇත්නම් පැරණි කාලසටහන් දත්ත වලින් ගුරුවරයෙකු ආදේශ වීම වළක්වයි)
  if (typeof masterSchedule !== "undefined" && Array.isArray(masterSchedule)) {
    const slot = masterSchedule.find(s => 
      (String(s.classId) === classIdStr || String(s.classId) === classNameStr) &&
      !s.isBasket && s.subject && (typeof cleanSubjectKey === "function" ? cleanSubjectKey(s.subject) : String(s.subject).trim().toLowerCase()) === subKey && s.teacherId
    );
    if (slot) return slot.teacherId;
  }

  return null;
}

window.getAssignedTeacherIdForClass = getAssignedTeacherIdForClass;
    
    // 4. පන්තිය සහ විෂය අනුව ගුරුවරයාගේ සම්පූර්ණ විස්තර ලබාගැනීම
    function getAssignedTeacherForClassSubject(classId, subjectName) {
      if (!classId || !subjectName) return null;
      const cls = (schoolClasses || []).find(c => String(c.id) === String(classId) || String(c.name) === String(classId));
      if (!cls) return null;

      const teacherId = getAssignedTeacherIdForClass(cls, subjectName);
      if (!teacherId) return null;

      return (teachers || []).find(t => String(t.id).trim().toLowerCase() === String(teacherId).trim().toLowerCase()) || null;
    }

    // 5. විෂයට අදාළව ගුරුවරයෙකු නොමැති පන්ති ලැයිස්තුව ලබාගැනීම

    function getUnassignedClassesForSubject(grade, subjectName) {
  const targetGrade = cleanGradeNum(grade);
  const classesOfGrade = (schoolClasses || []).filter(c => cleanGradeNum(c.grade) === targetGrade);
  const unassignedList = [];
  const subKey = typeof cleanSubjectKey === "function" ? cleanSubjectKey(subjectName) : String(subjectName || "").trim().toLowerCase();

  classesOfGrade.forEach(cls => {
    const teacherId = typeof getAssignedTeacherIdForClass === "function" 
      ? getAssignedTeacherIdForClass(cls, subjectName) 
      : (cls.subjectTeachers ? cls.subjectTeachers[subKey] : null);

    // 🔴 1. මෙම පන්තියට විෂය අදාළ නොවේ (EXCLUDED) නම් Unassigned ලැයිස්තුවට නොගෙන මඟහරියි
    const isExcluded = String(teacherId).trim() === "EXCLUDED" || 
                       (cls.subjectTeachers && cls.subjectTeachers[subKey] === "EXCLUDED");

    if (isExcluded) {
      return; // Skip this class
    }

    const rule=advRule(cls,subjectName);
    if(coreCount(coreSubject(cls,subjectName))>1 && (!rule?.enabled || (rule.mode!=="PARALLEL_MEDIUM" && advIds(advRuleIds(rule)).length!==coreCount(coreSubject(cls,subjectName))))){unassignedList.push(cls);return;}
    if(rule?.enabled){
      if(rule.mode==='PARALLEL_MEDIUM'){if(![0,1,2,3,4].some(d=>advParallelGroups(cls,subjectName,d).length>=2))unassignedList.push(cls);return;}
      const groups=rule.mode==='CO_TEACHING'?[advIds(rule.teacherIds)]:[0,1,2,3,4].map(d=>resolveTeachersForDay(cls,subjectName,d)).filter(a=>a.length);
      if(!groups.length || groups.some(a=>!advRegistered(a)||a.length>3) || (rule.mode==='CO_TEACHING' && groups[0].length<2)) unassignedList.push(cls);
      return;
    }
    // 🔴 2. ගුරුවරයා පද්ධතියේ සැබවින්ම ලියාපදිංචි වී ඇත්දැයි බැලීම
    const teacherExists = teacherId 
      ? (teachers || []).some(t => String(t.id).trim().toLowerCase() === String(teacherId).trim().toLowerCase()) 
      : false;

    if (!teacherExists) {
      unassignedList.push(cls);
    }
  });

  return unassignedList;
}

window.getUnassignedClassesForSubject = getUnassignedClassesForSubject;
  
// =========================================================================
// 4. QUOTA TRAY එකෙන් EXCLUDED විෂයන් ඉවත් කිරීම
// =========================================================================
// (ඔබගේ calculateClassSubjectQuotas ශ්‍රිතයේ හෝ renderSubjectQuotaTray තුළ මෙය ක්‍රියාත්මක වේ)
function isSubjectExcludedForClass(classId, subjectName) {
  const cls = (window.schoolClasses || []).find(c => String(c.id) === String(classId) || String(c.name) === String(classId));
  if (!cls || !cls.subjectTeachers) return false;

  const subKey = typeof cleanSubjectKey === "function" ? cleanSubjectKey(subjectName) : subjectName.trim().toLowerCase();
  return cls.subjectTeachers[subKey] === "EXCLUDED";
}

// Global Window Objects වෙත සම්බන්ධ කිරීම
window.openSubjectTeachersModal = openSubjectTeachersModal;
window.toggleExcludeClass = toggleExcludeClass;
window.saveSubjectTeachersAssignment = saveSubjectTeachersAssignment;
window.getUnassignedClassesForSubject = getUnassignedClassesForSubject;
window.isSubjectExcludedForClass = isSubjectExcludedForClass;
    
// =========================================================================
    // 1. SAVE ASSIGNMENTS WITH PERSISTENT CLUSTER GROUPS
    // =========================================================================

// ආරක්ෂිත makeAllocKey ශ්‍රිතය (ඉහළින් තබන්න)
function makeAllocKey(classId, subject) {
  const c = String(classId || "").trim();
  const s = String(subject || "").trim().toLowerCase();
  return (c + "___" + s).replace(/[^a-zA-Z0-9_\u0D80-\u0DFF]/g, "_");
}

// =========================================================================
    // new version
    // =========================================================================


async function saveSubjectTeachersAssignmentV2() {
  const saveBtn = document.getElementById('btnSaveSubjectTeachersV2');
  if (saveBtn?.disabled) return;
  const advancedSubject = window.currentEditingSubject?.subject;
  if (advancedSubject) {
    const conflict = Array.from(document.querySelectorAll('#subModalClassList > div')).some(row => {
      if(row.dataset.coreManaged)return false;
      const sel=row.querySelector('.sub-teacher-assign-select');
      const cls=advClass(sel?.dataset.classIdentifier);
      const r=advRule(cls,advancedSubject);
      if(!r?.enabled)return false;
      const group=row.querySelector('.sub-cluster-group-select');
      const excluded=row.querySelector('.sub-exclude-class-chk');
      if(excluded?.checked){return (masterSchedule||[]).some(s=>advClass(s.classId)===cls&&(cleanSubjectKey(s.subject)===cleanSubjectKey(advancedSubject)||Object.values(s.basketItems||{}).some(b=>cleanSubjectKey(b.subject)===cleanSubjectKey(advancedSubject))));}
      return (group?.value||'none') !== (cls.combinedSubjectGroups?.[cleanSubjectKey(advancedSubject)]||'none') || advKey(sel.value)!==advKey(getAssignedTeacherIdForClass(cls,advancedSubject));
    });
    if(conflict){alert('Advanced rule සක්‍රිය පන්තියක සාමාන්‍ය ගුරු පැවරුම, Group හෝ Exclude වෙනස් කිරීමට පළමුව Advanced rule අක්‍රිය කරන්න.');return;}
  }
  console.log("🚀 saveSubjectTeachersAssignmentV2 ක්‍රියාත්මක විය!");

  const draft = window.currentEditingSubject;
  const cs = draft && ((curriculumSubjects || []).find(c => String(c.id) === String(draft.id) || (cleanGradeNum(c.grade) === cleanGradeNum(draft.grade) && cleanSubjectKey(c.subject) === cleanSubjectKey(draft.subject))) || draft);
  if (!cs) {
    alert("විෂය දත්ත හඳුනාගත නොහැකි විය. කරුණාකර පිටුව Refresh කරන්න.");
    return;
  }

  const subKey = typeof cleanSubjectKey === "function" ? cleanSubjectKey(cs.subject) : String(cs.subject).trim().toLowerCase();
  const grade = typeof cleanGradeNum === "function" ? cleanGradeNum(cs.grade) : Number(cs.grade);

  let clusterStorage = {};
  try {
    clusterStorage = JSON.parse(localStorage.getItem("sch_cluster_groups_v1") || "{}");
  } catch (e) { clusterStorage = {}; }

  window.classSubjectAllocations = window.classSubjectAllocations || {};
  const assignedTeacherIdsSet = new Set();

  const rows = document.querySelectorAll("#subModalClassList > div");
  if (rows.length === 0) {
    alert("දෝෂයකි: පන්ති ලැයිස්තුව හමු නොවීය.");
    return;
  }

  try { if(corePrepareAssignments(cs,rows)===false){closeSubjectTeachersModal();return;} } catch(e) { alert(e.message); return; }
  const groupedMap = {};
  const standaloneList = [];
  const excludedList = [];

  rows.forEach(row => {
    const groupSel = row.querySelector(".sub-cluster-group-select");
    const teacherSel = row.querySelector(".sub-teacher-assign-select");
    // පේළියේ ඇති Checkbox එක කෙලින්ම හඳුනාගැනීම
    const excludeChk = row.querySelector(".sub-exclude-class-chk");

    if (!groupSel || !teacherSel) return;

    let classIdentifier = (excludeChk && excludeChk.getAttribute("data-class-identifier"))
                       || groupSel.getAttribute("data-class-identifier") 
                       || groupSel.getAttribute("data-class-id")
                       || teacherSel.getAttribute("data-class-identifier");

    if (!classIdentifier) {
      const nameSpan = row.querySelector("span");
      if (nameSpan) classIdentifier = nameSpan.textContent.trim();
    }

    const groupVal = (groupSel.value || "none").trim();
    const teacherId = advIds(teacherSel.value)[0] || null;
    const isExcluded = excludeChk ? Boolean(excludeChk.checked) : false;

    const cls = (schoolClasses || []).find(c => 
      String(c.id).trim().toLowerCase() === String(classIdentifier).trim().toLowerCase() || 
      String(c.name).trim().toLowerCase() === String(classIdentifier).trim().toLowerCase()
    );

    if (!cls) return;

    const rowItem = { cls, classIdentifier: String(cls.id || cls.name).trim(), teacherId, groupVal };

    if (isExcluded) {
      excludedList.push(rowItem);
    } else if (groupVal && groupVal !== "none") {
      if (!groupedMap[groupVal]) groupedMap[groupVal] = [];
      groupedMap[groupVal].push(rowItem);
    } else {
      standaloneList.push(rowItem);
    }
  });

  let debugGroupLog = [];
  let debugSingleLog = [];
  let debugExcludedLog = [];

  // 1. EXCLUDED පන්ති සටහන් කිරීම
  excludedList.forEach(it => {
    const cls = it.cls;
    cls.subjectTeachers = cls.subjectTeachers || {};
    cls.combinedSubjectGroups = cls.combinedSubjectGroups || {};

    const rawKey = `${it.classIdentifier}___${subKey}`;
    const safeKey = typeof makeAllocKey === "function" ? makeAllocKey(it.classIdentifier, subKey) : rawKey;
    const keyId = typeof makeAllocKey === "function" ? makeAllocKey(cls.id, subKey) : `${cls.id}___${subKey}`;
    const keyName = typeof makeAllocKey === "function" ? makeAllocKey(cls.name, subKey) : `${cls.name}___${subKey}`;

    cls.subjectTeachers[subKey] = "EXCLUDED";
    if(cls.advancedTeacherRules)delete cls.advancedTeacherRules[subKey];
    delete cls.combinedSubjectGroups[subKey];
    delete clusterStorage[rawKey];
    delete clusterStorage[safeKey];

    window.classSubjectAllocations[rawKey] = "EXCLUDED";
    window.classSubjectAllocations[safeKey] = "EXCLUDED";
    window.classSubjectAllocations[keyId] = "EXCLUDED";
    window.classSubjectAllocations[keyName] = "EXCLUDED";

    debugExcludedLog.push(cls.name || it.classIdentifier);
  });

  // 2. Groups සුරැකීම
  Object.keys(groupedMap).forEach(grpKey => {
    const groupItems = groupedMap[grpKey];
    let commonTeacherId = null;
    for (let i = groupItems.length - 1; i >= 0; i--) {
      if (groupItems[i].teacherId) {
        commonTeacherId = groupItems[i].teacherId;
        break;
      }
    }

    const groupNames = [];
    groupItems.forEach(it => {
      const cls = it.cls;
      cls.subjectTeachers = cls.subjectTeachers || {};
      cls.combinedSubjectGroups = cls.combinedSubjectGroups || {};

      const rawKey = `${it.classIdentifier}___${subKey}`;
      const safeKey = typeof makeAllocKey === "function" ? makeAllocKey(it.classIdentifier, subKey) : rawKey;

      cls.combinedSubjectGroups[subKey] = grpKey;
      clusterStorage[rawKey] = grpKey;
      clusterStorage[safeKey] = grpKey;

      if (commonTeacherId) {
        cls.subjectTeachers[subKey] = commonTeacherId;
        window.classSubjectAllocations[rawKey] = commonTeacherId;
        window.classSubjectAllocations[safeKey] = commonTeacherId;
        assignedTeacherIdsSet.add(commonTeacherId);
      } else {
        cls.subjectTeachers[subKey] = "NONE";
        window.classSubjectAllocations[rawKey] = "NONE";
        window.classSubjectAllocations[safeKey] = "NONE";
      }
      groupNames.push(cls.name || it.classIdentifier);
    });
    debugGroupLog.push(`${grpKey.replace("group_", "Grp ")}: [${groupNames.join(" + ")}]`);
  });

  // 3. තනි පන්ති සුරැකීම
  standaloneList.forEach(it => {
    const cls = it.cls;
    cls.subjectTeachers = cls.subjectTeachers || {};
    cls.combinedSubjectGroups = cls.combinedSubjectGroups || {};

    const rawKey = `${it.classIdentifier}___${subKey}`;
    const safeKey = typeof makeAllocKey === "function" ? makeAllocKey(it.classIdentifier, subKey) : rawKey;

    delete cls.combinedSubjectGroups[subKey];
    delete clusterStorage[rawKey];
    delete clusterStorage[safeKey];

    if (it.teacherId) {
      cls.subjectTeachers[subKey] = it.teacherId;
      window.classSubjectAllocations[rawKey] = it.teacherId;
      window.classSubjectAllocations[safeKey] = it.teacherId;
      assignedTeacherIdsSet.add(it.teacherId);
      debugSingleLog.push(cls.name || it.classIdentifier);
    } else {
      cls.subjectTeachers[subKey] = "NONE";
      window.classSubjectAllocations[rawKey] = "NONE";
      window.classSubjectAllocations[safeKey] = "NONE";
    }
  });

  try {
    localStorage.setItem("sch_cluster_groups_v1", JSON.stringify(clusterStorage));
    localStorage.setItem("sch_permanent_allocations_v1", JSON.stringify(window.classSubjectAllocations));
  } catch (e) { console.error(e); }

  cs.teacherIds = advIds([...assignedTeacherIdsSet,...(schoolClasses||[]).flatMap(c=>{const r=advRule(c,cs.subject);return cleanGradeNum(c.grade)===cleanGradeNum(cs.grade)&&r?.enabled ? advRuleIds(r) : [];})]);

  // applicableClassIds Sync කිරීම
  const allClassesOfGrade = (schoolClasses || []).filter(c => cleanGradeNum(c.grade) === grade);
  if (excludedList.length > 0) {
    cs.applicableClassIds = allClassesOfGrade
      .filter(c => !excludedList.some(ex => 
        String(ex.cls.id || ex.cls.name).trim().toLowerCase() === String(c.id || c.name).trim().toLowerCase()
      ))
      .map(c => String(c.id || c.name).trim());
  } else {
    cs.applicableClassIds = [];
  }

  // Master Array Update
  const targetCsInArray = (window.curriculumSubjects || []).find(c => 
    String(c.id) === String(cs.id) || 
    (cleanGradeNum(c.grade) === grade && cleanSubjectKey(c.subject) === subKey)
  );
  if (targetCsInArray) {
    targetCsInArray.applicableClassIds = cs.applicableClassIds;
    targetCsInArray.teacherIds = cs.teacherIds;
  }

  // Storage & UI Refresh
  if (saveBtn) saveBtn.disabled = true;
  let persisted;
  try { persisted = await saveAllToStorage(true); }
  catch (error) { alert('Save failed: ' + error.message + '. Retry before leaving.'); return; }
  finally { if (saveBtn) saveBtn.disabled = false; }
  if (typeof renderCurriculumTable === "function") renderCurriculumTable();
  if (typeof renderClassTimetableGrid === "function") renderClassTimetableGrid();
  if (typeof renderIndividualTeacherSchedule === "function") renderIndividualTeacherSchedule();
  if (typeof renderGradeMasterGrid === "function") renderGradeMasterGrid();
  if (typeof renderGradeTimetableGrid === "function") renderGradeTimetableGrid();

  const modal = document.getElementById("subjectTeachersModal");
  if (modal) modal.classList.add("hidden");

  // නව විස්තරාත්මක Alert පණිවිඩය
  let msg = `${persisted === "cloud" ? "Firebase Save successful" : "Saved locally only (Firebase offline)"}! '${cs.subject}' විෂය සැකසුම් සුරකින ලදි.\n\n`;
  if (debugExcludedLog.length > 0) {
    msg += `🚫 අදාළ නොවන ලෙස ඉවත් කළ පන්ති (${debugExcludedLog.length}):\n• ${debugExcludedLog.join(", ")}\n\n`;
  }
  if (debugGroupLog.length > 0) {
    msg += `🔗 ඒකාබද්ධ කාණ්ඩ (Groups):\n• ${debugGroupLog.join("\n• ")}\n\n`;
  }
  if (debugSingleLog.length > 0) {
    msg += `⚪ ගුරුවරුන් පැවරූ තනි පන්ති (${debugSingleLog.length}):\n• ${debugSingleLog.join(", ")}\n\n`;
  }
  if (debugGroupLog.length === 0 && debugSingleLog.length === 0 && debugExcludedLog.length === 0) {
    msg += `කිසිදු පන්තියකට ගුරුවරයෙකු හෝ කාණ්ඩයක් තෝරා නැත.`;
  }

  const unassigned = [...standaloneList, ...Object.values(groupedMap).flat()].filter(it=>advKey(getAssignedTeacherIdForClass(it.cls,cs.subject))==='none');
  if(unassigned.length) msg += `\n\nNo teacher (periods allowed): ${unassigned.map(it=>it.cls.name||it.classIdentifier).join(', ')}`;
  alert(msg);
}

// Window එකට සම්බන්ධ කිරීම
window.saveSubjectTeachersAssignmentV2 = saveSubjectTeachersAssignmentV2;

    
function saveSubjectTeachersAssignment() { return saveSubjectTeachersAssignmentV2(); }

    // =========================================================================
    // BULK ALLOCATION REMOVAL CONTROLLER (GRADE / SUBJECT / ALL)
    // =========================================================================

    // 1. Modal එක විවෘත කිරීම සහ Dropdowns පිරවීම
    function openClearAllocationsModal() {
      const gradeSelect = document.getElementById("clearByGradeSelect");
      const subSelect = document.getElementById("clearBySubjectSelect");

      // Grades Dropdown එක පිරවීම
      if (gradeSelect) {
        gradeSelect.innerHTML = '<option value="">-- ශ්‍රේණිය තෝරන්න --</option>';
        const availableGrades = [...new Set((schoolClasses || []).map(c => cleanGradeNum(c.grade)))].filter(g => g > 0).sort((a, b) => a - b);
        availableGrades.forEach(g => {
          gradeSelect.innerHTML += `<option value="${g}">Grade ${g}</option>`;
        });
      }

      // Subjects Dropdown එක පිරවීම (Unique Subject Names)
      if (subSelect) {
        subSelect.innerHTML = '<option value="">-- විෂය තෝරන්න --</option>';
        const subjectNames = [...new Set((curriculumSubjects || []).map(c => c.subject.trim()))].sort();
        subjectNames.forEach(sub => {
          subSelect.innerHTML += `<option value="${sub}">${sub}</option>`;
        });
      }

      const modal = document.getElementById("clearAllocationsModal");
      if (modal) modal.classList.remove("hidden");
    }

    function closeClearAllocationsModal() {
      const modal = document.getElementById("clearAllocationsModal");
      if (modal) modal.classList.add("hidden");
    }

    // 2. තෝරාගත් ශ්‍රේණියේ සියලු පැවරීම් ඉවත් කිරීම
// V6.1: clear teacher assignments, not teaching periods or curriculum applicability.
function v61ClearTeacherData(grade = null, subject = null) {
  const matchGrade = g => grade === null || cleanGradeNum(g) === grade;
  const matchSubject = s => subject === null || cleanSubjectKey(s) === subject;
  const classes = (schoolClasses || []).filter(c => matchGrade(c.grade));
  const selected = new Set(classes);
  let local = {};
  try { local = JSON.parse(localStorage.getItem('sch_permanent_allocations_v1') || '{}') || {}; } catch(e) {}
  const allocations = {...local,...(window.classSubjectAllocations || {})};
  const aliases = new Set();
  const plans = [];
  for (const cls of classes) {
    const keys = new Set([
      ...(curriculumSubjects || []).filter(cs => cleanGradeNum(cs.grade) === cleanGradeNum(cls.grade)).map(cs => cleanSubjectKey(cs.subject)),
      ...Object.keys(cls.subjectTeachers || {}), ...Object.keys(cls.advancedTeacherRules || {}),
      ...Object.keys(cls.combinedSubjectGroups || {})
    ].map(cleanSubjectKey));
    for (const slot of masterSchedule || []) if (advClass(slot.classId) === cls) {
      const items = Object.values(slot.basketItems || {});
      if (!items.length) keys.add(cleanSubjectKey(slot.subject));
      for (const item of items) keys.add(cleanSubjectKey(item.subject));
    }
    for (const key of keys) {
      if (!key || !matchSubject(key)) continue;
      const ids = [cls.id, cls.name].filter(Boolean);
      const names = ids.flatMap(id => [`${String(id).trim()}___${key}`, makeAllocKey(id,key)]);
      names.forEach(n => aliases.add(n));
      const cs = (curriculumSubjects || []).find(x => cleanGradeNum(x.grade) === cleanGradeNum(cls.grade) && cleanSubjectKey(x.subject) === key);
      const excluded = Object.entries(cls.subjectTeachers || {}).some(([k,v]) => cleanSubjectKey(k) === key && advKey(v) === 'excluded') ||
        advKey(getAssignedTeacherIdForClass(cls,key)) === 'excluded' ||
        (!Object.keys(cls.subjectTeachers || {}).some(k => cleanSubjectKey(k) === key) && names.some(n => advKey(allocations[n]) === 'excluded')) ||
        (Array.isArray(cs?.applicableClassIds) && cs.applicableClassIds.length > 0 && !cs.applicableClassIds.some(id => ids.some(x => advKey(x) === advKey(id))));
      plans.push({cls,key,names,value:excluded?'EXCLUDED':'NONE'});
    }
  }
  // Explicit NONE prevents fallback to stale timetable or cached allocations.
  for (const {cls,key,names,value} of plans) {
    cls.subjectTeachers ||= {};
    for (const old of Object.keys(cls.subjectTeachers)) if (cleanSubjectKey(old) === key) delete cls.subjectTeachers[old];
    cls.subjectTeachers[key] = value;
    for (const old of Object.keys(cls.advancedTeacherRules || {})) if (cleanSubjectKey(old) === key) delete cls.advancedTeacherRules[old];
    for (const name of names) { allocations[name] = value; local[name] = value; }
  }
  // Remove orphaned allocation keys in a full reset; retain exclusion markers.
  if (grade === null && subject === null) for (const map of [allocations,local]) {
    for (const key of Object.keys(map)) if (!aliases.has(key) && advKey(map[key]) !== 'excluded') delete map[key];
  }
  window.classSubjectAllocations = allocations;
  localStorage.setItem('sch_permanent_allocations_v1',JSON.stringify({...local,...allocations}));
  v3AllocationRaw = undefined; v3AllocationParsed = undefined;
  for (const cs of curriculumSubjects || []) if (matchGrade(cs.grade) && matchSubject(cs.subject)) cs.teacherIds = [];
  function clearItem(item) {
    item.teacherId = null; item.teacherIds = [];
    for (const g of Object.values(item.parallelGroups || {})) {
      g.teacherId = null; g.teacherIds = [];
      if (g.dayTeachers) g.dayTeachers = {};
    }
  }
  let changed = 0;
  for (const slot of masterSchedule || []) {
    if (!selected.has(advClass(slot.classId))) continue;
    const items = Object.values(slot.basketItems || {});
    if (items.length) {
      const targets = items.filter(b => matchSubject(b.subject));
      if (!targets.length) continue;
      targets.forEach(clearItem);
      const ids = advIds(items.flatMap(advSlotIds));
      slot.teacherId = ids[0] || null; slot.teacherIds = ids;
      if (targets.length === items.length) clearItem(slot);
      changed++;
    } else if (matchSubject(slot.subject)) { clearItem(slot); changed++; }
  }
  return {changed, assignments:plans.length};
}
let v61ClearRunning = false;
async function v61CommitClear(grade,subject) {
  if (v61ClearRunning) return;
  v61ClearRunning = true;
  try {
    const result = v61ClearTeacherData(grade,subject);
    const saved = await saveAllToStorage(true);
    for (const fn of [renderCurriculumTable,renderClassTimetableGrid,renderIndividualTeacherSchedule,renderGradeTimetableGrid]) if (typeof fn === 'function') fn();
    closeClearAllocationsModal();
    alert(`${saved === 'cloud' ? 'Firebase saved' : 'Saved locally only'}: ගුරු පැවරුම් ඉවත් කරන ලදි.\nකාලච්ඡේද ${result.changed} යාවත්කාලීන විය.\nවිෂයන් සහ Locked periods රඳවා ඇත.`);
  } catch(e) { console.error(e); alert('Clear/save failed: '+e.message+' — Retry before leaving.'); }
  finally { v61ClearRunning = false; }
}
function executeClearByGrade() {
  const grade = cleanGradeNum(document.getElementById('clearByGradeSelect')?.value);
  if (!grade) return alert('කරුණාකර ශ්‍රේණියක් තෝරන්න.');
  if (confirm(`Grade ${grade}: සියලු විෂය ගුරු පැවරුම් (Advanced assignments ඇතුළුව) ඉවත් කරන්නද?`)) return v61CommitClear(grade,null);
}
function executeClearBySubject() {
  const subject = cleanSubjectKey(document.getElementById('clearBySubjectSelect')?.value);
  if (!subject) return alert('කරුණාකර විෂයක් තෝරන්න.');
  if (confirm(`${subject}: සියලු ශ්‍රේණිවල මෙම විෂයේ ගුරු පැවරුම් ඉවත් කරන්නද?`)) return v61CommitClear(null,subject);
}
function executeClearAllAllocations() {
  if (!confirm('සියලු විෂය ගුරු පැවරුම් (Advanced assignments ඇතුළුව) ඉවත් කරන්නද? කාලසටහන් සහ පන්ති කාණ්ඩ රඳවා ඇත.')) return;
  if (prompt("තහවුරු කිරීමට CLEAR ලෙස Type කරන්න:") !== 'CLEAR') return alert('අවලංගු කරන ලදි.');
  return v61CommitClear(null,null);
}

    // Global Window Exports
    window.openClearAllocationsModal = openClearAllocationsModal;
    window.closeClearAllocationsModal = closeClearAllocationsModal;
    window.executeClearByGrade = executeClearByGrade;
    window.executeClearBySubject = executeClearBySubject;
    window.executeClearAllAllocations = executeClearAllAllocations;



// 🔴 1. Modal එක විවෘත කිරීම සහ Checkboxes පිරවීම
function openAdvancedLabModal() {
  const modal = document.getElementById("advancedLabModal");
  if (!modal) return;

  populateLabSubjectCheckboxes();
  populateLabClassCheckboxes();
  renderAdvancedLabsList();
  modal.classList.remove("hidden");
}

function closeAdvancedLabModal() {
  const modal = document.getElementById("advancedLabModal");
  if (modal) modal.classList.add("hidden");
  resetLabForm();
  if (typeof populateLabDropdown === 'function') populateLabDropdown();
  if (typeof renderLabTimetableGrid === 'function') renderLabTimetableGrid();
}

// 🔴 2. පද්ධතියේ දැනට පවතින විෂයන් ලබාගෙන Checkboxes සෑදීම
// 🔴 ඔබගේ DB එකේ ලියාපදිංචි කර ඇති විෂයන් පමණක් සෘජුවම කියවන ශ්‍රිතය
function populateLabSubjectCheckboxes(selectedSubs = []) {
  const container = document.getElementById("labSubjectCheckboxes");
  if (!container) return;
  container.innerHTML = "";

  const subjectSet = new Set();

  // 1. Curriculum Subjects DB එකෙන් විෂයන් කියවීම
  if (Array.isArray(window.curriculumSubjects)) {
    window.curriculumSubjects.forEach(cs => {
      if (cs && cs.subject && typeof cs.subject === 'string') {
        const cleanName = cs.subject.trim();
        if (cleanName) subjectSet.add(cleanName);
      }
    });
  }

  // 2. Combined / Basket Subjects DB එකෙන් කියවීම
  if (Array.isArray(window.combinedCurriculumSubjects)) {
    window.combinedCurriculumSubjects.forEach(comb => {
      if (comb.name) subjectSet.add(comb.name.trim());
      if (Array.isArray(comb.subjects)) {
        comb.subjects.forEach(sub => {
          if (sub && typeof sub === 'string') subjectSet.add(sub.trim());
        });
      }
    });
  }

  // 3. පන්තිවල ගුරුවරුන් පවරා ඇති විෂයන්ගෙන් (Classes DB) කියවීම
  if (Array.isArray(window.schoolClasses)) {
    window.schoolClasses.forEach(cls => {
      if (cls && cls.subjectTeachers && typeof cls.subjectTeachers === 'object') {
        Object.keys(cls.subjectTeachers).forEach(subKey => {
          if (subKey && typeof subKey === 'string') {
            subjectSet.add(subKey.trim());
          }
        });
      }
    });
  }

  // DB එකේ විෂයන් කිසිවක් නැතිනම් පමණක් පණිවිඩයක් පෙන්වයි
  if (subjectSet.size === 0) {
    container.innerHTML = `<span class="text-slate-400 font-bold p-2 col-span-3 text-center">DB එකේ කිසිදු විෂයක් හමු නොවීය. කරුණාකර පළමුව විෂය නිර්දේශය පරීක්ෂා කරන්න.</span>`;
    return;
  }

  // 4. අකාරාදී පිළිවෙළට සකසා Checkboxes නිර්මාණය කිරීම
  Array.from(subjectSet).sort().forEach(subName => {
    // තෝරාගෙන ඇති විෂයක් දැයි නිරවද්‍යව බැලීම (Case-insensitive)
    const isChecked = selectedSubs.some(s => String(s).trim().toLowerCase() === subName.toLowerCase());

    const label = document.createElement("label");
    label.className = "flex items-center gap-1.5 p-1.5 rounded-lg border border-slate-100 hover:bg-slate-50 cursor-pointer font-bold text-slate-700 transition";
    label.innerHTML = `
      <input type="checkbox" value="${subName}" class="lab-subject-chk accent-teal-600 rounded cursor-pointer" ${isChecked ? 'checked' : ''}>
      <span class="truncate text-[11px]" title="${subName}">${subName}</span>
    `;
    container.appendChild(label);
  });
}

// =========================================================================
// 2. ක්ෂණික තේරීම් සහ සහායක ශ්‍රිත (Quick Select Helpers)
// =========================================================================

// A. සියල්ල තෝරන්න / ඉවත් කරන්න (Select All)
function toggleAllClassesInContainer(containerId, isChecked) {
  const container = document.getElementById(containerId);
  if (!container) return;
  const checkboxes = container.querySelectorAll("input[type='checkbox']");
  checkboxes.forEach(cb => cb.checked = isChecked);
}

// B. ශ්‍රේණියක් අනුව පමණක් තේරීම / ඉවත් කිරීම (Grade Wise Toggle)
function toggleGradeClassesInContainer(containerId, gradeNum) {
  const container = document.getElementById(containerId);
  if (!container) return;
  const checkboxes = Array.from(container.querySelectorAll(`input[data-grade='${gradeNum}']`));
  if (checkboxes.length === 0) return;

  // සියල්ල දැනටමත් Checked නම් Uncheck කරයි, නැතහොත් Checked කරයි
  const areAllChecked = checkboxes.every(cb => cb.checked);
  checkboxes.forEach(cb => cb.checked = !areAllChecked);
}

// C. ලැයිස්තුව හිස් කිරීම (Clear)
function clearClassesInContainer(containerId, masterChkId) {
  const container = document.getElementById(containerId);
  if (container) {
    const checkboxes = container.querySelectorAll("input[type='checkbox']");
    checkboxes.forEach(cb => cb.checked = false);
  }
  const masterChk = document.getElementById(masterChkId);
  if (masterChk) masterChk.checked = false;
}

// 🔴 D. ප්‍රමුඛතාව 01 හැර අනෙක් සියල්ල P2 ලෙස තේරීම (Except P1)
function selectP2ExceptP1() {
  // 1. දැනට Priority 1 හි Check කර ඇති පන්ති සොයා ගැනීම
  const p1CheckedBoxes = document.querySelectorAll("#labP1ClassesContainer input.lab-p1-chk:checked");
  const p1SelectedClassIds = new Set(Array.from(p1CheckedBoxes).map(cb => String(cb.value).trim().toLowerCase()));

  // 2. Priority 2 ලැයිස්තුවේ ඇති පන්ති පරීක්ෂා කිරීම
  const p2Boxes = document.querySelectorAll("#labP2ClassesContainer input.lab-p2-chk");
  let selectedCount = 0;

  p2Boxes.forEach(cb => {
    const cid = String(cb.value).trim().toLowerCase();
    // P1 හි නැතිනම් P2 ලෙස Check කරයි, P1 හි ඇත්නම් P2 වෙතින් ඉවත් කරයි (ගැටුම් වැළැක්වීමට)
    if (!p1SelectedClassIds.has(cid)) {
      cb.checked = true;
      selectedCount++;
    } else {
      cb.checked = false;
    }
  });

  const p2MasterChk = document.getElementById("p2SelectAllChk");
  if (p2MasterChk) p2MasterChk.checked = false;

  if (p1SelectedClassIds.size === 0) {
    alert("ℹ️ Priority 1 සඳහා පන්ති තෝරා නැති බැවින්, සියලුම පන්ති Priority 2 ලෙස සලකුණු විය.");
  }
}

// Global Exports
window.populateLabClassCheckboxes = populateLabClassCheckboxes;
window.toggleAllClassesInContainer = toggleAllClassesInContainer;
window.toggleGradeClassesInContainer = toggleGradeClassesInContainer;
window.clearClassesInContainer = clearClassesInContainer;
window.selectP2ExceptP1 = selectP2ExceptP1;

    
// 🔴 3. පන්ති ලැයිස්තුව (P1 සහ P2) Checkboxes ලෙස පිරවීම
// =========================================================================
// 1. පන්ති සහ ශ්‍රේණි Checkbox ලැයිස්තු සැකසීම (Dynamic Class Populator)
// =========================================================================
function populateLabClassCheckboxes(p1Selected = [], p2Selected = []) {
  const p1Container = document.getElementById("labP1ClassesContainer");
  const p2Container = document.getElementById("labP2ClassesContainer");
  const p1ChipsContainer = document.getElementById("p1GradeChipsContainer");

  if (!p1Container || !p2Container) return;

  p1Container.innerHTML = "";
  p2Container.innerHTML = "";
  if (p1ChipsContainer) p1ChipsContainer.innerHTML = "";

  const classes = window.schoolClasses || [];
  if (classes.length === 0) {
    p1Container.innerHTML = `<span class="text-slate-400 text-[11px] col-span-2 text-center p-2">පන්ති හමු නොවීය.</span>`;
    p2Container.innerHTML = `<span class="text-slate-400 text-[11px] col-span-2 text-center p-2">පන්ති හමු නොවීය.</span>`;
    return;
  }

  // 1. පාසලේ ඇති සියලු ශ්‍රේණි හඳුනාගැනීම (උදා: 6, 7, 8, 9, 10, 11...)
  const gradeSet = new Set();
  classes.forEach(c => {
    const rawGrade = c.grade || parseInt(c.name) || parseInt(c.id) || 0;
    if (rawGrade > 0) gradeSet.add(rawGrade);
  });
  const sortedGrades = Array.from(gradeSet).sort((a, b) => a - b);

  // 2. Priority 1 සඳහා ශ්‍රේණි අනුව තේරීමේ බොත්තම් (Grade Chips) සෑදීම
  if (p1ChipsContainer) {
    sortedGrades.forEach(g => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "px-2 py-0.5 bg-emerald-100 hover:bg-emerald-200 text-emerald-900 border border-emerald-300 font-extrabold rounded-md text-[10px] cursor-pointer transition";
      btn.textContent = `Gr ${g}`;
      btn.title = `Grade ${g} පන්ති සියල්ල තෝරන්න / ඉවත් කරන්න`;
      btn.onclick = () => toggleGradeClassesInContainer('labP1ClassesContainer', g);
      p1ChipsContainer.appendChild(btn);
    });
  }

  // 3. එක් එක් පන්තිය සඳහා P1 සහ P2 Checkbox සැකසීම
  classes.forEach(cls => {
    const cid = String(cls.id || cls.name).trim();
    const cName = cls.name ? `${cls.name}` : cid;
    const gradeNum = cls.grade || parseInt(cls.name) || parseInt(cls.id) || 0;

    // P1 Checkbox
    const isP1 = p1Selected.some(c => String(c).trim().toLowerCase() === cid.toLowerCase());
    const p1Label = document.createElement("label");
    p1Label.className = "flex items-center gap-1.5 p-1 rounded-lg hover:bg-emerald-50 cursor-pointer font-bold text-slate-800 text-[11px]";
    p1Label.innerHTML = `
      <input type="checkbox" value="${cid}" data-grade="${gradeNum}" class="lab-p1-chk accent-emerald-600 rounded cursor-pointer" ${isP1 ? 'checked' : ''}>
      <span class="truncate" title="${cName}">${cName}</span>
    `;
    p1Container.appendChild(p1Label);

    // P2 Checkbox
    const isP2 = p2Selected.some(c => String(c).trim().toLowerCase() === cid.toLowerCase());
    const p2Label = document.createElement("label");
    p2Label.className = "flex items-center gap-1.5 p-1 rounded-lg hover:bg-amber-50 cursor-pointer font-bold text-slate-800 text-[11px]";
    p2Label.innerHTML = `
      <input type="checkbox" value="${cid}" data-grade="${gradeNum}" class="lab-p2-chk accent-amber-600 rounded cursor-pointer" ${isP2 ? 'checked' : ''}>
      <span class="truncate" title="${cName}">${cName}</span>
    `;
    p2Container.appendChild(p2Label);
  });
}

// 🔴 4. විද්‍යාගාරය සුරැකීම (Add / Edit)
function saveAdvancedLab() {
  const name = document.getElementById("labInputName").value.trim();
  const capacity = parseInt(document.getElementById("labInputCapacity").value) || 1;
  const editId = document.getElementById("labEditId").value;

  if (!name) {
    alert("කරුණාකර විද්‍යාගාරයේ නම ඇතුළත් කරන්න.");
    return;
  }

  // තෝරාගත් විෂයන්
  const selectedSubjects = Array.from(document.querySelectorAll(".lab-subject-chk:checked")).map(cb => cb.value);
  if (selectedSubjects.length === 0) {
    alert("කරුණාකර මෙම Lab එකට අදාළ විෂයක් හෝ කිහිපයක් තෝරන්න.");
    return;
  }

  // තෝරාගත් P1 සහ P2 පන්ති
  const p1Classes = Array.from(document.querySelectorAll(".lab-p1-chk:checked")).map(cb => cb.value);
  const p2Classes = Array.from(document.querySelectorAll(".lab-p2-chk:checked")).map(cb => cb.value);

  if (!window.schoolLabs) window.schoolLabs = [];

  if (editId) {
    // Edit පවතින Lab එකක්
    const lab = window.schoolLabs.find(l => l.id === editId);
    if (lab) {
      lab.name = name;
      lab.capacity = capacity;
      lab.subjects = selectedSubjects;
      lab.priority1Classes = p1Classes;
      lab.priority2Classes = p2Classes;
    }
  } else {
    // නව Lab එකක්
    const newLab = {
      id: `LAB_${Date.now()}`,
      name: name,
      capacity: capacity,
      subjects: selectedSubjects,
      priority1Classes: p1Classes,
      priority2Classes: p2Classes
    };
    window.schoolLabs.push(newLab);
  }

  if (typeof saveAllToStorage === "function") saveAllToStorage();
  resetLabForm();
  renderAdvancedLabsList();
  alert("✅ විද්‍යාගාර සැකසුම් සාර්ථකව සුරකින ලදී!");
}

// 🔴 5. ලියාපදිංචි Labs පෙන්වීම සහ Edit / Delete
function renderAdvancedLabsList() {
  const container = document.getElementById("advancedLabsList");
  if (!container) return;
  container.innerHTML = "";

  const labs = window.schoolLabs || [];
  if (labs.length === 0) {
    container.innerHTML = `<div class="p-3 bg-slate-50 text-slate-400 font-bold text-center rounded-lg">තවමත් විද්‍යාගාර ඇතුළත් කර නැත.</div>`;
    return;
  }

  labs.forEach((lab, index) => {
    const card = document.createElement("div");
    card.className = "p-3 bg-white border border-slate-200 rounded-xl shadow-2xs space-y-1.5";
    card.innerHTML = `
      <div class="flex items-center justify-between">
        <div class="font-black text-slate-800 text-xs flex items-center gap-2">
          <i class="fa-solid fa-flask text-teal-600"></i>
          <span>${lab.name}</span>
          <span class="bg-teal-50 text-teal-700 text-[10px] px-2 py-0.5 rounded-full font-bold">ධාරිතාව: ${lab.capacity || 1}</span>
        </div>
        <div class="flex items-center gap-2">
          <button type="button" onclick="editAdvancedLab('${lab.id}')" class="text-indigo-600 hover:text-indigo-800 font-bold px-1.5 cursor-pointer">
            <i class="fa-solid fa-pen-to-square"></i>
          </button>
          <button type="button" onclick="deleteAdvancedLab(${index})" class="text-rose-600 hover:text-rose-800 font-bold px-1.5 cursor-pointer">
            <i class="fa-solid fa-trash"></i>
          </button>
        </div>
      </div>

      <div class="text-[11px] text-slate-600">
        <span class="font-bold text-slate-700">විෂයන්:</span> ${(lab.subjects || []).join(", ") || 'සියල්ල'}
      </div>

      <div class="grid grid-cols-2 gap-2 text-[10px] pt-1 border-t border-slate-100">
        <div>
          <span class="font-extrabold text-emerald-800">ප්‍රමුඛතාව 1 (P1):</span> 
          <span class="text-slate-600 font-semibold">${(lab.priority1Classes || []).join(", ") || 'නැත'}</span>
        </div>
        <div>
          <span class="font-extrabold text-amber-800">ප්‍රමුඛතාව 2 (P2):</span> 
          <span class="text-slate-600 font-semibold">${(lab.priority2Classes || []).join(", ") || 'නැත'}</span>
        </div>
      </div>
    `;
    container.appendChild(card);
  });
}

function editAdvancedLab(id) {
  const lab = (window.schoolLabs || []).find(l => l.id === id);
  if (!lab) return;

  document.getElementById("labEditId").value = lab.id;
  document.getElementById("labInputName").value = lab.name;
  document.getElementById("labInputCapacity").value = lab.capacity || 1;
  document.getElementById("labFormTitle").textContent = `විද්‍යාගාරය සංස්කරණය: ${lab.name}`;

  populateLabSubjectCheckboxes(lab.subjects || []);
  populateLabClassCheckboxes(lab.priority1Classes || [], lab.priority2Classes || []);
}

function resetLabForm() {
  document.getElementById("labEditId").value = "";
  document.getElementById("labInputName").value = "";
  document.getElementById("labInputCapacity").value = "1";
  document.getElementById("labFormTitle").textContent = "නව විද්‍යාගාරයක් / විශේෂ කාමරයක් ඇතුළත් කිරීම";
  populateLabSubjectCheckboxes([]);
  populateLabClassCheckboxes([], []);
}

function deleteAdvancedLab(index) {
  if (confirm("මෙම විද්‍යාගාරය ඉවත් කිරීමට අවශ්‍ය බව තහවුරු කරන්නද?")) {
    window.schoolLabs.splice(index, 1);
    if (typeof saveAllToStorage === "function") saveAllToStorage();
    renderAdvancedLabsList();
  }
}

window.openAdvancedLabModal = openAdvancedLabModal;
window.closeAdvancedLabModal = closeAdvancedLabModal;
window.saveAdvancedLab = saveAdvancedLab;
window.editAdvancedLab = editAdvancedLab;
window.deleteAdvancedLab = deleteAdvancedLab;
    


// 🔴 පන්තියේ ශ්‍රේණිය සහ විෂය අනුව අදාළ Lab එක හඳුනාගැනීම
function getRequiredLabForClassSubject(subjectName, classGrade) {
  if (!subjectName || !classGrade) return null;
  const gradeNum = parseInt(classGrade) || 0;
  const s = String(subjectName).trim().toLowerCase();

  return (window.schoolLabs || []).find(lab => {
    // 1. ශ්‍රේණිය මෙම Lab එකට අනුමත කර ඇත්ද?
    const gradeMatches = (lab.applicableGrades || []).includes(gradeNum);
    if (!gradeMatches) return false;

    // 2. විෂය මෙම Lab එකට ගැළපේද?
    const subjectMatches = (lab.applicableSubjects || []).some(sub => s.includes(sub.toLowerCase()));
    return subjectMatches;
  }) || null;
}
    
// 🔴 isPlacementValid තුළට Lab Clash පරීක්ෂාව ඇතුළත් කිරීම:
// (තනි පන්තියකට පමණක් නොව මුළු පාසලේම එකම Lab එක එකම වේලාවේ භාවිත වීම වළක්වයි)
function checkLabAvailability(scheduleList, task, day, targetPeriods) {
  const targetLab = getRequiredLabForClassSubject(task.subject, task.grade);
  if (!targetLab) return { isValid: true, labId: null }; // Lab අවශ්‍ය නැත

  for (let p of targetPeriods) {
    // මෙම Lab එක එම වේලාවේ වෙනත් පන්තියක් විසින් භාවිත කරන්නේදැයි බැලීම
    const isLabOccupied = scheduleList.some(s => 
      s.labId === targetLab.id &&
      Number(s.day) === Number(day) &&
      Number(s.period) === Number(p) &&
      String(s.classId).trim().toLowerCase() !== String(task.classId).trim().toLowerCase()
    );
    if (isLabOccupied) return { isValid: false, labId: null };
  }

  return { isValid: true, labId: targetLab.id };
}

    // 🔴 ප්‍රධාන Tabs අතර මාරු වීමේ ශ්‍රිතය

// 🔴 ආරක්ෂිත Tab මාරු කිරීමේ ශ්‍රිතය (Safe Tab Switcher)
// 🔴 Container එක නැතිනම් ස්වයංක්‍රීයව සාදන ආරක්ෂිත switchMainTab ශ්‍රිතය
// 🔴 Auto-Inject සහ Toggle (එක්වරක් එබූ විට විවෘත වීම / නැවත එබූ විට වැසීම) සහිත සම්පූර්ණ switchMainTab ශ්‍රිතය
// =========================================================================
// 🔀 UNIVERSAL MAIN TAB SWITCHER (LAB, RELIEF & CLASS TIMETABLES)
// =========================================================================

// සහායක ශ්‍රිතය: අනවශ්‍ය සියලු Tab Panes එකවර සැඟවීම
function hideAllTabPanes(excludeElements = []) {
  const commonTabSelectors = [
    '.tab-pane',
    '#classTimetableTab', '#tabContentClassTimetable', '#classTimetableContainer', '#classTimetableSection',
    '#reliefTab', '#tabContentRelief',
    '#gradeMasterTab', '#tabContentGradeMaster',
    '#teacherTimetableTab', '#teacherTimetableContainer', '#teacherTimetableSection',
    '#masterTimetableContainer'
  ];

  commonTabSelectors.forEach(selector => {
    document.querySelectorAll(selector).forEach(el => {
      if (!excludeElements.includes(el)) {
        el.classList.add('hidden');
      }
    });
  });
}

window.switchMainTab = switchMainTab;
    
    // 🔴 විද්‍යාගාරයේ කාලසටහන වගුවක් ලෙස පෙන්වීම

// =========================================================================
// 2. විද්‍යාගාර කාලසටහන වගුවක් ලෙස ඇඳීම (Bulletproof Grid Renderer)
// =========================================================================
function renderLabTimetableGrid() {
  const container = document.getElementById("labTimetableGridContainer");
  const select = document.getElementById("labTimetableSelect");
  if (!container) return;

  // Dropdown එක හිස් නම් පළමුව එය පුරවයි
  if (!select || select.options.length === 0) {
    populateLabDropdown();
  }

  const selectedLabId = select ? select.value : (window.schoolLabs && window.schoolLabs[0] ? window.schoolLabs[0].id : null);

  // කිසිදු Lab එකක් නොමැති නම් විශේෂ පණිවිඩයක් පෙන්වයි
  if (!selectedLabId) {
    container.innerHTML = `
      <div class="p-8 text-center bg-slate-50 border border-dashed border-slate-300 rounded-2xl space-y-3">
        <i class="fa-solid fa-flask-vial text-3xl text-emerald-600"></i>
        <div class="text-xs font-bold text-slate-700">තවමත් විද්‍යාගාර ලියාපදිංචි කර නොමැත.</div>
        <button type="button" onclick="openAdvancedLabModal()" class="px-3.5 py-1.5 bg-emerald-700 text-white font-bold rounded-lg text-xs hover:bg-emerald-800 cursor-pointer shadow-xs">
          <i class="fa-solid fa-plus mr-1"></i> විද්‍යාගාරයක් එක් කරන්න
        </button>
      </div>
    `;
    return;
  }

  const lab = (window.schoolLabs || []).find(l => l.id === selectedLabId);
  const labSubjects = lab ? (lab.subjects || []).map(s => String(s).trim().toLowerCase()) : [];
  const labClasses = lab ? [...(lab.priority1Classes || []), ...(lab.priority2Classes || [])].map(c => String(c).trim().toLowerCase()) : [];

  const days = ["සඳුදා", "අඟහරුවාදා", "බදාදා", "බ්‍රහස්පතින්දා", "සිකුරාදා"];
  const periods = [1, 2, 3, 4, 5, 6, 7, 8];
  const schedule = window.masterSchedule || [];

  let html = `
    <table class="w-full border-collapse border border-slate-200 text-xs text-center rounded-xl overflow-hidden shadow-2xs">
      <thead>
        <tr class="bg-gradient-to-r from-emerald-900 to-teal-900 text-white font-bold">
          <th class="p-2.5 border border-emerald-800 w-24">දිනය</th>
  `;

  periods.forEach(p => {
    html += `<th class="p-2.5 border border-emerald-800">${p} වන කාලච්ඡේදය</th>`;
  });
  html += `</tr></thead><tbody>`;

  days.forEach((dayName, dIndex) => {
    html += `<tr class="border-b border-slate-200 hover:bg-slate-50/50">`;
    html += `<td class="p-2.5 bg-slate-100 font-extrabold text-slate-800 border border-slate-200">${dayName}</td>`;

    periods.forEach(p => {
      // 1. සෘජුවම labId එක ගැළපෙන slot එක සෙවීම
      let slot = schedule.find(s => 
        s.labId === selectedLabId && 
        Number(s.day) === dIndex && 
        Number(s.period) === p
      );

      // 2. Fallback: labId සටහන්ව නැති පැරණි කාලසටහනක් නම්, විෂය නම සහ පන්තිය අනුව හඳුනාගැනීම
      if (!slot && lab) {
        slot = schedule.find(s => {
          if (Number(s.day) !== dIndex || Number(s.period) !== p) return false;
          const sub = String(s.subject || '').trim().toLowerCase();
          const cid = String(s.classId || '').trim().toLowerCase();
          
          const isSubMatch = labSubjects.some(ls => sub.includes(ls) || ls.includes(sub));
          const isClassMatch = labClasses.length === 0 || labClasses.includes(cid);
          return isSubMatch && isClassMatch;
        });
      }

      if (slot) {
        const teacher = (window.teachers || []).find(t => String(t.id).toLowerCase() === String(slot.teacherId).toLowerCase());
        const tName = teacher ? teacher.name : (slot.teacherId || "");

        html += `
          <td class="p-2 border border-slate-200 bg-emerald-50/90 text-emerald-950 font-bold transition">
            <div class="text-[11px] font-black text-emerald-800 bg-white border border-emerald-300 rounded px-2 py-0.5 inline-block shadow-2xs">
              ${slot.classId}
            </div>
            <div class="text-xs mt-1 text-slate-900 font-extrabold">${slot.subject}</div>
            <div class="text-[10px] text-slate-600 font-semibold truncate max-w-[110px] mx-auto mt-0.5">${tName}</div>
          </td>
        `;
      } else {
        html += `
          <td class="p-2 border border-slate-200 bg-white text-slate-300 font-bold">
            <span class="text-[10px] text-slate-400">නිදහස් (Free)</span>
          </td>
        `;
      }
    });

    html += `</tr>`;
  });

  html += `</tbody></table>`;
  container.innerHTML = html;
}

// Global Exports
window.populateLabDropdown = populateLabDropdown;
window.renderLabTimetableGrid = renderLabTimetableGrid;
    
// 🔴 Modal එක සහ Dropdown එක සූදානම් කිරීමේ ශ්‍රිත
function openLabManagementModal() {
  const modal = document.getElementById("labManagementModal");
  if (!modal) return;
  renderRegisteredLabsList();
  modal.classList.remove("hidden");
}

function closeLabManagementModal() {
  const modal = document.getElementById("labManagementModal");
  if (modal) modal.classList.add("hidden");
  populateLabDropdown();
  renderLabTimetableGrid();
}

// =========================================================================
// 1. විද්‍යාගාර Dropdown එක පිරවීම සහ ස්වයංක්‍රීයව 1 වන Lab එක තේරීම
// =========================================================================
function populateLabDropdown() {
  const select = document.getElementById("labTimetableSelect");
  if (!select) return;

  // schoolLabs හිස්ව ඇත්නම් Default ආරම්භක දත්ත සැපයීම
  if (!window.schoolLabs || !Array.isArray(window.schoolLabs) || window.schoolLabs.length === 0) {
    window.schoolLabs = [
      {
        id: "LAB_COMP_1",
        name: "පරිගණක විද්‍යාගාරය 01",
        capacity: 1,
        subjects: ["ICT", "තොරතුරු හා සන්නිවේදන තාක්ෂණය (ICT)", "තොරතුරු තාක්ෂණය", "GIT"],
        priority1Classes: ["10-A", "10-B", "11-A", "11-B"],
        priority2Classes: ["6-A", "6-B", "7-A", "7-B", "8-A", "8-B", "9-A", "9-B"]
      },
      {
        id: "LAB_SCI_1",
        name: "විද්‍යා විද්‍යාගාරය (Science Lab)",
        capacity: 1,
        subjects: ["විද්‍යාව", "Science"],
        priority1Classes: ["10-A", "10-B", "11-A", "11-B"],
        priority2Classes: ["9-A", "9-B"]
      },
      {
        id: "LAB_HOME_SCI",
        name: "ගෘහ විද්‍යාගාරය (Home Science Lab)",
        capacity: 1,
        subjects: ["ගෘහ විද්‍යාව", "කෘෂි විද්‍යාව", "PTS", "තාක්ෂණවේදය (PTS)"],
        priority1Classes: ["10-A", "10-B", "11-A", "11-B"],
        priority2Classes: ["8-A", "8-B", "9-A", "9-B"]
      }
    ];
  }

  const prevVal = select.value;
  select.innerHTML = "";

  window.schoolLabs.forEach((lab, idx) => {
    const opt = document.createElement("option");
    opt.value = lab.id;
    opt.textContent = lab.name;
    select.appendChild(opt);
  });

  // කලින් තෝරාගත් Lab එක තිබේ නම් එය තබා ගනී, නැතහොත් පළමු Lab එක තෝරාගනී
  if (prevVal && window.schoolLabs.some(l => l.id === prevVal)) {
    select.value = prevVal;
  } else if (window.schoolLabs.length > 0) {
    select.selectedIndex = 0;
  }
}

function renderRegisteredLabsList() {
  const list = document.getElementById("registeredLabsList");
  if (!list) return;
  list.innerHTML = "";
  (window.schoolLabs || []).forEach((lab, idx) => {
    const item = document.createElement("div");
    item.className = "flex items-center justify-between p-2.5 bg-white border border-slate-200 rounded-lg text-xs";
    item.innerHTML = `
      <div>
        <div class="font-extrabold text-slate-800">${lab.name}</div>
        <div class="text-[10px] text-slate-500">ශ්‍රේණි: ${lab.applicableGrades.join(', ')} | විෂයන්: ${(lab.applicableSubjects || []).join(', ')}</div>
      </div>
      <button type="button" onclick="removeSchoolLab(${idx})" class="text-rose-600 hover:text-rose-800 font-bold px-2 py-1 cursor-pointer">
        <i class="fa-solid fa-trash"></i>
      </button>
    `;
    list.appendChild(item);
  });
}

function addNewSchoolLab() {
  const name = document.getElementById("newLabName")?.value.trim();
  const type = document.getElementById("newLabType")?.value;
  const gradeBoxes = document.querySelectorAll(".new-lab-grade:checked");
  const grades = Array.from(gradeBoxes).map(cb => parseInt(cb.value));

  if (!name) {
    alert("කරුණාකර විද්‍යාගාරයේ නම ඇතුළත් කරන්න.");
    return;
  }

  let defaultSubjects = [];
  if (type === "computer") defaultSubjects = ["ict", "තොරතුරු තාක්ෂණය", "git"];
  if (type === "science") defaultSubjects = ["science", "විද්‍යාව"];

  const newLab = {
    id: `LAB_${Date.now()}`,
    name: name,
    type: type,
    applicableGrades: grades,
    applicableSubjects: defaultSubjects,
    capacity: 1
  };

  window.schoolLabs.push(newLab);
  if (typeof saveAllToStorage === "function") saveAllToStorage();
  document.getElementById("newLabName").value = "";
  renderRegisteredLabsList();
}

function removeSchoolLab(index) {
  if (confirm("මෙම විද්‍යාගාරය ඉවත් කිරීමට අවශ්‍ය බව තහවුරු කරන්නද?")) {
    window.schoolLabs.splice(index, 1);
    if (typeof saveAllToStorage === "function") saveAllToStorage();
    renderRegisteredLabsList();
  }
}

// Window එක Load වීමේදී Initialize කිරීම
window.addEventListener("DOMContentLoaded", () => {
  populateLabDropdown();
  renderLabTimetableGrid();
});
    

window.renderLabTimetableGrid = renderLabTimetableGrid;
window.openLabManagementModal = openLabManagementModal;
window.closeLabManagementModal = closeLabManagementModal;
window.addNewSchoolLab = addNewSchoolLab;
window.removeSchoolLab = removeSchoolLab;


// 🔴 පන්තියකට සහ විෂයකට අදාළ වඩාත්ම සුදුසු Lab එක තෝරාගැනීම
function getBestLabForClassSubject(classId, subjectName, scheduleList, day, targetPeriods) {
  if (!subjectName || !classId) return null;
  const cleanCid = String(classId).trim().toLowerCase();
  const sName = String(subjectName).trim().toLowerCase();

  // 1. මෙම විෂය අඩංගු සියලුම Labs සෙවීම
  const matchingLabs = (window.schoolLabs || []).filter(lab => {
    return (lab.subjects || []).some(sub => {
      const targetSub = sub.toLowerCase();
      return sName.includes(targetSub) || targetSub.includes(sName);
    });
  });

  if (matchingLabs.length === 0) return null;

  // 2. ප්‍රමුඛතාව 1 (P1) ඇති Lab එකක් තිබේදැයි බැලීම
  let designatedLab = matchingLabs.find(lab => 
    (lab.priority1Classes || []).some(cid => String(cid).trim().toLowerCase() === cleanCid)
  );

  // 3. P1 නැතිනම් ප්‍රමුඛතාව 2 (P2) ඇති Lab එකක් බැලීම
  if (!designatedLab) {
    designatedLab = matchingLabs.find(lab => 
      (lab.priority2Classes || []).some(cid => String(cid).trim().toLowerCase() === cleanCid)
    );
  }

  // පන්තිය කිසිදු P1 හෝ P2 ලැයිස්තුවක නැතිනම්, මෙම පන්තියට Lab එකක් අවශ්‍ය නොවේ (සාමාන්‍ය පන්තියේ සිදු කෙරේ)
  if (!designatedLab) return null;

  // 4. එම Lab එක එම වේලාවේ නිදහස්දැයි බැලීම (Capacity Check)
  const maxCap = Number(designatedLab.capacity) || 1;
  for (let p of targetPeriods) {
    const occupying = new Set();
    scheduleList.forEach(slot => {
      if (slot.labId === designatedLab.id && Number(slot.day) === Number(day) && Number(slot.period) === Number(p)) {
        if (String(slot.classId).trim().toLowerCase() !== cleanCid) {
          occupying.add(String(slot.classId).toLowerCase());
        }
      }
    });
    if (occupying.size >= maxCap) {
      return { lab: null, isConflict: true }; // Lab එක කාර්යබහුලයි
    }
  }

  return { lab: designatedLab, isConflict: false };
}
    
    // 8. විෂය නිර්දේශ වගුව Render කිරීම (ගුරුවරුන් නැති පන්ති නිවැරදිව පෙන්වයි)
   
   function renderCurriculumTable() {
      if (typeof populateCurriculumGradesDropdown === "function") populateCurriculumGradesDropdown();

      const filterGradeEl = document.getElementById("curriculumFilterGradeSelect");
      const filterGrade = filterGradeEl ? filterGradeEl.value : "All";
      const tbody = document.getElementById("curriculumTableBody");
      if (!tbody) return;
      tbody.innerHTML = "";
      const rows = [];

      let list = filterGrade !== "All"
        ? (curriculumSubjects || []).filter(c => cleanGradeNum(c.grade) === cleanGradeNum(filterGrade))
        : (curriculumSubjects || []);

      const subjectNames=new Map((curriculumSubjects||[]).map(c=>[cleanSubjectKey(c.subject),c.subject]));
      const subjectFilter=v7FilterOptions('curriculumFilterSubject', [...subjectNames].sort((a,b)=>v7Collator.compare(a[1],b[1])));
      const teacherFilter=v7FilterOptions('curriculumFilterTeacher', (teachers||[]).slice().sort(v7TeacherSort).map(t=>[String(t.id),`${t.schoolNo? t.schoolNo+' · ':''}${t.name}`]));
      const teacherMode=document.getElementById('curriculumTeacherFilterMode')?.value||'assigned';
      const targetTeacher=(teachers||[]).find(t=>advKey(t.id)===advKey(teacherFilter));
      const teacherSubjects=new Set([targetTeacher?.subject,...advIds(targetTeacher?.subjects)].filter(Boolean).map(cleanSubjectKey));
      list=v16FilterCurriculum(list,subjectFilter,teacherFilter,teacherMode,teacherSubjects);
      // 🔴 වෙනස්කම 1: colspan එක 7 කිරීම
      if (list.length === 0) {
        tbody.innerHTML = '<tr><td colspan="8" class="p-5 text-center text-slate-400 font-bold">විෂයන් කිසිවක් හමු නොවීය.</td></tr>';
        return;
      }

      list.forEach((cs, idx) => {
        if (!cs.id) cs.id = `cs_${cs.grade}_${idx}`;

        const grade = cleanGradeNum(cs.grade);
        const secName = typeof getSectionOfGrade === "function" ? getSectionOfGrade(grade) : "-";
        const safeSubName = encodeURIComponent(cs.subject);

        const classesOfGrade = (schoolClasses || []).filter(c => cleanGradeNum(c.grade) === grade);
        const unassignedClasses = getUnassignedClassesForSubject(grade, cs.subject);

        // 🔴 වෙනස්කම 2: Period Type Badge එක සකස් කිරීම
        const pType = cs.periodType || "SINGLE";
        let typeBadge = "";
        if (pType === "DOUBLE") {
          typeBadge = `<span class="bg-purple-100 text-purple-800 border border-purple-200 px-2 py-0.5 rounded-md text-[10px] font-extrabold inline-flex items-center gap-1 shadow-2xs">
            <i class="fa-solid fa-clone text-[9px]"></i> Double (x2)
          </span>`;
        } else if (pType === "TRIPLE") {
          typeBadge = `<span class="bg-amber-100 text-amber-800 border border-amber-200 px-2 py-0.5 rounded-md text-[10px] font-extrabold inline-flex items-center gap-1 shadow-2xs">
            <i class="fa-solid fa-layer-group text-[9px]"></i> Triple (x3)
          </span>`;
        } else {
          typeBadge = `<span class="bg-slate-100 text-slate-700 border border-slate-200 px-2 py-0.5 rounded-md text-[10px] font-bold">
            Single (x1)
          </span>`;
        }

        let statusColumnHtml = "";

        if (classesOfGrade.length === 0) {
          statusColumnHtml = `<span class="text-slate-400 text-[11px] font-semibold italic">පන්ති ලියාපදිංචි කර නැත</span>`;
        } else if (unassignedClasses.length === 0) {
          statusColumnHtml = `
            <span class="inline-flex items-center gap-1.5 bg-emerald-50 text-emerald-800 border border-emerald-200 px-2.5 py-1 rounded-lg text-[11px] font-bold">
              <i class="fa-solid fa-circle-check text-emerald-600"></i> සියලු පන්ති සම්පූර්ණයි (${classesOfGrade.length}/${classesOfGrade.length})
            </span>
          `;
        } else {
          statusColumnHtml = `
            <div class="flex flex-wrap items-center gap-1.5">
              ${unassignedClasses.map(cls => `
                <span class="inline-flex items-center gap-1 bg-rose-50 text-rose-800 border border-rose-200 px-2 py-0.5 rounded-md text-[11px] font-bold shadow-sm">
                  <i class="fa-solid fa-triangle-exclamation text-rose-500 text-[9px]"></i> ${cls.name}
                </span>
              `).join("")}
              <span class="text-[10px] text-rose-600 font-bold ml-1">(${unassignedClasses.length} කට නැත)</span>
            </div>
          `;
        }

        // 🔴 වෙනස්කම 3: <td class="p-2.5 text-center whitespace-nowrap">${typeBadge}</td> තීරුව එක් කිරීම
        rows.push(`
          <tr class="border-b hover:bg-slate-50/80 transition">
            <td class="p-2.5 font-bold text-indigo-700 text-xs whitespace-nowrap">Grade ${cs.grade}</td>
            <td class="p-2.5 font-bold text-slate-500 text-xs whitespace-nowrap">${secName}</td>
            <td class="p-2.5 font-bold text-slate-800 text-xs">${advEscape(cs.subject)}</td>
            <td class="p-2.5 font-bold text-slate-600 text-xs whitespace-nowrap">${cs.maxWeekly} Periods</td>
            <td class="p-2.5 text-center whitespace-nowrap">${typeBadge}</td>
            <td class="p-2.5 text-center font-bold text-indigo-700">${coreLabel(cs)}</td>
            <td class="p-2.5">
              ${statusColumnHtml}
            </td>
            <td class="p-2.5 text-center flex flex-wrap justify-center items-center gap-1.5 whitespace-nowrap">
              <button type="button" onclick="openSubjectTeachersModal(${cs.grade}, '${safeSubName}')" class="bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-[11px] px-2.5 py-1.5 rounded-lg transition flex items-center gap-1 shadow-sm">
                <i class="fa-solid fa-user-pen"></i> ගුරුවරුන්
              </button>
              <button type="button" onclick="editCurriculumSubject('${cs.id}')" class="text-indigo-600 hover:text-indigo-800 font-bold text-[11px] px-1.5 py-1">Edit</button>
              <button type="button" onclick="handleDeleteCurriculum('${cs.id}')" class="text-red-600 hover:text-red-800 font-bold text-[11px] px-1.5 py-1">Delete</button>
            </td>
          </tr>
        `);
      });
      tbody.innerHTML = rows.join("");
    }

    // Global Window Functions
    window.cleanSubjectKey = cleanSubjectKey;
    window.cleanGradeNum = cleanGradeNum;
    window.getAssignedTeacherIdForClass = getAssignedTeacherIdForClass;
    window.getAssignedTeacherForClassSubject = getAssignedTeacherForClassSubject;
    window.getUnassignedClassesForSubject = getUnassignedClassesForSubject;
    window.openSubjectTeachersModal = openSubjectTeachersModal;
    window.saveSubjectTeachersAssignment = saveSubjectTeachersAssignment;
    window.renderCurriculumTable = renderCurriculumTable;
    
    
// Subject deletion: grade-scoped, preserve locked and shared teaching events.
let subjectDeleteRunning = false;
function buildSubjectDeletePlan(cs) {
  const grade = cleanGradeNum(cs.grade), key = cleanSubjectKey(cs.subject);
  if (!grade || !key) throw Error('Invalid grade or subject.');
  const classes = v32SubjectClasses(cs);
  const aliases = new Set(classes.flatMap(c => [c.id,c.name].filter(Boolean).flatMap(id => [`${String(id).trim()}___${key}`,makeAllocKey(id,key)])));
  const match = s => cleanSubjectKey(s) === key;
  const configs = [...(window.combinedCurriculumSubjects || []), ...JSON.parse(localStorage.getItem('sch_combined_subjects_v1') || '[]')];
  const combined = configs.filter(b => cleanGradeNum(b.grade) === grade && (Object.values(b.subjects || {}).some(match) || match(b.name)));
  const combinedIds = new Set(combined.map(b => b.id));
  const slots = masterSchedule.filter(s => classes.includes(advClass(s.classId)) && (match(s.subject) || Object.values(s.basketItems || {}).some(b => match(b.subject)) || Object.values(s.subList || {}).some(match) || combinedIds.has(s.combinedSubjectId)));
  const gradeSlots = gradeMasterSchedule.filter(s => cleanGradeNum(s.grade) === grade && (match(s.subject) || Object.values(s.basketSubjects || {}).some(match) || combinedIds.has(s.combinedSubjectId)));
  if ([...slots,...gradeSlots].some(s => s.isLocked || s.locked)) throw Error('අදාළ Locked periods පළමුව Unlock කරන්න. කිසිදු දත්තයක් මකා නැත.');
  const clusters = JSON.parse(localStorage.getItem('sch_cluster_groups_v1') || '{}') || {};
  if (combined.length || [...slots,...gradeSlots].some(s => s.isBasket || s.isCombined || s.combinedSubjectId || Object.values(s.basketItems || {}).length || Object.values(s.basketSubjects || {}).length) || classes.some(c => Object.entries(c.combinedSubjectGroups || {}).some(([k,v]) => match(k) && v && v !== 'none')) || [...aliases].some(k => clusters[k] && clusters[k] !== 'none')) throw Error('මෙම විෂය Basket / Combined Group එකකට සම්බන්ධයි. අනෙක් විෂයන් ආරක්ෂා කිරීමට පළමුව එම සම්බන්ධතාව ඉවත් කරන්න. කිසිදු දත්තයක් මකා නැත.');
  const allocations = {...v3ReadAllocations(), ...(window.classSubjectAllocations || {})};
  // Do not erase an allocation if a legacy sanitized key is shared with another subject.
  for (const c of schoolClasses) for (const other of curriculumSubjects) {
    if (cleanGradeNum(c.grade) !== cleanGradeNum(other.grade) || (classes.includes(c) && match(other.subject))) continue;
    for (const id of [c.id,c.name].filter(Boolean)) if (aliases.has(makeAllocKey(id,cleanSubjectKey(other.subject))) && Object.hasOwn(allocations,makeAllocKey(id,cleanSubjectKey(other.subject)))) throw Error('Shared legacy allocation key. Review assignments first.');
  }
  return {classes, aliases, slots, gradeSlots, allocations, clusters, match};
}
async function handleDeleteCurriculum(id) {
  if (subjectDeleteRunning) return;
  const cs = curriculumSubjects.find(c => String(c.id) === String(id));
  if (!cs) return;
  let plan;
  try { plan = buildSubjectDeletePlan(cs); } catch(e) { alert(e.message); return; }
  if (!confirm(`Clear & Delete — Grade ${cs.grade} / ${cs.subject}\n\nමෙම විෂයේ ගුරු පැවරුම් සහ Advanced assignments, පන්ති කාලච්ඡේද ${plan.slots.length} හා ශ්‍රේණි කාලච්ඡේද ${plan.gradeSlots.length} ඉවත් වේ.\nවෙනත් ශ්‍රේණි හා විෂයන් රඳවා තබයි.\n\nමෙය ආපසු හැරවිය නොහැක. ඉදිරියට යන්නද?`)) return;
  subjectDeleteRunning = true;
  try {
    for (const c of plan.classes) for (const field of ['subjectTeachers','advancedTeacherRules','combinedSubjectGroups']) for (const k of Object.keys(c[field] || {})) if (plan.match(k)) delete c[field][k];
    for (const k of plan.aliases) { delete plan.allocations[k]; delete plan.clusters[k]; }
    window.classSubjectAllocations = plan.allocations;
    localStorage.setItem('sch_permanent_allocations_v1',JSON.stringify(plan.allocations));
    localStorage.setItem('sch_cluster_groups_v1',JSON.stringify(plan.clusters));
    v3AllocationRaw = undefined; v3AllocationParsed = undefined;
    const slots = new Set(plan.slots), gradeSlots = new Set(plan.gradeSlots);
    masterSchedule = masterSchedule.filter(s => !slots.has(s));
    gradeMasterSchedule = gradeMasterSchedule.filter(s => !gradeSlots.has(s));
    curriculumSubjects.splice(curriculumSubjects.indexOf(cs),1);
    const saved = await saveAllToStorage(true);
    alert(saved === 'cloud' ? 'Clear & Delete: Firebase saved.' : 'Clear & Delete: Saved locally only.');
  } catch(e) { console.error(e); alert('Delete/save failed: '+e.message+' — check local data and Firebase before retrying.'); }
  finally {
    subjectDeleteRunning = false;
    for (const fn of [renderCurriculumTable,renderClassTimetableGrid,renderGradeMasterGrid,renderGradeTimetableGrid,renderIndividualTeacherSchedule,onTeacherSectionCheckboxesChange]) { try { fn(); } catch(e) { console.warn(e); } }
  }
}

    
// 1. කාලච්ඡේද Modal එකේ Dropdown එකට එම ශ්‍රේණියේ විෂයන් පමණක් පිරවීම
    function populateSlotSubjectOptions(classId, currentSubject) {
      const selectSub = document.getElementById("slotSubjectSelect");
      if (!selectSub) return;
      selectSub.innerHTML = '<option value="">-- විෂය තෝරන්න --</option>';

      const cls = (schoolClasses || []).find(c => String(c.id) === String(classId));
      if (!cls) return;

      // විෂයන් සහ සීමා (Curriculum) තුළ මෙම ශ්‍රේණියට ඇති විෂයන් පමණක් ලබාගැනීම
      const validCurriculumSubjects = (curriculumSubjects || []).filter(c => Number(c.grade) === Number(cls.grade));

      if (validCurriculumSubjects.length === 0) {
        selectSub.innerHTML = '<option value="">⚠️ මෙම ශ්‍රේණියට විෂයන් සහ සීමා ඇතුළත් කර නැත</option>';
        return;
      }

      validCurriculumSubjects.forEach(cs => {
        const opt = document.createElement("option");
        opt.value = cs.subject;
        opt.textContent = `${cs.subject} (${cs.maxWeekly} Periods)`;
        if (currentSubject && cs.subject.trim().toLowerCase() === currentSubject.trim().toLowerCase()) {
          opt.selected = true;
        }
        selectSub.appendChild(opt);
      });
    }

    // 2. සුරැකීමේදී විෂය නිර්දේශයේ නැති බාහිර විෂයන් අවහිර කිරීම (Double Validation)
    function validateCurriculumSubjectForClass(classId, subjectName) {
      const cls = (schoolClasses || []).find(c => String(c.id) === String(classId));
      if (!cls || !subjectName) return false;

      const subNorm = typeof normalizeSubjectString === "function" 
        ? normalizeSubjectString(subjectName) 
        : subjectName.trim().toLowerCase();

      return (curriculumSubjects || []).some(cs => 
        Number(cs.grade) === Number(cls.grade) && 
        (typeof normalizeSubjectString === "function" ? normalizeSubjectString(cs.subject) === subNorm : cs.subject.trim().toLowerCase() === subNorm)
      );
    }

   
  
// =========================================================================
    // CLASS-BY-CLASS SUBJECT TEACHER REASSIGNMENT & SCHEDULE HOT-SWAP CONTROLLER
    // =========================================================================

    // ස්ථිර පන්ති-විෂය පැවරුම් ගබඩාව (Persistent Class-Subject Allocations)
    window.classSubjectAllocations = window.classSubjectAllocations || {};
    window.currentSubjectGrade = null;
    window.currentSubjectName = null;

    // ගුරුවරයෙකුගේ සතිපතා වාර ගණන ගණනය කිරීමේ Helper ශ්‍රිතය
// =========================================================================
    // TEACHER WORKLOAD CALCULATOR & 35-40 PERIOD QUOTA ENFORCER
    // =========================================================================


    
    // 7. Modal එක තුළ තෝරාගත් ගුරුවරුන්ගේ Badges පෙන්වීම
    function renderAssignedTeachersTags() {
      const container = document.getElementById("assignedTeachersList");
      const badge = document.getElementById("assignedTeachersCountBadge");
      if (!container) return;
      container.innerHTML = "";

      if (badge) badge.innerText = `${window.tempAssignedTeacherIds.length} දෙනෙකි`;

      if (window.tempAssignedTeacherIds.length === 0) {
        container.innerHTML = `<span class="text-xs text-rose-500 italic p-2 font-semibold">මෙම විෂයට කිසිදු ගුරුවරයෙකු තෝරාගෙන නැත. පහතින් ගුරුවරයෙකු තෝරා 'එක් කරන්න' ඔබන්න.</span>`;
        return;
      }

      window.tempAssignedTeacherIds.forEach(tId => {
        const teacher = teachers.find(t => String(t.id).trim().toLowerCase() === String(tId).trim().toLowerCase());
        const name = teacher ? teacher.name : `Teacher (${tId})`;
        const schoolNoDisplay = teacher && teacher.schoolNo ? `[${teacher.schoolNo}]` : `[${tId}]`;
        const subDisplay = teacher && teacher.subject ? teacher.subject : "සාමාන්‍ය";

        const tag = document.createElement("div");
        tag.className = "flex items-center gap-1.5 bg-white border border-indigo-200 text-indigo-950 px-2.5 py-1.5 rounded-lg shadow-sm text-xs font-semibold";
        tag.innerHTML = `
          <span>${name} <b class="text-indigo-600">${schoolNoDisplay}</b> <span class="text-[10px] text-slate-400 font-normal">(${subDisplay})</span></span>
          <button type="button" onclick="removeTeacherFromCurrentSubject('${tId}')" class="text-rose-500 hover:text-rose-700 ml-1.5 p-0.5 transition" title="ඉවත් කරන්න">
            <i class="fa-solid fa-circle-xmark text-sm"></i>
          </button>
        `;
        container.appendChild(tag);
      });
    }

    // 8. Dropdown එක තුළ ගුරුවරුන් පෙරහන් කර පෙන්වීම
    function populateSubjectTeacherDropdown() {
      if (!window.currentSubjectCurriculumId) return;
      const cs = curriculumSubjects.find(c => String(c.id) === String(window.currentSubjectCurriculumId));
      if (!cs) return;

      const section = typeof getSectionOfGrade === "function" ? getSectionOfGrade(cs.grade) : "All";
      const chk = document.getElementById("chkShowAllTeachersForSubject");
      const isShowAll = chk ? chk.checked : false;
      const dropdown = document.getElementById("subTeacherSelectDropdown");
      const note = document.getElementById("subTeacherFilterNote");
      if (!dropdown) return;

      dropdown.innerHTML = "";
      
      const availableTeachers = teachers.filter(t => !window.tempAssignedTeacherIds.some(id => String(id).trim().toLowerCase() === String(t.id).trim().toLowerCase()));

      if (availableTeachers.length === 0) {
        dropdown.innerHTML = '<option value="">සියලුම ගුරුවරුන් දැනටමත් ලැයිස්තුවේ ඇත</option>';
        return;
      }

      const targetSub = String(cs.subject || "").trim().toLowerCase();

      const primaryMatch = availableTeachers.filter(t => {
        const inSec = typeof isTeacherInTargetSection === "function" ? isTeacherInTargetSection(t, section) : true;
        const subMatch = teacherMatchesSubject(t,targetSub);
        return inSec && subMatch;
      });

      const sectionOthers = availableTeachers.filter(t => {
        const inSec = typeof isTeacherInTargetSection === "function" ? isTeacherInTargetSection(t, section) : true;
        const subMatch = teacherMatchesSubject(t,targetSub);
        return inSec && !subMatch;
      });

      if (!isShowAll) {
        if (primaryMatch.length > 0) {
          dropdown.innerHTML += `<optgroup label="⭐ ${section} අංශයේ ${cs.subject} උගන්වන ගුරුවරුන්">`;
          primaryMatch.forEach(t => {
            const no = t.schoolNo ? `[${t.schoolNo}]` : `[${t.id}]`;
            dropdown.innerHTML += `<option value="${t.id}">${t.name} ${no} (${t.subject})</option>`;
          });
          dropdown.innerHTML += `</optgroup>`;
        }

        if (sectionOthers.length > 0) {
          dropdown.innerHTML += `<optgroup label="👥 ${section} අංශයේ අනෙකුත් ගුරුවරුන්">`;
          sectionOthers.forEach(t => {
            const no = t.schoolNo ? `[${t.schoolNo}]` : `[${t.id}]`;
            dropdown.innerHTML += `<option value="${t.id}">${t.name} ${no} (${t.subject})</option>`;
          });
          dropdown.innerHTML += `</optgroup>`;
        }

        if (primaryMatch.length === 0 && sectionOthers.length === 0) {
          dropdown.innerHTML = '<option value="">අදාළ අංශයේ වෙනත් ගුරුවරුන් නොමැත (පහත විකල්පය Tick කරන්න)</option>';
        }

        if (note) note.innerText = `* මුලින් පෙන්වන්නේ '${section}' අංශයේ ගුරුවරුන් පමණි.`;
      } else {
        dropdown.innerHTML += `<optgroup label="🏫 පාසලේ සියලුම ගුරුවරුන්">`;
        availableTeachers.forEach(t => {
          const no = t.schoolNo ? `[${t.schoolNo}]` : `[${t.id}]`;
          dropdown.innerHTML += `<option value="${t.id}">${t.name} ${no} (${t.subject})</option>`;
        });
        dropdown.innerHTML += `</optgroup>`;
        if (note) note.innerText = `* සියලුම ගුරුවරුන් පෙන්වයි.`;
      }
    }

    // 9. ගුරුවරයෙකු තෝරා එක් කිරීම
    function addTeacherToCurrentSubject() {
      const dropdown = document.getElementById("subTeacherSelectDropdown");
      if (!dropdown) return;
      const selectedId = dropdown.value;
      if (!selectedId) {
        alert("කරුණාකර ගුරුවරයෙකු තෝරන්න.");
        return;
      }

      if (!window.tempAssignedTeacherIds.some(id => String(id).trim().toLowerCase() === String(selectedId).trim().toLowerCase())) {
        window.tempAssignedTeacherIds.push(selectedId);
        renderAssignedTeachersTags();
        populateSubjectTeacherDropdown();
      }
    }

    // 10. තෝරාගත් ගුරුවරයෙකු ලැයිස්තුවෙන් ඉවත් කිරීම
    function removeTeacherFromCurrentSubject(teacherId) {
      window.tempAssignedTeacherIds = window.tempAssignedTeacherIds.filter(id => String(id).trim().toLowerCase() !== String(teacherId).trim().toLowerCase());
      renderAssignedTeachersTags();
      populateSubjectTeacherDropdown();
    }

// ගුරුවරයෙකු සක්‍රිය/අක්‍රිය (Active/Inactive) කිරීමේ ශ්‍රිතය
    function toggleTeacherActiveStatus(teacherId) {
      const t = teachers.find(tch => String(tch.id) === String(teacherId));
      if (!t) return;

      // Active තත්ත්වය මාරු කිරීම
      t.isActive = t.isActive === false ? true : false;

      // ගුරුවරයා අක්‍රිය කළහොත් (Inactive)
      if (!t.isActive) {
        // 1. විෂය නිර්දේශයේ (Curriculum) සියලු විෂයන්ගෙන් ඉවත් කිරීම
        if (curriculumSubjects && Array.isArray(curriculumSubjects)) {
          curriculumSubjects.forEach(cs => {
            if (cs.teacherIds) {
              cs.teacherIds = getNormalizedTeacherIds(cs.teacherIds).filter(id => String(id) !== String(teacherId));
            }
          });
        }

        // 2. මුළු පාසල් කාලසටහනෙන්ම (masterSchedule) ගුරුවරයාව ඉවත් කිරීම
        if (masterSchedule && Array.isArray(masterSchedule)) {
          masterSchedule.forEach(slot => {
            if (!slot.isBasket && String(slot.teacherId) === String(teacherId)) {
              slot.teacherId = null;
            }
            if (slot.isBasket && Array.isArray(slot.basketItems)) {
              slot.basketItems.forEach(b => {
                if (String(b.teacherId) === String(teacherId)) b.teacherId = null;
              });
            }
          });
        }
      }

      saveAllToStorage();
      refreshAllUI();
      alert(`ගුරුවරයා ${t.isActive ? "සක්‍රිය" : "අක්‍රිය"} කරන ලදි. ${!t.isActive ? "කාලසටහනෙන් සහ විෂයයන්ගෙන් ස්වයංක්‍රීයව ඉවත් විය." : ""}`);
    }


      
    // 12. ගුරුවරයෙකු මැකූ විට විෂය නිර්දේශයෙන්ද ස්වයංක්‍රීයව ඉවත් කිරීම
    function handleDeleteTeacher(id) {
      if (!confirm("මෙම ගුරුවරයා ඉවත් කිරීමට අවශ්‍ය බව තහවුරු කරන්න?")) return;
      
      teachers = teachers.filter(t => String(t.id).trim().toLowerCase() !== String(id).trim().toLowerCase());

      curriculumSubjects.forEach(cs => {
        if (cs.teacherIds) {
          cs.teacherIds = getNormalizedTeacherIds(cs.teacherIds).filter(tId => String(tId).trim().toLowerCase() !== String(id).trim().toLowerCase());
        }
      });

      masterSchedule = masterSchedule.filter(s => {
        if (!s.isBasket) return String(s.teacherId).trim().toLowerCase() !== String(id).trim().toLowerCase();
        s.basketItems = s.basketItems.filter(b => String(b.teacherId).trim().toLowerCase() !== String(id).trim().toLowerCase());
        return s.basketItems.length > 0;
      });

      schoolClasses.forEach(c => { 
        if (c.classTeacherId && String(c.classTeacherId).trim().toLowerCase() === String(id).trim().toLowerCase()) {
          c.classTeacherId = null; 
        }
      });

      saveAllToStorage();
      renderTeachersMasterList();
      renderCurriculumTable();
      renderClassesList();
      renderReliefAttendance();
      alert("ගුරුවරයා පද්ධතියෙන් සහ අදාළ විෂය ලැයිස්තුවලින් සාර්ථකව ඉවත් කරන ලදි.");
    }

    // =========================================================================
    // SUBJECT TEACHERS SELECTION & ASSIGNMENT CONTROLLER
    // =========================================================================

//
    
    function closeSubjectTeachersModal() {
      document.getElementById("subjectTeachersModal").classList.add("hidden");
      currentSubjectCurriculumId = null;
    }





    
    // =========================================================================
    // 11. BOOTLOADER
    // =========================================================================
    window.addEventListener("DOMContentLoaded", () => {
      loadAllFromStorage();

      if (gradeSettings.filter(g => g.enabled).length === 0) {
        gradeSettings.forEach(g => { if (g.grade >= 6) g.enabled = true; });
        saveAllToStorage();
      }

      refreshAllUI();

      const defaultChk = document.querySelector(".tch-sec-chk-all");
      if (defaultChk) defaultChk.checked = true;
      onTeacherSectionCheckboxesChange();

      switchTab('reliefTab');

      initFirebaseCloud();
    });


    // Modal එකේ Save බොත්තම සෘජුවම JavaScript වෙතින් සම්බන්ධ කිරීම
    document.addEventListener("DOMContentLoaded", () => {
      attachSubjectModalSaveBtn();
    });

  
    function attachSubjectModalSaveBtn() {
      const btn = document.getElementById('btnSaveSubjectTeachersV2');
      if (btn) btn.onclick = e => { e.preventDefault(); return saveSubjectTeachersAssignmentV2(); };
    }

window.openBasketSetupModal = openBasketSetupModal;
window.closeBasketSetupModal = closeBasketSetupModal;
window.addBasketSubjectRow = addBasketSubjectRow;
window.saveBasketGroup = saveBasketGroup;
window.editBasketGroup = editBasketGroup;
window.deleteBasketGroup = deleteBasketGroup;
window.renderSubjectQuotaTray = renderSubjectQuotaTray;
window.handleSlotDrop = handleSlotDrop;
    
 
  // =========================================================================
// DYNAMIC SUBJECT & BASKET GROUP MANAGEMENT
// =========================================================================

// =========================================================================
// COMBINED SUBJECTS BUILDER & DRAG TRAY INTEGRATION ENGINE
// =========================================================================

// ගබඩා කර ඇති Combined Subjects කියවා ගැනීම (Array of Objects)
window.combinedCurriculumSubjects = JSON.parse(localStorage.getItem("sch_combined_subjects_v1") || "[]");





/**
 * ශ්‍රේණියට අදාළ විෂයන් සහ සකස් කර ඇති Combined Subjects පෙන්වීම
 */


/**
 * අලුතින් Combined Subject එකක් සෑදීම (+ ඒකාබද්ධ විෂයක් සාදන්න)
 */
function createCombinedSubjectEntry() {
  const grade = cleanGradeNum(document.getElementById("combModalGradeSelect").value);
  const nameInput = document.getElementById("combNewSubjectName");
  const combinedName = nameInput ? nameInput.value.trim() : "";

  // තෝරාගත් විෂයන්
  const selectedCheckboxes = document.querySelectorAll(".comb-sub-checkbox:checked");
  const selectedSubjects = Array.from(selectedCheckboxes).map(cb => cb.value.trim());

  if (selectedSubjects.length < 2) {
    alert("අවම වශයෙන් විෂයන් 2ක් වත් තෝරාගත යුතුය.");
    return;
  }
  if (!combinedName) {
    alert("කරුණාකර ඒකාබද්ධ විෂය සඳහා නමක් ඇතුළත් කරන්න (උදා: සෞන්දර්ය කාණ්ඩය).");
    return;
  }

  // අදාළ විෂයන්ගේ උපරිම සතිපතා වාර ගණන තීරණය කිරීම (පළමු විෂයේ maxWeekly අගය භාවිත වේ)
  const firstSub = (curriculumSubjects || []).find(cs => cleanGradeNum(cs.grade) === grade && cs.subject === selectedSubjects[0]);
  const defaultWeekly = firstSub ? Number(firstSub.maxWeekly) || 2 : 2;

  const newEntry = {
    id: `comb_${Date.now()}`,
    grade: grade,
    name: combinedName,
    subjects: selectedSubjects,
    maxWeekly: defaultWeekly,
    isCombined: true
  };

  window.combinedCurriculumSubjects.push(newEntry);

  // Checkboxes සහ Input එක Reset කිරීම
  document.querySelectorAll(".comb-sub-checkbox").forEach(cb => cb.checked = false);
  nameInput.value = "";

  renderCombinedSubjectsTable();
}

/**
 * ලැයිස්තුවෙන් Combined Subject එකක් ඉවත් කිරීම (Delete Action)
 */
function deleteCombinedSubjectEntry(id) {
  if (!confirm("මෙම ඒකාබද්ධ විෂය ඉවත් කිරීමට අවශ්‍ය බව තහවුරු කරන්නද?")) return;

  window.combinedCurriculumSubjects = window.combinedCurriculumSubjects.filter(it => it.id !== id);
  renderCombinedSubjectsTable();
}

/**
 * වගුව තිරයේ ඇඳීම (Render Table)
 */
function renderCombinedSubjectsTable() {
  const grade = cleanGradeNum(document.getElementById("combModalGradeSelect").value);
  const tbody = document.getElementById("combSubjectTableBody");
  if (!tbody) return;

  const gradeItems = (window.combinedCurriculumSubjects || []).filter(it => cleanGradeNum(it.grade) === grade);

  if (gradeItems.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="3" class="p-4 text-center text-slate-400 font-semibold text-xs">
          මෙම ශ්‍රේණිය සඳහා තවමත් ඒකාබද්ධ විෂයන් සකසා නොමැත. ඉහත පෝරමයෙන් සාදන්න.
        </td>
      </tr>
    `;
    return;
  }

  tbody.innerHTML = gradeItems.map(item => `
    <tr class="border-b border-slate-100 hover:bg-slate-50 transition">
      <td class="p-2.5 font-extrabold text-slate-800">
        <i class="fa-solid fa-layer-group text-indigo-600 mr-1.5"></i>${item.name}
      </td>
      <td class="p-2.5 font-semibold text-slate-600 text-xs">
        ${item.subjects.map(s => `<span class="inline-block bg-slate-100 border border-slate-200 px-2 py-0.5 rounded text-[11px] mr-1 mb-0.5">${s}</span>`).join("")}
      </td>
      <td class="p-2.5 text-center">
        <button type="button" onclick="deleteCombinedSubjectEntry('${item.id}')" class="text-rose-400 hover:text-rose-600 p-1.5 rounded-lg hover:bg-rose-50 transition" title="ඉවත් කරන්න">
          <i class="fa-regular fa-trash-can text-sm"></i>
        </button>
      </td>
    </tr>
  `).join("");
}

/**
 * සියල්ල ස්ථිරව සුරැකීම සහ Drag Tray එකට යාවත්කාලීන කිරීම
 */

// =========================================================================
// ONE-BY-ONE COMBINED SUBJECT BUILDER CONTROLLER
// =========================================================================
const FIREBASE_KEY_PREFIX = "__fbkey__";

function encodeFirebaseKey(key) {
  if (!key) {
    throw new Error("Empty Firebase key");
  }

  if (
    !/[.#$/\[\]\x00-\x1F\x7F]/.test(key) &&
    !key.startsWith(FIREBASE_KEY_PREFIX)
  ) {
    return key;
  }

  const hex = Array.from(key)
    .map(ch => ch.codePointAt(0).toString(16))
    .join("_");

  return FIREBASE_KEY_PREFIX + hex;
}

function encodeFirebaseData(obj) {
  if (Array.isArray(obj)) {
    return obj.map(encodeFirebaseData);
  }

  if (obj !== null && typeof obj === "object") {
    return Object.fromEntries(
      Object.entries(obj).map(([key, value]) => [
        encodeFirebaseKey(key),
        encodeFirebaseData(value)
      ])
    );
  }

  return obj;
}

function decodeFirebaseData(obj) {
  if (Array.isArray(obj)) {
    return obj.map(decodeFirebaseData);
  }

  if (obj !== null && typeof obj === "object") {
    return Object.fromEntries(
      Object.entries(obj).map(([key, value]) => {
        let originalKey = key;

        if (key.startsWith(FIREBASE_KEY_PREFIX)) {
          const hex = key.slice(FIREBASE_KEY_PREFIX.length);
          originalKey = String.fromCodePoint(
            ...hex.split("_").map(h => parseInt(h, 16))
          );
        }

        return [originalKey, decodeFirebaseData(value)];
      })
    );
  }

  return obj;
}
    
    // =========================================================================
// ONE-BY-ONE COMBINED SUBJECT BUILDER CONTROLLER
// =========================================================================
function v3BuildPayload() {
  // 1. විෂය නිර්දේශ දත්ත පිරිසිදු කිරීම (applicableClassIds සහ periodType ඇතුළත්ව)
  const cleanCurriculum = (Array.isArray(curriculumSubjects) ? curriculumSubjects : Object.values(curriculumSubjects || {})).map((cs, idx) => ({
    id: cs.id || (typeof getSubjectUniqueId === "function" ? getSubjectUniqueId(cs, idx) : `cs_${cs.grade}_${idx}`),
    grade: cs.grade,
    subject: cs.subject,
    maxWeekly: cs.maxWeekly,
    periodType: cs.periodType || "SINGLE",
    teacherMode: ["CORE2", "CORE3"].includes(cs.teacherMode) ? cs.teacherMode : "SINGLE",
    teachingMediums: advMediums(cs), // retained legacy metadata; class rules control medium
    // 🔴 1. අත්‍යවශ්‍යයි: අදාළ පන්ති ලැයිස්තුව Firebase වෙත සුරැකීම
    applicableClassIds: Array.isArray(cs.applicableClassIds) ? cs.applicableClassIds : [],
    teacherIds: typeof getNormalizedTeacherIds === "function" ? getNormalizedTeacherIds(cs.teacherIds) : (cs.teacherIds || [])
  }));

  // 2. පන්ති ලැයිස්තුව පිරිසිදු කිරීම (subjectTeachers හි EXCLUDED අගය සහතික කිරීම)
  const cleanClasses = (schoolClasses || []).map(cls => ({
    ...cls,
    id: cls.id,
    name: cls.name,
    grade: cls.grade,
    classTeacherId: cls.classTeacherId || null,
    // 🔴 2. අත්‍යවශ්‍යයි: EXCLUDED අගය Firebase වෙත සුරැකීමට subjectTeachers පිරිසිදු Object එකක් ලෙස යැවීම
    subjectTeachers: cls.subjectTeachers ? { ...cls.subjectTeachers } : {},
    combinedSubjectGroups: cls.combinedSubjectGroups ? { ...cls.combinedSubjectGroups } : {},
    advancedTeacherRules: cls.advancedTeacherRules || {}
  }));

  // LocalStorage වලින් පවතින Combined Subjects සහ Groups කියවා ගැනීම
  let currentCombined = window.combinedCurriculumSubjects;
  if (!currentCombined || currentCombined.length === 0) {
    try {
      currentCombined = JSON.parse(localStorage.getItem("sch_combined_subjects_v1") || "[]");
    } catch(e) { currentCombined = []; }
  }

  let currentClusters = {};
  try {
    currentClusters = JSON.parse(localStorage.getItem("sch_cluster_groups_v1") || "{}");
  } catch(e) { currentClusters = {}; }

  // Allocation මතකය
  const currentAllocations = window.classSubjectAllocations || {};

  const rawPayload = {
    grades: gradeSettings || [],
    classes: cleanClasses, // 🔴 පිරිසිදු කළ පන්ති දත්ත
    curriculum: cleanCurriculum, // 🔴 applicableClassIds සහිත විෂය දත්ත
    classSubjectAllocations: currentAllocations,
    gradeMaster: gradeMasterSchedule || [],
    teachers: (teachers || []).map(t => ({
      id: t.id,
      schoolNo: t.schoolNo || "",
      name: t.name || "",
      phone: t.phone || "",
      subject: t.subject || "",
      subjects: teacherSubjectList(t),
      sections: t.sections || ["All"],
      teachingMediums: advMediums(t),
      leaveStatus: t.leaveStatus || "present",
      isExempt: !!t.isExempt,
      fixedReliefPeriods: fixedReliefPeriods(t),
      fixedReliefReason: t.fixedReliefReason || "",
      allowOver35: !!t.allowOver35,
      isActive: t.isActive !== false
    })),
    schedule: masterSchedule || [],
    combinedCurriculumSubjects: currentCombined || [],
    clusterGroups: currentClusters || {}
  };

  return JSON.parse(JSON.stringify(rawPayload));
}

// V3: top-level atomic partial writes, retaining Firebase acknowledgement.
let v3Baseline = null;
let v3Pending = null;
let v3WritesInFlight = 0;
function v3SyncStatus(message) {
  const el = document.getElementById("v3SyncStatus");
  if (el) el.textContent = message;
}
function v3Patch(before, after) {
  const patch = {};
  for (const key of Object.keys(after)) {
    if (before !== null && !Object.prototype.hasOwnProperty.call(before,key) && after[key] && typeof after[key] === "object" && Object.keys(after[key]).length === 0) continue;
    if (before === null || JSON.stringify(before[key]) !== JSON.stringify(after[key])) {
      patch[key] = encodeFirebaseData(after[key]);
    }
  }
  return patch;
}
function saveAllToStorage(waitForCloud = false) {
  const start = performance.now();
  const cleanPayload = v3BuildPayload();
  const currentClusters = cleanPayload.clusterGroups;
  const currentAllocations = cleanPayload.classSubjectAllocations;

  // 🔴 3. LocalStorage Backups සියල්ල එකවර යාවත්කාලීන කිරීම
  try {
    localStorage.setItem("sch_app_data_v2026_final", JSON.stringify(cleanPayload));
    localStorage.setItem("sch_cluster_groups_v1", JSON.stringify(currentClusters));
    localStorage.setItem("sch_permanent_allocations_v1", JSON.stringify(currentAllocations));
  } catch (err) {
    console.error("LocalStorage Save Error:", err);
    if (waitForCloud === true && !(isFirebaseActive && firebaseDb)) throw err;
  }

  if (isFirebaseActive && firebaseDb) {
    const patch = v3Patch(v3Baseline, cleanPayload);
    const keys = Object.keys(patch);
    if (!keys.length) {
      const existing = v3Pending || Promise.resolve("cloud");
      return waitForCloud === true ? existing : undefined;
    }
    // Set baseline before update because Firebase may emit a local event immediately.
    v3Baseline = cleanPayload;
    const ref = firebaseDb.ref("timetable_system");
    const networkStart = performance.now();
    v3WritesInFlight++;
    v3SyncStatus("Saving to cloud…");
    const write = ref.update(patch).then(() => {
      v3Record("Firebase acknowledgement", networkStart, keys.join(", "));
      v3WritesInFlight--;
      if (!v3WritesInFlight) v3SyncStatus("Cloud saved");
      return "cloud";
    }).catch(error => {
      // Force a fresh comparison on retry; never claim a failed write succeeded.
      v3Baseline = null;
      v3WritesInFlight--;
      v3SyncStatus("Save failed — retry");
      throw error;
    });
    v3Pending = write;
    write.then(() => { if (v3Pending === write) v3Pending = null; }, () => { if (v3Pending === write) v3Pending = null; });
    v3Record("Local save preparation", start, keys.join(", "));
    if (waitForCloud === true) return write;
    write.catch(error => { console.error("Firebase Sync Error:", error); alert("Firebase save failed: " + error.message); });
  } else {
    v3Record("Local-only save", start);
    v3SyncStatus("Saved locally only");
    if (waitForCloud === true) return Promise.resolve("local");
  }
}

window.saveAllToStorage = saveAllToStorage;

    

   // =========================================================================
// ADVANCED COMBINED SUBJECT BUILDER (WITH EDIT, DELETE & TRAY RESTORE)
// =========================================================================

window.combinedCurriculumSubjects = JSON.parse(localStorage.getItem("sch_combined_subjects_v1") || "[]");
window.combStagedItems = [];
window.editingCombinedSubjectId = null; // සංස්කරණය කරන විෂයේ ID එක

function openCombinedSubjectModal(targetGrade = null) {
  const gradeSel = document.getElementById("combModalGradeSelect");
  if (!gradeSel) return;

  const grades = [...new Set((schoolClasses || []).map(c => cleanGradeNum(c.grade)))].sort((a,b) => a - b);
  gradeSel.innerHTML = grades.map(g => `<option value="${g}">Grade ${g}</option>`).join("");

  if (targetGrade && grades.includes(cleanGradeNum(targetGrade))) {
    gradeSel.value = cleanGradeNum(targetGrade);
  }

  cancelEditingCombinedSubject();
  loadCombinedModalData();

  const modal = document.getElementById("combinedSubjectModal");
  if (modal) modal.classList.remove("hidden");
}

function closeCombinedSubjectModal() {
  cancelEditingCombinedSubject();
  const modal = document.getElementById("combinedSubjectModal");
  if (modal) modal.classList.add("hidden");
}

function onCombinedGradeChange() {
  cancelEditingCombinedSubject();
  loadCombinedModalData();
}

function loadCombinedModalData() {
  const grade = cleanGradeNum(document.getElementById("combModalGradeSelect").value);
  const subSel = document.getElementById("combOneSubSelect");
  const subjectsOfGrade = (curriculumSubjects || []).filter(cs => cleanGradeNum(cs.grade) === grade);

  if (subjectsOfGrade.length === 0) {
    subSel.innerHTML = `<option value="">විෂයන් නැත</option>`;
  } else {
    subSel.innerHTML = subjectsOfGrade.map(cs => `<option value="${cs.subject}">${cs.subject}</option>`).join("");
  }

  onCombOneSubChange();
  renderStagedTable();
  renderSavedCombinedSubjectsList();
}

/**
 * විෂය වෙනස් කළ විට ඊට අදාළ Groups පෙරීම
 */
function onCombOneSubChange() {
  const grade = cleanGradeNum(document.getElementById("combModalGradeSelect").value);
  const subjectName = document.getElementById("combOneSubSelect").value;
  const grpSel = document.getElementById("combOneGrpSelect");
  if (!grpSel || !subjectName) return;

  const subKey = cleanSubjectKey(subjectName);
  const classesOfGrade = (schoolClasses || []).filter(c => cleanGradeNum(c.grade) === grade);

  let clusterStorage = {};
  try { clusterStorage = JSON.parse(localStorage.getItem("sch_cluster_groups_v1") || "{}"); } catch(e){}

  const groupMap = {};

  classesOfGrade.forEach(cls => {
    const cId = String(cls.id || cls.name).trim();
    const storageKey = `${cId}___${subKey}`;

    let grp = (cls.combinedSubjectGroups && cls.combinedSubjectGroups[subKey]) 
              ? cls.combinedSubjectGroups[subKey] 
              : clusterStorage[storageKey];

    if (grp && grp !== "none") {
      const cleanGrp = grp.replace("group_", "GR 0");
      if (!groupMap[cleanGrp]) groupMap[cleanGrp] = [];
      groupMap[cleanGrp].push(cls.name || cId);
    }
  });

  const keys = Object.keys(groupMap);
  if (keys.length === 0) {
    grpSel.innerHTML = `<option value="">-- කාණ්ඩ (Groups) නැත --</option>`;
  } else {
    grpSel.innerHTML = keys.map(k => {
      return `<option value="${k}" data-classes="${groupMap[k].join("|")}">${k} (${groupMap[k].join(", ")})</option>`;
    }).join("");
  }
}

function addStagedSubjectEntry() {
  const subjectName = document.getElementById("combOneSubSelect").value;
  const grpSel = document.getElementById("combOneGrpSelect");
  const groupCode = grpSel.value;

  if (!subjectName || !groupCode) {
    alert("කරුණාකර විෂය සහ අදාළ කාණ්ඩය තෝරන්න.");
    return;
  }

  const selectedOpt = grpSel.options[grpSel.selectedIndex];
  const groupClasses = selectedOpt ? selectedOpt.getAttribute("data-classes").split("|") : [];

  if (window.combStagedItems.some(i => i.subject === subjectName)) {
    alert(`'${subjectName}' දැනටමත් ලැයිස්තුවට එක් කර ඇත.`);
    return;
  }

  if (window.combStagedItems.length > 0 && window.combStagedItems[0].groupCode !== groupCode) {
    alert(`දෝෂයකි: සියලු විෂයන් එකම කාණ්ඩයට (${window.combStagedItems[0].groupCode}) අයත් විය යුතුය.`);
    return;
  }

  window.combStagedItems.push({
    subject: subjectName,
    groupCode: groupCode,
    classes: groupClasses
  });

  const nameInput = document.getElementById("combFinalNameInput");
  if (!nameInput.value.trim()) {
    nameInput.value = `සෞන්දර්ය කාණ්ඩය (${groupCode})`;
  }

  renderStagedTable();
}

function removeStagedSubjectEntry(index) {
  window.combStagedItems.splice(index, 1);
  renderStagedTable();
}

function renderStagedTable() {
  const tbody = document.getElementById("combStagedTableBody");
  if (!tbody) return;

  if (window.combStagedItems.length === 0) {
    tbody.innerHTML = `<tr><td colspan="3" class="p-3 text-center text-slate-400 text-xs">විෂයන් තෝරා '+ එක් කරන්න' ඔබන්න.</td></tr>`;
    return;
  }

  tbody.innerHTML = window.combStagedItems.map((item, idx) => `
    <tr class="border-b border-slate-100 hover:bg-slate-50 transition">
      <td class="p-2 font-bold text-slate-800">${item.subject}</td>
      <td class="p-2 text-indigo-700 font-bold">${item.groupCode} (${item.classes.join(", ")})</td>
      <td class="p-2 text-center">
        <button type="button" onclick="removeStagedSubjectEntry(${idx})" class="text-rose-400 hover:text-rose-600 p-1">
          <i class="fa-regular fa-trash-can"></i>
        </button>
      </td>
    </tr>
  `).join("");
}

/**
 * ඒකාබද්ධ විෂය සෑදීම හෝ යාවත්කාලීන කිරීම (Create / Update)
 */
function finalizeCombinedSubject() {
  const grade = cleanGradeNum(document.getElementById("combModalGradeSelect").value);
  const nameInput = document.getElementById("combFinalNameInput");
  const combinedName = nameInput ? nameInput.value.trim() : "";

  if (window.combStagedItems.length < 2) {
    alert("ඒකාබද්ධ විෂයක් සඳහා අවම වශයෙන් විෂයන් 2ක් වත් එක් කළ යුතුය.");
    return;
  }
  if (!combinedName) {
    alert("කරුණාකර ඒකාබද්ධ විෂය සඳහා නමක් ඇතුළත් කරන්න.");
    return;
  }

  const groupCode = window.combStagedItems[0].groupCode;
  const targetClasses = window.combStagedItems[0].classes;
  const subjectsList = window.combStagedItems.map(it => it.subject);

  const firstSub = (curriculumSubjects || []).find(cs => cleanGradeNum(cs.grade) === grade && cs.subject === subjectsList[0]);
  const defaultWeekly = firstSub ? Number(firstSub.maxWeekly) || 2 : 2;

  if (window.editingCombinedSubjectId) {
    // ✏️ UPDATE EXISTING
    const targetIdx = window.combinedCurriculumSubjects.findIndex(c => c.id === window.editingCombinedSubjectId);
    if (targetIdx !== -1) {
      window.combinedCurriculumSubjects[targetIdx].name = combinedName;
      window.combinedCurriculumSubjects[targetIdx].groupCode = groupCode;
      window.combinedCurriculumSubjects[targetIdx].targetClassIds = targetClasses;
      window.combinedCurriculumSubjects[targetIdx].subjects = subjectsList;
      window.combinedCurriculumSubjects[targetIdx].maxWeekly = defaultWeekly;
    }
    alert(`සාර්ථකයි! '${combinedName}' යාවත්කාලීන කරන ලදි.`);
  } else {
    // ➕ CREATE NEW
    const newCombined = {
      id: `comb_${Date.now()}`,
      grade: grade,
      name: combinedName,
      groupCode: groupCode,
      targetClassIds: targetClasses,
      subjects: subjectsList,
      maxWeekly: defaultWeekly,
      isCombined: true
    };
    window.combinedCurriculumSubjects.push(newCombined);
    alert(`සාර්ථකයි! '${combinedName}' අලුතින් එක් කරන ලදි.`);
  }

  saveCombinedSubjectsToStorage();
  cancelEditingCombinedSubject();
  loadCombinedModalData();
  refreshTimetableAndTray();
}

/**
 * ✏️ සංස්කරණය සඳහා තොරතුරු පෝරමයට පැටවීම (Edit Handler)
 */
function editSavedCombinedSubject(id) {
  const item = (window.combinedCurriculumSubjects || []).find(c => c.id === id);
  if (!item) return;

  window.editingCombinedSubjectId = item.id;
  document.getElementById("combFinalNameInput").value = item.name;

  window.combStagedItems = (item.subjects || []).map(sub => ({
    subject: sub,
    groupCode: item.groupCode,
    classes: item.targetClassIds || []
  }));

  const btn = document.getElementById("combFinalizeBtn");
  const cancelBtn = document.getElementById("combCancelEditBtn");
  if (btn) btn.innerHTML = `<i class="fa-solid fa-pen-to-square text-[11px]"></i> ✏️ යාවත්කාලීන කරන්න`;
  if (cancelBtn) cancelBtn.classList.remove("hidden");

  renderStagedTable();
}

function cancelEditingCombinedSubject() {
  window.editingCombinedSubjectId = null;
  window.combStagedItems = [];
  const nameInput = document.getElementById("combFinalNameInput");
  if (nameInput) nameInput.value = "";

  const btn = document.getElementById("combFinalizeBtn");
  const cancelBtn = document.getElementById("combCancelEditBtn");
  if (btn) btn.innerHTML = `<i class="fa-solid fa-link text-[11px]"></i> 🔗 ඒකාබද්ධ කරන්න`;
  if (cancelBtn) cancelBtn.classList.add("hidden");

  renderStagedTable();
}

/**
 * 🗑️ ඉවත් කිරීම සහ තනි විෂයන් නැවත Tray එකට ගෙන්වා ගැනීම (Delete & Restore Handler)
 */
function deleteSavedCombinedSubject(id) {
  const item = (window.combinedCurriculumSubjects || []).find(c => c.id === id);
  if (!item) return;

  const confirmMsg = `ඔබට '${item.name}' ඒකාබද්ධ විෂය ඉවත් කිරීමට අවශ්‍ය බව තහවුරු කරන්නද?\n\n` +
                     `• මෙහි අඩංගු (${item.subjects.join(", ")}) තනි විෂයන් නැවත Quota Tray එකට ලැබෙනු ඇත.\n` +
                     `• කාලසටහනේ මෙම විෂය සඳහා යොදා ඇති Slots තිබේ නම් ඒවාද ඉවත් වේ.`;

  if (!confirm(confirmMsg)) return;

  // 1. කාලසටහනෙන් (masterSchedule) අදාළ Combined Slots ඉවත් කිරීම
  if (Array.isArray(window.masterSchedule)) {
    window.masterSchedule = window.masterSchedule.filter(s => s.combinedSubjectId !== id);
  }

  // 2. Combined Subjects ලැයිස්තුවෙන් ඉවත් කිරීම
  window.combinedCurriculumSubjects = window.combinedCurriculumSubjects.filter(c => c.id !== id);

  // 3. LocalStorage වෙත සුරැකීම
  saveCombinedSubjectsToStorage();

  // 4. Modal එකේ ලැයිස්තුව යාවත්කාලීන කිරීම
  renderSavedCombinedSubjectsList();

  // 5. Grid සහ Drag Tray යාවත්කාලීන කිරීම (තනි විෂයන් ක්ෂණිකව Tray එකට නැවත පෙන්වයි)
  refreshTimetableAndTray();

  alert(`'${item.name}' සාර්ථකව ඉවත් කරන ලදි. අදාළ තනි විෂයන් නැවත Drag Tray එකට ලැබී ඇත.`);
}

/**
 * දැනට සාදා ඇති Combined Subjects ලැයිස්තුව ඇඳීම
 */
function renderSavedCombinedSubjectsList() {
  const grade = cleanGradeNum(document.getElementById("combModalGradeSelect").value);
  const tbody = document.getElementById("combSavedListTableBody");
  if (!tbody) return;

  const gradeItems = (window.combinedCurriculumSubjects || []).filter(c => cleanGradeNum(c.grade) === grade);

  if (gradeItems.length === 0) {
    tbody.innerHTML = `<tr><td colspan="4" class="p-3 text-center text-slate-400 text-xs">මෙම ශ්‍රේණිය සඳහා දැනට ඒකාබද්ධ විෂයන් සකසා නැත.</td></tr>`;
    return;
  }

  tbody.innerHTML = gradeItems.map(item => `
    <tr class="border-b border-slate-100 hover:bg-slate-50 transition">
      <td class="p-2 font-extrabold text-slate-800">
        <span class="text-indigo-600 mr-1"><i class="fa-solid fa-layer-group"></i></span>${item.name}
      </td>
      <td class="p-2 font-semibold text-slate-600 text-[11px]">
        ${item.subjects.join(", ")}
      </td>
      <td class="p-2 text-indigo-700 font-bold text-[11px]">
        ${item.groupCode} (${(item.targetClassIds || []).join(", ")})
      </td>
      <td class="p-2 text-center flex items-center justify-center gap-1.5">
        <button type="button" onclick="editSavedCombinedSubject('${item.id}')" class="text-amber-500 hover:text-amber-600 p-1" title="සංස්කරණය">
          <i class="fa-solid fa-pen-to-square text-xs"></i>
        </button>
        <button type="button" onclick="deleteSavedCombinedSubject('${item.id}')" class="text-rose-500 hover:text-rose-700 p-1" title="ඉවත් කරන්න (Delete)">
          <i class="fa-solid fa-trash-can text-xs"></i>
        </button>
      </td>
    </tr>
  `).join("");
}

function saveCombinedSubjectsToStorage() {
  try {
    localStorage.setItem("sch_combined_subjects_v1", JSON.stringify(window.combinedCurriculumSubjects));
  } catch(e) {
    console.error("Storage Error:", e);
  }
}

function refreshTimetableAndTray() {
  if (typeof saveAllToStorage === "function") saveAllToStorage();
  if (typeof renderClassTimetableGrid === "function") renderClassTimetableGrid();
  
  const activeClassId = window.currentSelectedClassId || (schoolClasses && schoolClasses[0] ? schoolClasses[0].id : null);
  if (activeClassId && typeof renderSubjectQuotaTray === "function") {
    renderSubjectQuotaTray(activeClassId);
  }
}

// Global Window Bindings
window.openCombinedSubjectModal = openCombinedSubjectModal;
window.closeCombinedSubjectModal = closeCombinedSubjectModal;
window.onCombinedGradeChange = onCombinedGradeChange;
window.onCombOneSubChange = onCombOneSubChange;
window.addStagedSubjectEntry = addStagedSubjectEntry;
window.removeStagedSubjectEntry = removeStagedSubjectEntry;
window.finalizeCombinedSubject = finalizeCombinedSubject;
window.editSavedCombinedSubject = editSavedCombinedSubject;
window.cancelEditingCombinedSubject = cancelEditingCombinedSubject;
window.deleteSavedCombinedSubject = deleteSavedCombinedSubject; 



/**
 * තෝරාගත් ශ්‍රේණියේ විෂයන් Dropdown එකට පැටවීම
 */
function loadCombinedModalSubjects() {
  const grade = cleanGradeNum(document.getElementById("combModalGradeSelect").value);
  const subSel = document.getElementById("combOneSubSelect");
  const subjectsOfGrade = (curriculumSubjects || []).filter(cs => cleanGradeNum(cs.grade) === grade);

  if (subjectsOfGrade.length === 0) {
    subSel.innerHTML = `<option value="">විෂයන් නැත</option>`;
  } else {
    subSel.innerHTML = subjectsOfGrade.map(cs => `<option value="${cs.subject}">${cs.subject}</option>`).join("");
  }

  onCombOneSubChange();
  renderStagedTable();
}

/**
 * තෝරාගත් විෂයට අදාළව දැනට පද්ධතියේ ඇති Groups පමණක් පෙරීම (Filter Groups)
 */


/**
 * විෂය සහ Group එක තාවකාලික වගුවට එක් කිරීම (+ එක් කරන්න)
 */




/**
 * මෙම විෂයන් සියල්ල එකතු කර Combined Subject එක සෑදීම
 */

function saveAllCombinedSubjects() {
  try {
    localStorage.setItem("sch_combined_subjects_v1", JSON.stringify(window.combinedCurriculumSubjects));
  } catch(e) {
    console.error(e);
  }

  if (typeof saveAllToStorage === "function") saveAllToStorage();

  // Drag Tray යාවත්කාලීන කිරීම
  const activeClassId = window.currentSelectedClassId || (schoolClasses && schoolClasses[0] ? schoolClasses[0].id : null);
  if (activeClassId && typeof renderSubjectQuotaTray === "function") {
    renderSubjectQuotaTray(activeClassId);
  }

  closeCombinedSubjectModal();
}

// Global Aliases
window.openCombinedSubjectModal = openCombinedSubjectModal;
window.closeCombinedSubjectModal = closeCombinedSubjectModal;
window.onCombinedGradeChange = onCombinedGradeChange;
window.onCombOneSubChange = onCombOneSubChange;
window.addStagedSubjectEntry = addStagedSubjectEntry;
window.removeStagedSubjectEntry = removeStagedSubjectEntry;
window.finalizeCombinedSubject = finalizeCombinedSubject;
window.saveAllCombinedSubjects = saveAllCombinedSubjects;
window.combinedSubjectModal = openCombinedSubjectModal;
    

    
// =========================================================================
// ONE-BY-ONE BASKET / COMBINED GROUPS CONTROLLER
// =========================================================================

function handleCombinedDragStart(e, combinedId) {
  const comb = (window.combinedCurriculumSubjects || []).find(c => c.id === combinedId);
  if (!comb) return;
  window.draggedSubjectData = {
    isCombined: true,
    combinedId: comb.id,
    subject: comb.name,
    subList: comb.subjects
  };
  e.dataTransfer.setData("text/plain", comb.name);
}

// handleSlotDrop ශ්‍රිතය තුළ window.draggedSubjectData.isCombined වූ විට:
if (window.draggedSubjectData && window.draggedSubjectData.isCombined) {
  const currentCls = (schoolClasses || []).find(c => String(c.id).trim() === String(classId).trim());
  
  // කාණ්ඩයේ ඇති සෑම විෂයකටම පන්තියේ දැනට පවරා ඇති ගුරුවරුන් ස්වයංක්‍රීයව කියවා ගැනීම
  const basketItems = window.draggedSubjectData.subList.map(subName => {
    const subKey = cleanSubjectKey(subName);
    const teacherId = (currentCls && currentCls.subjectTeachers && currentCls.subjectTeachers[subKey]) || null;
    return { subject: subName, teacherId: teacherId };
  });

  const slotObj = {
    classId: String(classId).trim(),
    day: Number(day),
    period: Number(period),
    subject: window.draggedSubjectData.subject,
    combinedSubjectId: window.draggedSubjectData.combinedId,
    isCombined: true,
    isBasket: true,
    basketItems: basketItems // ස්වයංක්‍රීයව බැඳුණු සියලු ගුරුවරුන් සහ විෂයන්
  };

  masterSchedule.push(slotObj);
}
    
// තිරයේ පෙන්වන තාවකාලික කාණ්ඩ ලැයිස්තුව
window.tempBasketList = [];

/**
 * Modal එක විවෘත කිරීම
 
function openCombinedSubjectModal(targetGrade = null) {
  const gradeSel = document.getElementById("basketModalGradeSelect");
  if (!gradeSel) return;

  // ශ්‍රේණි ලැයිස්තුව සකස් කිරීම
  const grades = [...new Set((schoolClasses || []).map(c => cleanGradeNum(c.grade)))].sort((a,b) => a - b);
  gradeSel.innerHTML = grades.map(g => `<option value="${g}">Grade ${g}</option>`).join("");

  if (targetGrade && grades.includes(cleanGradeNum(targetGrade))) {
    gradeSel.value = cleanGradeNum(targetGrade);
  }

  loadBasketDataForSelectedGrade();

  const modal = document.getElementById("combinedSubjectModal");
  if (modal) modal.classList.remove("hidden");
}

function closeCombinedSubjectModal() {
  const modal = document.getElementById("combinedSubjectModal");
  if (modal) modal.classList.add("hidden");
}
*/
/**
 * ශ්‍රේණිය වෙනස් වූ විට දත්ත නැවත පැටවීම
 */
function onBasketGradeChange() {
  loadBasketDataForSelectedGrade();
}

/**
 * තෝරාගත් ශ්‍රේණියේ විෂයන්, පන්ති සහ දැනට සුරකින ලද Groups කියවීම
 */
function loadBasketDataForSelectedGrade() {
  const grade = cleanGradeNum(document.getElementById("basketModalGradeSelect").value);
  const subjectSel = document.getElementById("basketNewSubjectSelect");
  const classBox = document.getElementById("basketClassCheckboxes");

  // 1. ශ්‍රේණියේ විෂයන් පිරවීම
  const subjectsOfGrade = (curriculumSubjects || []).filter(cs => cleanGradeNum(cs.grade) === grade);
  subjectSel.innerHTML = subjectsOfGrade.map(cs => `<option value="${cs.subject}">${cs.subject}</option>`).join("");

  // 2. ශ්‍රේණියේ පන්ති Checkboxes පිරවීම
  const classesOfGrade = (schoolClasses || []).filter(c => cleanGradeNum(c.grade) === grade);
  classBox.innerHTML = classesOfGrade.map(cls => {
    const cId = String(cls.id || cls.name).trim();
    return `
      <label class="inline-flex items-center gap-1 px-2 py-0.5 bg-slate-100 hover:bg-indigo-50 border border-slate-200 rounded-md text-[11px] font-bold text-slate-700 cursor-pointer select-none">
        <input type="checkbox" value="${cId}" class="basket-class-chk accent-indigo-600 rounded">
        ${cls.name}
      </label>
    `;
  }).join("");

  // 3. දැනට schoolClasses සහ LocalStorage හි ඇති Groups තාවකාලික ලැයිස්තුවට ගැනීම
  let clusterStorage = {};
  try { clusterStorage = JSON.parse(localStorage.getItem("sch_cluster_groups_v1") || "{}"); } catch(e){}

  const loadedMap = {}; // Key: "Subject___GroupCode" => [classIds]

  classesOfGrade.forEach(cls => {
    const cId = String(cls.id || cls.name).trim();
    subjectsOfGrade.forEach(cs => {
      const subKey = cleanSubjectKey(cs.subject);
      const storageKey = `${cId}___${subKey}`;

      let grp = (cls.combinedSubjectGroups && cls.combinedSubjectGroups[subKey]) 
                ? cls.combinedSubjectGroups[subKey] 
                : clusterStorage[storageKey];

      if (grp && grp !== "none") {
        const mapKey = `${cs.subject}___${grp}`;
        if (!loadedMap[mapKey]) {
          loadedMap[mapKey] = { subject: cs.subject, groupCode: grp, classIds: [] };
        }
        if (!loadedMap[mapKey].classIds.includes(cId)) {
          loadedMap[mapKey].classIds.push(cId);
        }
      }
    });
  });

  window.tempBasketList = Object.values(loadedMap);
  renderBasketTable();
}

/**
 * අලුතින් කාණ්ඩයක් ලැයිස්තුවට එක් කිරීම (+ එක් කරන්න)
 */
function addBasketGroupEntry() {
  const subject = document.getElementById("basketNewSubjectSelect").value;
  const groupCode = document.getElementById("basketNewGroupCode").value;

  // තෝරාගත් පන්ති ලබාගැනීම
  const selectedCheckboxes = document.querySelectorAll(".basket-class-chk:checked");
  const selectedClassIds = Array.from(selectedCheckboxes).map(cb => cb.value);

  if (!subject) {
    alert("කරුණාකර විෂයක් තෝරන්න.");
    return;
  }
  if (selectedClassIds.length === 0) {
    alert("කරුණාකර මෙම කාණ්ඩයට අදාළ පන්ති අවම වශයෙන් එකක් හෝ තෝරන්න.");
    return;
  }

  // දැනටමත් මෙම විෂය සහ Group එක ඇත්නම් පන්ති Update කිරීම, නැතිනම් අලුතින් එක් කිරීම
  const existing = window.tempBasketList.find(item => item.subject === subject && item.groupCode === groupCode);
  if (existing) {
    selectedClassIds.forEach(id => {
      if (!existing.classIds.includes(id)) existing.classIds.push(id);
    });
  } else {
    window.tempBasketList.push({
      subject: subject,
      groupCode: groupCode,
      classIds: selectedClassIds
    });
  }

  // Checkboxes uncheck කිරීම
  document.querySelectorAll(".basket-class-chk").forEach(cb => cb.checked = false);

  renderBasketTable();
}

/**
 * ලැයිස්තුවෙන් පේළියක් ඉවත් කිරීම
 */
function removeBasketGroupEntry(index) {
  window.tempBasketList.splice(index, 1);
  renderBasketTable();
}

/**
 * දත්ත වගුව තිරයේ ඇඳීම (Render Table)
 */
function renderBasketTable() {
  const tbody = document.getElementById("basketGroupTableBody");
  if (!tbody) return;

  if (window.tempBasketList.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="4" class="p-4 text-center text-slate-400 font-semibold text-xs">
          තවමත් කිසිදු පන්ති කාණ්ඩයක් ඇතුළත් කර නොමැත. ඉහත පෝරමයෙන් එක් කරන්න.
        </td>
      </tr>
    `;
    return;
  }

  tbody.innerHTML = window.tempBasketList.map((item, index) => {
    // පන්තිවල නම් සකස් කිරීම
    const classNames = item.classIds.map(cId => {
      const cls = (schoolClasses || []).find(c => String(c.id).trim() === cId || String(c.name).trim() === cId);
      return cls ? cls.name : cId;
    }).join(", ");

    return `
      <tr class="border-b border-slate-100 hover:bg-slate-50 transition">
        <td class="p-2.5 font-bold text-slate-800">
          <i class="fa-solid fa-book-open text-indigo-500 mr-1.5"></i>${item.subject}
        </td>
        <td class="p-2.5 font-semibold text-slate-600">${classNames}</td>
        <td class="p-2.5">
          <span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-black bg-indigo-50 text-indigo-700 border border-indigo-200">
            <i class="fa-solid fa-link text-[9px]"></i> ${item.groupCode}
          </span>
        </td>
        <td class="p-2.5 text-center">
          <button type="button" onclick="removeBasketGroupEntry(${index})" class="text-rose-400 hover:text-rose-600 p-1 transition" title="ඉවත් කරන්න">
            <i class="fa-regular fa-trash-can text-sm"></i>
          </button>
        </td>
      </tr>
    `;
  }).join("");
}

/**
 * සියල්ල සුරැකීම (Save All)
 */
function saveAllBasketGroups() {
  const grade = cleanGradeNum(document.getElementById("basketModalGradeSelect").value);
  const classesOfGrade = (schoolClasses || []).filter(c => cleanGradeNum(c.grade) === grade);

  // LocalStorage Backup එක කියවා ගැනීම
  let clusterStorage = {};
  try { clusterStorage = JSON.parse(localStorage.getItem("sch_cluster_groups_v1") || "{}"); } catch(e){}

  // 1. අදාළ ශ්‍රේණියේ පැරණි Groups ඉවත් කිරීම (Reset current grade groups)
  classesOfGrade.forEach(cls => {
    const cId = String(cls.id || cls.name).trim();
    cls.combinedSubjectGroups = cls.combinedSubjectGroups || {};
    
    Object.keys(cls.combinedSubjectGroups).forEach(subKey => {
      delete cls.combinedSubjectGroups[subKey];
      delete clusterStorage[`${cId}___${subKey}`];
    });
  });

  // 2. අලුත් Groups ඇතුළත් කිරීම
  window.tempBasketList.forEach(entry => {
    const subKey = cleanSubjectKey(entry.subject);

    entry.classIds.forEach(cId => {
      const cls = classesOfGrade.find(c => String(c.id).trim() === cId || String(c.name).trim() === cId);
      if (cls) {
        cls.combinedSubjectGroups = cls.combinedSubjectGroups || {};
        cls.combinedSubjectGroups[subKey] = entry.groupCode;
        clusterStorage[`${cId}___${subKey}`] = entry.groupCode;
      }
    });
  });

  // LocalStorage එකට ස්ථිරව ලිවීම
  try {
    localStorage.setItem("sch_cluster_groups_v1", JSON.stringify(clusterStorage));
  } catch(e) {}

  // පද්ධතියේ ප්‍රධාන Storage සහ UI Refresh කිරීම
  if (typeof saveAllToStorage === "function") saveAllToStorage();
  if (typeof renderCurriculumTable === "function") renderCurriculumTable();
  if (typeof renderClassTimetableGrid === "function") renderClassTimetableGrid();

  closeCombinedSubjectModal();
  alert(`සාර්ථකයි! Grade ${grade} සඳහා පන්ති කාණ්ඩ සැකසුම් සාර්ථකව සුරකින ලදි.`);
}

// Window Global Aliases
window.openCombinedSubjectModal = openCombinedSubjectModal;
window.closeCombinedSubjectModal = closeCombinedSubjectModal;
window.onBasketGradeChange = onBasketGradeChange;
window.addBasketGroupEntry = addBasketGroupEntry;
window.removeBasketGroupEntry = removeBasketGroupEntry;
window.saveAllBasketGroups = saveAllBasketGroups;
window.combinedSubjectModal = openCombinedSubjectModal;
    
// කාණ්ඩ දත්ත ගබඩාව (Memory + LocalStorage)
window.subjectBasketGroups = JSON.parse(localStorage.getItem("sch_basket_groups_v1") || "{}");

/**
 * Modal එක විවෘත කිරීම
 */
/*
  function openCombinedSubjectModal(targetGrade = null) {
  const gradeSelect = document.getElementById("groupModalGradeSelect");
  if (!gradeSelect) return;

  // 1. ශ්‍රේණි ලැයිස්තුව සැකසීම
  const grades = [...new Set((schoolClasses || []).map(c => cleanGradeNum(c.grade)))].sort((a,b) => a - b);
  gradeSelect.innerHTML = grades.map(g => `<option value="${g}">Grade ${g}</option>`).join("");

  if (targetGrade && grades.includes(cleanGradeNum(targetGrade))) {
    gradeSelect.value = cleanGradeNum(targetGrade);
  }

  loadSubjectsForSelectedGrade();

  const modal = document.getElementById("combinedSubjectModal");
  if (modal) modal.classList.remove("hidden");
}

    
function closeCombinedSubjectModal() {
  const modal = document.getElementById("combinedSubjectModal");
  if (modal) modal.classList.add("hidden");
}
*/
/**
 * තෝරාගත් ශ්‍රේණියේ විෂයන් Dropdown එකට පැටවීම
 */
function loadSubjectsForSelectedGrade() {
  const grade = cleanGradeNum(document.getElementById("groupModalGradeSelect").value);
  const subjectSelect = document.getElementById("groupModalSubjectSelect");
  if (!subjectSelect) return;

  const subjectsOfGrade = (curriculumSubjects || []).filter(cs => cleanGradeNum(cs.grade) === grade);
  
  if (subjectsOfGrade.length === 0) {
    subjectSelect.innerHTML = `<option value="">විෂයන් නැත</option>`;
  } else {
    subjectSelect.innerHTML = subjectsOfGrade.map(cs => `<option value="${cs.subject}">${cs.subject}</option>`).join("");
  }

  onGroupModalSubjectChange();
}

function onGroupModalGradeOrSubjectChange() {
  loadSubjectsForSelectedGrade();
}

/**
 * විෂය වෙනස් කළ විට ගුරුවරුන් සහ දැනට ඇති Group Code එක කියවීම
 */
function onGroupModalSubjectChange() {
  const grade = cleanGradeNum(document.getElementById("groupModalGradeSelect").value);
  const subjectName = document.getElementById("groupModalSubjectSelect").value;
  const groupSelect = document.getElementById("groupModalGroupCode");
  const container = document.getElementById("groupModalClassList");
  const notice = document.getElementById("groupRuleNotice");

  if (!subjectName) {
    container.innerHTML = `<div class="p-3 text-center text-xs text-slate-400">විෂයක් තෝරන්න</div>`;
    return;
  }

  const subKey = cleanSubjectKey(subjectName);
  const storageKey = `G${grade}___${subKey}`;

  // දැනට සුරකින ලද Group Code එක ලබාගැනීම
  const activeGroup = window.subjectBasketGroups[storageKey] || "none";
  groupSelect.value = activeGroup;

  // එම විෂයට සුදුසු ගුරුවරයා ස්වයංක්‍රීයව හඳුනාගැනීම (Auto-Link Teacher)
  const defaultTeacher = (teachers || []).find(t => teacherMatchesSubject(t,subKey));

  // අදාළ ශ්‍රේණියේ පන්ති ලැයිස්තුව පෙන්වීම
  const classesOfGrade = (schoolClasses || []).filter(c => cleanGradeNum(c.grade) === grade);
  container.innerHTML = "";

  classesOfGrade.forEach(cls => {
    // දැනට පන්තියට පවරා ඇති ගුරුවරයා (හෝ Auto-detected ප්‍රධාන ගුරුවරයා)
    let assignedTeacherId = (cls.subjectTeachers && cls.subjectTeachers[subKey]) || (defaultTeacher ? defaultTeacher.id : "");

    // ගුරු Dropdown විකල්ප සෑදීම
    let teacherOptions = `<option value="">-- ගුරුවරයෙකු නැත --</option>`;
    (teachers || []).forEach(t => {
      const isSelected = String(t.id).trim().toLowerCase() === String(assignedTeacherId).trim().toLowerCase();
      teacherOptions += `<option value="${t.id}" ${isSelected ? 'selected' : ''}>${t.name} [${t.schoolNo || t.id}]</option>`;
    });

    const row = document.createElement("div");
    row.className = "p-2.5 bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-between gap-3";
    row.innerHTML = `
      <div class="w-32">
        <span class="font-extrabold text-xs text-slate-800 block">${cls.name}</span>
        <span class="text-[10px] text-indigo-600 font-semibold current-row-grp">${activeGroup === 'none' ? 'තනි විෂය' : activeGroup}</span>
      </div>
      <div class="flex-1">
        <select data-class-id="${cls.id || cls.name}" class="group-modal-teacher-select w-full p-2 border border-slate-300 rounded-lg text-xs font-semibold bg-white outline-none focus:border-indigo-600">
          ${teacherOptions}
        </select>
      </div>
    `;
    container.appendChild(row);
  });

  // එකම කාණ්ඩයට අයත් අනෙකුත් විෂයන් පිළිබඳ දැනුම්දීම (Validation Information)
  if (activeGroup !== "none") {
    const siblingSubjects = Object.keys(window.subjectBasketGroups)
      .filter(k => k.startsWith(`G${grade}___`) && window.subjectBasketGroups[k] === activeGroup && k !== storageKey)
      .map(k => k.split("___")[1]);

    if (siblingSubjects.length > 0) {
      notice.innerHTML = `<i class="fa-solid fa-link"></i> ${activeGroup} ට අයත් අනෙකුත් විෂයන්: <b>${siblingSubjects.join(", ")}</b>`;
    } else {
      notice.innerText = `${activeGroup} යටතේ ක්‍රියාත්මක වේ.`;
    }
  } else {
    notice.innerText = "";
  }
}

/**
 * Dropdown එකෙන් Group Code එක වෙනස් කළ විට තිරය මත ලේබලය යාවත්කාලීන වීම
 */
function applyGroupCodeToCurrentSubject() {
  const selectedGroup = document.getElementById("groupModalGroupCode").value;
  document.querySelectorAll(".current-row-grp").forEach(span => {
    span.textContent = (selectedGroup === "none") ? "තනි විෂය" : selectedGroup;
  });
}

/**
 * දත්ත සුරැකීම (Validation සහ Persistence සහිතව)
 */
function saveCombinedSubjectConfiguration() {
  const grade = cleanGradeNum(document.getElementById("groupModalGradeSelect").value);
  const subjectName = document.getElementById("groupModalSubjectSelect").value;
  const groupCode = document.getElementById("groupModalGroupCode").value;

  if (!subjectName) {
    alert("කරුණාකර විෂයක් තෝරන්න.");
    return;
  }

  const subKey = cleanSubjectKey(subjectName);
  const storageKey = `G${grade}___${subKey}`;

  // 1. Group Code සුරැකීම
  if (groupCode !== "none") {
    window.subjectBasketGroups[storageKey] = groupCode;
  } else {
    delete window.subjectBasketGroups[storageKey];
  }

  try {
    localStorage.setItem("sch_basket_groups_v1", JSON.stringify(window.subjectBasketGroups));
  } catch (e) {}

  // 2. පන්තිවල ගුරුවරුන් සහ Group දත්ත යාවත්කාලීන කිරීම
  const rows = document.querySelectorAll("#groupModalClassList > div");
  const classesOfGrade = (schoolClasses || []).filter(c => cleanGradeNum(c.grade) === grade);

  rows.forEach(row => {
    const teacherSel = row.querySelector(".group-modal-teacher-select");
    if (!teacherSel) return;

    const classId = teacherSel.getAttribute("data-class-id");
    const teacherId = teacherSel.value ? teacherSel.value.trim() : null;

    const cls = classesOfGrade.find(c => String(c.id).trim() === classId || String(c.name).trim() === classId);
    if (cls) {
      cls.subjectTeachers = cls.subjectTeachers || {};
      cls.combinedSubjectGroups = cls.combinedSubjectGroups || {};

      if (teacherId) {
        cls.subjectTeachers[subKey] = teacherId;
      } else {
        delete cls.subjectTeachers[subKey];
      }

      // පන්තියේ Group දත්ත සටහන් කිරීම
      if (groupCode !== "none") {
        cls.combinedSubjectGroups[subKey] = groupCode;
      } else {
        delete cls.combinedSubjectGroups[subKey];
      }
    }
  });

  // Main Storage Save
  if (typeof saveAllToStorage === "function") saveAllToStorage();
  if (typeof renderCurriculumTable === "function") renderCurriculumTable();
  if (typeof renderClassTimetableGrid === "function") renderClassTimetableGrid();

  closeCombinedSubjectModal();
  alert(`සාර්ථකයි! Grade ${grade} - '${subjectName}' විෂය සඳහා [${groupCode === 'none' ? 'තනි විෂය' : groupCode}] සාර්ථකව යාවත්කාලීන කරන ලදි.`);
}

window.openCombinedSubjectModal = openCombinedSubjectModal;
window.closeCombinedSubjectModal = closeCombinedSubjectModal;
window.onGroupModalGradeOrSubjectChange = onGroupModalGradeOrSubjectChange;
window.onGroupModalSubjectChange = onGroupModalSubjectChange;
window.applyGroupCodeToCurrentSubject = applyGroupCodeToCurrentSubject;
window.saveCombinedSubjectConfiguration = saveCombinedSubjectConfiguration;
  
// =========================================================================
// 🖨️ A4 CUSTOMIZABLE PRINT ENGINE (1, 2, හෝ 4 per A4 Sheet) - SYNTAX SAFE
// =========================================================================
function printCustomTimetables(type = 'CLASS', layout = '2', selectedClassId = null, filteredReport = null) {
  layout = ['1','2','4'].includes(String(layout)) ? String(layout) : '2';
  const isClass = type === 'CLASS', full = layout === '1', pocket = layout === '4';
  const items = [...(filteredReport ? filteredReport.rows : (isClass ? schoolClasses : teachers))].filter(item => !isClass || selectedClassId == null || advKey(item.id) === advKey(selectedClassId)).sort(isClass ? v7ClassSort : v7TeacherSort);
  if (!items.length) { alert('මුද්‍රණය කිරීමට කිසිදු දත්තයක් හමු නොවීය.'); return; }
  const win = window.open('', '_blank');
  if (!win) { alert('කරුණාකර Popup Blocker එක අක්‍රිය කර නැවත උත්සාහ කරන්න.'); return; }
  const esc = advEscape;
  const teacher = id => teachers.find(t => advKey(t.id) === advKey(id));
  const number = t => String(t?.schoolNo ?? '').trim() || String(t?.id ?? '—');
  const shortName = name => String(name || '').trim().split(/\s+/).filter(Boolean).slice(-2).join(' ');
  const teacherLabel = id => { const t = teacher(id) || {id}; return `<b class="number">${esc(number(t))}</b>${pocket ? '' : ' ' + esc(full ? t.name || '' : shortName(t.name))}`; };
  const lines = arr => arr.map(x => `<div class="entry">${x}</div>`).join('');
  const details = (part, slot) => {
    const groups = advSlotGroups(part);
    const room = part.labId || part.roomId || (part === slot ? '' : slot.labId || slot.roomId);
    const roomText = full && room ? `<div class="meta">${esc(room)}</div>` : '';
    const ids = advSlotIds(part);
    return `<div class="subject">${esc(part.subject || slot.subject || '—')}</div>` + (groups.length ? lines(groups.map(g => `<span class="meta">${esc(g.medium || '')}: ${advIds(g.teacherIds).map(teacherLabel).join(' / ') || '—'}${full && g.roomId ? ' · '+esc(g.roomId) : ''}</span>`)) : `<div class="meta">${ids.map(teacherLabel).join(' / ') || '—'}</div>`) + roomText;
  };
  const days = ['සඳුදා','අඟහරුවාදා','බදාදා','බ්‍රහස්පතින්දා','සිකුරාදා'];
  const dayShort = ['සඳු','අඟ','බදා','බ්‍රහ','සිකු'];
  const school = 'ගිංතොට මහා විද්‍යාලය';
  const schedule = Array.from(masterSchedule || []);
  const card = item => {
    const id = advKey(item.id), name = advKey(item.name);
    const classMatch = s => [id,name].includes(advKey(s.classId));
    const teacherMatch = s => advHasTeacher(s,item.id) || (!!name && advHasTeacher(s,item.name));
    const title = isClass ? esc(item.name || item.id) + ' — පන්ති කාලසටහන' : `<b class="number">${esc(number(item))}</b> — <span class="teacher-name">${esc(String(item.name || "").trim() || String(item.teacherName || "").trim() || 'නම ඇතුළත් කර නැත')}</span><br>ගුරු කාලසටහන`;
    const master = teacher(item.classTeacherId);
    const extra = isClass ? (master ? 'පන්තිභාර ගුරු: '+teacherLabel(master.id) : '') : (full ? 'විෂය: '+esc(teacherSubjectList(item).join(' / '))+' · අංශය: '+esc(advIds(item.sections).join(', '))+' · සතිපතා වාර: '+calculateTeacherWeeklyWorkload(item.id) : '');
    let rows = '';
    days.forEach((day,d) => {
      rows += `<tr><th class="day">${pocket ? dayShort[d] : day}</th>`;
      for(let p=1;p<=8;p++) {
        const slots = schedule.filter(s => normalizeDayNumber(s.day)===d && Number(s.period)===p && (isClass ? classMatch(s) : teacherMatch(s))).sort((a,b)=>v7ClassSort(advClass(a.classId)||{name:a.classId,id:a.classId},advClass(b.classId)||{name:b.classId,id:b.classId}));
        const content = slots.flatMap(slot => {
          const basket = Object.values(slot.basketItems || {});
          const parts = basket.length ? basket : [slot];
          if(isClass) return parts.map(part => details(part,slot));
          return parts.filter(teacherMatch).map(part => `<div class="subject">${esc(part.subject || slot.subject || '—')}</div><div class="class-name">${esc(advClass(slot.classId)?.name || slot.classId)}</div><div class="meta">${full ? advSlotGroups(part).filter(g=>advIds(g.teacherIds).some(t=>advKey(t)===id)).map(g=>' · '+esc(g.medium)+(g.roomId?' · '+esc(g.roomId):'')).join('') : ''}${full && (part.labId || slot.labId) ? ' · '+esc(part.labId || slot.labId) : ''}</div>`);
        });
        rows += `<td>${content.length ? lines([...new Set(content)]) : '–'}</td>`;
      }
      rows += '</tr>';
    });
    return `<article class="card"><header><div class="school">${school}</div><div class="title">${title}</div>${extra ? `<div class="extra">${extra}</div>` : ''}</header><table><colgroup><col class="day-width">${'<col>'.repeat(8)}</colgroup><thead><tr><th>දිනය</th>${Array.from({length:8},(_,i)=>`<th>${i+1}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></article>`;
  };
  const per = Number(layout), pages = [];
  if (filteredReport) {
    for(let i=0;i<items.length;i+=3) {
      const rows=items.slice(i,i+3).map(r=>`<tr><th class="day">${esc(r.name)}</th>${r.days.map(entries=>`<td>${entries.map(e=>`<div class="report-entry"><b>P${e.period}</b> — ${esc(e.subject)}${e.teacher ? `<div class="meta">${esc(e.teacher)}</div>` : ''}</div>`).join('')}</td>`).join('')}</tr>`).join('');
      pages.push(`<section class="page"><article class="card report-card"><header><div class="school">${school}</div><div class="title">පෙරහන් කළ කාලසටහන් වාර්තාව</div><div class="extra">${esc(filteredReport.label)}</div></header><table><colgroup><col style="width:10%">${'<col>'.repeat(5)}</colgroup><thead><tr><th>පන්තිය</th>${days.map(d=>`<th>${d}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></article></section>`);
    }
  } else for(let i=0;i<items.length;i+=per) pages.push(`<section class="page">${items.slice(i,i+per).map(card).join('')}</section>`);
  const css = `@page{size:A4 ${full||pocket?'landscape':'portrait'};margin:4mm} *{box-sizing:border-box} html,body{margin:0;padding:0;color:#111827;font-family:'Noto Sans Sinhala',Arial,sans-serif} .page{width:${full||pocket?288:201}mm;height:${full||pocket?201:288}mm;display:grid;grid-template-columns:${pocket?'repeat(2,minmax(0,1fr))':'minmax(0,1fr)'};grid-template-rows:${full?'minmax(0,1fr)':'repeat(2,minmax(0,1fr))'};gap:3mm;position:relative;break-after:page;page-break-after:always} ${pocket?'.page::before,.page::after{content:"";position:absolute;pointer-events:none}.page::before{left:50%;top:0;bottom:0;border-left:1px dashed #64748b}.page::after{top:50%;left:0;right:0;border-top:1px dashed #64748b}':''} .page:last-child{break-after:auto;page-break-after:auto}.card{min-width:0;min-height:0;border:1px solid #334155;padding:${full?3:1.5}mm;display:flex;flex-direction:column;break-inside:avoid;page-break-inside:avoid} header{text-align:center;margin-bottom:2mm;flex:none}.school{font-weight:700;font-size:${full?13:pocket?8:10}pt}.title{font-weight:700;font-size:${full?16:pocket?10:12}pt}.extra{font-size:${full?10:pocket?7:9}pt}.teacher-name{font-size:${pocket?8:full?14:10}pt;overflow-wrap:anywhere}.number{font-weight:900;color:#111827;white-space:nowrap} table{border-collapse:collapse;table-layout:fixed;width:100%;flex:1;min-height:0;font-size:${full?11:pocket?8:9}pt} .day-width{width:${full?11:pocket?13:12}%} th,td{border:1px solid #475569;text-align:center;vertical-align:middle;padding:${full?1.2:pocket?.35:.65}mm;overflow-wrap:anywhere;line-height:1.22} thead th,.day{background:#edf2f7;font-weight:700} thead th{height:${full?9:6}mm} .subject{font-weight:700}.class-name{font-size:1.28em;font-weight:900;line-height:1.18;color:#111827}.class-name+.meta:empty{display:none}.meta{font-size:.85em;line-height:1.2}.entry+.entry{border-top:1px dotted #94a3b8;margin-top:1px;padding-top:1px} .pdf-tools{display:flex;gap:10px;align-items:center;justify-content:center;padding:12px;background:#fff;font-size:13px;position:sticky;top:0;z-index:10;flex-wrap:wrap}.pdf-tools button{border:0;border-radius:8px;padding:10px 16px;background:#4338ca;color:white;font:inherit;font-weight:700;cursor:pointer}.pdf-tools button:disabled{opacity:.5;cursor:wait}.pdf-tools #downloadPdf{background:#047857} @media screen{body{background:#e5e7eb}.page{margin:8px auto;background:white}} @media print{.pdf-tools{display:none!important}*{print-color-adjust:exact;-webkit-print-color-adjust:exact}}`;
  win.document.open();
  win.document.write(`<!doctype html><html lang="si"><head><meta charset="utf-8"><title>කාලසටහන් මුද්‍රණය</title><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Noto+Sans+Sinhala:wght@400;600;700;900&display=swap"><style>${css}${filteredReport ? ".report-card table{flex:0 1 auto;font-size:11pt}.report-card td{text-align:left;vertical-align:top}.report-entry{padding:1mm 0}.report-entry+.report-entry{border-top:1px dotted #94a3b8}.report-card .day{font-size:1.2em}" : ""}</style></head><body><div class="pdf-tools"><button id="downloadPdf" disabled>PDF බාගත කරන්න</button><button id="printNow" disabled>මුද්‍රණය</button><span id="pdfStatus" role="status">සකස් කරමින්...</span></div>${pages.join('')}</body></html>`);
  win.document.close();
  // Fit unusually dense cells without clipping or discarding their contents.
  const fitAndPrint = async () => {
    if(win.closed)return;
    for(const c of win.document.querySelectorAll('.card')) {
      const table=c.querySelector('table'); let size=parseFloat(win.getComputedStyle(table).fontSize);
      for(let i=0;i<40 && (c.scrollHeight>c.clientHeight+1 || table.getBoundingClientRect().bottom>c.getBoundingClientRect().bottom-2);i++) {size*=.95;table.style.fontSize=size+'px';}
    }
    const download = win.document.getElementById('downloadPdf');
    const print = win.document.getElementById('printNow');
    const status = win.document.getElementById('pdfStatus');
    print.disabled = false;
    print.onclick = () => { win.focus(); win.print(); };
    let busy = false;
    // Load the same bundled PDF engine used by the main application, in the preview window.
    const loadScript = url => new Promise((resolve,reject) => {
      const script = win.document.createElement('script');
      const timeout = setTimeout(() => { script.remove(); reject(new Error('PDF library timeout')); }, 12000);
      script.src=url;
      script.onload=()=>{clearTimeout(timeout);resolve();};
      script.onerror=()=>{clearTimeout(timeout);script.remove();reject(new Error('PDF library unavailable'));};
      win.document.head.appendChild(script);
    });
    const ensurePdf = async () => {
      if (typeof win.html2pdf === 'function') return;
      for (const url of [
        'https://cdnjs.cloudflare.com/ajax/libs/html2pdf.js/0.10.1/html2pdf.bundle.min.js',
        'https://cdn.jsdelivr.net/npm/html2pdf.js@0.10.1/dist/html2pdf.bundle.min.js'
      ]) {
        try { await loadScript(url); if(typeof win.html2pdf === 'function') return; } catch(e) { console.warn(e); }
      }
      throw new Error('PDF library could not be loaded. Check internet/CDN access.');
    };
    let readyPdf = null;
    const createPdf = async () => {
      if (busy || win.closed) return;
      busy=true; download.disabled=true; print.disabled=true;
      try {
        status.textContent='PDF සකස් කරමින්...';
        await ensurePdf();
        if(win.document.fonts?.ready) await win.document.fonts.ready;
        const orientation=full||pocket?'landscape':'portrait';
        const sheets=[...win.document.querySelectorAll('.page')];
        const width=full||pocket?288:201, height=full||pocket?201:288;
        const options={margin:4, image:{type:'jpeg',quality:.95}, html2canvas:{scale:2,backgroundColor:'#ffffff',logging:false,useCORS:true}, jsPDF:{orientation,unit:'mm',format:'a4',compress:true},pagebreak:{mode:[]}};
        // Capture one sheet at a time to avoid browser canvas size limits.
        let pdf;
        for(let i=0;i<sheets.length;i++) {
          if(win.closed)return;
          status.textContent=`PDF: ${i+1} / ${sheets.length}`;
          const worker=win.html2pdf().set(options).from(sheets[i]).toCanvas();
          const canvas=await worker.get('canvas');
          if(!canvas || !canvas.width || !canvas.height) throw new Error('Empty page canvas');
          if(!pdf) {
            // jsPDF returns an API object; its constructor is not a jsPDF factory.
            // Reuse the actual bundled instance and replace its generated pages
            // with one blank page for the same exact-size image path as later sheets.
            pdf=await worker.toPdf().get('pdf');
            if (!pdf || ['addImage','addPage','deletePage','getNumberOfPages','save'].some(method => typeof pdf[method] !== 'function')) {
              throw new Error('Bundled jsPDF API unavailable');
            }
            const generatedPages=pdf.getNumberOfPages();
            pdf.addPage('a4',orientation);
            for(let p=0;p<generatedPages;p++) pdf.deletePage(1);
          } else pdf.addPage('a4',orientation);
          pdf.addImage(canvas.toDataURL('image/jpeg',.95),'JPEG',4,4,width,height,undefined,'FAST');
          canvas.width=0; canvas.height=0;
        }
        if(!pdf) throw new Error('No pages to export');
        readyPdf = pdf;
        status.textContent='PDF සකස් කර ඇත. බාගත කිරීමට බොත්තම ඔබන්න.';
      } catch(error) {
        console.error(error); status.textContent='PDF දෝෂය: '+(error?.message || String(error))+' — Print → Save as PDF භාවිත කළ හැක.';
      } finally {busy=false; download.disabled=!readyPdf; print.disabled=false;}
    };
    download.onclick=() => {
      if (busy || !readyPdf || win.closed) return;
      try {
        const filename = filteredReport ? 'Timetable_Filtered_Report.pdf' : isClass && selectedClassId != null ? `Timetable_Class_${String(items[0].name || items[0].id).replace(/[^\p{L}\p{N}_-]/gu, '_')}.pdf` : `Timetable_${type}_${layout}up.pdf`;
        readyPdf.save(filename);
        status.textContent='PDF බාගත කිරීම ආරම්භ කළා.';
      } catch(error) {
        console.error(error); status.textContent='PDF බාගත කිරීමේ දෝෂය: '+(error?.message || String(error));
      }
    };
    download.disabled=true;
    await createPdf();
  };
  if(win.document.fonts?.ready) win.document.fonts.ready.then(fitAndPrint,fitAndPrint); else setTimeout(fitAndPrint,400);
}

window.printCustomTimetables = printCustomTimetables;

// V28: read-only report of the selected grade filters; no schedule writes.
function printFilteredGradeReport() {
  const get = id => document.getElementById(id);
  const grade = get('gradeSelectFilter')?.value || 'ALL';
  const status = get('gradeReliefStatusFilter')?.value || 'ALL';
  const mode = get('gradeHighlightTypeSelect')?.value || 'NONE';
  const value = get('gradeHighlightValueSelect')?.value || '';
  if (mode !== 'NONE' && !value) { alert('කරුණාකර Highlight කිරීමට විෂය හෝ ගුරුවරයා තෝරන්න.'); return; }
  if (status === 'ALL' && mode === 'NONE') { alert('කරුණාකර පෙරහනක් හෝ Highlighter අගයක් තෝරන්න.'); return; }
  const key = v => String(v ?? '').trim().toLowerCase().replace(/[\s_-]/g,'');
  const rows=[];
  const classes=[...schoolClasses].filter(c=>grade==='ALL'||cleanGradeNum(c.grade)===parseInt(grade,10)).sort(v7ClassSort);
  for (const cls of classes) {
    const slots=(masterSchedule||[]).filter(s=>s && [key(cls.id),key(cls.name)].filter(Boolean).includes(key(s.classId)));
    const occupied=new Set(slots.filter(s=>s.subject && normalizeDayNumber(s.day)>=0 && normalizeDayNumber(s.day)<=4 && Number(s.period)>=1 && Number(s.period)<=8).map(s=>`${normalizeDayNumber(s.day)}:${Number(s.period)}`));
    if(status==='INCOMPLETE' && occupied.size>=40) continue;
    const days=Array.from({length:5},()=>[]);
    for(let d=0;d<5;d++) for(let p=1;p<=8;p++) {
      const here=slots.filter(s=>normalizeDayNumber(s.day)===d && Number(s.period)===p && s.subject);
      if(!here.length) {
        if(status==='INCOMPLETE' && mode==='NONE') days[d].push({period:p,subject:'හිස් කාලච්ඡේදය',teacher:''});
        continue;
      }
      if(status==='INCOMPLETE' && mode==='NONE') continue;
      for(const slot of here) {
        const basket=Object.values(slot.basketItems||{}); const parts=basket.length?basket:[slot];
        for(const part of parts) {
          const subject=String(part.subject||slot.subject||'').trim();
          const ids=advSlotIds(part); const relief=part.reliefTeacherId || (!basket.length?slot.reliefTeacherId:null);
          const actual=relief && advIds(relief).length ? advIds(relief) : ids;
          const missing=!advRegistered(actual);
          if(status==='NO_TEACHER'&&!missing) continue;
          if(mode==='SUBJECT'&&!subject.toLowerCase().includes(value.toLowerCase())) continue;
          if(mode==='TEACHER'&&!actual.some(id=>advKey(id)===advKey(value))&&!ids.some(id=>advKey(id)===advKey(value))) continue;
          const selected=mode==='TEACHER'?advIds([...actual,...ids]).filter(id=>advKey(id)===advKey(value)):actual;
          const label=selected.map(timetableTeacherLabel).join(' / ');
          const entry={period:p,subject,teacher:missing?(label?label+' · ගුරු නැත':'ගුරු නැත'):label};
          if(!days[d].some(e=>e.period===p&&e.subject===entry.subject&&e.teacher===entry.teacher))days[d].push(entry);
        }
      }
    }
    if(days.some(x=>x.length)) rows.push({id:cls.id,name:cls.name||cls.id,grade:cls.grade,days});
  }
  if(!rows.length){alert('තෝරාගත් පෙරහන් සඳහා දත්ත හමු නොවීය.');return;}
  const label=['gradeSelectFilter','gradeReliefStatusFilter','gradeHighlightTypeSelect','gradeHighlightValueSelect'].filter(id=>id!=='gradeHighlightValueSelect'||mode!=='NONE').map(id=>get(id)?.selectedOptions?.[0]?.textContent?.trim()).filter(Boolean).join(' | ');
  printCustomTimetables('CLASS','1',null,{rows,label});
}
window.printFilteredGradeReport=printFilteredGradeReport;



// =========================================================================
// 🚀 පන්තිය මත ක්ලික් කළ විට පන්ති කාලසටහනට කෙළින්ම මාරු වීම
// =========================================================================
function redirectToClassSchedule(classId) {
  if (!classId) return;

  // 1. පන්ති තෝරන Dropdown එක සොයා අගය ලබා දීම
  const classSelect = document.getElementById("activeClassSelect") || document.getElementById("classTimetableSelectClass");
  if (classSelect) {
    classSelect.value = classId;
  }

  // 2. Class Timetable Tab එක වෙත මාරු වීම
  if (typeof switchTab === "function") {
    switchTab("classTimetableTab");
  }

  // 3. එම පන්තියේ කාලසටහන Render කිරීම
  if (typeof renderClassTimetableGrid === "function") {
    renderClassTimetableGrid();
  }
}

// 🔴 ආදේශයක් අවශ්‍ය නමුත් තවමත් ආදේශ කර නැතිදැයි (Pending Relief) පරීක්ෂා කිරීම
function isSlotPendingRelief(slot) {
  if (!slot || !slot.subject) return false;

  if(Array.isArray(slot.teacherIds)){
    if(normalizeDayNumber(slot.day)!==normalizeDayNumber(window.activeDay ?? activeDay))return false;
    return advSlotIds(slot).some(id=>getPeriodAbsenceInfo(id,slot.period).isAbsent && !(window.generatedReliefResults||[]).some(r=>Number(r.period)===Number(slot.period)&&String(r.classId).split('+').some(c=>advKey(c)===advKey(slot.classId))&&advKey(r.absentTeacherId)===advKey(id)&&r.assignedId));
  }
  // A. දැනටමත් ආදේශක ගුරුවරයෙකු සිටී නම් Pending නොවේ
  if (slot.reliefTeacherId && slot.reliefTeacherId !== "NONE") return false;

  // B. ස්ලොට් එක ආදේශනයක් අවශ්‍ය ලෙස සලකුණු කර ඇත්නම්
  if (slot.needsRelief || slot.isReliefRequired) return true;

  // C. අදාළ ගුරුවරයා අද දින නිවාඩු ලබා ඇත්නම් (window.absentTeacherIds සමඟ සැසඳීම)
  if (Array.isArray(window.absentTeacherIds) && window.absentTeacherIds.length > 0) {
    const tid = String(slot.teacherId || '').trim().toLowerCase();
    if (tid && tid !== "none" && window.absentTeacherIds.map(a => String(a).toLowerCase()).includes(tid)) {
      return true;
    }
    // Basket Items තුළ සිටින ගුරුවරුන් පරීක්ෂාව
    if (Array.isArray(slot.basketItems)) {
      const isAnyBasketTeacherAbsent = slot.basketItems.some(b => {
        const bTid = String(b.teacherId || '').trim().toLowerCase();
        return bTid && bTid !== "none" && window.absentTeacherIds.map(a => String(a).toLowerCase()).includes(bTid);
      });
      if (isAnyBasketTeacherAbsent) return true;
    }
  }

  return false;
}

window.redirectToClassSchedule = redirectToClassSchedule;
window.isSlotPendingRelief = isSlotPendingRelief;

   // 🧹 6 B පන්තියේ Duplicate / Ghost Slots ස්ථිරවම පිරිසිදු කිරීම
function cleanDuplicateSlotsForClass(classId = "6B") {
  if (!Array.isArray(window.masterSchedule)) {
    console.error("masterSchedule දත්ත හමු නොවීය!");
    return;
  }

  const seen = new Set();
  const initialCount = window.masterSchedule.length;

  // සොයන පන්තියේ නමෙන් සියලුම Spaces සහ Hyphens ඉවත් කිරීම (උදා: "6 B" -> "6b")
  const targetClean = String(classId).trim().toLowerCase().replace(/[\s\-_]/g, '');

  window.masterSchedule = window.masterSchedule.filter(s => {
    if (!s) return false;

    const scIdClean = String(s.classId || '').trim().toLowerCase().replace(/[\s\-_]/g, '');

    // වෙනත් පන්තියක කොටු නම් එලෙසම තබයි
    if (scIdClean !== targetClean) return true;

    const p = Number(s.period);
    const d = Number(s.day);

    // 1. වලංගු නොවන කාලච්ඡේද (1-8) හෝ දින (0-4) සහිත Ghost slots ඉවත් කිරීම
    if (isNaN(p) || p < 1 || p > 8 || isNaN(d) || d < 0 || d > 4) {
      console.warn("❌ ඉවත් කළ වලංගු නොවන Slot එක:", s);
      return false;
    }

    // 2. එකම දිනය සහ කාලච්ඡේදය සඳහා දෙවරක් පැමිණෙන Duplicate slot එක ඉවත් කිරීම
    const key = `${d}_${p}`;
    if (seen.has(key)) {
      console.warn("❌ ඉවත් කළ Duplicate Slot එක:", s);
      return false;
    }

    seen.add(key);
    return true;
  });

  const removedCount = initialCount - window.masterSchedule.length;
  console.log(`✅ පිරිසිදු කිරීම අවසන්! ඉවත් කළ අමතර කොටු ගණන: ${removedCount}`);

  // දේශීයව සහ Firebase වෙත ස්ථිරවම Save කිරීම
  if (typeof saveAllToStorage === "function") saveAllToStorage();
  if (typeof syncToFirebase === "function") syncToFirebase();
  if (typeof syncMasterScheduleToFirebase === "function") syncMasterScheduleToFirebase();

  // UI යාවත්කාලීන කිරීම
  if (typeof renderClassTimetableGrid === "function") renderClassTimetableGrid();
  if (typeof renderGradeTimetableGrid === "function") renderGradeTimetableGrid();
  if (typeof refreshAllUI === "function") refreshAllUI();
}

// 6 B සඳහා ක්‍රියාත්මක කරන්න (Space තිබුණද නැතද හඳුනා ගනී)
cleanDuplicateSlotsForClass("6B");

    // =========================================================================
// 🎯 GRADE VIEW QUICK HIGHLIGHTER (Fixes ReferenceError)
// =========================================================================
function handleGradeCellQuickHighlight(subject, teacherId) {
  const typeSelect = document.getElementById("gradeHighlightTypeSelect");
  const valueSelect = document.getElementById("gradeHighlightValueSelect");
  if (!typeSelect || !valueSelect) return;

  // 1. දැනටමත් ගුරු මාදිලිය තෝරා ඇත්නම් සහ ගුරු ID එකක් තිබේ නම් ගුරුවරයා Highlight කරයි
  if (typeSelect.value === "TEACHER" && teacherId && teacherId !== "NONE") {
    valueSelect.value = teacherId;
    window.gradeViewSelectedValue = teacherId;
  } else {
    // 2. නැතහොත් විෂය මාදිලියට මාරු වී අදාළ විෂය Highlight කරයි
    typeSelect.value = "SUBJECT";
    if (typeof handleGradeFilterTypeChange === "function") {
      handleGradeFilterTypeChange();
    }
    valueSelect.value = subject;
    window.gradeViewSelectedValue = subject;
  }

  // 3. Grid එක නැවත Render කිරීම
  if (typeof renderGradeTimetableGrid === "function") {
    renderGradeTimetableGrid();
  }
}

// 🔴 ගෝලීයව (Global Window) ලබාගත හැකි වන පරිදි Export කිරීම
window.handleGradeCellQuickHighlight = handleGradeCellQuickHighlight;


// 🔴🔴🔴🔴🔴🔴🔴🔴🔴🔴🔴🔴🔴🔴🔴🔴🔴🔴🔴🔴🔴🔴🔴🔴
    
// =========================================================================
// 🚀 PRODUCTION-READY SMART RELIEF ENGINE & CONTROLLER (FINAL UNIFIED)
// =========================================================================

// 1. ගෝලීය දත්ත ආකෘති (State Initializers)
window.longTermAbsences = window.longTermAbsences || [];
window.dailyReliefContext = window.dailyReliefContext || {
  date: new Date().toISOString().split('T')[0],
  fullDayAbsent: [],
  partialAbsent: [],
  specialDuty: []
};
window.dailyReliefAssignments = window.dailyReliefAssignments || [];
window.unassignedReliefSessions = window.unassignedReliefSessions || [];

// පාසලේ අංශ අනුපිළිවෙළ
function getSectionForGrade(grade) { return getSectionOfGrade(grade); }

// 2. සැබෑ පද්ධති දිනය සහ Timetable Day Index ලබාගැනීම
function getSystemDateContext() {
  const now = new Date();
  const dateStr = now.toISOString().split('T')[0];
  const jsDay = now.getDay(); // 0: Sun, 1: Mon, ... 5: Fri, 6: Sat
  const timetableDay = (jsDay >= 1 && jsDay <= 5) ? (jsDay - 1) : 0;
  const dayNames = ["සඳුදා", "අඟහරුවාදා", "බදාදා", "බ්‍රහස්පතින්දා", "සිකුරාදා", "සෙනසුරාදා", "ඉරිදා"];
  const displayDayName = (jsDay >= 1 && jsDay <= 5) ? dayNames[jsDay - 1] : "සති අන්තය";

  return {
    dateString: dateStr,
    timetableDayIndex: timetableDay,
    isWeekend: (jsDay === 0 || jsDay === 6),
    dayName: displayDayName,
    displayDate: `${dateStr} (${displayDayName})`
  };
}

// -------------------------------------------------------------------------
// 🔴 ප්‍රමුඛතා පියවර 6 කින් යුත් ලකුණු ගණනය කිරීම (Hierarchical Relief Scorer)
// -------------------------------------------------------------------------
function calculateHierarchicalReliefScore(teacher, targetGrade, targetSubject, totalPeriodsToday) {
  const targetSection = getSectionForGrade(targetGrade);
  const SECTION_ORDER = currentGradeGroups().map(g=>g.label);
  const targetSecIndex = SECTION_ORDER.indexOf(targetSection);

  const teacherSections = Array.isArray(teacher.sections) 
    ? teacher.sections.map(s => String(s).trim()) 
    : [String(teacher.sections || '').trim()];

  const cleanTargetSub = typeof cleanSubjectKey === "function" 
    ? cleanSubjectKey(targetSubject) 
    : String(targetSubject || '').trim().toLowerCase();

  let isSameSubject = false;
  if (teacher.subject) {
    const sKey = typeof cleanSubjectKey === "function" ? cleanSubjectKey(teacher.subject) : teacher.subject.trim().toLowerCase();
    if (sKey === cleanTargetSub) isSameSubject = true;
  }
  if (!isSameSubject && Array.isArray(teacher.subjects)) {
    isSameSubject = teacher.subjects.some(s => {
      const sKey = typeof cleanSubjectKey === "function" ? cleanSubjectKey(s) : s.trim().toLowerCase();
      return sKey === cleanTargetSub;
    });
  }

  const isInTargetSection = teacherSections.includes(targetSection) || teacherSections.includes("All");
  const isExclusiveToTargetSection = isInTargetSection && teacherSections.length === 1 && !teacherSections.includes("All");

  let baseTierScore = 0;

  if (isExclusiveToTargetSection && isSameSubject) {
    baseTierScore = 10000; // Tier 1: එම අංශයේ පමණක් + එම විෂයම
  } 
  else if (isExclusiveToTargetSection && !isSameSubject) {
    baseTierScore = 8000;  // Tier 2: එම අංශයේ පමණක් + වෙනත් විෂයක්
  } 
  else if (isInTargetSection && isSameSubject) {
    baseTierScore = 6000;  // Tier 3: එම අංශය + වෙනත් අංශ + එම විෂයම
  } 
  else if (isInTargetSection && !isSameSubject) {
    baseTierScore = 4000;  // Tier 4: එම අංශය + වෙනත් අංශ + වෙනත් විෂයක්
  } 
  else if (!isInTargetSection && isSameSubject) {
    // Tier 5: වෙනත් අංශයක + එම විෂයම (ආසන්නම අංශයට වැඩි ලකුණු)
    const minDistance = Math.min(...teacherSections.map(s => {
      const idx = SECTION_ORDER.indexOf(s);
      return idx !== -1 ? Math.abs(idx - targetSecIndex) : 2;
    }));
    baseTierScore = 2000 - (minDistance * 250);
  } 
  else {
    // Tier 6: වෙනත් අංශයක + වෙනත් විෂයක් (ආසන්නම අංශයට වැඩි ලකුණු)
    const minDistance = teacherSections.length > 0
      ? Math.min(...teacherSections.map(s => {
          const idx = SECTION_ORDER.indexOf(s);
          return idx !== -1 ? Math.abs(idx - targetSecIndex) : 2;
        }))
      : 2;
    baseTierScore = 1000 - (minDistance * 250);
  }

  // Workload Tie-Breaker: එදින අඩුම කාලච්ඡේද ඇති ගුරුතුමාට ප්‍රමුඛතාව
  const workloadBonus = (7 - totalPeriodsToday) * 25;

  return baseTierScore + workloadBonus;
}

// -------------------------------------------------------------------------
// 🔴 හොඳම ආදේශක ගුරුවරයා තේරීම (Smart Relief Matcher)
// -------------------------------------------------------------------------
function findBestReliefTeacher(day, period, targetClassId, targetSubject, currentAssignments) {
  const allTeachers = window.schoolTeachers || [];
  const allClasses = window.schoolClasses || [];
  const schedule = window.masterSchedule || [];
  const ctx = window.dailyReliefContext || {};

  const todayStr = ctx.date || getSystemDateContext().dateString;

  // 1. දීර්ඝකාලීන නිවාඩු ඇති අය
  const longTermAbsentIds = new Set(
    (window.longTermAbsences || [])
      .filter(l => todayStr >= l.startDate && todayStr <= l.endDate)
      .map(l => String(l.teacherId).trim().toLowerCase())
  );

  // 2. සම්පූර්ණ දින නිවාඩු හෝ මුළු දවසම Duty ඇති අය
  const fullDayBlocked = new Set([
    ...longTermAbsentIds,
    ...(ctx.fullDayAbsent || []).map(id => String(id).trim().toLowerCase()),
    ...(ctx.specialDuty || []).filter(d => (d.dutyPeriods || []).length >= 8).map(d => String(d.teacherId).trim().toLowerCase())
  ]);

  // 3. මෙම කාලච්ඡේදයේ කෙටි නිවාඩු හෝ විශේෂ රාජකාරි ඇති අය
  const periodBlocked = new Set();
  (ctx.partialAbsent || []).forEach(p => {
    if ((p.absentPeriods || []).map(Number).includes(Number(period))) {
      periodBlocked.add(String(p.teacherId).trim().toLowerCase());
    }
  });
  (ctx.specialDuty || []).forEach(d => {
    if ((d.dutyPeriods || []).map(Number).includes(Number(period))) {
      periodBlocked.add(String(d.teacherId).trim().toLowerCase());
    }
  });

  const targetClassObj = allClasses.find(c => String(c.id).toLowerCase() === String(targetClassId).toLowerCase());
  const targetGrade = targetClassObj ? targetClassObj.grade : 8;

  let candidates = [];

  allTeachers.forEach(teacher => {
    const tid = String(teacher.id).trim().toLowerCase();

    // 🛑 HARD CONSTRAINTS
    if (isFixedReliefBlocked(tid, period)) return;
    if (teacher.isExempt === true) return; // විශේෂ රාජකාරි නිසා නිදහස් කළ අය (Principal, VP)
    if (teacher.leaveStatus && teacher.leaveStatus !== "present") return;
    if (fullDayBlocked.has(tid)) return;
    if (periodBlocked.has(tid)) return;

    // සාමාන්‍ය කාලසටහනේ මෙම වේලාවේ පන්තියක් ඇත්ද?
    const busyInSchedule = schedule.some(s => 
      advHasTeacher(s,tid) &&
      normalizeDayNumber(s.day) === normalizeDayNumber(day) &&
      Number(s.period) === Number(period)
    );
    if (busyInSchedule) return;

    // වෙනත් පන්තියකට දැනටමත් මෙම වේලාවේ Relief පවරා ඇත්ද?
    const busyInRelief = currentAssignments.some(r => 
      String(r.reliefTeacherId || '').trim().toLowerCase() === tid &&
      Number(r.period) === Number(period)
    );
    if (busyInRelief) return;

    // 🛑 දිනකට උපරිම කාලච්ඡේද 7 සීමාව පරීක්ෂාව
    const regularToday = schedule.filter(s => 
      advHasTeacher(s,tid) && 
      normalizeDayNumber(s.day) === normalizeDayNumber(day)
    ).length;

    const reliefToday = currentAssignments.filter(r => 
      String(r.reliefTeacherId || '').trim().toLowerCase() === tid
    ).length;

    const totalToday = regularToday + reliefToday;

    // 7 හෝ ඊට වැඩි නම් ස්වයංක්‍රීයව බැහැර කරයි
    if (totalToday >= 7) return;

    // ලකුණු ගණනය කිරීම
    const score = calculateHierarchicalReliefScore(teacher, targetGrade, targetSubject, totalToday);

    candidates.push({
      teacherId: teacher.id,
      teacherName: teacher.name,
      totalPeriodsToday: totalToday,
      score: score
    });
  });

  if (candidates.length === 0) return null;

  candidates.sort((a, b) => b.score - a.score);
  return candidates[0];
}


// =========================================================================
// 🗓️ දිනයන් 0 - 4 (0 = සඳුදා ... 3 = බ්‍රහස්පතින්දා, 4 = සිකුරාදා) බවට හැරවීම
// =========================================================================
function normalizeDayNumber(d) {
  if (d === undefined || d === null || d === '') return null;
  if (typeof d === 'number') return d;

  const s = String(d).trim().toLowerCase();
  if (s === '0' || s.includes('mon') || s.includes('සඳු')) return 0;
  if (s === '1' || s.includes('tue') || s.includes('අඟ')) return 1;
  if (s === '2' || s.includes('wed') || s.includes('බදා')) return 2;
  if (s === '3' || s.includes('thu') || s.includes('බ්‍රහ')) return 3;
  if (s === '4' || s.includes('fri') || s.includes('සිකු')) return 4;

  const parsed = parseInt(s, 10);
  return isNaN(parsed) ? null : parsed;
}

function syncActiveDayWithToday() {
  const dayIndex = new Date().getDay(); // 0 = Sunday, 1 = Monday, ..., 4 = Thursday, 5 = Friday
  if (dayIndex >= 1 && dayIndex <= 5) {
    window.activeDay = dayIndex - 1; // 0 = සඳුදා, 1 = අඟහරුවාදා, 2 = බදාදා, 3 = බ්‍රහස්පතින්දා, 4 = සිකුරාදා
  } else {
    window.activeDay = 0; // සති අන්තයක නම් Default එක සඳුදා (0) ලෙස තබයි
  }
  
  // activeDay නමින් වෙනම variable එකක් ඇත්නම් එයද යාවත්කාලීන කිරීම
  if (typeof activeDay !== 'undefined') {
    activeDay = window.activeDay;
  }
}
syncActiveDayWithToday();

    function handleManualReliefDayChange(selectedVal) {
  if (selectedVal === "AUTO") {
    syncActiveDayWithToday();
  } else {
    const dayNum = parseInt(selectedVal, 10);
    window.activeDay = dayNum;
    if (typeof activeDay !== 'undefined') {
      activeDay = dayNum;
    }
  }

  // දිනය මාරු කළ පසු දැනට තිරයේ ඇති සහන වගුව හිස් කර නව දිනයට සූදානම් කිරීම
  window.generatedReliefResults = [];
  window.dailyReliefAssignments = [];
  const tbody = document.getElementById("reliefResultsTableBody");
  if (tbody) {
    const dayNames = ["සඳුදා", "අඟහරුවාදා", "බදාදා", "බ්‍රහස්පතින්දා", "සිකුරාදා"];
    const selectedDayName = dayNames[window.activeDay] || "";
    tbody.innerHTML = `<tr><td colspan="8" class="p-4 text-center text-indigo-700 font-bold bg-indigo-50/40">📅 <b>${selectedDayName}</b> කාලසටහන තෝරාගෙන ඇත. දැන් 'සහන කාලසටහන සකසන්න' ඔබන්න.</td></tr>`;
  }
}
window.handleManualReliefDayChange = handleManualReliefDayChange;
    
// -------------------------------------------------------------------------
// 🔴 ප්‍රධාන එන්ජිම ධාවනය කිරීම (runAutoReliefEngine)
// -------------------------------------------------------------------------
    

// =========================================================================
// 🔍 2. ගුරුවරයෙකු නිවාඩුදැයි පරීක්ෂා කිරීම (ID හෝ නම දෙකෙන්ම පරීක්ෂා කරයි)
// =========================================================================
function getPeriodAbsenceInfo(teacherIdentifier, periodNum) {
  if (!teacherIdentifier) return { isAbsent: false, type: 'PRESENT', reason: 'පැමිණ ඇත' };

  const rawTarget = String(teacherIdentifier).trim().toLowerCase();
  const targetPeriod = parseInt(String(periodNum).replace(/\D/g, ''), 10);
  const todayStr = typeof getTodayDateString === 'function' ? getTodayDateString() : new Date().toISOString().split('T')[0];
  const ctx = window.dailyReliefContext || {};

  // ගුරු ID එක සහ නම දෙකම සොයා ගැනීම
  const teacherList = window.teachers || (typeof teachers !== 'undefined' ? teachers : []);
  const teacherObj = teacherList.find(t => 
    String(t.id).trim().toLowerCase() === rawTarget || 
    String(t.name).trim().toLowerCase() === rawTarget
  );

  const tid = teacherObj ? String(teacherObj.id).trim().toLowerCase() : rawTarget;
  const tname = teacherObj ? String(teacherObj.name).trim().toLowerCase() : rawTarget;

  // සැසඳීමේ සහායක ශ්‍රිතය (ID හෝ නම ගැළපේදැයි බලයි)
  const isMatch = (val) => {
    if (!val) return false;
    const v = String(val).trim().toLowerCase();
    return v === tid || v === tname;
  };

  // A. දීර්ඝකාලීන නිවාඩු
  const isLongTerm = (window.longTermAbsences || []).some(l => {
    const s = String(l.startDate || l.fromDate || '').trim();
    const e = String(l.endDate || l.toDate || '').trim();
    return isMatch(l.teacherId) && (!s || todayStr >= s) && (!e || todayStr <= e);
  });
  if (isLongTerm) return { isAbsent: true, type: 'LONG', reason: 'දීර්ඝකාලීන නිවාඩු' };

  // B. සම්පූර්ණ දින නිවාඩු
  const isFull = (ctx.fullDayAbsent || []).some(val => isMatch(val));
  if (isFull) return { isAbsent: true, type: 'FULL', reason: 'සම්පූර්ණ නිවාඩු' };

  // C. කෙටි නිවාඩු (Short Leave)
  const shortRecord = (ctx.partialAbsent || []).find(p => isMatch(p.teacherId));
  if (shortRecord && Array.isArray(shortRecord.absentPeriods)) {
    const hit = shortRecord.absentPeriods.some(p => parseInt(String(p).replace(/\D/g, ''), 10) === targetPeriod);
    if (hit) return { isAbsent: true, type: 'SHORT', reason: `කෙටි නිවාඩු (${shortRecord.reason || 'Short Leave'})` };
  }

  // D. විශේෂ රාජකාරි (Special Duty)
  const dutyRecord = (ctx.specialDuty || []).find(d => isMatch(d.teacherId));
  if (dutyRecord && Array.isArray(dutyRecord.dutyPeriods)) {
    const hit = dutyRecord.dutyPeriods.some(p => parseInt(String(p).replace(/\D/g, ''), 10) === targetPeriod);
    if (hit) return { isAbsent: true, type: 'DUTY', reason: `රාජකාරි: ${dutyRecord.dutyName || 'Special Duty'}` };
  }

  return { isAbsent: false, type: 'PRESENT', reason: 'පැමිණ ඇත' };
}

// =========================================================================
// 🧩 1. සාමාන්‍ය සහ BASKET පන්ති වලින් ගුරුවරුන් නිවැරදිව වෙන් කර ගැනීම
// =========================================================================
function extractSlotTeachers(slot) {
  const list = [];
  if (!slot) return list;

  // slot.isBasket නොතිබුණද basketItems තිබේ නම් Basket ලෙස හඳුනාගනී
  const basketItems = slot.basketItems && typeof slot.basketItems === "object" ? Object.values(slot.basketItems) : [];
  const hasBasketItems = basketItems.length > 0;

  if (!hasBasketItems && advSlotGroups(slot).length) { advSlotGroups(slot).forEach(g=>advIds(g.teacherIds).forEach(teacherId=>list.push({teacherId,subject:slot.subject||'විෂයය',medium:g.medium,groupId:g.groupId,roomId:g.roomId,isBasket:false})));
  } else if (hasBasketItems) {
    basketItems.forEach(b => {
      if (!b) return;
      const groups=advSlotGroups(b).length?advSlotGroups(b):(basketItems.length===1?advSlotGroups(slot):[]);
      if(groups.length)groups.forEach(g=>advIds(g.teacherIds).forEach(teacherId=>list.push({teacherId,subject:b.subject||slot.subject,medium:g.medium,groupId:g.groupId,roomId:g.roomId,isBasket:true})));
      else advIds(b.teacherIds ?? b.teacherId).forEach(teacherId=>list.push({teacherId,subject:`${b.subject || slot.subject || 'විෂයය'} (Basket)`,isBasket:true}));
    });
  } else {
    advSlotIds(slot).forEach(teacherId => list.push({teacherId,subject:slot.subject || 'විෂයය',isBasket:false}));
  }

  return list;
}

// =========================================================================
// 🚀 2. දෛනික සහන කළමනාකරණ ප්‍රධාන එන්ජිම (AUTO RELIEF ENGINE)
// =========================================================================
function runAutoReliefEngine() {
  window.generatedReliefResults = [];
  window.dailyReliefAssignments = [];
  window.unassignedReliefSessions = [];
  const unassignedList = [];
  const loadMap = {};

  const teacherList = window.teachers || (typeof teachers !== 'undefined' ? teachers : []);
  const allSlots = window.masterSchedule || (typeof masterSchedule !== 'undefined' ? masterSchedule : []);
const targetDayNum = normalizeDayNumber(window.activeDay ?? (typeof activeDay !== 'undefined' ? activeDay : 0));

  // 1. Load Map සකස් කිරීම
  const workload = v3WorkloadIndex(masterSchedule);
  teacherList.forEach(t => {
    if (!t || t.isActive === false) return;
    const key = String(t.id).trim().toLowerCase();
    loadMap[key] = {
      rawId: t.id,
      name: t.name,
      phone: t.phone,
      subject: t.subject || "සාමාන්‍ය",
      subjects: teacherSubjectList(t),
      sections: t.sections || ["All"],
      isExempt: !!t.isExempt,
      currentDayLoad: workload.daily(t.id, targetDayNum),
      occupiedPeriods: new Set()
    };
  });

  // 2. පාසලේ සිටින ගුරුවරුන් කාර්යබහුල (Occupied) ලෙස ලකුණු කිරීම
  allSlots.forEach(slot => {
    if (normalizeDayNumber(slot.day) === targetDayNum) {
      const entries = extractSlotTeachers(slot);
      entries.forEach(entry => {
        const tidKey = String(entry.teacherId).trim().toLowerCase();
        const t = loadMap[tidKey];
        const absence = getPeriodAbsenceInfo(entry.teacherId, slot.period);
        if (t && !absence.isAbsent) {
          t.occupiedPeriods.add(Number(slot.period));
        }
      });
    }
  });

  // 3. සහන අවශ්‍ය පන්ති හඳුනාගැනීම (6-A+6-B+6-C ඒකාබද්ධ කරමින්)
  const reliefUnits = [];
  const handledKeys = new Set();

  allSlots.forEach(slot => {
    if (normalizeDayNumber(slot.day) === targetDayNum) {
      const clsObj = (window.schoolClasses || (typeof schoolClasses !== 'undefined' ? schoolClasses : [])).find(c => c.id === slot.classId);
      const clsSection = clsObj && typeof getSectionOfGrade === 'function' ? getSectionOfGrade(clsObj.grade) : "General";

      // Combined පන්ති එකම නමකට ගොනු කිරීම
      let combinedClassDisplay = slot.classId;
      let groupKey = `${slot.classId}-P${slot.period}`;

      if (slot.isCombined && slot.combinedSubjectId) {
        groupKey = `comb_${slot.combinedSubjectId}-P${slot.period}`;
        const siblingClasses = allSlots
          .filter(s => normalizeDayNumber(s.day) === targetDayNum && Number(s.period) === Number(slot.period) && s.combinedSubjectId === slot.combinedSubjectId)
          .map(s => s.classId);
        const uniqueClasses = [...new Set(siblingClasses)].sort();
        if (uniqueClasses.length > 0) {
          combinedClassDisplay = uniqueClasses.join('+');
        }
      } else if (slot.isCombined && Array.isArray(slot.combinedWithClasses)) {
        const uniqueClasses = [...new Set([slot.classId, ...slot.combinedWithClasses])].sort();
        groupKey = `${uniqueClasses.join('+')}-P${slot.period}`;
        combinedClassDisplay = uniqueClasses.join('+');
      }

      const entries = extractSlotTeachers(slot);

      entries.forEach(entry => {
        const tidKey = String(entry.teacherId).trim().toLowerCase();
        const t = loadMap[tidKey];
        const absence = getPeriodAbsenceInfo(entry.teacherId, slot.period);

        if (absence.isAbsent) {
          const uniqueId = `${groupKey}-${tidKey}`;
          if (!handledKeys.has(uniqueId)) {
            handledKeys.add(uniqueId);
            reliefUnits.push({
              period: Number(slot.period),
              classId: combinedClassDisplay,
              section: clsSection,
              subject: entry.subject,
              ...(entry.medium?{medium:entry.medium,groupId:entry.groupId,roomId:entry.roomId}:{}),
              absentTeacherId: entry.teacherId,
              absentTeacherName: t ? t.name : entry.teacherId,
              reason: absence.reason
            });
          }
        }
      });
    }
  });

  console.log(`✅ හඳුනාගත් මුළු සහන පන්ති ගණන: ${reliefUnits.length}`);

  if (reliefUnits.length === 0) {
    const tbody = document.getElementById("reliefResultsTableBody") || document.getElementById("reliefTableBody");
    if (tbody) {
      tbody.innerHTML = `<tr><td colspan="7" class="p-6 text-center text-emerald-600 font-bold bg-emerald-50/40"><i class="fa-solid fa-circle-check"></i> අද දින සහන අවශ්‍ය වන පන්ති නොමැත. සියල්ල සාමාන්‍ය පරිදි පැවැත්වේ!</td></tr>`;
    }
    const unassignedBox = document.getElementById("unassignedReliefContainer");
    if (unassignedBox) unassignedBox.classList.add("hidden");
    if (typeof saveReliefStateToStorage === "function") saveReliefStateToStorage();
    alert("ℹ️ අද දින හිස් වූ කාලච්ඡේද 0 කි.");
    return;
  }

  reliefUnits.sort((a, b) => a.period - b.period);

  // 4. සුදුසුම සහන ගුරුවරුන් තේරීම
  reliefUnits.forEach(unit => {
    let assignedId = null, note = "", badge = "";
    const cleanSub = unit.subject.replace(" (Basket)", "").trim().toLowerCase();

    let candidates = Object.keys(loadMap).filter(key => {
      const c = loadMap[key];
      if ((c.sections||[]).includes('NO_GROUP') || adminOnlyTeacher(c) || !advCanTeachMedium(c.rawId,unit.medium)) return false;
      if (isFixedReliefBlocked(key, unit.period)) return false;
      if (key === String(unit.absentTeacherId).trim().toLowerCase()) return false;
      const absence = getPeriodAbsenceInfo(key, unit.period);
      if (absence.isAbsent) return false;
      return !c.isExempt && !c.occupiedPeriods.has(unit.period) && c.currentDayLoad < 7;
    });

    const isTargetSec = (c, sec) => typeof isTeacherInTargetSection === 'function' ? isTeacherInTargetSection(c, sec) : true;

    let sameSectionCand = candidates.filter(k => isTargetSec(loadMap[k], unit.section));
    let otherSectionCand = candidates.filter(k => !isTargetSec(loadMap[k], unit.section));

    let tier1 = sameSectionCand.filter(k => teacherMatchesSubject(loadMap[k],cleanSub));
    let tier2 = sameSectionCand.filter(k => !teacherMatchesSubject(loadMap[k],cleanSub));
    let tier3 = otherSectionCand.filter(k => teacherMatchesSubject(loadMap[k],cleanSub));
    let tier4 = otherSectionCand.filter(k => !teacherMatchesSubject(loadMap[k],cleanSub));

    const sortByLoad = (arr) => arr.sort((a, b) => loadMap[a].currentDayLoad - loadMap[b].currentDayLoad);

    if (tier1.length > 0) { sortByLoad(tier1); assignedId = tier1[0]; note = "1. එම අංශය - එම විෂය"; badge = "bg-green-100 text-green-800"; }
    else if (tier2.length > 0) { sortByLoad(tier2); assignedId = tier2[0]; note = "2. එම අංශය - වෙනත් විෂය"; badge = "bg-emerald-100 text-emerald-800"; }
    else if (tier3.length > 0) { sortByLoad(tier3); assignedId = tier3[0]; note = "3. වෙනත් අංශය - එම විෂය"; badge = "bg-amber-100 text-amber-800"; }
    else if (tier4.length > 0) { sortByLoad(tier4); assignedId = tier4[0]; note = "4. වෙනත් අංශය - වෙනත් විෂය"; badge = "bg-orange-100 text-orange-800"; }

    if (assignedId) {
      loadMap[assignedId].currentDayLoad += 1;
      loadMap[assignedId].occupiedPeriods.add(unit.period);
      window.generatedReliefResults.push({
        period: unit.period,
        classId: unit.classId,
        section: unit.section,
        subject: unit.medium ? `${unit.subject} [${unit.medium}]` : unit.subject,
        ...(unit.medium?{medium:unit.medium,groupId:unit.groupId,roomId:unit.roomId}:{}),
        absentTeacherId: unit.absentTeacherId,
        absentTeacherName: `${unit.absentTeacherName} (${unit.reason})`,
        assignedId: loadMap[assignedId].rawId,
        assignedName: loadMap[assignedId].name,
        assignedSubject: teacherSubjectList(loadMap[assignedId]).find(s=>cleanSubjectKey(s)===cleanSubjectKey(cleanSub)) || teacherSubjectList(loadMap[assignedId]).join(" / "),
        assignedSections: (loadMap[assignedId].sections || []).join(', '),
        status: note,
        badge: badge,
        isManual: false
      });
    } else {
      unassignedList.push({
        period: unit.period,
        classId: unit.classId,
        section: unit.section,
        subject: unit.medium ? `${unit.subject} [${unit.medium}]` : unit.subject,
        ...(unit.medium?{medium:unit.medium,groupId:unit.groupId,roomId:unit.roomId}:{}),
        absentTeacherId: unit.absentTeacherId,
        absentTeacherName: `${unit.absentTeacherName} (${unit.reason})`,
        reason: "ගුරුවරුන් කාර්යබහුලයි / සීමාව ඉක්මවා ඇත"
      });
      window.generatedReliefResults.push({
        period: unit.period,
        classId: unit.classId,
        section: unit.section,
        subject: unit.medium ? `${unit.subject} [${unit.medium}]` : unit.subject,
        ...(unit.medium?{medium:unit.medium,groupId:unit.groupId,roomId:unit.roomId}:{}),
        absentTeacherId: unit.absentTeacherId,
        absentTeacherName: `${unit.absentTeacherName} (${unit.reason})`,
        assignedId: null,
        assignedName: "කිසිවෙකු නැත",
        assignedSubject: "-",
        assignedSections: "-",
        status: "නිදහස් නැත",
        badge: "bg-red-100 text-red-800",
        isManual: false
      });
    }
  });

  // 5. Global State යාවත්කාලීන කර වගුව ඇඳීම
  window.dailyReliefAssignments = window.generatedReliefResults.filter(r => r.assignedId !== null);
  window.unassignedReliefSessions = unassignedList;
  if (typeof saveReliefStateToStorage === "function") saveReliefStateToStorage();

  const containers = [
    document.getElementById("reliefResultsContainer"),
    document.getElementById("reliefTableContainer"),
    document.getElementById("reliefTableWrapper")
  ];
  containers.forEach(box => { if (box) box.classList.remove("hidden"); });

  if (typeof renderReliefTable === 'function') renderReliefTable();
  if (typeof renderDailyReliefResults === 'function') renderDailyReliefResults();
  if (typeof renderUnassignedReliefTable === 'function') renderUnassignedReliefTable(unassignedList);

  if (unassignedList.length > 0) {
    alert(`⚠️ සහන ජනනය අවසන්! කාලච්ඡේද ${window.dailyReliefAssignments.length} ක් සාර්ථකව පවරන ලදී. කාලච්ඡේද ${unassignedList.length} ක් පිරවීමට නොහැකි විය.`);
  } else {
    alert(`🎉 සාර්ථකයි! අද දින හිස් වූ කාලච්ඡේද ${reliefUnits.length} ම 100% ක් සාර්ථකව පවරන ලදී.`);
  }
}

window.runSmartReliefGenerator = runAutoReliefEngine;
window.runAutoReliefEngine = runAutoReliefEngine;



// -------------------------------------------------------------------------
// 🔴 ප්‍රධාන RELIEF වගු RENDER කිරීම
// -------------------------------------------------------------------------
// =========================================================================
// 📋 2. කාලච්ඡේදය අනුව සහන වගුව ජනනය කරන ප්‍රධාන ශ්‍රිතය (REPLACEMENT)
// =========================================================================
/*
    function renderDailyReliefResults() {
  const container = document.getElementById("dailyReliefTableContainer") || 
                    document.getElementById("reliefResultsContainer") || 
                    document.getElementById("reliefTableBody");
  
  if (!container) return;

  const currentDay = typeof activeDay !== 'undefined' ? activeDay : "Monday";
  const allTeachers = window.teachers || [];
  
  let neededReliefSlots = [];
  window.dailyReliefAssignments = []; // සහන ලැයිස්තුව මුලින් පිරිසිදු කිරීම

  // -----------------------------------------------------------------------
  // පියවර A: කාලච්ඡේද 1 සිට 8 දක්වා පමණක් නිවාඩු පරීක්ෂා කිරීම
  // -----------------------------------------------------------------------
  for (let period = 1; period <= 8; period++) {
    allTeachers.forEach(teacher => {
      // 1. අදාළ කාලච්ඡේදයේදී මෙම ගුරුවරයාට පන්තියක් තිබේදැයි බැලීම
      let lesson = null;
      if (typeof getTeacherScheduleSlot === 'function') {
        lesson = getTeacherScheduleSlot(teacher.id, currentDay, period);
      } else if (window.masterTimetable && window.masterTimetable[teacher.id]) {
        lesson = window.masterTimetable[teacher.id][currentDay]?.[period];
      }

      // පන්තියක් තිබේ නම් පමණක් නිවාඩු තත්ත්වය පරීක්ෂා කිරීම
      if (lesson && (lesson.className || lesson.gradeClass || lesson.subject)) {
        const absenceStatus = checkTeacherPeriodAbsence(teacher.id, period);

        // 🛑 ගුරුවරයා මෙම නිශ්චිත කාලච්ඡේදයේදී පමණක් නිවාඩු නම් සහන අවශ්‍ය වේ
        if (absenceStatus.isAbsent) {
          neededReliefSlots.push({
            period: period,
            absentTeacherId: teacher.id,
            absentTeacherName: teacher.name,
            gradeClass: lesson.className || lesson.gradeClass || 'පන්තිය',
            subject: lesson.subject || 'විෂයය',
            leaveType: absenceStatus.type,
            leaveLabel: absenceStatus.label
          });
        }
      }
    });
  }

  // -----------------------------------------------------------------------
  // පියවර B: එක් එක් කාලච්ඡේදය සඳහා නිදහස් ගුරුවරුන් (Free Teachers) සොයා පැවරීම
  // -----------------------------------------------------------------------
  const assignedReliefCount = {}; // එක් ගුරුවරයෙකුට ලැබෙන සහන වාර ගණන සමබර කිරීමට

  neededReliefSlots.forEach(slot => {
    // එම කාලච්ඡේදයේදී පාසලේ සිටින (Present) සහ කිසිදු පන්තියක් නොමැති නිදහස් ගුරුවරුන් සෙවීම
    const freeTeachers = allTeachers.filter(t => {
      // 1. තමන්ගේම පන්තියක් සඳහා තමන්වම නොයෙදීම
      if (String(t.id) === String(slot.absentTeacherId)) return false;

      // 2. ගුරුවරයා මෙම කාලච්ඡේදයේ නිවාඩු නොවිය යුතුය
      const status = checkTeacherPeriodAbsence(t.id, slot.period);
      if (status.isAbsent) return false;

      // 3. ගුරුවරයාට එම කාලච්ඡේදයේ වෙනත් නියමිත පන්තියක් නොතිබිය යුතුය
      let hasRegularLesson = false;
      if (typeof getTeacherScheduleSlot === 'function') {
        hasRegularLesson = !!getTeacherScheduleSlot(t.id, currentDay, slot.period);
      } else if (window.masterTimetable && window.masterTimetable[t.id]) {
        hasRegularLesson = !!window.masterTimetable[t.id][currentDay]?.[slot.period];
      }
      if (hasRegularLesson) return false;

      // 4. එම කාලච්ඡේදයේදීම දැනටමත් වෙනත් පන්තියකට සහන ගුරුවරයෙකු ලෙස යොදා නොතිබිය යුතුය
      const alreadyReliefAssigned = window.dailyReliefAssignments.some(
        a => a.period === slot.period && String(a.assignedTeacherId) === String(t.id)
      );
      if (alreadyReliefAssigned) return false;

      return true;
    });

    // අඩුම සහන වාර ගණනක් කර ඇති ගුරුවරයා තෝරා ගැනීම (Fair Distribution)
    freeTeachers.sort((a, b) => (assignedReliefCount[a.id] || 0) - (assignedReliefCount[b.id] || 0));
    const chosenReliefTeacher = freeTeachers.length > 0 ? freeTeachers[0] : null;

    if (chosenReliefTeacher) {
      assignedReliefCount[chosenReliefTeacher.id] = (assignedReliefCount[chosenReliefTeacher.id] || 0) + 1;
    }

    window.dailyReliefAssignments.push({
      ...slot,
      assignedTeacherId: chosenReliefTeacher ? chosenReliefTeacher.id : null,
      assignedTeacherName: chosenReliefTeacher ? chosenReliefTeacher.name : "⚠️ නිදහස් ගුරුවරයෙකු නොමැත"
    });
  });

  // -----------------------------------------------------------------------
  // පියවර C: HTML වගුව ඇඳීම
  // -----------------------------------------------------------------------
  if (window.dailyReliefAssignments.length === 0) {
    container.innerHTML = `
      <div class="p-6 text-center text-slate-500 font-bold bg-slate-50 border border-slate-200 rounded-xl my-3">
        ✅ අද දිනට සහන කාලච්ඡේද (Relief) අවශ්‍ය නොවේ. සියලුම කාලච්ඡේද සම්පූර්ණයි.
      </div>
    `;
    return;
  }

  let tableHtml = `
    <table class="w-full text-left border-collapse text-xs">
      <thead>
        <tr class="bg-slate-100 text-slate-700 border-b border-slate-200">
          <th class="p-2.5 font-bold text-center w-14">කාලච්ඡේදය</th>
          <th class="p-2.5 font-bold">පන්තිය</th>
          <th class="p-2.5 font-bold">විෂයය</th>
          <th class="p-2.5 font-bold">නිවාඩු ගුරුවරයා</th>
          <th class="p-2.5 font-bold">නිවාඩු කාණ්ඩය</th>
          <th class="p-2.5 font-bold text-emerald-800">පත්කළ සහන ගුරුවරයා</th>
        </tr>
      </thead>
      <tbody class="divide-y divide-slate-200 bg-white">
  `;

  window.dailyReliefAssignments.forEach(item => {
    let badgeClass = "bg-rose-100 text-rose-700";
    if (item.leaveType === "SHORT") badgeClass = "bg-amber-100 text-amber-800";
    if (item.leaveType === "DUTY") badgeClass = "bg-blue-100 text-blue-800";

    tableHtml += `
      <tr class="hover:bg-slate-50 transition">
        <td class="p-2.5 font-black text-center text-indigo-700">P${item.period}</td>
        <td class="p-2.5 font-bold text-slate-800">${item.gradeClass}</td>
        <td class="p-2.5 text-slate-600">${item.subject}</td>
        <td class="p-2.5 font-medium text-slate-700">${item.absentTeacherName}</td>
        <td class="p-2.5">
          <span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${badgeClass}">
            ${item.leaveLabel}
          </span>
        </td>
        <td class="p-2.5 font-bold ${item.assignedTeacherId ? 'text-emerald-700' : 'text-rose-600 font-black'}">
          ${item.assignedTeacherName}
        </td>
      </tr>
    `;
  });

  tableHtml += `</tbody></table>`;
  container.innerHTML = tableHtml;

  // 💾 ස්වයංක්‍රීයව Storage/Firebase වෙත Save කිරීම
  if (typeof saveReliefStateToStorage === 'function') {
    saveReliefStateToStorage();
  }
}
    */
    
function renderDailyReliefResults() {
  if (typeof renderReliefTable === 'function' && Array.isArray(window.generatedReliefResults) && window.generatedReliefResults.length > 0) {
    renderReliefTable();
  }
}
window.renderDailyReliefResults = renderDailyReliefResults;
window.checkTeacherPeriodAbsence = checkTeacherPeriodAbsence;

// -------------------------------------------------------------------------
// 🔴 MANUAL FORCE ASSIGN (7 සීමාව ඉක්මවා යාමට අවශ්‍ය අවස්ථාවලදී)
// -------------------------------------------------------------------------
function openManualReliefOverrideModal(type, index) {
  if(advAnyRule()){alert("Advanced relief සඳහා සාමාන්‍ය Manual Relief Selection කවුළුව භාවිත කරන්න.");return;}
  const targetList = (type === 'ASSIGNED') ? window.dailyReliefAssignments : window.unassignedReliefSessions;
  const item = targetList ? targetList[index] : null;
  if (!item) return;

  const allTeachers = window.schoolTeachers || [];
  const newTid = prompt(`[${item.classId}] පන්තියට Period ${item.period} සඳහා ආදේශක ගුරු අංකය ඇතුළත් කරන්න:\n(සටහන: ගුරුවරයෙකුට 7 සීමාව ඉක්මවා යන්නේ නම් අවවාදාත්මකව Force Assign කෙරේ)`);
  if (!newTid) return;

  const tObj = allTeachers.find(t => String(t.id).trim().toLowerCase() === String(newTid).trim().toLowerCase());
  if (!tObj) {
    alert("වැරදි ගුරු අංකයකි.");
    return;
  }

  if(isFixedReliefBlocked(tObj.id,item.period)){alert("මෙම කාලච්ඡේදයට ස්ථිර සහන සීමාවක් ඇත.");return;}
  item.reliefTeacherId = tObj.id;
  item.reliefTeacherName = `${tObj.name} (Manual Force)`;
  item.isManualOverride = true;

  if (type === 'UNASSIGNED') {
    window.unassignedReliefSessions.splice(index, 1);
    window.dailyReliefAssignments.push(item);
  }

  renderDailyReliefResults();
  updateLiveAttendanceBadges();
  alert(`සාර්ථකයි! [${tObj.name}] ගුරුතුමාට අතින් ආදේශනය පවරන ලදී.`);
}

    
  // =========================================================================
// 📅 අතීත දින තේරීම අවහිර කිරීම (LOCK PAST DATES)
// =========================================================================
function setupLeaveDateConstraints() {
  // ශ්‍රී ලංකා වේලාවට ගැළපෙන පරිදි අද දිනය (YYYY-MM-DD) ලබා ගැනීම
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  const todayStr = `${year}-${month}-${day}`;

  const startInput = document.getElementById("longTermStartDate");
  const endInput = document.getElementById("longTermEndDate");

  if (startInput) {
    // ආරම්භක දිනය ලෙස අදට පෙර දින තේරීම වළකයි
    startInput.min = todayStr;

    // ආරම්භක දිනයක් තෝරාගත් විට, අවසාන දිනයේ අවම අගය එයට ගැළපෙන සේ සකසයි
    startInput.addEventListener("change", function () {
      if (endInput) {
        endInput.min = this.value || todayStr;
        if (endInput.value && endInput.value < this.value) {
          endInput.value = this.value;
        }
      }
    });
  }

  if (endInput) {
    // අවසාන දිනයද අදට පෙර දිනයක් විය නොහැක
    endInput.min = todayStr;
  }
}

// පිටුව Load වන විට ක්‍රියාත්මක කිරීම
document.addEventListener("DOMContentLoaded", setupLeaveDateConstraints);  

    
// -------------------------------------------------------------------------
// 🔴 පැමිණීම් BADGES සහ ලැයිස්තුව යාවත්කාලීන කිරීම
// -------------------------------------------------------------------------
function updateLiveAttendanceBadges() {
  const allTeachers = window.schoolTeachers || [];
  const ctx = window.dailyReliefContext || {};
  const todayStr = ctx.date || getSystemDateContext().dateString;

  const longTermSet = new Set((window.longTermAbsences || []).filter(l => todayStr >= l.startDate && todayStr <= l.endDate).map(l => String(l.teacherId).toLowerCase()));
  const fullAbsentSet = new Set((ctx.fullDayAbsent || []).map(id => String(id).toLowerCase()));
  const shortLeaveSet = new Set((ctx.partialAbsent || []).map(p => String(p.teacherId).toLowerCase()));
  const dutySet = new Set((ctx.specialDuty || []).map(d => String(d.teacherId).toLowerCase()));

  const totalAbsentCount = new Set([...longTermSet, ...fullAbsentSet]).size;
  const presentCount = Math.max(0, allTeachers.length - totalAbsentCount);

  const bPresent = document.getElementById("badgePresentCount");
  const bAbsent = document.getElementById("badgeAbsentCount");
  const bShort = document.getElementById("badgeShortLeaveCount");
  const bDuty = document.getElementById("badgeDutyCount");
  const bLong = document.getElementById("badgeLongTermCount");

  if (bPresent) bPresent.innerText = `පැමිණි: ${presentCount}`;
  if (bAbsent) bAbsent.innerText = `නොපැමිණි: ${totalAbsentCount}`;
  if (bShort) bShort.innerText = `කෙටි නිවාඩු: ${shortLeaveSet.size}`;
  if (bDuty) bDuty.innerText = `විශේෂ Duty: ${dutySet.size}`;
  if (bLong) bLong.innerText = `දීර්ඝකාලීන: ${longTermSet.size}`;

  // Quick Attendance Cards Grid
  const listEl = document.getElementById("reliefAttendanceList");
  if (listEl) {
    listEl.innerHTML = allTeachers.map(t => {
      const tid = String(t.id).toLowerCase();
      let statusClass = "bg-emerald-50 text-emerald-800 border-emerald-200";
      let statusText = "පැමිණ ඇත";

      if (longTermSet.has(tid)) {
        statusClass = "bg-slate-100 text-slate-800 border-slate-300";
        statusText = "දීර්ඝකාලීන";
      } else if (fullAbsentSet.has(tid)) {
        statusClass = "bg-rose-50 text-rose-800 border-rose-200";
        statusText = "නොපැමිණි";
      } else if (dutySet.has(tid)) {
        statusClass = "bg-purple-50 text-purple-800 border-purple-200";
        statusText = "විශේෂ Duty";
      } else if (shortLeaveSet.has(tid)) {
        statusClass = "bg-amber-50 text-amber-800 border-amber-200";
        statusText = "කෙටි නිවාඩු";
      }

      return `
        <div class="p-2 rounded-xl border text-xs font-bold flex items-center justify-between ${statusClass}">
          <span class="truncate">${t.name}</span>
          <span class="text-[10px] px-1.5 py-0.5 rounded-md bg-white/70 shadow-2xs">${statusText}</span>
        </div>
      `;
    }).join("");
  }
}

function getTeacherName(tid) {
  if (!tid) return "-";
  const t = (window.schoolTeachers || []).find(x => String(x.id).toLowerCase() === String(tid).toLowerCase());
  return t ? t.name : tid;
}

// -------------------------------------------------------------------------
// 🔴 MODAL 1 CONTROLS: DAILY ATTENDANCE & DUTY
// -------------------------------------------------------------------------


// =========================================================================
// 🎯 ATTENDANCE MODAL CONTROLLER (HTML එකට අනුකූලව සකසන ලද කේතය)
// =========================================================================

window.currentAttendanceTab = "FULL"; // Default Tab: FULL | SHORT | DUTY
window.selectedShortPeriods = new Set(); // තෝරාගත් කාලච්ඡේද රඳවා ගැනීම

/**
 * 1. Modal එකේ Tabs මාරු කිරීම (FULL / SHORT / DUTY)
 */
function switchAttendanceTab(tabType) {
  window.currentAttendanceTab = tabType;

  const btnFull = document.getElementById("tabBtnFullAbsent");
  const btnShort = document.getElementById("tabBtnShortLeave");
  const btnDuty = document.getElementById("tabBtnSpecialDuty");
  const periodsBox = document.getElementById("attendancePeriodsBox");

  // Tab Styles Reset කිරීම
  const activeClasses = ["text-indigo-600", "border-b-2", "border-indigo-600"];
  const inactiveClasses = ["text-slate-500"];

  [btnFull, btnShort, btnDuty].forEach(btn => {
    if (btn) {
      btn.classList.remove(...activeClasses);
      btn.classList.add(...inactiveClasses);
    }
  });

  // තෝරාගත් Tab එක Active කිරීම
  if (tabType === "FULL" && btnFull) {
    btnFull.classList.add(...activeClasses);
    btnFull.classList.remove(...inactiveClasses);
  } else if (tabType === "SHORT" && btnShort) {
    btnShort.classList.add(...activeClasses);
    btnShort.classList.remove(...inactiveClasses);
  } else if (tabType === "DUTY" && btnDuty) {
    btnDuty.classList.add(...activeClasses);
    btnDuty.classList.remove(...inactiveClasses);
  }

  // කෙටි නිවාඩු හෝ රාජකාරි නම් පමණක් කාලච්ඡේද කොටුව පෙන්වීම
  if (periodsBox) {
    if (tabType === "FULL") {
      periodsBox.classList.add("hidden");
    } else {
      periodsBox.classList.remove("hidden");
    }
  }
  
// 2. 🟢 1-8 (මුළු දවසම) බොත්තම විශේෂ රාජකාරි වලදී පමණක් පෙන්වීම
  const btnWholeDay = document.getElementById("btnWholeDay");
  if (btnWholeDay) {
    if (tabType === "DUTY") {
      btnWholeDay.classList.remove("hidden"); // DUTY වලදී පමණක් පෙනේ
    } else {
      btnWholeDay.classList.add("hidden");    // FULL සහ SHORT වලදී සැඟවෙයි
    }
  }
  // Tab එක මාරු වන විට කලින් තෝරාගත් කාලච්ඡේද ඉවත් කර Reset කිරීම
  window.selectedShortPeriods.clear();
  updatePeriodButtonStyles();
}

/**
 * 2. තනි කාලච්ඡේදයක් (1-8) Click කළ විට Select / Deselect කිරීම
 */
function togglePeriodSelect(periodNum) {
  const p = parseInt(periodNum, 10);
  if (window.selectedShortPeriods.has(p)) {
    window.selectedShortPeriods.delete(p);
  } else {
    window.selectedShortPeriods.add(p);
  }
  updatePeriodButtonStyles();
}

/**
 * 3. 1-4 (උදෑසන) හෝ 5-8 (සවස) එකවර තේරීම
 */
function setPeriodRange(start, end) {
  window.selectedShortPeriods.clear();
  for (let i = start; i <= end; i++) {
    window.selectedShortPeriods.add(i);
  }
  updatePeriodButtonStyles();
}

/**
 * 4. කාලච්ඡේද බොත්තම් වල පාට (Styles) යාවත්කාලීන කිරීම
 */
function updatePeriodButtonStyles() {
  for (let i = 1; i <= 8; i++) {
    const btn = document.getElementById(`pBtn_${i}`);
    if (btn) {
      if (window.selectedShortPeriods.has(i)) {
        btn.className = "period-btn px-2.5 py-1 text-xs font-black border rounded-lg bg-indigo-600 text-white border-indigo-600 shadow-sm transition";
      } else {
        btn.className = "period-btn px-2.5 py-1 text-xs font-bold border rounded-lg bg-white border-slate-300 text-slate-700 hover:bg-slate-50 transition";
      }
    }
  }
}

/**
 * 5. "ලැයිස්තුවට එක් කරන්න" බොත්තම එබූ විට නිවැරදි කාණ්ඩයට Data යැවීම
 */
function submitAttendanceEntry() {
  const selectEl = document.getElementById("modalTeacherSelect");
  const tid = selectEl ? selectEl.value.trim() : "";
  const reasonEl = document.getElementById("modalAbsenceReason");
  const reason = reasonEl ? reasonEl.value.trim() : "";

  if (!tid) {
    alert("⚠️ කරුණාකර ලැයිස්තුවෙන් ගුරුවරයෙකු තෝරන්න.");
    return;
  }

  // Safety Context Check
  if (!window.dailyReliefContext) {
    window.dailyReliefContext = {
      date: typeof getTodayDateString === 'function' ? getTodayDateString() : new Date().toISOString().split('T')[0],
      fullDayAbsent: [],
      partialAbsent: [],
      specialDuty: []
    };
  }

  const ctx = window.dailyReliefContext;
  if (!Array.isArray(ctx.fullDayAbsent)) ctx.fullDayAbsent = [];
  if (!Array.isArray(ctx.partialAbsent)) ctx.partialAbsent = [];
  if (!Array.isArray(ctx.specialDuty)) ctx.specialDuty = [];

  const tab = window.currentAttendanceTab || "FULL";

  // A. සම්පූර්ණ දින නිවාඩු
  if (tab === "FULL") {
    if (!ctx.fullDayAbsent.includes(tid)) {
      ctx.fullDayAbsent.push(tid);
    } else {
      alert("⚠️ මෙම ගුරුවරයා දැනටමත් සම්පූර්ණ දින නිවාඩු ලැයිස්තුවට එක්කර ඇත.");
      return;
    }
  }
  // B. කෙටි නිවාඩු (Short Leave)
  else if (tab === "SHORT") {
    const periods = Array.from(window.selectedShortPeriods).sort((a, b) => a - b);
    if (periods.length === 0) {
      alert("⚠️ කරුණාකර ගුරුවරයා නොමැති කාලච්ඡේද (P1 - P8) තෝරන්න.");
      return;
    }
    ctx.partialAbsent.push({
      teacherId: tid,
      absentPeriods: periods,
      reason: reason || "කෙටි නිවාඩු"
    });
  }
  // C. විශේෂ රාජකාරි (Special Duty)
  else if (tab === "DUTY") {
    const periods = Array.from(window.selectedShortPeriods).sort((a, b) => a - b);
    if (periods.length === 0) {
      alert("⚠️ කරුණාකර රාජකාරි යෙදී ඇති කාලච්ඡේද (P1 - P8) තෝරන්න.");
      return;
    }
    ctx.specialDuty.push({
      teacherId: tid,
      dutyPeriods: periods,
      dutyName: reason || "විශේෂ රාජකාරි"
    });
  }

  // 💾 Firebase Cloud සහ LocalStorage වෙත සුරැකීම
  if (typeof saveReliefStateToStorage === 'function') {
    saveReliefStateToStorage();
  }

  // UI සංරචක සහ සහන වගුව Re-render කිරීම
  if (typeof populateTeacherSelects === 'function') populateTeacherSelects();
  if (typeof renderAttendanceEntriesList === 'function') renderAttendanceEntriesList();
  if (typeof updateLiveAttendanceBadges === 'function') updateLiveAttendanceBadges();
  if (typeof renderDailyReliefResults === 'function') renderDailyReliefResults();

  // Inputs Reset කිරීම
  if (selectEl) selectEl.value = "";
  if (reasonEl) reasonEl.value = "";
  window.selectedShortPeriods.clear();
  updatePeriodButtonStyles();

  // නැවත සාමාන්‍ය Full Day Tab එකට මාරු කිරීම
  switchAttendanceTab("FULL");

  alert("✅ සටහන සාර්ථකව ඇතුළත් කරන ලදී.");
}

/**
 * 6. Modal එක වැසීම සහ විවෘත කිරීම
 */
function closeDailyAttendanceModal() {
  const modal = document.getElementById("dailyAttendanceModal");
  if (modal) modal.classList.add("hidden");
}

function openDailyAttendanceModal() {
  const modal = document.getElementById("dailyAttendanceModal");
  if (modal) {
    modal.classList.remove("hidden");
    switchAttendanceTab("FULL");
    if (typeof populateTeacherSelects === 'function') populateTeacherSelects();
    if (typeof renderAttendanceEntriesList === 'function') renderAttendanceEntriesList();
  }
}

 //   ✅✅✅✅✅✅✅✅✅✅✅✅✅✅✅
// =========================================================================
// 🗑️ සටහනක් ඉවත් කිරීම (AUTO FIREBASE SYNC & RELIEF RE-RENDER)
// =========================================================================
function removeAttendanceItem(type, index) {
  const ctx = window.dailyReliefContext;
  if (!ctx) return;

  // 1. Array පරීක්ෂාව සමඟ ආරක්ෂිතව ලැයිස්තුවෙන් ඉවත් කිරීම
  if (type === 'FULL' && Array.isArray(ctx.fullDayAbsent)) {
    ctx.fullDayAbsent.splice(index, 1);
  } else if (type === 'SHORT' && Array.isArray(ctx.partialAbsent)) {
    ctx.partialAbsent.splice(index, 1);
  } else if (type === 'DUTY' && Array.isArray(ctx.specialDuty)) {
    ctx.specialDuty.splice(index, 1);
  }

  // 2. 💾 වෙනස්කම LocalStorage සහ Firebase දෙකටම Cloud Sync කිරීම
  if (typeof saveReliefStateToStorage === 'function') {
    saveReliefStateToStorage();
  }

  // 3. UI සහ සහන කාලසටහන ක්ෂණිකව Re-calculate කර Refresh කිරීම
  if (typeof populateTeacherSelects === 'function') populateTeacherSelects();
  if (typeof renderAttendanceEntriesList === 'function') renderAttendanceEntriesList();
  if (typeof updateLiveAttendanceBadges === 'function') updateLiveAttendanceBadges();
  
  // 🔴 ඉතා වැදගත්: සහන වගුවෙන්ද එම ගුරුවරයාගේ සහන ඉවත් කිරීම
  if (typeof renderDailyReliefResults === 'function') renderDailyReliefResults();
}


 
   


window.removeAttendanceItem = removeAttendanceItem;
/**
 * Attendance Entries ලැයිස්තුව UI එකේ ඇඳීම
 */

// =========================================================================
// 📋 දෛනික පැමිණීම් සටහන් ලැයිස්තුව ප්‍රදර්ශනය කිරීම (CRASH-PROOF)
// =========================================================================
function renderAttendanceEntriesList() {
  const el = document.getElementById("attendanceEntriesList");
  if (!el) return;

  // 1. 🛡️ Context ආරක්ෂිතව ලබා ගැනීම (Crash වීම වළක්වයි)
  const ctx = window.dailyReliefContext || {};

  // Firebase Object/Array ආරක්ෂිතව Array එකක් බවට හැරවීම
  const toSafeArray = (data) => {
    if (!data) return [];
    if (Array.isArray(data)) return data;
    return Object.values(data);
  };

  const fullList = toSafeArray(ctx.fullDayAbsent);
  const partialList = toSafeArray(ctx.partialAbsent);
  const dutyList = toSafeArray(ctx.specialDuty);

  // ගුරු නම සහ අංකය ආරක්ෂිතව ලබාගැනීමේ සහායක ශ්‍රිත
  const getSafeTeacherName = (tid) => {
    if (typeof getTeacherName === 'function') {
      const name = getTeacherName(tid);
      if (name && name !== 'undefined') return name;
    }
    const teacher = (window.teachers || []).find(t => String(t.id).trim() === String(tid).trim());
    return teacher ? teacher.name : `ගුරුභවතා (${tid})`;
  };

  const getSafeTeacherNum = (tid) => {
    if (typeof getTeacherDisplayNumber === 'function') {
      const num = getTeacherDisplayNumber(tid);
      if (num) return num;
    }
    const idx = (window.teachers || []).findIndex(t => String(t.id).trim() === String(tid).trim());
    return idx !== -1 ? String(idx + 1).padStart(2, '0') : tid;
  };

  // කාලච්ඡේද P1, P2 ලෙස අංක පිළිවෙළට සකස් කිරීම
  const formatPeriods = (periods) => {
    const arr = toSafeArray(periods);
    if (arr.length === 0) return "සටහන් කර නොමැත";
    return arr
      .map(p => parseInt(String(p).replace(/\D/g, ''), 10))
      .filter(p => !isNaN(p))
      .sort((a, b) => a - b)
      .map(p => `P${p}`)
      .join(', ');
  };

  let html = "";

  // 2. 🛑 සම්පූර්ණ දින නිවාඩු (Full Day Absent)
  fullList.forEach((tid, idx) => {
    const tnum = getSafeTeacherNum(tid);
    const tname = getSafeTeacherName(tid);
    html += `
      <div class="flex items-center justify-between p-2.5 bg-rose-50 border border-rose-200 rounded-xl text-xs gap-2">
        <div class="flex items-center gap-1.5 overflow-hidden">
          <span class="w-2 h-2 rounded-full bg-rose-500 shrink-0"></span>
          <span class="text-slate-800 truncate"><b>[${tnum}] ${tname}</b> - <span class="text-rose-700 font-semibold">සම්පූර්ණ දින නිවාඩු</span></span>
        </div>
        <button type="button" onclick="removeAttendanceItem('FULL', ${idx})" class="text-rose-600 hover:text-rose-800 font-bold hover:underline shrink-0 cursor-pointer">
          ඉවත් කරන්න
        </button>
      </div>`;
  });

  // 3. 🟡 කෙටි නිවාඩු (Short Leave)
  partialList.forEach((p, idx) => {
    if (!p) return;
    const tid = p.teacherId || p.id;
    const tnum = getSafeTeacherNum(tid);
    const tname = getSafeTeacherName(tid);
    const periodsFormatted = formatPeriods(p.absentPeriods);
    const reasonText = p.reason ? ` (${p.reason})` : '';

    html += `
      <div class="flex items-center justify-between p-2.5 bg-amber-50 border border-amber-200 rounded-xl text-xs gap-2">
        <div class="flex items-center gap-1.5 overflow-hidden">
          <span class="w-2 h-2 rounded-full bg-amber-500 shrink-0"></span>
          <span class="text-slate-800 truncate"><b>[${tnum}] ${tname}</b> - <span class="text-amber-800 font-semibold">කෙටි නිවාඩු${reasonText}</span> <span class="text-slate-500 font-bold">[${periodsFormatted}]</span></span>
        </div>
        <button type="button" onclick="removeAttendanceItem('SHORT', ${idx})" class="text-rose-600 hover:text-rose-800 font-bold hover:underline shrink-0 cursor-pointer">
          ඉවත් කරන්න
        </button>
      </div>`;
  });

  // 4. 🔵 විශේෂ රාජකාරි (Special Duty)
  dutyList.forEach((d, idx) => {
    if (!d) return;
    const tid = d.teacherId || d.id;
    const tnum = getSafeTeacherNum(tid);
    const tname = getSafeTeacherName(tid);
    const periodsFormatted = formatPeriods(d.dutyPeriods);
    const dutyLabel = d.dutyName || 'විශේෂ රාජකාරි';

    html += `
      <div class="flex items-center justify-between p-2.5 bg-blue-50 border border-blue-200 rounded-xl text-xs gap-2">
        <div class="flex items-center gap-1.5 overflow-hidden">
          <span class="w-2 h-2 rounded-full bg-blue-500 shrink-0"></span>
          <span class="text-slate-800 truncate"><b>[${tnum}] ${tname}</b> - <span class="text-blue-800 font-semibold">රාජකාරි: ${dutyLabel}</span> <span class="text-slate-500 font-bold">[${periodsFormatted}]</span></span>
        </div>
        <button type="button" onclick="removeAttendanceItem('DUTY', ${idx})" class="text-rose-600 hover:text-rose-800 font-bold hover:underline shrink-0 cursor-pointer">
          ඉවත් කරන්න
        </button>
      </div>`;
  });

  // 5. කිසිවක් නැති විට පෙන්වන පණිවිඩය
  el.innerHTML = html || `<div class="text-xs text-slate-400 p-3 text-center bg-slate-50 border border-dashed border-slate-200 rounded-xl">අද දිනට කිසිදු නිවාඩු හෝ රාජකාරි සටහනක් ඇතුළත් කර නොමැත.</div>`;
}

window.renderAttendanceEntriesList = renderAttendanceEntriesList;

/**
 * දීර්ඝකාලීන නිවාඩු එකතු කිරීම
 */
// -------------------------------------------------------------------------
// 🔴 MODAL 2 CONTROLS: LONG-TERM LEAVE
// -------------------------------------------------------------------------
// =========================================================================
// 🎯 SMART TEACHER SELECTOR WITH DYNAMIC EXCLUSION & ASCENDING SORT
// =========================================================================

/**
 * 1. දැනටමත් කිසියම් හෝ නිවාඩු/රාජකාරි ලැයිස්තුවකට තෝරාගෙන ඇති ගුරු IDs ලබා ගැනීම
 */
function getAlreadySelectedTeacherIds() {
  const ctx = window.dailyReliefContext || {};
  const selected = new Set();

  // සම්පූර්ණ දින නිවාඩු
  (ctx.fullDayAbsent || []).forEach(id => {
    if (id) selected.add(String(id).trim().toLowerCase());
  });

  // කෙටි නිවාඩු
  (ctx.partialAbsent || []).forEach(p => {
    if (p && p.teacherId) selected.add(String(p.teacherId).trim().toLowerCase());
  });

  // විශේෂ රාජකාරි (Special Duty)
  (ctx.specialDuty || []).forEach(d => {
    if (d && d.dutyPeriods) selected.add(String(d.teacherId).trim().toLowerCase());
  });

  // දීර්ඝකාලීන නිවාඩු
  (window.longTermAbsences || []).forEach(l => {
    if (l && l.teacherId) selected.add(String(l.teacherId).trim().toLowerCase());
  });

  return selected;
}

    /**
 * 2. ගුරුවරයාගේ පාසල් අංකය අගයක් (Integer) ලෙස වෙන්කර ගැනීම
 * (උදා: "25", "T25", "T-025" ආදී ඕනෑම ආකෘතියකින් අංකය පමණක් වෙන් කර ගනී)
 */
function extractTeacherSchoolNumber(teacher) {
  const rawId = teacher.teacherNumber || teacher.regNo || teacher.id || "";
  const match = String(rawId).match(/\d+/);
  return match ? parseInt(match[0], 10) : 9999;
}

/**
 * 3. Dropdown ලැයිස්තු පිරවීම (ආරෝහණ අනුපිළිවෙළට සහ Filter කර)
 */
    
function switchLeaveModalTab(tab) {
  if (!['leave','restrictions'].includes(tab)) return;
  const activeClasses=['bg-white','text-indigo-700','shadow-sm'];
  for (const [key,suffix] of [['leave','Leave'],['restrictions','Restrictions']]) {
    const active=tab===key;
    const button=document.getElementById('leaveModalTab'+suffix);
    const panel=document.getElementById('leaveModalPanel'+suffix);
    if(!button||!panel) continue;
    button.setAttribute('aria-selected',String(active));
    activeClasses.forEach(c=>button.classList.toggle(c,active));
    button.classList.toggle('text-slate-600',!active);
    panel.classList.toggle('hidden',!active);
  }
  if(tab==='restrictions') renderFixedReliefPeriods();
  else renderLongTermEntriesList();
}
function openLongTermLeaveModal() {
  switchLeaveModalTab('leave');
  populateTeacherSelects();
  renderLongTermEntriesList();
  document.getElementById("longTermLeaveModal")?.classList.remove("hidden");
}

function closeLongTermLeaveModal() {
  document.getElementById("longTermLeaveModal")?.classList.add("hidden");
  updateLiveAttendanceBadges();
}
/**
 * දීර්ඝකාලීන නිවාඩු එකතු කිරීම
 */

// =========================================================================
// 📝 දීර්ඝකාලීන නිවාඩු ඇතුළත් කිරීම (FIREBASE + STORAGE AUTO-SYNC)
// =========================================================================
function addLongTermLeaveEntry() {
  const selectEl = document.getElementById("longTermTeacherSelect");
  const startEl = document.getElementById("longTermStartDate");
  const endEl = document.getElementById("longTermEndDate");
  const reasonEl = document.getElementById("longTermReason");

  const tid = selectEl ? selectEl.value.trim() : "";
  const start = startEl ? startEl.value.trim() : "";
  const end = endEl ? endEl.value.trim() : "";
  const reason = (reasonEl && reasonEl.value.trim()) ? reasonEl.value.trim() : "දීර්ඝකාලීන නිවාඩු";

  // 1. අද දිනය (YYYY-MM-DD) ලබා ගැනීම
  const now = new Date();
  const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

  // 2. අගයන් පරීක්ෂාව (Validation)
  if (!tid || !start || !end) {
    alert("⚠️ කරුණාකර ගුරුවරයා, ආරම්භක දිනය සහ අවසාන දිනය ඇතුළත් කරන්න.");
    return;
  }

  // අතීත දිනයන් පරීක්ෂාව
  if (start < todayStr) {
    alert("⚠️ අතීත දිනයන් සඳහා නිවාඩු ඇතුළත් කළ නොහැක. කරුණාකර අද හෝ අනාගත දිනයක් තෝරන්න.");
    return;
  }

  // දිනයන්ගේ පරාසය පරීක්ෂාව
  if (end < start) {
    alert("⚠️ අවසාන දිනය ආරම්භක දිනයට පසුව හෝ එදිනම විය යුතුය.");
    return;
  }

  window.longTermAbsences = window.longTermAbsences || [];

  // 3. එකම ගුරුවරයා සඳහා මෙම කාලසීමාව තුළ දැනටමත් නිවාඩු ඇත්දැයි බැලීම (Duplicate / Overlap Check)
  const isAlreadyAdded = window.longTermAbsences.some(l => 
    String(l.teacherId).trim().toLowerCase() === String(tid).trim().toLowerCase() &&
    !(end < l.startDate || start > l.endDate)
  );

  if (isAlreadyAdded) {
    alert("⚠️ මෙම ගුරුවරයා සඳහා මෙම කාලසීමාව තුළ දැනටමත් දීර්ඝකාලීන නිවාඩු සටහනක් පවතී.");
    return;
  }

  // 4. දත්ත ලැයිස්තුවට එක් කිරීම
  window.longTermAbsences.push({
    teacherId: tid,
    startDate: start,
    endDate: end,
    reason: reason,
    updatedAt: new Date().toISOString()
  });

  // 5. 💾 LOCALSTORAGE සහ FIREBASE CLOUD වෙත ක්ෂණිකව සුරැකීම
  if (typeof saveReliefStateToStorage === 'function') {
    saveReliefStateToStorage();
  }

  // 6. UI සංරචක සහ Dropdowns යාවත්කාලීන කිරීම
  if (typeof populateTeacherSelects === 'function') populateTeacherSelects();
  if (typeof renderLongTermEntriesList === 'function') renderLongTermEntriesList();
  if (typeof updateLiveAttendanceBadges === 'function') updateLiveAttendanceBadges();
  if (typeof renderDailyReliefResults === 'function') renderDailyReliefResults();

  // 7. Input Form එක පිරිසිදු කිරීම (Reset)
  if (selectEl) selectEl.value = "";
  if (startEl) startEl.value = "";
  if (endEl) endEl.value = "";
  if (reasonEl) reasonEl.value = "";

  // 8. Date Picker සීමාවන් නැවත සකස් කිරීම
  if (typeof setupLeaveDateConstraints === 'function') {
    setupLeaveDateConstraints();
  }

  alert("✅ දීර්ඝකාලීන නිවාඩු සටහන සාර්ථකව ඇතුළත් කර Firebase Cloud වෙත සුරකින ලදී.");
}
    
/**
 * දීර්ඝකාලීන නිවාඩු ලැයිස්තුවෙන් ඉවත් කිරීම
 */
function removeLongTermEntry(index) {
  window.longTermAbsences.splice(index, 1);
  // නැවත Dropdown එකට පැමිණීම
  populateTeacherSelects();
  renderLongTermEntriesList();
  updateLiveAttendanceBadges();
}


// 1. අලුත් ගුරුවරයෙකු සඳහා කිසිදා නොගැටෙන (Unique) T අංකයක් සෑදීම
function generateNextTeacherId() {
  let maxNum = 0;
  (window.teachers || teachers || []).forEach(t => {
    if (t && t.id) {
      const num = parseInt(String(t.id).replace(/\D/g, ""), 10);
      if (!isNaN(num) && num > maxNum) maxNum = num;
    }
  });
  return "T" + String(maxNum + 1).padStart(2, '0');
}

// 2. ගුරුවරයාගේ සම්පූර්ණ දත්ත වස්තුව (Object) නිවැරදිව සොයා ගැනීම
function findTeacherObject(teacherOrId) {
  if (!teacherOrId) return null;
  const rawId = (typeof teacherOrId === "object") ? (teacherOrId.id ?? teacherOrId.tid) : teacherOrId;
  if (!rawId) return (typeof teacherOrId === "object") ? teacherOrId : null;

  const cleanTarget = String(rawId).trim().toUpperCase();
  const numOnlyTarget = cleanTarget.replace(/^T/, "");

  const mainList = window.teachers || (typeof teachers !== 'undefined' ? teachers : []) || [];
  const subList = window.schoolTeachers || [];

  const matcher = (t) => {
    if (!t || !t.id) return false;
    const tId = String(t.id).trim().toUpperCase();
    const tNumOnly = tId.replace(/^T/, "");
    return tId === cleanTarget || tNumOnly === numOnlyTarget;
  };

  return mainList.find(matcher) || subList.find(matcher) || (typeof teacherOrId === "object" ? teacherOrId : null);
}

// 3. පාසලෙන් ලබා දුන් ගුරු අංකය (schoolNo) පමණක් ලබා ගැනීම (T අංකය නොපෙන්වයි)
function getTeacherDisplayNumber(teacherOrId) {
  const tObj = findTeacherObject(teacherOrId);
  if (tObj && tObj.schoolNo !== undefined && tObj.schoolNo !== null && String(tObj.schoolNo).trim() !== "") {
    return String(tObj.schoolNo).trim();
  }
  return "";
}

// 4. ගුරුවරයාගේ නිවැරදි නම ලබා ගැනීම
function getTeacherDisplayName(teacherOrId) {
  const tObj = findTeacherObject(teacherOrId);
  return (tObj && tObj.name) ? String(tObj.name).trim() : "";
}

// 5. "[පාසල් අංකය] ගුරුවරයාගේ නම" ලෙස එකට ලබා ගැනීම
function formatTeacherLabel(teacherOrId) {
  const sNo = getTeacherDisplayNumber(teacherOrId);
  const name = getTeacherDisplayName(teacherOrId);
  if (!name) return "";
  return sNo ? `[${sNo}] ${name}` : name;
}

window.generateNextTeacherId = generateNextTeacherId;
window.findTeacherObject = findTeacherObject;
window.getTeacherDisplayNumber = getTeacherDisplayNumber;
window.getTeacherDisplayName = getTeacherDisplayName;
window.formatTeacherLabel = formatTeacherLabel;
    
  /**
 * අංකය ලබාගැනීමේ සහායක ශ්‍රිතය

    function findTeacherObject(teacherOrId) {
  if (!teacherOrId) return null;
  const rawId = (typeof teacherOrId === "object") ? (teacherOrId.id ?? teacherOrId.tid) : teacherOrId;
  if (!rawId) return (typeof teacherOrId === "object") ? teacherOrId : null;

  const cleanTarget = String(rawId).trim().toUpperCase();
  const numOnlyTarget = cleanTarget.replace(/^T/, ""); // "T14" -> "14"

  const mainList = window.teachers || [];
  const subList = window.schoolTeachers || [];

  const matcher = (t) => {
    if (!t || !t.id) return false;
    const tId = String(t.id).trim().toUpperCase();
    const tNumOnly = tId.replace(/^T/, "");
    return tId === cleanTarget || tNumOnly === numOnlyTarget;
  };

  // පළමුව schoolNo සහිත window.teachers තුළින් සෙවීම
  return mainList.find(matcher) || subList.find(matcher) || (typeof teacherOrId === "object" ? teacherOrId : null);
}

    
// 1. පාසලෙන් ලබා දුන් ගුරු අංකය (schoolNo) පමණක් ලබා ගැනීම
function getTeacherDisplayNumber(teacherOrId) {
  const tObj = findTeacherObject(teacherOrId);
  if (tObj && tObj.schoolNo !== undefined && tObj.schoolNo !== null && String(tObj.schoolNo).trim() !== "") {
    return String(tObj.schoolNo).trim();
  }
  return ""; // පාසල් අංකයක් නොමැති නම් T අංකය නොපෙන්වා හිස්ව තබයි
}

// 2. ගුරුවරයාගේ නිවැරදි නම ලබා ගැනීම
function getTeacherDisplayName(teacherOrId) {
  const tObj = findTeacherObject(teacherOrId);
  if (tObj && tObj.name) {
    return String(tObj.name).trim();
  }
  return "";
}

// 3. "[පාසල් අංකය] ගුරුවරයාගේ නම" ලෙස එකට ලබා ගැනීම
function formatTeacherLabel(teacherOrId) {
  const sNo = getTeacherDisplayNumber(teacherOrId);
  const name = getTeacherDisplayName(teacherOrId);
  if (!name) return "";
  return sNo ? `[${sNo}] ${name}` : name;
}

window.findTeacherObject = findTeacherObject;
window.getTeacherDisplayNumber = getTeacherDisplayNumber;
window.getTeacherDisplayName = getTeacherDisplayName;
window.formatTeacherLabel = formatTeacherLabel;
*/
//window.getTeacherDisplayNumber = getTeacherDisplayNumber;

    
// =========================================================================
// 🛡️ MISSING HELPER FUNCTIONS (GLOBAL SAFE FALLBACKS)
// =========================================================================
if (typeof window.extractTeacherSchoolNumber !== 'function') {
  window.extractTeacherSchoolNumber = function(t) {
    if (!t) return 9999;
    const raw = t.schoolNo ?? t.number ?? t.no ?? t.empNo ?? '';
    const num = parseInt(String(raw).replace(/\D/g, ''), 10);
    return isNaN(num) ? 9999 : num;
  };
}

if (typeof window.getTeacherDisplayNumber !== 'function') {
  window.getTeacherDisplayNumber = function(teacherId) {
    const tid = String(teacherId || '').trim().toLowerCase();
    const list = (window.schoolTeachers && window.schoolTeachers.length > 0)
      ? window.schoolTeachers
      : (window.teachers || []);
    const found = list.find(t => String(t.id || t.teacherId || '').trim().toLowerCase() === tid);
    if (found) {
      const num = window.extractTeacherSchoolNumber(found);
      if (num !== 9999) return num;
    }
    return teacherId || '-';
  };
}

if (typeof window.getTeacherName !== 'function') {
  window.getTeacherName = function(teacherId) {
    const tid = String(teacherId || '').trim().toLowerCase();
    const list = (window.schoolTeachers && window.schoolTeachers.length > 0)
      ? window.schoolTeachers
      : (window.teachers || []);
    const found = list.find(t => String(t.id || t.teacherId || '').trim().toLowerCase() === tid);
    return found ? (found.name || found.teacherName || teacherId) : (teacherId || 'නමක් නැත');
  };
}

if (typeof window.getAlreadySelectedTeacherIds !== 'function') {
  window.getAlreadySelectedTeacherIds = function() {
    const selected = new Set();
    const todayStr = typeof getTodayDateString === 'function'
      ? getTodayDateString()
      : new Date().toISOString().split('T')[0];

    const ctx = window.dailyReliefContext || {};
    (ctx.fullDayAbsent || []).forEach(id => selected.add(String(id).trim().toLowerCase()));
    (ctx.partialAbsent || []).forEach(p => { if (p && p.teacherId) selected.add(String(p.teacherId).trim().toLowerCase()); });
    (ctx.specialDuty || []).forEach(d => { if (d && d.teacherId) selected.add(String(d.teacherId).trim().toLowerCase()); });

    (window.longTermAbsences || []).forEach(l => {
      if (l && l.teacherId && (!l.startDate || todayStr >= l.startDate) && (!l.endDate || todayStr <= l.endDate)) {
        selected.add(String(l.teacherId).trim().toLowerCase());
      }
    });

    return selected;
  };
}

if (typeof window.renderDailyReliefResults !== 'function') {
  window.renderDailyReliefResults = function() {
    if (typeof renderReliefTable === 'function') {
      renderReliefTable();
    }
  };
}

    if (typeof window.updateLiveAttendanceBadges !== 'function') {
  window.updateLiveAttendanceBadges = function() {
    const todayStr = typeof getTodayDateString === 'function'
      ? getTodayDateString()
      : new Date().toISOString().split('T')[0];

    const ctx = window.dailyReliefContext || {};
    const fullCount = Array.isArray(ctx.fullDayAbsent) ? ctx.fullDayAbsent.length : 0;
    const partialCount = Array.isArray(ctx.partialAbsent) ? ctx.partialAbsent.length : 0;
    const dutyCount = Array.isArray(ctx.specialDuty) ? ctx.specialDuty.length : 0;
    const longTermCount = (window.longTermAbsences || []).filter(l =>
      l && (!l.startDate || todayStr >= l.startDate) && (!l.endDate || todayStr <= l.endDate)
    ).length;

    const totalAbsent = fullCount + partialCount + longTermCount;

    const setBadge = (ids, val) => {
      ids.forEach(id => {
        const el = document.getElementById(id);
        if (el) el.innerText = val;
      });
    };

    setBadge(['fullDayAbsentBadge', 'fullAbsentCount', 'badgeFullAbsent'], fullCount);
    setBadge(['partialAbsentBadge', 'shortLeaveCount', 'badgeShortLeave'], partialCount);
    setBadge(['specialDutyBadge', 'specialDutyCount', 'badgeSpecialDuty'], dutyCount);
    setBadge(['longTermAbsentBadge', 'longTermCount', 'badgeLongTerm'], longTermCount);
    setBadge(['totalAbsentBadge', 'totalAbsentCount'], totalAbsent);
  };

    }
function renderLongTermEntriesList() {
  const el = document.getElementById("longTermEntriesList");
  if (!el) return;

  el.innerHTML = (window.longTermAbsences || []).map((item, idx) => {
    const tnum = getTeacherDisplayNumber(item.teacherId);
    return `
      <div class="flex items-center justify-between p-2 bg-slate-50 border border-slate-200 rounded-lg text-xs">
        <div>
          <span class="font-bold text-slate-800">[${tnum}] ${getTeacherName(item.teacherId)}</span>
          <span class="text-slate-500 block text-[10px]">${item.startDate} සිට ${item.endDate} දක්වා (${item.reason})</span>
        </div>
        <button type="button" onclick="removeLongTermEntry(${idx})" class="text-rose-600 font-bold hover:underline cursor-pointer">මකන්න</button>
      </div>
    `;
  }).join("") || `<div class="text-xs text-slate-400 p-2 text-center">දීර්ඝකාලීන නිවාඩු කිසිවක් සටහන්ව නොමැත.</div>`;
}

/*function populateTeacherSelects() {
  const teachers = (window.schoolTeachers && window.schoolTeachers.length > 0)
    ? window.schoolTeachers
    : (window.teachers || []);

  if (!teachers || teachers.length === 0) return;

  const alreadySelected = getAlreadySelectedTeacherIds();

  // දැනටමත් තෝරා ඇති අය ඉවත් කර (Filter out) ඉතිරි අය පමණක් ලබාගැනීම
  const availableTeachers = teachers.filter(t => {
    const tid = String(t.id || t.teacherId || "").trim().toLowerCase();
    return !alreadySelected.has(tid);
  });

  // පාසල් අංකය අනුව ආරෝහණ ආකාරයට (Ascending Order) පෙළගැස්වීම: 1, 2, 3... 25
  availableTeachers.sort((a, b) => {
    const numA = extractTeacherSchoolNumber(a);
    const numB = extractTeacherSchoolNumber(b);
    if (numA !== numB) return numA - numB;
    return (a.name || '').localeCompare(b.name || '');
  });

  // Dropdown Options ජනනය කිරීම -> ආකෘතිය: [25] W W siriwardana
  const defaultOption = `<option value="">-- ගුරුවරයා තෝරන්න (අංකය හෝ නම) --</option>`;
  const opts = availableTeachers.map(t => {
    const tid = t.id || t.teacherId || "ID";
    const tnum = extractTeacherSchoolNumber(t);
    const displayNum = tnum !== 9999 ? tnum : tid;
    const tname = t.name || t.teacherName || "නමක් නැත";
    return `<option value="${tid}">[${displayNum}] ${tname}</option>`;
  }).join("");

  const s1 = document.getElementById("modalTeacherSelect");
  const s2 = document.getElementById("longTermTeacherSelect");

  if (s1) s1.innerHTML = defaultOption + opts;
  if (s2) s2.innerHTML = defaultOption + opts;
}
*/
function populateTeacherSelects() {
  const teacherList = (window.teachers && window.teachers.length > 0)
    ? window.teachers
    : (window.schoolTeachers || []);

  if (!teacherList || teacherList.length === 0) return;

  const alreadySelected = typeof getAlreadySelectedTeacherIds === 'function'
    ? getAlreadySelectedTeacherIds()
    : new Set();

  const availableTeachers = teacherList.filter(t => {
    const tid = String(t.id || t.teacherId || "").trim().toLowerCase();
    return !alreadySelected.has(tid);
  });

  availableTeachers.sort((a, b) => {
    const numA = parseInt(getTeacherDisplayNumber(a), 10);
    const numB = parseInt(getTeacherDisplayNumber(b), 10);
    if (!isNaN(numA) && !isNaN(numB)) return numA - numB;
    return String(a.name || "").localeCompare(String(b.name || ""));
  });

  const defaultOption = `<option value="">-- ගුරුවරයා තෝරන්න (අංකය හෝ නම) --</option>`;
  const opts = availableTeachers.map(t => {
    const tid = t.id || t.teacherId || "";
    const label = typeof formatTeacherLabel === 'function' ? formatTeacherLabel(t) : t.name;
    return `<option value="${tid}">${label}</option>`;
  }).join("");

  const s1 = document.getElementById("modalTeacherSelect");
  const s2 = document.getElementById("longTermTeacherSelect");

  if (s1) s1.innerHTML = defaultOption + opts;
  if (s2) s2.innerHTML = defaultOption + opts;
}
    
// -------------------------------------------------------------------------
// 🔴 PRINT & EXPORT HANDLERS
// -------------------------------------------------------------------------
/*
    function printReliefSlip() { window.print(); }

function print16ReliefCutSlipsA4() {
  alert("🎟️ A4 Slips 16ක් මුද්‍රණය සූදානම් කෙරේ...");
  window.print();
}

function adminOpenReliefQueue() {
  alert("📲 WhatsApp Relief Queue විවෘත වේ...");
}*/



function adminBroadcastReliefToSchoolGroup() {
  const list = window.dailyReliefAssignments || [];
  if (list.length === 0) { alert("වෙන් කළ සහන කාලච්ඡේද නොමැත."); return; }
  let msg = `📢 *දෛනික සහන කාලසටහන (${getSystemDateContext().dateString})*\n\n`;
  list.forEach(r => {
    msg += `• Period ${r.period} | ${r.classId} (${r.subject}) ➜ ${r.reliefTeacherName}\n`;
  });
  navigator.clipboard.writeText(msg).then(() => {
    alert("📋 පණිවිඩය Clipboard එකට Copy විය. Staff WhatsApp Group එකට Paste කළ හැක.");
  });
}

// ආරම්භක Initialization
document.addEventListener("DOMContentLoaded", () => {
  renderDailyReliefResults();
  updateLiveAttendanceBadges();
});


   // =========================================================================
// 💾 SMART RELIEF STORAGE & DAILY AUTO-ROLLOVER ENGINE
// =========================================================================

// දේශීය දින මුද්‍රාව ලබාගැනීම (YYYY-MM-DD)
function getTodayDateString() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * 1. දත්ත මතකයෙන් (LocalStorage) නැවත ලබා ගැනීම සහ දින මාරුව පරීක්ෂා කිරීම
 */

// =========================================================================
// 🎯 1. ගුරුවරයෙකු නිශ්චිත කාලච්ඡේදයක නිවාඩුදැයි තහවුරු කරන ශ්‍රිතය
// =========================================================================
function checkTeacherPeriodAbsence(teacherId, periodNumber) {
  const tid = String(teacherId || '').trim().toLowerCase();
  const targetPeriod = parseInt(String(periodNumber).replace(/\D/g, ''), 10);
  const todayStr = typeof getTodayDateString === 'function' ? getTodayDateString() : new Date().toISOString().split('T')[0];

  const ctx = window.dailyReliefContext || {};
  const fullAbsentList = (ctx.fullDayAbsent || []).map(id => String(id).trim().toLowerCase());
  const longTermList = (window.longTermAbsences || [])
    .filter(l => todayStr >= l.startDate && todayStr <= l.endDate)
    .map(l => String(l.teacherId).trim().toLowerCase());

  // 1. සම්පූර්ණ දින නිවාඩු හෝ දීර්ඝකාලීන නිවාඩු -> සියලු කාලච්ඡේද (P1-P8) සඳහා නිවාඩු වේ
  if (fullAbsentList.includes(tid) || longTermList.includes(tid)) {
    return { isAbsent: true, type: 'FULL', label: 'සම්පූර්ණ නිවාඩු' };
  }

  // 2. කෙටි නිවාඩු (Short Leave) -> තෝරාගත් කාලච්ඡේදවලට පමණක් නිවාඩු වේ
  const partialRecord = (ctx.partialAbsent || []).find(p => String(p.teacherId).trim().toLowerCase() === tid);
  if (partialRecord && Array.isArray(partialRecord.absentPeriods)) {
    const isPeriodMatch = partialRecord.absentPeriods.some(p => parseInt(String(p).replace(/\D/g, ''), 10) === targetPeriod);
    if (isPeriodMatch) {
      return { isAbsent: true, type: 'SHORT', label: `කෙටි නිවාඩු (${partialRecord.reason || 'Short Leave'})` };
    }
  }

  // 3. විශේෂ රාජකාරි (Special Duty) -> අදාළ කාලච්ඡේදවලට පමණක් නිවාඩු වේ
  const dutyRecord = (ctx.specialDuty || []).find(d => String(d.teacherId).trim().toLowerCase() === tid);
  if (dutyRecord && Array.isArray(dutyRecord.dutyPeriods)) {
    const isDutyMatch = dutyRecord.dutyPeriods.some(p => parseInt(String(p).replace(/\D/g, ''), 10) === targetPeriod);
    if (isDutyMatch) {
      return { isAbsent: true, type: 'DUTY', label: `රාජකාරි (${dutyRecord.dutyName || 'Duty'})` };
    }
  }

  // ගුරුවරයා එම කාලච්ඡේදයේ පාසලේ පසුවේ
  return { isAbsent: false, type: 'PRESENT', label: 'පැමිණ ඇත' };
}
    
// =========================================================================
// 🔄 CRASH-PROOF INIT AND LOAD RELIEF STATE (FIREBASE ARRAY SAFE)
// =========================================================================
function initAndLoadReliefState() {
  const todayStr = getTodayDateString();

  // 1. LocalStorage වෙතින් දත්ත Restore කිරීම
  try {
    const savedLongTerm = localStorage.getItem("school_relief_long_term");
    const parsedLT = savedLongTerm ? JSON.parse(savedLongTerm) : [];
    window.longTermAbsences = Array.isArray(parsedLT) ? parsedLT : Object.values(parsedLT || {});
  } catch (e) {
    window.longTermAbsences = [];
  }

  let savedContext = null;
  try {
    const rawContext = localStorage.getItem("school_relief_daily_context");
    if (rawContext) savedContext = JSON.parse(rawContext);
  } catch (e) {
    savedContext = null;
  }

  // දින මාරුව පරීක්ෂා කිරීම (Day Rollover) සහ Local Data Normalization
  if (savedContext && savedContext.date === todayStr) {
    window.dailyReliefContext = {
      date: todayStr,
      fullDayAbsent: Array.isArray(savedContext.fullDayAbsent) ? savedContext.fullDayAbsent : [],
      partialAbsent: Array.isArray(savedContext.partialAbsent) ? savedContext.partialAbsent : [],
      specialDuty: Array.isArray(savedContext.specialDuty) ? savedContext.specialDuty : []
    };
    const savedAssignments = localStorage.getItem("school_relief_daily_assignments");
    window.dailyReliefAssignments = savedAssignments ? JSON.parse(savedAssignments) : [];
    try { const raw=localStorage.getItem('school_relief_generated_results'); window.generatedReliefResults=raw?JSON.parse(raw):[...window.dailyReliefAssignments]; } catch(e) {window.generatedReliefResults=[...window.dailyReliefAssignments];}
    window.unassignedReliefSessions=(window.generatedReliefResults||[]).filter(r=>!r.assignedId).map(r=>({...r,reason:r.status}));
  } else {
    // නව දිනයක් නම් සියලුම ලැයිස්තු හිස් Arrays ලෙස සකසයි
    window.dailyReliefContext = {
      date: todayStr,
      fullDayAbsent: [],
      partialAbsent: [],
      specialDuty: []
    };
    window.dailyReliefAssignments = [];
    localStorage.removeItem("school_relief_daily_assignments");
    localStorage.removeItem("school_relief_generated_results");
    window.generatedReliefResults=[];
    window.unassignedReliefSessions=[];
    if (typeof saveReliefStateToStorage === 'function') {
      saveReliefStateToStorage();
    }
  }

  // 2. 🛡️ Firebase Listener පරීක්ෂාව සහ ආරක්ෂිත Cloud Sync
  const isFirebaseInitialized = (
    typeof firebase !== 'undefined' &&
    Array.isArray(firebase.apps) &&
    firebase.apps.length > 0 &&
    typeof firebase.database === 'function'
  );

  if (isFirebaseInitialized) {
    try {
      const db = firebase.database();

      // A. දීර්ඝකාලීන නිවාඩු Cloud එකෙන් ලබා ගැනීම
      db.ref('relief/longTermAbsences').on('value', (snap) => {
        const data = snap.val();
        if (data) {
          // Firebase Objects හෝ Arrays යන ඕනෑම ආකාරයකින් ආවද Array එකක් බවට පත් කරයි
          window.longTermAbsences = Array.isArray(data) ? data : Object.values(data);
          localStorage.setItem("school_relief_long_term", JSON.stringify(window.longTermAbsences));
          if (typeof renderLongTermEntriesList === 'function') renderLongTermEntriesList();
          if (typeof populateTeacherSelects === 'function') populateTeacherSelects();
          if (typeof updateLiveAttendanceBadges === 'function') updateLiveAttendanceBadges();
        }
      });

      // B. අද දිනට අදාළ දෛනික සටහන් Cloud එකෙන් ලබා ගැනීම (🛡️ ARRAY SAFETY FIX)
      db.ref(`relief/dailyRecords/${todayStr}`).on('value', (snap) => {
        const dayData = snap.val();
        if (dayData && dayData.dailyContext) {
          const rawCtx = dayData.dailyContext;

          // 🔴 Firebase මඟින් හිස් ලැයිස්තු මඟහැරියද (undefined වුවද) මෙහිදී නැවත [] බවට පත් කරයි:
          window.dailyReliefContext = {
            date: rawCtx.date || todayStr,
            fullDayAbsent: Array.isArray(rawCtx.fullDayAbsent) ? rawCtx.fullDayAbsent : (rawCtx.fullDayAbsent ? Object.values(rawCtx.fullDayAbsent) : []),
            partialAbsent: Array.isArray(rawCtx.partialAbsent) ? rawCtx.partialAbsent : (rawCtx.partialAbsent ? Object.values(rawCtx.partialAbsent) : []),
            specialDuty: Array.isArray(rawCtx.specialDuty) ? rawCtx.specialDuty : (rawCtx.specialDuty ? Object.values(rawCtx.specialDuty) : [])
          };

          window.dailyReliefAssignments = Array.isArray(dayData.dailyAssignments) 
            ? dayData.dailyAssignments 
            : (dayData.dailyAssignments ? Object.values(dayData.dailyAssignments) : []);
          
          if (dayData.generatedResults != null) window.generatedReliefResults=Array.isArray(dayData.generatedResults)?dayData.generatedResults:Object.values(dayData.generatedResults);
          else window.generatedReliefResults=[...window.dailyReliefAssignments];
          window.unassignedReliefSessions=window.generatedReliefResults.filter(r=>!r.assignedId).map(r=>({...r,reason:r.status}));
          localStorage.setItem('school_relief_generated_results',JSON.stringify(window.generatedReliefResults));
          // LocalStorage වෙත ආරක්ෂිතව සුරැකීම
          localStorage.setItem("school_relief_daily_context", JSON.stringify(window.dailyReliefContext));
          localStorage.setItem("school_relief_daily_assignments", JSON.stringify(window.dailyReliefAssignments));

          // UI සංරචක සජීවීව Refresh කිරීම
          if (typeof populateTeacherSelects === 'function') populateTeacherSelects();
          if (typeof renderAttendanceEntriesList === 'function') renderAttendanceEntriesList();
          if (typeof updateLiveAttendanceBadges === 'function') updateLiveAttendanceBadges();
          if (typeof renderDailyReliefResults === 'function') renderDailyReliefResults();
        }
      });
    } catch (fbErr) {
      console.warn("Firebase listener error:", fbErr.message);
    }
  } else {
    console.warn("⚠️ Firebase App එක Initialize කර නොමැත. LocalStorage භාවිත වේ.");
  }
}
/**
 * 2. දත්ත වෙනස් වූ සෑම මොහොතකම LocalStorage වෙත ස්ථිරව සුරැකීම
 */

    // =========================================================================
// 🛡️ FIREBASE APP එකක් ඇත්තටම සක්‍රියව තිබේදැයි පරීක්ෂා කරන ශ්‍රිතය
// =========================================================================
function hasActiveFirebaseApp() {
  try {
    return (
      typeof firebase !== 'undefined' &&
      firebase.apps &&
      firebase.apps.length > 0 &&
      typeof firebase.database === 'function'
    );
  } catch (e) {
    return false;
  }
}

    // Local Fallback ශ්‍රිතය
function loadFromLocalFallback(todayStr) {
  try {
    const savedLongTerm = localStorage.getItem("school_relief_long_term");
    window.longTermAbsences = savedLongTerm ? JSON.parse(savedLongTerm) : [];

    const rawContext = localStorage.getItem("school_relief_daily_context");
    const savedContext = rawContext ? JSON.parse(rawContext) : null;

    if (savedContext && savedContext.date === todayStr) {
      window.dailyReliefContext = savedContext;
      const savedAss = localStorage.getItem("school_relief_daily_assignments");
      window.dailyReliefAssignments = savedAss ? JSON.parse(savedAss) : [];
    } else {
      window.dailyReliefContext = {
        date: todayStr,
        fullDayAbsent: [],
        partialAbsent: [],
        specialDuty: []
      };
      window.dailyReliefAssignments = [];
    }
  } catch (e) {
    console.error("Local fallback error:", e);
  }
}



    

/**
 * 1. දත්ත සුරැකීම (LocalStorage සහ Firebase Cloud දෙකටම)
 */
// =========================================================================
// 💾 CRASH-PROOF RELIEF STORAGE ENGINE (SAFE UPDATE)
// =========================================================================
function saveReliefStateToStorage() {
  const todayStr = getTodayDateString();

  // 1. LocalStorage වෙත සුරැකීම (Refresh කළද දත්ත ආරක්ෂා වේ)
  try {
    localStorage.setItem("school_relief_long_term", JSON.stringify(window.longTermAbsences || []));
    localStorage.setItem("school_relief_daily_context", JSON.stringify(window.dailyReliefContext));
    localStorage.setItem("school_relief_daily_assignments", JSON.stringify(window.dailyReliefAssignments || []));
    localStorage.setItem("school_relief_generated_results", JSON.stringify(window.generatedReliefResults || []));
  } catch (err) {
    console.error("Local storage save error:", err);
  }

  // 2. Firebase App එකක් සැබවින්ම Initialize වී ඇත්නම් පමණක් Cloud Sync කිරීම
  const isFirebaseActive = (
    typeof firebase !== 'undefined' && 
    Array.isArray(firebase.apps) && 
    firebase.apps.length > 0 && 
    typeof firebase.database === 'function'
  );

  if (isFirebaseActive) {
    try {
      const db = firebase.database();

      // දීර්ඝකාලීන නිවාඩු Cloud එකට සුරැකීම
      db.ref('relief/longTermAbsences').set(window.longTermAbsences || []);

      // දෛනික සටහන් Cloud එකට සුරැකීම
      db.ref(`relief/dailyRecords/${todayStr}`).set({
        dailyContext: window.dailyReliefContext,
        dailyAssignments: window.dailyReliefAssignments || [],
        generatedResults: window.generatedReliefResults || [],
        lastUpdated: new Date().toLocaleTimeString()
      }).then(() => {
        console.log("☁️ Firebase වෙත සාර්ථකව Sync විය!");
      }).catch(err => {
        console.warn("Firebase Sync Offline:", err.message);
      });

    } catch (fbErr) {
      console.warn("Firebase database access skipped:", fbErr.message);
    }
  }
}


// පිටුව මුලින් Load වන විටම මෙය ක්‍රියාත්මක වීම
initAndLoadReliefState();



// ආරම්භක මුරපද (Firebase හි තවමත් සකසා නොමැති නම් පමණක් භාවිත වේ)
const DEFAULT_FB_PASSWORDS = {
  ADMIN: "dp@2026",
  RELIEF_OFFICER: "rel@123"
};

// 1. Firebase වෙතින් මුරපද ලබා ගැනීම (Firestore සහ Realtime DB යන දෙකටම ගැළපේ)
async function fetchPasswordsFromFirebase() {
  try {
    // A. Firebase Firestore (db) භාවිත කරන්නේ නම්:
    if (typeof db !== "undefined" && db && typeof db.collection === "function") {
      const docRef = db.collection("systemSettings").doc("rolePasswords");
      const snap = await docRef.get();
      if (snap.exists && snap.data()) {
        return { ...DEFAULT_FB_PASSWORDS, ...snap.data() };
      } else {
        await docRef.set(DEFAULT_FB_PASSWORDS);
        return { ...DEFAULT_FB_PASSWORDS };
      }
    }

    // B. Firebase Realtime Database භාවිත කරන්නේ නම්:
    if (typeof firebase !== "undefined" && firebase.database) {
      const ref = firebase.database().ref("systemSettings/rolePasswords");
      const snap = await ref.once("value");
      if (snap.exists() && snap.val()) {
        return { ...DEFAULT_FB_PASSWORDS, ...snap.val() };
      } else {
        await ref.set(DEFAULT_FB_PASSWORDS);
        return { ...DEFAULT_FB_PASSWORDS };
      }
    }
  } catch (err) {
    console.error("Firebase Password Fetch Error:", err);
  }
  return { ...DEFAULT_FB_PASSWORDS };
}

// 2. නව මුරපදය Firebase වෙත සුරැකීම
async function savePasswordToFirebase(role, newPassword) {
  // A. Firestore
  if (typeof db !== "undefined" && db && typeof db.collection === "function") {
    await db.collection("systemSettings").doc("rolePasswords").set(
      { [role]: newPassword },
      { merge: true }
    );
    return true;
  }

  // B. Realtime Database
  if (typeof firebase !== "undefined" && firebase.database) {
    await firebase.database().ref("systemSettings/rolePasswords").update({
      [role]: newPassword
    });
    return true;
  }

  throw new Error("Firebase සම්බන්ධතාවය හමු නොවීය.");
}

// 3. Login පරීක්ෂා කිරීම
async function handleFirebaseRoleLogin(e) {
  if (e) e.preventDefault();
  const role = document.getElementById("loginRoleSelect").value;
  const pass = document.getElementById("loginPasswordInput").value.trim();
  const errBox = document.getElementById("loginErrorMsg");
  const btn = document.getElementById("btnSystemLoginSubmit");

  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin mr-1"></i> පරීක්ෂා කරමින්...';
  }

  try {
    const passwords = await fetchPasswordsFromFirebase();
    if (passwords[role] && String(passwords[role]) === pass) {
      sessionStorage.setItem("activeSystemRole", role);
      if (errBox) errBox.classList.add("hidden");
      document.getElementById("loginPasswordInput").value = "";
      applyRolePermissions(role);
    } else {
      if (errBox) {
        errBox.textContent = "⚠️ ඇතුළත් කළ මුරපදය වැරදිය! නැවත උත්සාහ කරන්න.";
        errBox.classList.remove("hidden");
      }
    }
  } catch (err) {
    if (errBox) {
      errBox.textContent = "⚠️ Firebase සම්බන්ධතා දෝෂයකි. අන්තර්ජාල සබඳතාව පරීක්ෂා කරන්න.";
      errBox.classList.remove("hidden");
    }
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = '<i class="fa-solid fa-right-to-bracket mr-1"></i> පද්ධතියට පිවිසෙන්න';
    }
  }
}

// 4. තනතුර අනුව ටැබ් පාලනය කිරීම
function applyRolePermissions(role) {
  const overlay = document.getElementById("appLoginOverlay");
  if (overlay) overlay.classList.add("hidden");

  const navButtons = document.querySelectorAll("nav button");

  if (role === "RELIEF_OFFICER") {
    navButtons.forEach(btn => {
      const id = (btn.id || "").toLowerCase();
      const onclickAttr = (btn.getAttribute("onclick") || "").toLowerCase();
      const isReliefBtn = id.includes("relief") || onclickAttr.includes("relief");
      btn.style.display = isReliefBtn ? "" : "none";
    });
    if (typeof switchTab === "function") switchTab("reliefTab");
  } else if (role === "ADMIN") {
    navButtons.forEach(btn => { btn.style.display = ""; });
  }
}

// 5. මුරපදය වෙනස් කිරීමේ Modal පාලනය
function openChangePasswordModal() {
  const role = sessionStorage.getItem("activeSystemRole");
  if (!role) return;

  const labelEl = document.getElementById("cpTargetRoleLabel");
  if (labelEl) {
    labelEl.textContent = role === "ADMIN"
      ? "නියෝජ්‍ය විදුහල්පති (Admin)"
      : "කාර්යාල සහායක (Relief Officer)";
  }

  document.getElementById("cpCurrentPass").value = "";
  document.getElementById("cpNewPass").value = "";
  document.getElementById("cpConfirmPass").value = "";
  document.getElementById("changePasswordModal").classList.remove("hidden");
}

function closeChangePasswordModal() {
  document.getElementById("changePasswordModal").classList.add("hidden");
}

async function handleChangeRolePassword(e) {
  if (e) e.preventDefault();
  const role = sessionStorage.getItem("activeSystemRole");
  if (!role) return;

  const curPass = document.getElementById("cpCurrentPass").value.trim();
  const newPass = document.getElementById("cpNewPass").value.trim();
  const confirmPass = document.getElementById("cpConfirmPass").value.trim();
  const btn = document.getElementById("btnSaveNewPass");

  if (newPass !== confirmPass) {
    alert("⚠️ නව මුරපදය සහ තහවුරු කිරීමේ මුරපදය සමාන නොවේ!");
    return;
  }

  if (btn) {
    btn.disabled = true;
    btn.textContent = "සුරකිමින්...";
  }

  try {
    const passwords = await fetchPasswordsFromFirebase();
    if (String(passwords[role]) !== curPass) {
      alert("⚠️ ඔබ ඇතුළත් කළ වර්තමාන මුරපදය (Current Password) වැරදිය!");
      return;
    }

    await savePasswordToFirebase(role, newPass);
    closeChangePasswordModal();
    alert("✅ සාර්ථකයි! ඔබගේ නව මුරපදය Firebase වෙත සුරකින ලදි.");
  } catch (err) {
    alert("⚠️ දෝෂයකි: මුරපදය සුරැකීමට නොහැකි විය. (" + err.message + ")");
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = '<i class="fa-solid fa-floppy-disk mr-1"></i> සුරකින්න';
    }
  }
}

function handleSystemLogout() {
  sessionStorage.removeItem("activeSystemRole");
  const overlay = document.getElementById("appLoginOverlay");
  if (overlay) overlay.classList.remove("hidden");
}

// පිටුව Refresh කළ විට පෙර Login වී සිටි තනතුර නැවත යෙදීම
document.addEventListener("DOMContentLoaded", () => {
  const savedRole = sessionStorage.getItem("activeSystemRole");
  if (savedRole) applyRolePermissions(savedRole);
});
// Dynamic grade grouping: reuse persisted grades[].group and teachers[].sections.
function gradeGroupLabel(grades) {
  const a=[...new Set(grades.map(Number))].sort((a,b)=>a-b);
  return a.length>1 && a.every((n,i)=>n===a[0]+i)?a[0]+'-'+a.at(-1):a.join('+');
}
function currentGradeGroups(){
  const map=new Map(); for(const g of [...gradeSettings].sort((a,b)=>Number(a.grade)-Number(b.grade))){if(g.groupDeleted)continue;const label=getSectionOfGrade(g.grade); if(!map.has(label))map.set(label,{label,grades:[],hidden:true});const item=map.get(label);item.grades.push(Number(g.grade));item.hidden=item.hidden&&g.groupHidden===true;} return [...map.values()];
}
function renderDynamicTeacherSections(){
  const root=document.getElementById('dynamicTeacherSections'); if(!root)return;
  const old=getSelectedTeacherSections(); const editId=document.getElementById('editTeacherId')?.value; const edited=editId?teachers.find(t=>String(t.id)===String(editId)):null; const groups=currentGradeGroups().filter(g=>!g.hidden||edited?.sections?.includes(g.label));
  root.replaceChildren(); for(const name of ['ADMIN','All',...groups.map(g=>g.label)]){
    const label=document.createElement('label');label.className='flex items-center gap-2 text-xs font-bold';const chk=document.createElement('input');chk.type='checkbox';chk.value=name;chk.className=name==='All'?'tch-sec-chk-all':'tch-sec-chk';chk.checked=old.includes(name);chk.onchange=()=>name==='All'?toggleAllSectionsCheckbox(chk):onTeacherSectionCheckboxesChange(chk);label.append(chk,document.createTextNode(name==='All'?'සියලුම අංශ (All)':name));root.append(label);
  }
}
let gradeGroupDraft=[], gradeGroupOriginal='', editingGradeGroup=null, hiddenGroupGrades=new Set(), gradeGroupDeleteOps=[];
function openGradeGroupEditor(){
  if(sessionStorage.getItem('activeSystemRole')!=='ADMIN'){alert('Admin only');return;}
  gradeGroupDeleteOps=[];gradeGroupDraft=currentGradeGroups().map(g=>g.grades.slice());hiddenGroupGrades=new Set(currentGradeGroups().filter(g=>g.hidden).flatMap(g=>g.grades));gradeGroupOriginal=JSON.stringify(currentGradeGroups());
  const root=document.getElementById('gradeGroupPicker');root.replaceChildren();for(const g of [...gradeSettings].sort((a,b)=>a.grade-b.grade)){const l=document.createElement('label');l.className='flex items-center gap-1 text-sm';const c=document.createElement('input');c.type='checkbox';c.value=g.grade;l.append(c,document.createTextNode('G'+g.grade));root.append(l);}resetGradeGroupPicker();renderGradeGroupDraft();document.getElementById('gradeGroupEditor').classList.remove('hidden');
}
function resetGradeGroupPicker(){
  editingGradeGroup=null;
  document.querySelectorAll('#gradeGroupPicker input').forEach(c=>c.checked=false);
  document.getElementById('stageGradeGroupBtn').textContent='+ Create Group';
  document.getElementById('cancelGradeGroupEditBtn').classList.add('hidden');
  document.getElementById('gradeGroupEditHint').textContent='';
}
function editGradeGroup(grades){
  editingGradeGroup=gradeGroupDraft.find(g=>gradeGroupLabel(g)===gradeGroupLabel(grades));
  if(!editingGradeGroup)return;
  document.querySelectorAll('#gradeGroupPicker input').forEach(c=>c.checked=editingGradeGroup.includes(Number(c.value)));
  document.getElementById('stageGradeGroupBtn').textContent='Apply Group Changes';
  document.getElementById('cancelGradeGroupEditBtn').classList.remove('hidden');
  document.getElementById('gradeGroupEditHint').textContent='Editing '+gradeGroupLabel(grades)+'. Removed grades become a separate group; added grades move from their previous groups.';
  document.getElementById('gradeGroupPicker').scrollIntoView({block:'nearest'});
}
function stageGradeGroup(){
  const chosen=[...document.querySelectorAll('#gradeGroupPicker input:checked')].map(c=>Number(c.value));
  if(!chosen.length){alert('Select at least one grade');return;}
  gradeGroupDraft=gradeGroupDraft.map(g=>g.filter(n=>!chosen.includes(n))).filter(g=>g.length);
  const wasHidden=editingGradeGroup&&editingGradeGroup.every(n=>hiddenGroupGrades.has(n));chosen.forEach(n=>wasHidden?hiddenGroupGrades.add(n):hiddenGroupGrades.delete(n));gradeGroupDraft.push(chosen);resetGradeGroupPicker();renderGradeGroupDraft();
}
function gradeGroupMigration(oldGroups,newGroups,sections,ops=gradeGroupDeleteOps){
  if(sections.includes('All'))return ['All'];
  const covered=new Set(oldGroups.filter(g=>sections.includes(g.label)).flatMap(g=>g.grades));
  if(sections.some(s=>s!=='ADMIN'&&s!=='NO_GROUP'&&!oldGroups.some(g=>g.label===s)))throw Error('Unknown existing teacher section: '+sections.join(', '));
  for(const op of ops){if(op.from.some(n=>covered.has(n))){op.from.forEach(n=>covered.delete(n));op.to.forEach(n=>covered.add(n));}}
  const result=[...newGroups.filter(g=>g.grades.some(n=>covered.has(n))).map(g=>g.label),...sections.filter(s=>s==='ADMIN')];
  return result.length?result:['NO_GROUP'];
}
function draftGradeGroups(){return gradeGroupDraft.map(grades=>({grades:[...grades].sort((a,b)=>a-b),label:gradeGroupLabel(grades),hidden:grades.every(n=>hiddenGroupGrades.has(n))})).sort((a,b)=>a.grades[0]-b.grades[0]);}
function requestGradeGroupDelete(g){
  const dialog=document.getElementById('gradeGroupDeleteDialog');
  const target=document.getElementById('gradeGroupTransferTarget');
  const remaining=draftGradeGroups().filter(x=>x.label!==g.label);
  const affected=teachers.filter(t=>gradeGroupMigration(currentGradeGroups(),draftGradeGroups(),t.sections||['All']).includes(g.label));
  document.getElementById('gradeGroupDeleteMessage').textContent='Group '+g.label+' — '+affected.length+' directly assigned teacher(s). Existing classes, subjects and timetables remain unchanged. All teachers retain All access.';
  target.replaceChildren(new Option('Select destination group',''),...remaining.map(x=>new Option('Group '+x.label+(x.hidden?' (Invisible)':''),x.label)));
  document.getElementById('gradeGroupTransferBtn').disabled=!remaining.length;
  function finish(to){gradeGroupDeleteOps.push({from:g.grades.slice(),to:to.slice()});gradeGroupDraft=gradeGroupDraft.filter(x=>gradeGroupLabel(x)!==g.label);g.grades.forEach(n=>hiddenGroupGrades.delete(n));dialog.classList.add('hidden');resetGradeGroupPicker();renderGradeGroupDraft();}
  document.getElementById('gradeGroupDeleteOnlyBtn').onclick=()=>finish([]);
  document.getElementById('gradeGroupTransferBtn').onclick=()=>{const dest=remaining.find(x=>x.label===target.value);if(!dest){alert('Select a destination group.');return;}finish(dest.grades);};
  document.getElementById('gradeGroupDeleteCancelBtn').onclick=()=>dialog.classList.add('hidden');
  dialog.classList.remove('hidden');
}
function renderGradeGroupDraft(){
 const root=document.getElementById('gradeGroupPreview');root.replaceChildren();
 for(const g of draftGradeGroups()){
  const el=document.createElement('div');el.className='border rounded-lg p-2 text-sm font-bold flex flex-wrap items-center justify-between gap-2 '+(g.hidden?'bg-slate-100 text-slate-500':'');
  const label=document.createElement('span');label.textContent='Group '+g.label+' : '+g.grades.map(n=>'G'+n).join(', ')+(g.hidden?' (Invisible)':'');el.append(label);
  const actions=document.createElement('div');actions.className='flex flex-wrap gap-1';
  function action(text,cls,fn){const btn=document.createElement('button');btn.type='button';btn.className='border rounded-lg px-2 py-1 text-xs '+cls;btn.textContent=text;btn.onclick=fn;actions.append(btn);}
  action('EDIT','border-indigo-200 text-indigo-700 bg-indigo-50',()=>editGradeGroup(g.grades));
  action(g.hidden?'VISIBLE':'INVISIBLE','border-slate-300 text-slate-700 bg-white',()=>{g.grades.forEach(n=>g.hidden?hiddenGroupGrades.delete(n):hiddenGroupGrades.add(n));renderGradeGroupDraft();});
  action('DELETE','border-red-200 text-red-700 bg-red-50',()=>requestGradeGroupDelete(g));
  el.append(actions);root.append(el);
 }
 const assigned=new Set(gradeGroupDraft.flat());const unused=gradeSettings.filter(g=>!assigned.has(Number(g.grade))).map(g=>'G'+g.grade);
 document.getElementById('gradeGroupImpact').textContent='Changes apply only after Save Groups. Invisible groups keep existing assignments. '+(unused.length?'Unassigned grades: '+unused.join(', ')+'. ':'')+'Delete and transfer choices will be applied when saved. Grades without a group remain active according to their existing settings.';
}
async function saveGradeGroups(){
  if(sessionStorage.getItem('activeSystemRole')!=='ADMIN')return;
  if(editingGradeGroup){alert('Apply or cancel the current edit before saving.');return;}
  if(JSON.stringify(currentGradeGroups())!==gradeGroupOriginal){alert('Groups changed elsewhere. Reopen editor.');return;}
  const old=currentGradeGroups(), next=draftGradeGroups();let plans;
  try{plans=teachers.map(t=>({t,sections:gradeGroupMigration(old,next,t.sections||['All'])}));}catch(e){alert(e.message);return;}
  if(!confirm('Save groups and apply staged teacher assignment changes? Existing classes and timetables are preserved.'))return;
  const btn=document.getElementById('saveGradeGroupBtn');btn.disabled=true;
  try{for(const g of gradeSettings){const target=next.find(x=>x.grades.includes(Number(g.grade)));g.groupDeleted=!target;g.groupHidden=!!target?.hidden;g.group=target?.label||'';if('section' in g)g.section=g.group;}for(const x of plans)x.t.sections=x.sections;window.teachers=teachers;await saveAllToStorage(true);if(teachers.length)syncTeachersToRelief();cancelTeacherEdit();renderDynamicTeacherSections();document.querySelectorAll('.tch-sec-chk').forEach(c=>c.checked=false);document.querySelector('.tch-sec-chk-all').checked=true;refreshAllUI();document.getElementById('gradeGroupEditor').classList.add('hidden');}catch(e){alert('Save failed or not confirmed: '+e.message+' . Local changes may remain; check backup and cloud connection.');}finally{btn.disabled=false;}
}

// V3 diagnostics: run timetablePerformance.report() in the browser console.
function v3Record(name, start, detail = "") {
  v3Metrics.push({activity:name, milliseconds:Math.round((performance.now()-start)*100)/100, detail});
  if (v3Metrics.length > 100) v3Metrics.shift();
}
window.timetablePerformance = {report: () => console.table(v3Metrics), clear: () => {v3Metrics.length=0;}};
function v3Timed(name, fn) {
  return function(...args) {const start=performance.now();try{return fn.apply(this,args);}finally{v3Record(name,start);}};
}
refreshAllUI = v3Timed("Full UI refresh", refreshAllUI);
const v3OriginalCurriculumRender = renderCurriculumTable;
renderCurriculumTable = v3Timed("Curriculum table", function(...args) {
  v3AllocationRaw = undefined;
  v3ReadScope++;
  try { return v3OriginalCurriculumRender.apply(this,args); }
  finally { v3ReadScope--; v3AllocationRaw = undefined; }
});
renderClassTimetableGrid = v3Timed("Class timetable", renderClassTimetableGrid);
renderTeachersMasterList = v3Timed("Teacher table", renderTeachersMasterList);
renderSubjectQuotaTray = v3Timed("Subject quota tray", renderSubjectQuotaTray);
runAutoReliefEngine = v3Timed("Relief generation", runAutoReliefEngine);
switchTab = v3Timed("Tab switch", switchTab);
window.switchMainTab = switchTab;

// Bulk section-only editor: no other teacher fields are editable or assigned here.
let teacherSectionsDraft = null;
function teacherSectionsSnapshot(t) {
  return Array.isArray(t.sections) ? t.sections.slice() : (t.section ? [t.section] : ['All']);
}
function openTeacherSectionsManager() {
  if(sessionStorage.getItem('activeSystemRole') !== 'ADMIN') { alert('Admin only'); return; }
  if(!teachers.length){ alert('No teachers available.'); return; }
  const groups = currentGradeGroups();
  const columns = ['ADMIN','All',...groups.map(g=>g.label)];
  const head = document.getElementById('teacherSectionsHead');
  const body = document.getElementById('teacherSectionsBody');
  head.replaceChildren(); body.replaceChildren();
  teacherSectionsDraft = {groups:JSON.stringify(groups),rows:[]};
  const hr=document.createElement('tr');
  for(const title of ['අංකය','ගුරු නම','විෂයන්',...columns.map(c=>c==='All'?'සියලුම (All)':c+(groups.find(g=>g.label===c)?.hidden?' (Invisible)':''))]){
    const th=document.createElement('th'); th.className='p-2 text-left whitespace-nowrap'; th.textContent=title; hr.append(th);
  } head.append(hr);
  const sorted=teachers.slice().sort((a,b)=>String(a.schoolNo||'').localeCompare(String(b.schoolNo||''),undefined,{numeric:true})||String(a.name||'').localeCompare(String(b.name||'')));
  for(const t of sorted){
    const original=teacherSectionsSnapshot(t); const row={id:String(t.id),original,inputs:new Map()};
    const tr=document.createElement('tr');tr.className='border-b hover:bg-slate-50';
    for(const val of [t.schoolNo||'—',t.name||'—',teacherSubjectList(t).join(' / ')||'—']){const td=document.createElement('td');td.className='p-2';td.textContent=val;tr.append(td);}
    for(const col of columns){
      const td=document.createElement('td');td.className='p-2 text-center';
      const chk=document.createElement('input');chk.type='checkbox';chk.className='w-4 h-4 accent-teal-700';chk.checked=original.includes(col);chk.setAttribute('aria-label',(t.name||t.id)+' — '+col);
      chk.disabled=!!groups.find(g=>g.label===col)?.hidden&&!original.includes(col);
      chk.onchange=()=>{if(chk.checked){if(col==='All'){for(const [k,c] of row.inputs)if(k!=='All')c.checked=false;}else{row.inputs.get('All').checked=false;}} updateTeacherSectionsStatus();};
      row.inputs.set(col,chk);td.append(chk);tr.append(td);
    }
    teacherSectionsDraft.rows.push(row);body.append(tr);
  }
  updateTeacherSectionsStatus();document.getElementById('teacherSectionsManager').classList.remove('hidden');
}
function teacherSectionsChanges(){
  if(!teacherSectionsDraft)return [];
  return teacherSectionsDraft.rows.flatMap(r=>{
    const selected=[...r.inputs].filter(([k,c])=>c.checked).map(([k])=>k);
    const knownOriginal=r.original.filter(k=>r.inputs.has(k));
    if(selected.length===knownOriginal.length&&selected.every(k=>knownOriginal.includes(k)))return [];
    return [{...r,next:selected.includes('All')?['All']:selected.length?selected:['NO_GROUP']}];
  });
}
function updateTeacherSectionsStatus(){document.getElementById('teacherSectionsStatus').textContent=teacherSectionsChanges().length+' teacher(s) changed. Save Sections to apply.';}
function closeTeacherSectionsManager(){document.getElementById('teacherSectionsManager').classList.add('hidden');teacherSectionsDraft=null;}
async function saveTeacherSectionsManager(){
  if(sessionStorage.getItem('activeSystemRole')!=='ADMIN'||!teacherSectionsDraft)return;
  const changes=teacherSectionsChanges();if(!changes.length){closeTeacherSectionsManager();return;}
  if(JSON.stringify(currentGradeGroups())!==teacherSectionsDraft.groups){alert('Groups changed. Reopen the editor.');return;}
  const plans=changes.map(r=>({r,t:teachers.find(t=>String(t.id)===r.id)}));
  if(plans.some(({r,t})=>!t||JSON.stringify(teacherSectionsSnapshot(t))!==JSON.stringify(r.original))){alert('Teacher sections changed elsewhere. Reopen the editor.');return;}
  if(!confirm('Save section changes for '+plans.length+' teacher(s)? Other teacher details remain unchanged.'))return;
  const save=document.getElementById('teacherSectionsSave'),cancel=document.getElementById('teacherSectionsCancel');save.disabled=cancel.disabled=true;
  document.querySelectorAll('#teacherSectionsBody input').forEach(c=>c.disabled=true);
  try{
    for(const {r,t} of plans)t.sections=r.next.slice();
    window.teachers=teachers;
    const result=await saveAllToStorage(true);
    syncTeachersToRelief();refreshAllUI();closeTeacherSectionsManager();
    alert(result==='local'?'Sections saved locally. Cloud is not connected.':'Teacher sections saved.');
  }catch(e){closeTeacherSectionsManager();try{syncTeachersToRelief();refreshAllUI();}catch(_){}alert('Save or refresh not confirmed: '+e.message+'. Local changes may remain. Check cloud connection and reopen the editor.');}
  finally{save.disabled=cancel.disabled=false;}
}

// Class management: independent grade filter, PDF and user-controlled WhatsApp queue.
function classContactGrades(){return [...new Set([...gradeSettings.map(g=>Number(g.grade)),...schoolClasses.map(c=>Number(c.grade))].filter(Number.isFinite))].sort((a,b)=>a-b);}
async function downloadClassTeacherPDF(all){
  const grade=all?'':document.getElementById('classManagementGrade')?.value;
  if(!all && (!grade || !classContactGrades().some(g=>String(g)===grade))){alert('කරුණාකර ශ්‍රේණියක් තෝරන්න.');return;}
  const rows=schoolClasses.filter(c=>!grade||Number(c.grade)===Number(grade)).slice().sort(v7ClassSort);
  if(!rows.length){alert('No classes to export.');return;}
  if(typeof html2pdf!=='function'){alert('PDF library unavailable. Check internet connection.');return;}
  const root=document.createElement('div');root.style.cssText='width:190mm;background:white;color:#172033;font-family:"Noto Sans Sinhala",sans-serif;font-size:11px;';
  for(let offset=0;offset<rows.length;offset+=22){
    const page=document.createElement('div'); if(offset)page.style.breakBefore='page';
    const heading=document.createElement('h2');heading.style.cssText='font-size:18px;font-weight:700;margin:0 0 8px;text-align:center';heading.textContent='පන්ති සහ පන්තිභාර ගුරුවරුන්';page.append(heading);
    const sub=document.createElement('p');sub.style.cssText='text-align:center;margin-bottom:12px';sub.textContent=(grade?'Grade '+grade:'සියලු ශ්‍රේණි')+' | '+new Date().toLocaleDateString('en-GB')+' | '+(Math.floor(offset/22)+1)+' / '+Math.ceil(rows.length/22);page.append(sub);
    const table=document.createElement('table');table.style.cssText='width:100%;border-collapse:collapse;table-layout:fixed';
    const add=(values,head=false)=>{const tr=document.createElement('tr');tr.style.breakInside='avoid';values.forEach((v,i)=>{const td=document.createElement(head?'th':'td');td.style.cssText='border:1px solid #cbd5e1;padding:7px;overflow-wrap:anywhere;text-align:left;'+(head?'background:#e2e8f0;font-weight:700;':'');td.style.width=['8%','18%','14%','16%','44%'][i];td.textContent=v;tr.append(td);});table.append(tr);};
    add(['#','පන්තිය','ශ්‍රේණිය','ගුරු අංකය','පන්තිභාර ගුරුවරයා'],true);
    rows.slice(offset,offset+22).forEach((c,i)=>{const t=teachers.find(t=>String(t.id)===String(c.classTeacherId));add([offset+i+1,c.name,c.grade,t?.schoolNo||'—',t?.name||'පත් කර නොමැත']);});page.append(table);root.append(page);
  }
  // html2pdf mounts its own visible-layout clone. Do not put the source behind the body.
  root.style.width='100%';
  root.style.visibility='visible';
  root.style.opacity='1';
  try {
    if(document.fonts){
      await document.fonts.load('400 11px "Noto Sans Sinhala"','පන්තිභාර ගුරුවරුන්');
      await document.fonts.load('700 18px "Noto Sans Sinhala"','පන්තිභාර ගුරුවරුන්');
      await document.fonts.ready;
    }
    const worker=html2pdf().set({margin:10,filename:'Class_Teachers_'+(grade?'Grade_'+grade:'All')+'.pdf',image:{type:'jpeg',quality:0.98},html2canvas:{scale:2,useCORS:true,backgroundColor:'#ffffff',scrollX:0,scrollY:0},jsPDF:{unit:'mm',format:'a4',orientation:'portrait'},pagebreak:{mode:['css','legacy'],avoid:['tr']}}).from(root);
    // Capture and validate before saving; never silently download an entirely blank PDF.
    await worker.toCanvas();
    const canvas=await worker.get('canvas');
    if(!canvas || !canvas.width || !canvas.height)throw Error('Empty PDF canvas');
    const ctx=canvas.getContext('2d');
    const pixels=ctx.getImageData(0,0,canvas.width,canvas.height).data;
    let ink=false;
    for(let i=0;i<pixels.length;i+=4){if(pixels[i+3]>0 && Math.min(pixels[i],pixels[i+1],pixels[i+2])<180){ink=true;break;}}
    if(!ink)throw Error('Blank PDF canvas');
    await worker.toPdf().save();
  }catch(e){console.error('Class teacher PDF export:',e);alert('PDF සෑදීම අසාර්ථකයි. පිටුව Refresh කර නැවත උත්සාහ කරන්න.');}

}
let classWaQueue=[];let classWaOpened=new Set();let classWaRecipientCount=0;
function classWaRecipients(scope,grade,individual){
  if(scope==='school')return teachers.slice().sort(v7TeacherSort);
  if(scope==='individual')return teachers.filter(t=>String(t.id)===individual);
  const cs=schoolClasses.filter(c=>scope==='masters'||Number(c.grade)===Number(grade));
  const ids=new Set(cs.map(c=>String(c.classTeacherId||'')));
  if(scope==='grade'){
    for(const c of cs)for(const sub of curriculumSubjects.filter(s=>Number(s.grade)===Number(grade))){for(const id of [...advIds(getAssignedTeacherIdForClass(c,sub.subject)),...advRuleIds(advRule(c,sub.subject))])ids.add(String(id));}
    for(const slot of masterSchedule)if(cs.some(c=>advClass(slot.classId)===c))for(const item of extractSlotTeachers(slot))ids.add(String(item.teacherId));
  }
  return teachers.filter(t=>ids.has(String(t.id))).sort(v7TeacherSort);
}
function openClassWhatsApp(){
  const g=document.getElementById('classWaGrade'),t=document.getElementById('classWaTeacher');g.replaceChildren(...classContactGrades().map(x=>new Option('Grade '+x,x)));t.replaceChildren(new Option('Select teacher',''),...teachers.slice().sort(v7TeacherSort).map(x=>new Option((x.schoolNo?x.schoolNo+' · ':'')+x.name,x.id)));
  const selected=document.getElementById('classManagementGrade').value; if(selected)g.value=selected;
  document.getElementById('classWaScope').value=selected?'grade':'school';document.getElementById('classWaMessage').value='';refreshClassWhatsApp();document.getElementById('classWhatsAppModal').classList.remove('hidden');
}
function refreshClassWhatsApp(){
  const scope=document.getElementById('classWaScope').value,g=document.getElementById('classWaGrade'),t=document.getElementById('classWaTeacher');g.classList.toggle('hidden',scope!=='grade');t.classList.toggle('hidden',scope!=='individual');
  classWaOpened=new Set();const seen=new Set();let missing=0,duplicates=0;classWaQueue=[];
  const recipients=classWaRecipients(scope,g.value,t.value);classWaRecipientCount=recipients.length;
  for(const teacher of recipients){let phone=formatPhoneForWhatsApp(String(teacher.phone||''));if(/^7\d{8}$/.test(phone))phone='94'+phone;if(!/^947\d{8}$/.test(phone)&&!/^\d{10,15}$/.test(phone)){missing++;continue;}if(seen.has(phone)){duplicates++;continue;}seen.add(phone);classWaQueue.push({id:teacher.id,name:teacher.name,phone});}
  document.getElementById('classWaStatus').dataset.summary=classWaQueue.length+' unique numbers | '+missing+' missing/invalid | '+duplicates+' duplicates skipped';renderClassWhatsAppQueue();
}
function renderClassWhatsAppQueue(){const list=document.getElementById('classWaList');list.replaceChildren();classWaQueue.forEach((item,i)=>{const row=document.createElement('div');row.className='flex items-center justify-between gap-2 py-2 text-xs';const name=document.createElement('span');name.textContent=item.name+' · +'+item.phone+(classWaOpened.has(i)?' · Opened':'');const b=document.createElement('button');b.type='button';b.className='border rounded px-2 py-1 text-emerald-700';b.textContent=classWaOpened.has(i)?'Reopen':'Open';b.onclick=()=>openClassWhatsAppItem(i);row.append(name,b);list.append(row);});const status=document.getElementById('classWaStatus');status.textContent=status.dataset.summary+' | '+classWaOpened.size+' opened (not confirmed sent)';const remaining=classWaQueue.length-classWaOpened.size;const next=document.getElementById('classWaNext'),reset=document.getElementById('classWaReset');next.disabled=remaining===0;next.textContent=remaining?'Open Next WhatsApp ('+remaining+')':'No pending chats';reset.disabled=classWaOpened.size===0;const info=document.getElementById('classWaInfo');info.textContent=!classWaQueue.length?(!classWaRecipientCount?'තෝරාගත් කාණ්ඩයට ගුරුවරුන් හමු නොවීය. ලබන්නන් තේරීම පරීක්ෂා කරන්න.':'WhatsApp සඳහා වලංගු අංක හමු නොවීය. ගුරුවරුන්ගේ දුරකථන අංක පරීක්ෂා කරන්න.'):(remaining?'තව විවෘත කිරීමට ඇති Chats: '+remaining:'සියලු Chats විවෘත කර ඇත. යැවූ බව තහවුරු කර නැත. Reopen හෝ Reset Queue භාවිත කළ හැකියි.');}
function resetClassWhatsAppQueue(){classWaOpened.clear();renderClassWhatsAppQueue();}
function classWaPersonalizedMessage(item, body){
  const teacher=teachers.find(t=>advKey(t.id)===advKey(item.id)) || item;
  const classes=schoolClasses.filter(c=>advKey(c.classTeacherId)===advKey(item.id)).slice().sort(v7ClassSort).map(c=>c.name||c.id);
  const heading=classes.length ? 'පන්තිය: '+classes.join(', ')+'\n' : '';
  return heading+'ගුරු නම: '+teacher.name+'\n\n'+body.trim()+'\n\nමීට,\nපාසල් පරිපාලනය';
}
function openClassWhatsAppItem(i){const body=document.getElementById('classWaMessage').value.trim(),item=classWaQueue[i];if(!body){alert('පණිවිඩයක් ඇතුළත් කරන්න.');return;}if(!item)return;const message=classWaPersonalizedMessage(item,body);const w=window.open('about:blank','_blank');if(!w){alert('Allow pop-ups to open WhatsApp.');return;}w.opener=null;w.location.href='https://wa.me/'+item.phone+'?text='+encodeURIComponent(message);classWaOpened.add(i);renderClassWhatsAppQueue();}
function openNextClassWhatsApp(){const i=classWaQueue.findIndex((_,i)=>!classWaOpened.has(i));if(i<0){renderClassWhatsAppQueue();return;}openClassWhatsAppItem(i);}

// V5: medium-aware class assignment, using the existing parallel scheduling engine.
function mmRead(cls){return [...document.querySelectorAll('.'+cls+':checked')].map(x=>x.value);}
function mmSet(cls,values){document.querySelectorAll('.'+cls).forEach(x=>x.checked=values.includes(x.value));}
function mmTeacherMediumInUse(id,media){return (schoolClasses||[]).some(c=>Object.values(c.advancedTeacherRules||{}).some(r=>r?.enabled&&r.mode==='PARALLEL_MEDIUM'&&Object.values(r.groups||{}).some(g=>advRuleIds({mode:'PARALLEL_MEDIUM',groups:[g]}).some(x=>advKey(x)===advKey(id))&&media.length>0&&!media.includes(g.medium))));}
function mmValidate(groups,allowed,requiredCount){
 if(groups.length<2||groups.length>3)throw Error('Select 2 or 3 teaching mediums.');
 if(new Set(groups.map(g=>g.medium)).size!==groups.length)throw Error('Use different mediums.');
 const ids=groups.flatMap(g=>g.teacherIds).map(advKey);
 if(new Set(ids).size!==ids.length)throw Error('A teacher cannot teach two groups at the same time.');
 for(const g of groups){if(!allowed.includes(g.medium)||g.teacherIds.length!==(requiredCount||g.teacherIds.length)||g.teacherIds.length<1||g.teacherIds.length>3||!advRegistered(g.teacherIds)||g.teacherIds.some(id=>!advCanTeachMedium(id,g.medium)))throw Error('Each selected medium must have '+(requiredCount||'1–3')+' distinct active eligible teacher(s).');}
}
function mmOpen(classId,subjectId){
 const cls=advClass(classId),cs=curriculumSubjects.find(c=>String(c.id)===String(subjectId));if(!cls||!cs||cleanGradeNum(cls.grade)!==cleanGradeNum(cs.grade))return;
 const key=cleanSubjectKey(cs.subject), old=advRule(cls,cs.subject);
 const groupCode=cls.combinedSubjectGroups?.[key]||'none';
 const members=groupCode==='none'?[cls]:schoolClasses.filter(c=>cleanGradeNum(c.grade)===cleanGradeNum(cls.grade)&&c.combinedSubjectGroups?.[key]===groupCode&&advKey(getAssignedTeacherIdForClass(c,cs.subject))!=='excluded');
 const groupLabel=members.map(c=>c.name||c.id).join(', ');
 if(advKey(getAssignedTeacherIdForClass(cls,cs.subject))==='excluded'){alert('මෙම පන්තියට විෂය අදාළ නොවේ.');return;}
 const allowed=['SINHALA','ENGLISH','TAMIL']; const requiredCount=coreCount(cs);
 const dialog=document.createElement('dialog');dialog.className='rounded-2xl p-5 w-[95vw] max-w-xl border border-slate-300 shadow-2xl text-slate-800';dialog.style.maxHeight='85vh';
 dialog.innerHTML=`<div class="space-y-3"><h3 class="text-base font-bold text-indigo-900">${advEscape(groupLabel)} · ${advEscape(cs.subject)} — Teaching Medium</h3><p class="text-xs text-slate-600">මාධ්‍ය 2 හෝ 3ක් තෝරා ඒ ඒ මාධ්‍යයට ගුරුවරුන් මෙතැනින්ම එක් කරන්න. සියලු පැවරීම් එකවර Save කරන්න. Room ID අවශ්‍ය නොවේ.</p><div class="mm-groups space-y-2"></div><p class="mm-error text-xs text-red-700" role="alert"></p><div class="flex flex-wrap gap-2 justify-end"><button type="button" class="mm-cancel px-3 py-2 rounded-lg bg-slate-100 text-xs font-bold">Cancel</button>${old?.mode==='PARALLEL_MEDIUM'?'<button type="button" class="mm-clear px-3 py-2 rounded-lg bg-rose-100 text-rose-800 text-xs font-bold">Remove parallel rule</button>':''}<button type="button" class="mm-save px-3 py-2 rounded-lg bg-indigo-700 text-white text-xs font-bold">Save Mediums</button></div></div>`;
 const seed=old?.mode==='PARALLEL_MEDIUM'?old:members.map(c=>advRule(c,cs.subject)).find(r=>r?.mode==='PARALLEL_MEDIUM');
 const existing=seed?Object.values(seed.groups||{}):[];
 for(const medium of [...new Set([...allowed,...existing.map(g=>g.medium)])]){
  const g=existing.find(x=>x.medium===medium),ids=advIds(g?.teacherIds||Object.values(g?.dayTeachers||{}).flatMap(advIds));
  const box=document.createElement('section');box.className='mm-group border rounded-xl p-3 space-y-2';box.dataset.medium=medium;
  box.innerHTML=`<label class="flex gap-2 items-center text-xs font-bold"><input type="checkbox" class="mm-enabled" ${g?'checked':''}>${advEscape(medium)} Medium</label><div class="mm-fields space-y-2"><label class="block text-xs">Teacher Type<select class="mm-count block w-full border rounded-lg p-2"><option value="1">Single</option><option value="2">Core-2</option><option value="3">Core-3</option></select></label><div class="mm-teachers space-y-1"></div></div>`;
  const count=box.querySelector('.mm-count');count.value=String(requiredCount);count.disabled=true;const list=box.querySelector('.mm-teachers');
  for(let i=0;i<3;i++){const s=document.createElement('select');s.className='mm-teacher block w-full border rounded-lg p-2 text-xs';s.setAttribute('aria-label',medium+' Teacher '+(i+1));s.append(new Option('Teacher '+(i+1)+' — No teacher',''));for(const t of teachers.filter(t=>t.isActive!==false&&advCanTeachMedium(t.id,medium)).sort((a,b)=>Number(teacherMatchesSubject(b,cs.subject))-Number(teacherMatchesSubject(a,cs.subject))||v7TeacherSort(a,b))){s.append(new Option(`${t.schoolNo||''} ${t.name} [${getTeacherWorkloadCount(t.id)}]`,t.id));}s.value=ids[i]||'';list.append(s);}
  const sync=()=>{box.querySelector('.mm-fields').hidden=!box.querySelector('.mm-enabled').checked;[...list.children].forEach((s,i)=>{s.style.display=i<Number(count.value)?'block':'none';});};count.onchange=sync;box.querySelector('.mm-enabled').onchange=sync;sync();dialog.querySelector('.mm-groups').append(box);
 }
 const close=()=>dialog.close();dialog.addEventListener('close',()=>dialog.remove());dialog.querySelector('.mm-cancel').onclick=close;
 const fail=msg=>dialog.querySelector('.mm-error').textContent=msg;
 const persist=async(clear)=>{try{
  if(!schoolClasses.includes(cls)||!curriculumSubjects.includes(cs))throw Error('Data changed. Close and reopen this editor.');
  // V10: mixed basket medium assignments are validated at item level.
  const groups=[...dialog.querySelectorAll('.mm-group')].filter(b=>b.querySelector('.mm-enabled').checked).map(b=>({groupId:cls.id+'-'+b.dataset.medium,medium:b.dataset.medium,roomId:"",teacherIds:[...b.querySelectorAll('.mm-teacher')].slice(0,Number(b.querySelector('.mm-count').value)).map(s=>s.value)})).filter(g=>g.teacherIds.some(Boolean));
  if(!clear && !groups.length){if(old?.mode==='PARALLEL_MEDIUM')throw Error('Use Remove parallel rule to return to normal assignment.');close();return;}
  if(!clear){mmValidate(groups,allowed,requiredCount);const previous=advRuleIds(old).concat(advIds(getAssignedTeacherIdForClass(cls,cs.subject))).map(advKey);for(const id of groups.flatMap(g=>g.teacherIds)){const load=getTeacherWorkloadCount(id)+(previous.includes(advKey(id))?0:Number(cs.maxWeekly)||0);if(load>40)throw Error('Teacher workload exceeds 40 periods: '+id);}}
  const periodPlan=mmPlanExistingPeriods(cls,cs,clear?[]:groups,members); 
  if(!confirm(clear?'Remove parallel assignment and leave this class unassigned?':'Save these medium assignments for '+groupLabel+'? Unsaved changes in the previous assignment window will be discarded.'))return;
  dialog.querySelectorAll('button').forEach(b=>b.disabled=true);
  const first=clear?'NONE':groups[0].teacherIds[0];
  const alloc={...v3ReadAllocations(),...(window.classSubjectAllocations||{})};
  for(const member of members){member.advancedTeacherRules ||= {};member.subjectTeachers ||= {};
  if(clear)delete member.advancedTeacherRules[key];else member.advancedTeacherRules[key]={enabled:true,mode:'PARALLEL_MEDIUM',groups:JSON.parse(JSON.stringify(groups)),synchronized:true};
  member.subjectTeachers[key]=first;for(const id of new Set([member.id,member.name].filter(Boolean))){alloc[id+'___'+key]=first;alloc[makeAllocKey(id,key)]=first;}}
  window.classSubjectAllocations=alloc;localStorage.setItem('sch_permanent_allocations_v1',JSON.stringify(alloc));v3AllocationRaw=undefined;
  cs.teacherIds=v7TeacherIds(cs);
  for(const {slot,next} of periodPlan){Object.assign(slot,next);if(!next.parallelGroups)delete slot.parallelGroups;}
  const pending=saveAllToStorage(true);
  renderCurriculumTable();renderClassTimetableGrid();renderIndividualTeacherSchedule();renderGradeMasterGrid();renderGradeTimetableGrid();
  const result=await pending;close();renderCurriculumTable();openSubjectTeachersModal(cs.id);renderClassTimetableGrid();renderIndividualTeacherSchedule();renderGradeTimetableGrid();alert(result==='cloud'?'Medium assignments saved to Firebase.':'Medium assignments saved locally only.');
 }catch(e){fail(e.message);dialog.querySelectorAll('button').forEach(b=>b.disabled=false);}};
 dialog.querySelector('.mm-save').onclick=()=>persist(false);const clear=dialog.querySelector('.mm-clear');if(clear)clear.onclick=()=>persist(true);document.body.append(dialog);dialog.showModal();
}

// Class-specific medium and teacher summary (no grade-wide medium dependency).
// V8: validate all affected periods before changing assignments or timetable data.
function mmPlanExistingPeriods(cls,cs,groups,members=[cls]){
 const key=cleanSubjectKey(cs.subject), ids=advCanonical(groups.flatMap(g=>g.teacherIds)), plan=[];
 const patch=item=>{const next={...item,teacherId:ids[0]||null,teacherIds:[...ids]};delete next.parallelGroups;if(groups.length)next.parallelGroups=groups.map(g=>({...g,teacherIds:advCanonical(g.teacherIds)}));return next;};
 for(const slot of masterSchedule||[]){
  if(!members.includes(advClass(slot.classId)))continue;
  const basket=Object.values(slot.basketItems||{});
  if(basket.length ? !basket.some(b=>cleanSubjectKey(b.subject)===key):cleanSubjectKey(slot.subject)!==key)continue;
  let next;
  if(basket.length){next={...slot,basketItems:basket.map(b=>cleanSubjectKey(b.subject)===key?patch(b):b)};delete next.parallelGroups;next.teacherIds=advIds(next.basketItems.flatMap(advSlotIds));next.teacherId=next.teacherIds[0]||null;
    if(next.basketItems.flatMap(advSlotIds).length!==next.teacherIds.length)throw Error(slot.classId+': teacher clash within basket. No changes saved.');
  }else next=patch(slot);
  plan.push({slot,next});
 }
 const replacements=new Map(plan.map(p=>[p.slot,p.next]));
 const proposed=(masterSchedule||[]).map(s=>replacements.get(s)||s);
 const signature=(slot,id)=>(Object.values(slot.basketItems||{}).length?Object.values(slot.basketItems):[slot]).filter(b=>advHasTeacher(b,id)).map(b=>cleanSubjectKey(b.subject)+':'+(advSlotGroups(b).find(g=>advIds(g.teacherIds).some(t=>advKey(t)===advKey(id)))?.medium||'')).sort().join('|');
 for(const {next} of plan){
  for(const other of proposed){
   if(other===next||normalizeDayNumber(other.day)!==normalizeDayNumber(next.day)||Number(other.period)!==Number(next.period))continue;
   const clash=ids.find(id=>advHasTeacher(other,id)&&!(advClass(other.classId)!==advClass(next.classId)&&isLegitimateSameGroupSession(next,other)&&signature(next,id)===signature(other,id)));
   if(clash){const name=teachers.find(t=>advKey(t.id)===advKey(clash))?.name||clash;throw Error(`${name}: ${DAYS[normalizeDayNumber(next.day)]||next.day}, period ${next.period}, ${next.classId} / ${other.classId}. Teacher clash. No changes saved.`);}
  }
 }
 const before=v3WorkloadIndex(masterSchedule),after=v3WorkloadIndex(proposed);
 for(const id of ids){const t=teachers.find(t=>advKey(t.id)===advKey(id));const limit=t?.allowOver35?40:35;if(after.weekly(id)>limit&&after.weekly(id)>before.weekly(id))throw Error(`${t?.name||id}: weekly timetable exceeds ${limit} periods. No changes saved.`);}
 return plan;
}

// V12: persist every actual basket teacher, including parallel medium metadata.
function v12BasketItem(cls,subject,day,fallback){
 const rule=advRule(cls,subject), excluded=advKey(getAssignedTeacherIdForClass(cls,subject))==='excluded';
 const ids=excluded?[]:rule?.enabled?resolveTeachersForDay(cls,subject,day):advCanonical(fallback===undefined?getAssignedTeacherIdForClass(cls,subject):fallback);
 if(!excluded&&rule?.enabled&&!advRegistered(ids))throw Error(`${cls?.name}: ${subject} — invalid advanced teacher assignment`);
 return {subject,teacherId:ids[0]||null,...advSlotFields(cls,subject,day,ids)};
}
function v12ValidateBasketChanges(proposed,changed,before){
 const sig=(s,id)=>Object.values(s.basketItems||{}).length?Object.values(s.basketItems).filter(b=>advHasTeacher(b,id)).map(b=>cleanSubjectKey(b.subject)+':'+(advSlotGroups(b).find(g=>advIds(g.teacherIds).some(x=>advKey(x)===advKey(id)))?.medium||'')).sort().join('|'):cleanSubjectKey(s.subject)+':'+(advSlotGroups(s).find(g=>advIds(g.teacherIds).some(x=>advKey(x)===advKey(id)))?.medium||'');
 const ids=new Set();
 for(const s of changed){const all=Object.values(s.basketItems||{}).flatMap(advSlotIds).map(advKey);if(new Set(all).size!==all.length)throw Error(`${s.classId}: duplicate teacher within basket`);
 for(const id of all){ids.add(id);for(const o of proposed){if(o===s||normalizeDayNumber(o.day)!==normalizeDayNumber(s.day)||Number(o.period)!==Number(s.period)||!advHasTeacher(o,id))continue;
 const linked=(s.combinedSubjectId&&s.combinedSubjectId===o.combinedSubjectId)||(advIds(s.combinedWithClasses).some(c=>advClass(c)===advClass(o.classId))&&advIds(o.combinedWithClasses).some(c=>advClass(c)===advClass(s.classId)));
 if(!(linked&&advClass(s.classId)!==advClass(o.classId)&&sig(s,id)===sig(o,id)))throw Error(`${timetableTeacherLabel(id)}: ${s.classId} / ${o.classId}, ${DAYS[normalizeDayNumber(s.day)]}, P${s.period}: teacher clash. No changes saved.`);}}
 }
 const a=v3WorkloadIndex(before),b=v3WorkloadIndex(proposed);for(const id of ids){const t=teachers.find(t=>advKey(t.id)===id),limit=t?.allowOver35?40:35;if(b.weekly(id)>limit&&b.weekly(id)>a.weekly(id))throw Error(`${timetableTeacherLabel(id)}: weekly limit ${limit} exceeded.`);}
}
async function v12RepairBasketTeachers(){
 try{const before=masterSchedule,changed=[];const proposed=before.map(s=>{const cls=advClass(s.classId),items=Object.values(s.basketItems||{});if(!items.length)return s;let modified=false;const nextItems=items.map(b=>{if(!advRule(cls,b.subject)?.enabled)return b;const next={...b,...v12BasketItem(cls,b.subject,s.day)};if(advRule(cls,b.subject)?.mode!=='PARALLEL_MEDIUM')delete next.parallelGroups;if(JSON.stringify(next)!==JSON.stringify(b))modified=true;return next;});if(!modified)return s;const next={...s,basketItems:nextItems,teacherIds:advIds(nextItems.flatMap(advSlotIds))};next.teacherId=next.teacherIds[0]||null;delete next.parallelGroups;changed.push(next);return next;});
 if(!changed.length){alert('Basket teacher assignments already synchronized.');return;}v12ValidateBasketChanges(proposed,changed,before);if(!confirm(`Synchronize ${changed.length} basket periods? Dates, period numbers and locks remain unchanged.`))return;masterSchedule=proposed;window.masterSchedule=proposed;const pending=saveAllToStorage(true);refreshAllUI();renderGradeTimetableGrid();const result=await pending;alert(result==='cloud'?'Basket teachers synchronized to Firebase.':'Basket teachers synchronized locally.');}catch(e){alert(e.message);}
}
window.v12RepairBasketTeachers=v12RepairBasketTeachers;

// V13: conservative, transactional clash resolver. Never regenerate or delete periods.
function v13ResolvePlan(input, maxMoves=30) {
 const cid=s=>advKey(advClass(s.classId)?.id||s.classId), day=s=>normalizeDayNumber(s.day), p=s=>Number(s.period);
 const items=s=>Object.values(s.basketItems||{}).length?Object.values(s.basketItems):[s];
 const ids=s=>advSlotIds(s).map(advKey).sort();
 const signature=(s,id)=>items(s).filter(b=>advHasTeacher(b,id)).map(b=>cleanSubjectKey(b.subject)+':'+advSlotGroups(b).filter(g=>advIds(g.teacherIds).some(t=>advKey(t)===id)).map(g=>g.medium).sort().join(',')).sort().join('|');
 const linked=(a,b)=>cid(a)!==cid(b)&&Boolean((a.combinedSubjectId&&a.combinedSubjectId===b.combinedSubjectId)||(advIds(a.combinedWithClasses).some(c=>advKey(advClass(c)?.id||c)===cid(b))&&advIds(b.combinedWithClasses).some(c=>advKey(advClass(c)?.id||c)===cid(a))));
 const subject=s=>String(s.combinedSubjectId||cleanSubjectKey(s.subject||items(s).map(b=>b.subject).join('|')));
 const sameEvent=(a,b)=>linked(a,b)&&subject(a)===subject(b);
 const rooms=s=>[...new Set([s.labId,s.roomId,...items(s).flatMap(b=>[b.labId,b.roomId,...advSlotGroups(b).map(g=>g.roomId)]),...advSlotGroups(s).map(g=>g.roomId)].filter(Boolean).map(advKey))];
 const basket=s=>Boolean(s.isBasket||Object.values(s.basketItems||{}).length);
 const locked=s=>s.isLocked||s.locked;
 const fixed=(d,n)=>(window.timetableConfig?.fixedSchoolEvents||[]).some(e=>normalizeDayNumber(e.day)===d&&Number(e.period)===n);
 const conflicts=arr=>{const buckets=new Map(),out=new Map(); arr.forEach((s,i)=>{const k=day(s)+':'+p(s);if(!buckets.has(k))buckets.set(k,[]);buckets.get(k).push(i);});for(const indices of buckets.values())for(let x=0;x<indices.length;x++)for(let y=x+1;y<indices.length;y++){const i=indices[x],j=indices[y],a=arr[i],b=arr[j];if(cid(a)===cid(b))out.set(`${i}:${j}:class`,{i,j,label:'Class overlap'});for(const id of ids(a).filter(id=>ids(b).includes(id)))if(!(sameEvent(a,b)&&signature(a,id)===signature(b,id)))out.set(`${i}:${j}:teacher:${id}`,{i,j,label:timetableTeacherLabel(id)}); }return out;};
 const group=(arr,i)=>{const seen=new Set([i]);let more=true;while(more){more=false;for(const j of [...seen])arr.forEach((b,k)=>{if(seen.has(k))return;const a=arr[j];if(day(a)!==day(b))return;const sameClass=cid(a)===cid(b)&&subject(a)===subject(b);const adjacent=Math.abs(p(a)-p(b))===1&&Math.min(p(a),p(b))!==4;if((sameEvent(a,b)&&p(a)===p(b))||(sameClass&&adjacent)){seen.add(k);more=true;}});}return [...seen];};
 const movable=(arr,block)=>block.every(i=>{const s=arr[i];if(advIds(s.combinedWithClasses).some(c=>!block.some(j=>cid(arr[j])===advKey(advClass(c)?.id||c)&&day(arr[j])===day(s)&&p(arr[j])===p(s)&&sameEvent(s,arr[j]))))return false;if(locked(s)||fixed(day(s),p(s)))return false;if((s.isCombined||s.groupCode||s.combinedSubjectId)&&!s.combinedSubjectId&&!advIds(s.combinedWithClasses).length)return false;return true;});
 const validDay=(s,d,n)=>{if(n<1||n>8||fixed(d,n))return false;const cls=advClass(s.classId);if(!cls)return false;for(const b of items(s)){if(typeof isReligiousSubject==='function'&&isReligiousSubject(b.subject)&&(n===6||(d===4&&n>=7)))return false;const r=advRule(cls,b.subject);if(r?.enabled){const expected=resolveTeachersForDay(cls,b.subject,d).map(advKey).sort();if(!expected.length||expected.join('|')!==ids(b).join('|'))return false;if(r.mode==='PARALLEL_MEDIUM'){const sig=g=>JSON.stringify(g.map(x=>[x.medium,advKey(x.roomId),advIds(x.teacherIds).map(advKey).sort()]).sort());if(sig(advParallelGroups(cls,b.subject,d))!==sig(advSlotGroups(b)))return false;}}}return true;};
 const usage=(arr)=>{const m=new Map();for(const s of arr)for(const b of items(s)){const k=cid(s)+'|'+cleanSubjectKey(b.subject)+'|'+day(s);if(!m.has(k))m.set(k,new Set());m.get(k).add(p(s));}return m;};
 const badDays=(arr)=>{const m=new Map();for(const [k,v] of usage(arr)){const a=[...v].sort((x,y)=>x-y),split=a.filter((n,i)=>i&&(n!==a[i-1]+1||n===5)).length; m.set(k,Math.max(0,a.length-3)*10+split);}return m;};
 let arr=input.slice(), current=conflicts(arr), moves=[];
 for(let step=0;step<maxMoves&&current.size;step++){
  let best=null;const oldBad=badDays(arr),oldLoad=v3WorkloadIndex(arr);
  // Exhaust moves/swaps that touch no basket before considering whole-basket moves.
  for(const allowBasket of [false,true]){
  const seen=new Set();
  for(const clash of current.values())for(const start of [clash.i,clash.j]){
   const block=group(arr,start),bk=block.slice().sort((a,b)=>a-b).join(',');if(seen.has(bk)||!movable(arr,block))continue;seen.add(bk);
   if(!allowBasket&&block.some(i=>basket(arr[i])))continue;
   const d0=day(arr[start]),p0=p(arr[start]),own=new Set(block);
   for(let d=0;d<5;d++)for(let n=1;n<=8;n++){
    if(d===d0&&n===p0)continue;const delta=n-p0;
    if(block.some(i=>!validDay(arr[i],d,p(arr[i])+delta)||(p(arr[i])<=4)!==(p(arr[i])+delta<=4)&&block.some(j=>cid(arr[j])===cid(arr[i])&&Math.abs(p(arr[j])-p(arr[i]))===1&&(p(arr[j])+delta<=4)!==(p(arr[i])+delta<=4))))continue;
    const swap=new Set();for(const i of block)arr.forEach((s,j)=>{if(!own.has(j)&&cid(s)===cid(arr[i])&&day(s)===d&&p(s)===p(arr[i])+delta)group(arr,j).forEach(k=>swap.add(k));});
    if([...swap].some(i=>own.has(i))||!movable(arr,[...swap])||[...swap].some(i=>!validDay(arr[i],d0,p(arr[i])-delta)))continue;
    const changed=new Set([...block,...swap]);
    if(!allowBasket&&[...changed].some(i=>basket(arr[i])))continue;
    const next=arr.map((s,i)=>own.has(i)?{...s,day:d,period:p(s)+delta}:swap.has(i)?{...s,day:d0,period:p(s)-delta}:s);
    // Every linked event must remain together, and every multi-period block must stay on one side of break.
    if([...changed].some(i=>arr.some((s,j)=>i!==j&&day(s)===day(arr[i])&&((sameEvent(s,arr[i])&&p(s)===p(arr[i]))||(cid(s)===cid(arr[i])&&subject(s)===subject(arr[i])&&Math.abs(p(s)-p(arr[i]))===1&&Math.min(p(s),p(arr[i]))!==4))&&(!changed.has(j)||day(next[i])!==day(next[j])||p(next[i])-p(next[j])!==p(arr[i])-p(s)||((p(s)!==p(arr[i]))&&Math.min(p(next[i]),p(next[j]))===4)))))continue;
    // Do not introduce room conflicts, even for labs with spare capacity (conservative).
    if([...changed].some(i=>next.some((s,j)=>i!==j&&day(s)===day(next[i])&&p(s)===p(next[i])&&rooms(s).some(r=>rooms(next[i]).includes(r))&&!sameEvent(s,next[i]))))continue;
    const bad=badDays(next);if([...bad].some(([k,v])=>v>(oldBad.get(k)||0)))continue;
    const load=v3WorkloadIndex(next);if([...new Set([...changed].flatMap(i=>ids(next[i])))].some(id=>(load.weekly(id)>((teachers||[]).find(t=>advKey(t.id)===id)?.allowOver35?40:35)&&load.weekly(id)>oldLoad.weekly(id))||[0,1,2,3,4].some(d=>load.daily(id,d)>7&&load.daily(id,d)>oldLoad.daily(id,d))))continue;
    const c=conflicts(next);if(c.size>=current.size||[...c.entries()].some(([k,v])=>!current.has(k)||((changed.has(v.i)||changed.has(v.j))&&(day(next[v.i])!==day(arr[v.i])||p(next[v.i])!==p(arr[v.i])))))continue;
    const score=(current.size-c.size)*1000000-[...changed].filter(i=>basket(arr[i])).length*1000-changed.size*10-(d!==d0?1:0);if(!best||score>best.score)best={next,c,score,changed:changed.size};
   }
  }
  if(best)break;
  }
  if(!best)break;arr=best.next;current=best.c;moves.push(best.changed);
 }
 return {schedule:arr,initial:conflicts(input).size,remaining:[...current.values()].map(c=>`${c.label}: ${arr[c.i].classId} / ${arr[c.j].classId}, ${DAYS[day(arr[c.i])]}, P${p(arr[c.i])}`),moves};
}
async function v13AutoResolve(){try{const original=masterSchedule;if(!original?.length){alert('කාලසටහන හිස්ය.');return;}const result=v13ResolvePlan(original);const report=result.remaining.length?'\n\nUnresolved:\n'+result.remaining.slice(0,30).join('\n')+(result.remaining.length>30?'\n…':''):'';if(!result.moves.length){alert((result.initial?'No safe moves found.':'No teacher/class clashes found.')+report);return;}if(!confirm(`Resolve ${result.initial-result.remaining.length} conflicts using ${result.moves.length} safe moves/swaps? Locked periods remain unchanged.`+report))return;masterSchedule=result.schedule;window.masterSchedule=result.schedule;const pending=saveAllToStorage(true);refreshAllUI();renderGradeTimetableGrid();const saved=await pending;alert(`Resolved ${result.initial-result.remaining.length}; remaining ${result.remaining.length}. ${saved==='cloud'?'Saved to Firebase.':'Local save only.'}`+report);}catch(e){alert('Clash resolver: '+e.message);}}
window.autoResolveScheduleClashes=v13AutoResolve;


// Teacher master list: A4 landscape PDF, 12pt, repeated headers.
async function downloadTeachersMasterPDF(button) {
  const rows=(teachers||[]).slice().sort(v7TeacherSort);
  if(!rows.length){alert('බාගත කිරීමට ගුරු විස්තර නොමැත.');return;}
  if(typeof html2pdf!=='function'){alert('PDF library unavailable. Check internet connection.');return;}
  if(button)button.disabled=true;
  const root=document.createElement('div');
  root.style.cssText='width:100%;background:white;color:#172033;font-family:"Noto Sans Sinhala",sans-serif;font-size:12pt;line-height:1.5;';
  const workload=v3WorkloadIndex(masterSchedule);
  const heading=document.createElement('h2');heading.style.cssText='font-size:16pt;text-align:center;margin:0 0 5px;font-weight:700';heading.textContent='ගිංතොට මහා විද්‍යාලය – ගුරු ලැයිස්තුව';
  const sub=document.createElement('p');sub.style.cssText='font-size:12pt;text-align:center;margin:0 0 10px';sub.textContent=new Date().toLocaleDateString('en-GB',{timeZone:'Asia/Colombo'})+' | ගුරුවරුන්: '+rows.length;
  const widths=['8%','24%','14%','22%','11%','8%','7%','6%'];
  const makeTable=()=>{const table=document.createElement('table');table.style.cssText='width:100%;border-collapse:collapse;table-layout:fixed;font-size:12pt;line-height:1.5';return table;};
  const add=(table,values,head=false)=>{const tr=document.createElement('tr');tr.style.breakInside='avoid';values.forEach((v,i)=>{const td=document.createElement(head?'th':'td');td.style.cssText='border:1px solid #64748b;padding:5px 4px;vertical-align:middle;overflow-wrap:anywhere;text-align:'+(i===1||i===3||i===4?'left':'center')+';'+(head?'background:#e2e8f0;font-weight:700;':'');td.style.width=widths[i];td.textContent=String(v??'—');tr.append(td);});table.append(tr);return tr;};
  const headers=['අංකය','ගුරු නම','WhatsApp','විෂයන්','අංශ','වාර / 35','Over 35','Relief'];
  let stage;
  try {
    if(document.fonts){await document.fonts.load('400 12pt "Noto Sans Sinhala"','ගුරු ලැයිස්තුව');await document.fonts.load('700 16pt "Noto Sans Sinhala"','ගිංතොට මහා විද්‍යාලය');await document.fonts.ready;}
    // Measure actual wrapped rows at printable width before dividing into pages.
    stage=document.createElement('div');stage.style.cssText='position:fixed;left:-10000px;top:0;width:277mm;background:white;';document.body.append(stage);stage.append(root);
    let page,table;const maxHeight=185*96/25.4;
    const newPage=()=>{page=document.createElement('div');if(root.children.length)page.style.breakBefore='page';page.append(heading.cloneNode(true),sub.cloneNode(true));table=makeTable();add(table,headers,true);page.append(table);root.append(page);};
    newPage();
    for(const t of rows){const sections=Array.isArray(t.sections)?t.sections:[t.sections||'All'];const vals=[getTeacherDisplayNumber(t)||'—',t.name||'—',t.phone||'—',teacherSubjectList(t).join(' / ')||'—',sections.map(s=>s==='NO_GROUP'?'Unassigned':s).join(', '),workload.weekly(t.id)+' / 35',t.allowOver35?'Yes':'No',t.isExempt?'Exempt':'Active'];const tr=add(table,vals);if(page.getBoundingClientRect().height>maxHeight&&table.rows.length>2){tr.remove();newPage();table.append(tr);}}
    stage.remove();stage=null;
    const worker=html2pdf().set({margin:10,filename:'Teachers_Master_List_'+new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Colombo'})+'.pdf',image:{type:'jpeg',quality:0.98},html2canvas:{scale:2,useCORS:true,backgroundColor:'#ffffff',scrollX:0,scrollY:0},jsPDF:{unit:'mm',format:'a4',orientation:'landscape'},pagebreak:{mode:['css','legacy'],avoid:['tr']}}).from(root);
    await worker.toCanvas();const canvas=await worker.get('canvas');if(!canvas||!canvas.width||!canvas.height)throw Error('Empty PDF canvas');
    const pixels=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;let ink=false;for(let i=0;i<pixels.length;i+=4){if(pixels[i+3]&&Math.min(pixels[i],pixels[i+1],pixels[i+2])<180){ink=true;break;}}if(!ink)throw Error('Blank PDF canvas');
    await worker.toPdf().save();
  }catch(e){console.error('Teacher PDF export:',e);alert('PDF සෑදීම අසාර්ථකයි. නැවත උත්සාහ කරන්න.');}
  finally{if(stage)stage.remove();if(button)button.disabled=false;}
}

function v16FilterCurriculum(list,subjectFilter,teacherFilter,teacherMode,teacherSubjects){return list.filter(cs=>(!subjectFilter||cleanSubjectKey(cs.subject)===subjectFilter)&&(!teacherFilter||(teacherMode==='specialty'?teacherSubjects.has(cleanSubjectKey(cs.subject)):v7TeacherIds(cs).some(id=>advKey(id)===advKey(teacherFilter))))).sort((a,b)=>cleanGradeNum(a.grade)-cleanGradeNum(b.grade)||v7Collator.compare(a.subject,b.subject));}

function v16CurriculumReportRows(){
 const grade=document.getElementById('curriculumFilterGradeSelect')?.value||'All';
 const subject=document.getElementById('curriculumFilterSubject')?.value||'';
 const teacher=document.getElementById('curriculumFilterTeacher')?.value||'';
 const mode=document.getElementById('curriculumTeacherFilterMode')?.value||'assigned';
 const target=(teachers||[]).find(t=>advKey(t.id)===advKey(teacher));
 const teacherSubjects=new Set(teacherSubjectList(target).map(cleanSubjectKey));
 const list=v16FilterCurriculum((curriculumSubjects||[]).filter(c=>grade==='All'||cleanGradeNum(c.grade)===cleanGradeNum(grade)),subject,teacher,mode,teacherSubjects);
 const grouped=new Map();
 for(const cs of list){
   for(const cls of (schoolClasses||[]).filter(c=>cleanGradeNum(c.grade)===cleanGradeNum(cs.grade)).sort(v7ClassSort)){
     const primary=getAssignedTeacherIdForClass(cls,cs.subject);
     if(advKey(primary)==='excluded')continue;
     const rule=advRule(cls,cs.subject);
     const ids=advIds([...advIds(primary),...(rule?.enabled?advRuleIds(rule):[])]);
     if(teacher&&!ids.some(id=>advKey(id)===advKey(teacher)))continue;
     const group=advKey(cls.combinedSubjectGroups?.[cleanSubjectKey(cs.subject)]);
     const key=JSON.stringify([cleanGradeNum(cs.grade),cleanSubjectKey(cs.subject),ids.map(advKey).sort(),group&&group!=='none'?group:cls.id]);
     if(!grouped.has(key))grouped.set(key,{classes:[],subject:cs.subject,names:ids.map(id=>(teachers||[]).find(t=>advKey(t.id)===advKey(id))?.name||id).join(' / ')||'—'});
     grouped.get(key).classes.push(cls.name||cls.id);
   }
 }
 return {rows:[...grouped.values()].map(r=>[r.classes.join(', '),r.subject,r.names]),target,total:target?calculateTeacherWeeklyWorkload(target.id):null};
}
async function downloadFilteredCurriculumPDF(button){
 const {rows,target,total}=v16CurriculumReportRows();
 if(!rows.length&&!target){alert('පෙරහන් අනුව විස්තර නොමැත.');return;}
 if(typeof html2pdf!=='function'){alert('PDF library unavailable.');return;}
 if(button)button.disabled=true;
 let stage;
 try{
  if(document.fonts){await document.fonts.load('400 10pt "Noto Sans Sinhala"','ශ්‍රේණි විෂයන්');await document.fonts.load('700 10pt "Noto Sans Sinhala"','ගිංතොට මහා විද්‍යාලය');await document.fonts.ready;}
  const root=document.createElement('div');root.style.cssText='width:194mm;background:white;color:#172033;font:10pt/1.35 "Noto Sans Sinhala",sans-serif;';
  stage=document.createElement('div');stage.style.cssText='position:fixed;left:-10000px;top:0;width:194mm;background:white';document.body.append(stage);stage.append(root);
  const headers=['පන්තිය','විෂය','ගුරුවරයා'];
  const widths=[30,30,40];
  const add=(table,values,head=false)=>{const tr=document.createElement('tr');values.forEach((v,i)=>{const c=document.createElement(head?'th':'td');c.style.cssText='border:1px solid #94a3b8;padding:4px;vertical-align:top;overflow-wrap:anywhere;width:'+widths[i]+'%;font-size:'+'10'+'pt;'+(head?'background:#e2e8f0;font-weight:700;':'');c.textContent=v;tr.append(c);});table.append(tr);return tr;};
  let page,table;const maxHeight=277*96/25.4;
  const newPage=()=>{page=document.createElement('div');page.style.cssText='padding:0;background:white;';const title=document.createElement('h2');title.style.cssText='font-size:10pt;font-weight:700;text-align:center;margin:0 0 5px';title.textContent='ගිංතොට මහා විද්‍යාලය – ශ්‍රේණි විෂයන් සහ ගුරු පැවරුම්';const info=document.createElement('p');info.style.cssText='font-size:10pt;margin:0 0 8px';info.textContent=target?target.name:'';table=document.createElement('table');table.style.cssText='width:100%;border-collapse:collapse;table-layout:fixed';add(table,headers,true);page.append(title,info,table);root.append(page);};
  newPage();
  for(const row of rows){const tr=add(table,row);if(page.getBoundingClientRect().height>maxHeight&&table.rows.length>2){tr.remove();newPage();table.append(tr);}}
  if(target){const footer=document.createElement('p');footer.style.cssText='font-size:10pt;font-weight:700;margin:8px 0 0';footer.textContent='සතිපතා දැනට යොදා ඇති මුළු කාලච්ඡේද: '+total;page.append(footer);if(page.getBoundingClientRect().height>maxHeight){footer.remove();newPage();page.append(footer);}}
  // Render one measured page at a time, keeping exact A4 dimensions and repeated headings.
  let pdf;
  for(const p of [...root.children]){
    const worker=html2pdf().set({margin:8,image:{type:'jpeg',quality:0.98},html2canvas:{scale:2,useCORS:true,backgroundColor:'#ffffff',scrollX:0,scrollY:0},jsPDF:{unit:'mm',format:'a4',orientation:'portrait'}}).from(p);
    await worker.toCanvas();const canvas=await worker.get('canvas');if(!canvas?.width||!canvas?.height)throw Error('Empty canvas');
    if(!pdf){await worker.toPdf();pdf=await worker.get('pdf');}else{const height=194*canvas.height/canvas.width;if(height>281){await worker.toPdf();const extra=await worker.get('pdf');for(let y=0;y<canvas.height;y+=Math.floor(canvas.width*281/194)){const crop=document.createElement('canvas');crop.width=canvas.width;crop.height=Math.min(Math.floor(canvas.width*281/194),canvas.height-y);crop.getContext('2d').drawImage(canvas,0,y,crop.width,crop.height,0,0,crop.width,crop.height);pdf.addPage('a4','portrait');pdf.addImage(crop.toDataURL('image/jpeg',0.98),'JPEG',8,8,194,194*crop.height/crop.width);}}else{pdf.addPage('a4','portrait');pdf.addImage(canvas.toDataURL('image/jpeg',0.98),'JPEG',8,8,194,height);}}
  }
  pdf.save('Filtered_Curriculum_Report.pdf');
 }catch(e){console.error(e);alert('PDF සෑදීම අසාර්ථකයි: '+e.message);}finally{if(stage)stage.remove();if(button)button.disabled=false;}
}

// Fixed relief-only exclusions: independent of attendance and regular timetable.
function fixedReliefPeriods(t) {
  return [...new Set(advIds(t?.fixedReliefPeriods).map(Number).filter(p=>Number.isInteger(p)&&p>=1&&p<=8))].sort((a,b)=>a-b);
}
function isFixedReliefBlocked(id, period) {
  const t=(teachers||[]).find(t=>advKey(t.id)===advKey(id));
  return fixedReliefPeriods(t).includes(Number(period));
}
function renderFixedReliefPeriods(){
  const sel=document.getElementById('fixedReliefTeacher'), list=document.getElementById('fixedReliefList');
  if(!sel||!list)return;
  const old=sel.value;
  sel.replaceChildren(new Option('-- ගුරුවරයා තෝරන්න --',''),...(teachers||[]).filter(t=>t.isActive!==false).slice().sort(v7TeacherSort).map(t=>new Option(timetableTeacherLabel(t.id),t.id)));
  sel.value=old;
  list.replaceChildren();
  for(const t of (teachers||[]).slice().sort(v7TeacherSort)){
    const p=fixedReliefPeriods(t);if(!p.length)continue;
    const row=document.createElement('div');row.className='flex items-center justify-between gap-2 bg-white border rounded-lg p-2 text-xs';
    const label=document.createElement('span');label.textContent=timetableTeacherLabel(t.id)+' — '+p.map(x=>'P'+x).join(', ')+(t.fixedReliefReason?' — '+t.fixedReliefReason:'');
    const edit=document.createElement('button');edit.type='button';edit.className='text-indigo-700 font-bold';edit.textContent='වෙනස් කරන්න';edit.onclick=()=>{sel.value=t.id;loadFixedReliefPeriods();};row.append(label,edit);list.append(row);
  }
  if (!list.children.length) list.textContent='දැනට ස්ථිර සහන සීමා ඇතුළත් කර නොමැත.';
  loadFixedReliefPeriods();
}
function loadFixedReliefPeriods(){
  const t=(teachers||[]).find(t=>advKey(t.id)===advKey(document.getElementById('fixedReliefTeacher')?.value));
  document.querySelectorAll('#fixedReliefPeriods input').forEach(c=>c.checked=fixedReliefPeriods(t).includes(Number(c.value)));
  document.getElementById('fixedReliefReason').value=t?.fixedReliefReason||'';
}
async function saveFixedReliefPeriods(){
  const t=(teachers||[]).find(t=>advKey(t.id)===advKey(document.getElementById('fixedReliefTeacher').value));
  if(!t){alert('ගුරුවරයෙකු තෝරන්න.');return;}
  const p=[...document.querySelectorAll('#fixedReliefPeriods input:checked')].map(c=>Number(c.value));
  const conflicts=(window.generatedReliefResults||[]).filter(r=>advKey(r.assignedId)===advKey(t.id)&&p.includes(Number(r.period)));
  if(conflicts.length&&!confirm('දැනට පවරා ඇති සහන '+conflicts.length+' ක් මෙම සීමාවට අයත් වේ. ඒවා ඉවත් කර සීමාව සුරකින්නද?'))return;
  t.fixedReliefPeriods=p;t.fixedReliefReason=p.length?document.getElementById('fixedReliefReason').value.trim():'';
  for(const m of window.schoolTeachers||[])if(advKey(m.id)===advKey(t.id)){m.fixedReliefPeriods=p;m.fixedReliefReason=t.fixedReliefReason;}
  try{await saveAllToStorage(true);
    if(conflicts.length){for(const r of conflicts){Object.assign(r,{assignedId:null,assignedName:'කිසිවෙකු නැත',assignedSubject:'-',assignedSections:'-',status:'ස්ථිර සහන සීමාව',badge:'bg-red-100 text-red-800',isManual:false});}window.dailyReliefAssignments=window.generatedReliefResults.filter(r=>r.assignedId);window.unassignedReliefSessions=window.generatedReliefResults.filter(r=>!r.assignedId).map(r=>({...r,reason:r.status}));saveReliefStateToStorage();renderReliefTable();}
    renderFixedReliefPeriods();alert('ස්ථිර සහන සීමා සුරකින ලදී.');
  }catch(e){alert('Cloud save තහවුරු නොවීය. දේශීය වෙනස්කම් තිබිය හැක. '+e.message);}
}

// Explicit global handlers for modal tabs and relief restriction controls.
window.switchLeaveModalTab = switchLeaveModalTab;
window.openLongTermLeaveModal = openLongTermLeaveModal;
window.renderFixedReliefPeriods = renderFixedReliefPeriods;
window.loadFixedReliefPeriods = loadFixedReliefPeriods;
window.saveFixedReliefPeriods = saveFixedReliefPeriods;
