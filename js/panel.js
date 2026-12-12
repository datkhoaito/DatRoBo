/* ===== Bảng điều khiển ===== */
let W=[],run=false;const dash=$('dash');
const DEF={btn:{label:i18t('Nút nhấn'),cmd:'down',up:'up',w:170,h:100},sw:{label:i18t('Công tắc'),cmd:'on',up:'off',w:150,h:110},sl:{label:i18t('Thanh trượt'),cmd:'',w:280,h:90},slv:{label:i18t('Thanh dọc'),cmd:'',w:100,h:280},
 joy:{label:'Joystick',cmd:'',w:230,h:230},dp:{label:i18t('Điều hướng'),cmd:'U,D,L,R',up:'S',w:230,h:230},abcd:{label:i18t('Nút A B C D'),cmd:'a,b,c,d',up:'S',w:230,h:230}};
/* Sự kiện của từng loại: [tên, nhãn menu, tham số hàm, biểu thức đối số] */
let wid=0;
/* Chương trình mặc định (dạng block) cho D-pad và joystick: hiện sẵn trong khung soạn, dùng khi bạn chưa sửa */
const sh=n=>({shadow:{type:'math_number',fields:{NUM:n}}}),sv=()=>({block:{type:'ctl_value',fields:{V:'spd'}}});
const mvb=(d,spd)=>({type:'xe_move',fields:{DIR:d},inputs:{SPD:spd}});
const wrap=b=>({blocks:{languageVersion:0,blocks:[{...b,x:30,y:30}]}});
const cmp=(v,op,n)=>({block:{type:'logic_compare',fields:{OP:op},inputs:{A:{block:{type:'ctl_value',fields:{V:v}}},B:{block:{type:'math_number',fields:{NUM:n}}}}}});
const DEFB={dp:{U:wrap(mvb('F',sh(100))),D:wrap(mvb('B',sh(100))),L:wrap(mvb('L',sh(100))),R:wrap(mvb('R',sh(100))),S:wrap(mvb('S',sh(0)))},
 joy:{move:wrap({type:'xe_joystick',inputs:{X:{block:{type:'ctl_value',fields:{V:'jx'}}},Y:{block:{type:'ctl_value',fields:{V:'jy'}}}}})}};
const EV={btn:[['down',i18t('Code khi bấm')],['up',i18t('Code khi nhả')]],sw:[['on',i18t('Code khi bật')],['off',i18t('Code khi tắt')]],
 sl:[['chg',i18t('Code khi giá trị đổi'),'val','int(p)']],slv:[['chg',i18t('Code khi giá trị đổi'),'val','int(p)']],joy:[['move',i18t('Code khi di chuyển'),'jx, jy, spd','*map(int,p.split(","))']],
 dp:[['U',i18t('Code khi nhấn lên')],['D',i18t('Code khi nhấn xuống')],['L',i18t('Code khi nhấn trái')],['R',i18t('Code khi nhấn phải')],['S',i18t('Code khi nhả')]],
 abcd:[['a',i18t('Code khi nhấn A')],['b',i18t('Code khi nhấn B')],['c',i18t('Code khi nhấn C')],['d',i18t('Code khi nhấn D')],['S',i18t('Code khi nhả')]]};
function ctxMenu(w,ev){showMenu([...EV[w.type].map(([k,t])=>[t,()=>openEd(w,k,t)]),
 [i18t('Đổi tên'),()=>askName(i18t('Đổi tên thành phần'),w.label,v=>{w.label=v;renderDash()})],
 [i18t('Xoá'),()=>{W=W.filter(x=>x!==w);renderDash();gen()},'del']],ev.clientX,ev.clientY)}
function openEd(w,k,t){$('edT').textContent=w.label+' - '+t;$('ed').style.display='block';
 if(!ed)ed=Blockly.inject('edW',{toolbox:edBox(TOOLBOX),theme:THEME,renderer:'zelos',media:'./vendor/blockly/media/',grid:{spacing:24,length:3,colour:'#e2e8f0',snap:true},move:{scrollbars:false,drag:true,wheel:true},zoom:{controls:true,wheel:true,minScale:.5,maxScale:2},trashcan:true});
 Blockly.svgResize(ed);ed.clear();const s=(w.code&&w.code[k])?w.code[k]:(DEFB[w.type]&&DEFB[w.type][k]&&W.find(x=>x.type===w.type)===w?DEFB[w.type][k]:null);if(s&&s.blocks)Blockly.serialization.workspaces.load(s,ed);
 cur=ed;edTarget=[w,k];layoutDash();setTimeout(()=>Blockly.svgResize(ed),30)}
$('edOk').onclick=()=>{const[w,k]=edTarget;(w.code=w.code||{})[k]=ed.getAllBlocks(false).length?Blockly.serialization.workspaces.save(ed):{empty:1};
 $('ed').style.display='none';ed.getToolbox().clearSelection();cur=ws;layoutDash();gen()};
const NAMES={btn:i18t('Nút nhấn'),sw:i18t('Công tắc'),sl:i18t('Thanh trượt'),slv:i18t('Thanh dọc'),joy:'Joystick',dp:i18t('Nút điều hướng'),abcd:i18t('Nút A B C D')};
const cmd=c=>c&&guard(()=>send(c+'\n'))();
function renderDash(){W.forEach(w=>{if(w.type==='joy'||w.type==='dp'||w.type==='abcd')w.w=w.h=Math.max(w.w,w.h)});dash.querySelectorAll('.w').forEach(x=>x.remove());dash.classList.toggle('edit',!run);$('add').style.display=run?'none':'block';
 W.forEach(w=>{const cmd=c=>guard(()=>send(w.id+':'+c+'\n'))();const e=document.createElement('div');e.className='w'+((w.h>w.w||w.type==='slv')?' v':'');
  Object.assign(e.style,{left:w.x+'px',top:w.y+'px',width:w.w+'px',height:w.h+'px',resize:(run||w.type==='joy'||w.type==='dp'||w.type==='abcd')?'none':'both'});
  if(w.type!=='btn'){const sm=document.createElement('small');sm.textContent=w.label==null?'':String(w.label);e.appendChild(sm)}
  if(w.type==='btn'){const b=document.createElement('button');b.className='btn';b.textContent=w.label;
   b.onpointerdown=()=>cmd(w.cmd);b.onpointerup=b.onpointerleave=()=>cmd(w.up);e.appendChild(b)}
  if(w.type==='sw'){const s=document.createElement('div');s.className='sw';s.innerHTML='<i></i>';s.onclick=()=>{s.classList.toggle('on');cmd(s.classList.contains('on')?w.cmd:w.up)};e.appendChild(s)}
  if(w.type==='sl'||w.type==='slv'){const r=document.createElement('input');r.type='range';r.min=0;r.max=100;r.value=0;r.oninput=()=>cmd(w.cmd+r.value);e.appendChild(r)}
  if(w.type==='joy'){const jw=document.createElement('div');jw.className='jw';
   const ns='http://www.w3.org/2000/svg',sv=document.createElementNS(ns,'svg'),dots=[];sv.setAttribute('viewBox','0 0 100 100');
   for(let i=0;i<9;i++){const a=(148-98/8*i)*Math.PI/180,c=document.createElementNS(ns,'circle');   /* 9 chấm trên cung tròn, nhỏ dần về một đầu */
    c.setAttribute('cx',50+46*Math.cos(a));c.setAttribute('cy',50-46*Math.sin(a));c.setAttribute('r',1.1+i*.43);c.setAttribute('fill','#94a3b8');sv.appendChild(c);dots.push(c)}
   const lit=v=>dots.forEach((c,i)=>c.setAttribute('fill',v>i*100/9?'#f97316':'#94a3b8'));
   const j=document.createElement('div');j.className='joy';const k=document.createElement('i');
   k.innerHTML='<svg viewBox="0 0 100 100"><path fill="#2a3b5c" d="M50 12L62 24H38zM50 88L62 76H38zM12 50L24 38V62zM88 50L76 38V62z"/><circle cx="50" cy="50" r="6" fill="#d6e8f2"/></svg>';
   j.appendChild(k);jw.append(sv,j);let t=0;
   const mv=ev=>{const r=j.getBoundingClientRect(),R=r.width/2,L=R*.6;let dx=ev.clientX-r.left-R,dy=ev.clientY-r.top-R;const d=Math.hypot(dx,dy);if(d>L){dx*=L/d;dy*=L/d}
    const x=Math.round(dx/L*100),y=Math.round(-dy/L*100),v=Math.min(100,Math.round(Math.hypot(dx,dy)/L*100));   /* càng ra rìa càng nhanh */
    k.style.left=(50+dx/R*50-22)+'%';k.style.top=(50+dy/R*50-22)+'%';lit(v);
    if(Date.now()-t>80){t=Date.now();cmd(w.cmd+x+','+y+','+v)}};
   j.onpointerdown=ev=>{j.setPointerCapture(ev.pointerId);mv(ev);j.onpointermove=mv};
   j.onpointerup=()=>{j.onpointermove=null;k.style.left=k.style.top='28%';lit(0);cmd(w.cmd+'0,0,0')};e.appendChild(jw)}
  if(w.type==='dp'||w.type==='abcd'){const g=document.createElement('div');g.className='dp';const cs=w.cmd.split(',');
   [[0,'1/2'],[1,'3/2'],[2,'2/1'],[3,'2/3']].forEach(([i,pos])=>{const b=document.createElement('button');const[r,c]=pos.split('/');b.style.gridRow=r;b.style.gridColumn=c;if(w.type==='abcd'){b.textContent=cs[i].toUpperCase();b.style.cssText+=';color:#fff;font-weight:700;font-size:22px;border-radius:50%'}
    b.onpointerdown=()=>cmd(cs[i]);b.onpointerup=b.onpointerleave=()=>cmd(w.up);g.appendChild(b)});e.appendChild(g)}
  e.onpointerdown=ev=>{if(run||(ev.offsetX>e.clientWidth-20&&ev.offsetY>e.clientHeight-20))return;const ox=ev.clientX-w.x,oy=ev.clientY-w.y;e.setPointerCapture(ev.pointerId);
   e.onpointermove=m=>{w.x=Math.round(Math.max(0,m.clientX-ox)/20)*20;w.y=Math.round(Math.max(0,m.clientY-oy)/20)*20;e.style.left=w.x+'px';e.style.top=w.y+'px'};e.onpointerup=()=>{e.onpointermove=null;saveAuto()}};
  if(w.type==='joy'||w.type==='dp'||w.type==='abcd'){   /* hình vuông: tay nắm riêng ở góc dưới phải, bám theo mốc lưới */
   if(!run){const rz=document.createElement('div');rz.className='rz';
    rz.onpointerdown=ev=>{ev.stopPropagation();ev.preventDefault();rz.setPointerCapture(ev.pointerId);const x0=ev.clientX,y0=ev.clientY,s0=w.w;
     rz.onpointermove=m=>{const z=Math.max(120,Math.round((s0+((m.clientX-x0)+(m.clientY-y0))/2)/20)*20);w.w=w.h=z;e.style.width=e.style.height=z+'px'};
     rz.onpointerup=()=>{rz.onpointermove=null;saveAuto()}};e.appendChild(rz)}}
  else new ResizeObserver(()=>{if(run||!e.clientWidth)return;w.w=e.offsetWidth;w.h=e.offsetHeight;e.classList.toggle('v',w.type==='slv'||w.h>w.w)}).observe(e);
  e.oncontextmenu=ev=>{ev.preventDefault();if(run)return;return ctxMenu(w,ev)};e.ondblclick=ev=>{if(!run)ctxMenu(w,ev)};   /* chạm đúp để mở menu trên cảm ứng */
  dash.appendChild(e)});saveAuto()}
const SV=x=>'<svg viewBox="0 0 80 80">'+x+'</svg>',K='<rect fill="#111c2b" rx="6" ';
const THUMB={btn:SV('<rect x="6" y="22" width="68" height="36" rx="18" fill="#0284c7" stroke="#38bdf8" stroke-width="4"/>'),
 sw:SV('<rect x="12" y="28" width="56" height="26" rx="13" fill="#94a3b8"/><circle cx="25" cy="41" r="10" fill="#fff"/>'),
 sl:SV('<rect x="8" y="37" width="64" height="6" rx="3" fill="#94a3b8"/><rect x="34" y="27" width="12" height="26" rx="4" fill="#0ea5e9"/>'),
 slv:SV('<rect x="37" y="8" width="6" height="64" rx="3" fill="#94a3b8"/><rect x="27" y="34" width="26" height="12" rx="4" fill="#0ea5e9"/>'),
 joy:SV('<circle cx="40" cy="40" r="34" fill="#111c2b"/><circle cx="40" cy="40" r="15" fill="#aab4bc"/>'),
 abcd:SV('<circle cx="40" cy="40" r="36" fill="#cbd5e1"/><circle cx="40" cy="16" r="11" fill="#111c2b"/><circle cx="40" cy="64" r="11" fill="#111c2b"/><circle cx="16" cy="40" r="11" fill="#111c2b"/><circle cx="64" cy="40" r="11" fill="#111c2b"/>'),
 dp:SV('<circle cx="40" cy="40" r="36" fill="#cbd5e1"/>'+K+'x="28" y="6" width="24" height="26"/>'+K+'x="28" y="48" width="24" height="26"/>'+K+'x="6" y="28" width="26" height="24"/>'+K+'x="48" y="28" width="26" height="24"/>')};
$('add').onclick=()=>{const p=$('pick');p.innerHTML='';Object.keys(THUMB).forEach(t=>{const b=document.createElement('button');b.title=NAMES[t];b.innerHTML=THUMB[t];
 b.onclick=()=>{p.style.display='none';W.push({id:'w'+(++wid),type:t,...DEF[t],code:{},x:100+W.length*20,y:80+W.length*20});renderDash()};p.appendChild(b)});p.style.display='grid'};
let dashLoading=false;
async function startDashProgram(){
 if(!run||!via||dashLoading)return;
 const code=$('py').value;
 if(!code.trim())throw new Error(i18t('Chưa có chương trình. Hãy tạo block hoặc nhập mã Python trước.'));
 dashLoading=true;
 try{
  log(i18t('\n[Đang khởi chạy chương trình điều khiển trên ESP32…]\n'));
  await runCode(code,false);
  if(run)log(i18t('[ESP32 đã sẵn sàng nhận sự kiện điều khiển]\n'));
 }finally{dashLoading=false}
}
$('dPlay').onclick=guard(async()=>{
 run=!run;
 $('dPlay').textContent=run?'■':'▶';
 $('dPlay').classList.toggle('on',run);
 renderDash();
 if(run){
  if(via==='usb'||via==='ble')await startDashProgram();
  else log(i18t('\n[Đang ở chế độ điều khiển. Hãy kết nối ESP32 để bắt đầu]\n'));
 }else log(i18t('\n[Đã thoát chế độ điều khiển; chương trình trên ESP32 không bị dừng]\n'));
});
let M='b';
function layoutDash(){$('main').classList.toggle('dm',M!=='b'&&$('ed').style.display!=='block')}
function mode(m){M=m;if(m==='a')aiEnsureInit();$('top').classList.toggle('top-compact',m==='d'||m==='i'||m==='a');dash.classList.toggle('show',m==='d');$('iot').classList.toggle('show',m==='i');$('aiStudio').classList.toggle('show',m==='a');$('pyv').classList.toggle('show',m==='p');$('runControls').hidden=!(m==='b'||m==='p');
 ['b','p','d','i','a'].forEach(k=>$('m'+k.toUpperCase()).classList.toggle('on',k===m));
 try{if(Blockly.WidgetDiv)Blockly.WidgetDiv.hide();if(Blockly.DropDownDiv)Blockly.DropDownDiv.hideWithoutAnimation()}catch(e){dwarn(e)}
 Blockly.hideChaff();   /* đóng hộp chọn, menu, flyout nằm ngoài vùng Blockly */
 ws.getInjectionDiv().style.visibility=m==='b'?'visible':'hidden';
 if(m==='b'){
  const svg=ws.getParentSvg();
  if(svg)svg.querySelectorAll('.blocklyZoom,.blocklyTrash').forEach(el=>{
   el.style.visibility='visible';el.style.opacity='1';el.style.pointerEvents='auto';
  });
 }
 if(m!=='b')ws.getToolbox().clearSelection();
 layoutDash();if(m==='b')setTimeout(()=>Blockly.svgResize(ws),30)}
['b','p','d','i','a'].forEach(k=>$('m'+k.toUpperCase()).onclick=()=>mode(k));

