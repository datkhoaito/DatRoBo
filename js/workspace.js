const ws=Blockly.inject('blk',{toolbox:TOOLBOX,theme:THEME,renderer:'zelos',media:(window.__vendorMissing?'https://cdn.jsdelivr.net/npm/blockly@10.4.3/media/':'./vendor/blockly/media/'),
 grid:{spacing:24,length:3,colour:'#e2e8f0',snap:true},move:{scrollbars:false,drag:true,wheel:true},zoom:{controls:true,wheel:true,minScale:.5,maxScale:2},trashcan:true});
cur=ws;
// Xoá block khi kéo thả từ workspace về cột danh mục bên trái.
// Blockly đặt ID của block trên thuộc tính `id` của SVG group `.blocklyDraggable`.
let pendingBlockDrop=null;
const dragDeleteHint=document.createElement('div');
dragDeleteHint.id='dragDeleteHint';
dragDeleteHint.innerHTML=i18t('<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3m3 0-1 13H7L6 7m4 4v5m4-5v5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg><span>Thả để xoá</span>');
document.body.appendChild(dragDeleteHint);
const setDeleteHint=(show,rect)=>{
 if(show&&rect){
  dragDeleteHint.style.left=(rect.left+rect.width/2)+'px';
  dragDeleteHint.style.top=(rect.top+rect.height-42)+'px';
  dragDeleteHint.classList.add('active');
 }else dragDeleteHint.classList.remove('active');
};
document.addEventListener('pointerdown',e=>{
 const node=e.target&&e.target.closest?e.target.closest('.blocklyDraggable'):null;
 if(!node){pendingBlockDrop=null;return;}
 const id=node.getAttribute('data-id')||node.id||node.dataset?.id||null;
 pendingBlockDrop=id?{id,x:e.clientX,y:e.clientY,moved:false}:null;
},true);
document.addEventListener('pointermove',e=>{
 if(!pendingBlockDrop)return;
 if(Math.hypot(e.clientX-pendingBlockDrop.x,e.clientY-pendingBlockDrop.y)>10)pendingBlockDrop.moved=true;
 const area=$('cats').getBoundingClientRect();
 const over=pendingBlockDrop.moved&&e.clientX>=area.left&&e.clientX<=area.right&&e.clientY>=area.top&&e.clientY<=area.bottom;
 setDeleteHint(over,area);
},true);
document.addEventListener('pointerup',e=>{
 const drag=pendingBlockDrop;
 pendingBlockDrop=null;
 setDeleteHint(false);
 if(!drag||!drag.moved)return;
 const p={x:e.clientX,y:e.clientY};
 requestAnimationFrame(()=>{
  const area=$('cats').getBoundingClientRect();
  if(p.x<area.left||p.x>area.right||p.y<area.top||p.y>area.bottom)return;
  const block=ws.getBlockById(drag.id);
  if(!block||block.isShadow())return;
  try{
   /* dispose(false): xoá cả block được kéo lẫn toàn bộ các block nối phía dưới nó
      (đúng những gì người dùng đang kéo). dispose(true) chỉ xoá 1 block rồi nối lại chồng. */
   Blockly.Events.setGroup(true);
   try{block.dispose(false)}finally{Blockly.Events.setGroup(false)}
   try{Blockly.hideChaff();if(Blockly.WidgetDiv)Blockly.WidgetDiv.hide()}catch(e){dwarn(e)}
   gen();
   saveAuto();
  }catch(err){console.warn(i18t('Không thể xoá block:'),err)}
 });
},true);
document.addEventListener('pointercancel',()=>{pendingBlockDrop=null;setDeleteHint(false)},true);
if(matchMedia('(max-width: 1024px)').matches){try{ws.setScale(0.78)}catch(e){dwarn(e)}}
addEventListener('resize',()=>{try{Blockly.svgResize(ws);if(ed)Blockly.svgResize(ed)}catch(e){dwarn(e)} });
if(matchMedia('(max-width: 1024px)').matches && screen.orientation && screen.orientation.lock){screen.orientation.lock('landscape').catch(dwarn);}
/* Dựng lại cột danh mục + toolbox (gọi lại khi thêm/xoá thư viện) */
let ADVOPEN=false;
function buildCats(){TOOLBOX=tbx();ws.updateToolbox(TOOLBOX);if(ed)ed.updateToolbox(edBox(TOOLBOX));$('cats').innerHTML='';let box;const nB=CATS.length;
 ALL().forEach((c,i)=>{
  if(i===nB+1){const t=document.createElement('button');t.style.background='#4c3f91';t.className='advt';box=document.createElement('div');
   const show=()=>{t.textContent=(ADVOPEN?'▾ ':'▸ ')+i18t('Nâng cao');box.style.display=ADVOPEN?'block':'none'};t.onclick=()=>{ADVOPEN=!ADVOPEN;show()};$('cats').append(t,box);show()}
  const b=document.createElement('button');b.textContent=c[0];b.style.background=c[1];
  b.onclick=()=>{const t=cur.getToolbox();document.querySelectorAll('#cats button').forEach(x=>x.classList.remove('sel'));
   if(b.dataset.o){t.clearSelection();b.dataset.o='';return}
   document.querySelectorAll('#cats button').forEach(x=>x.dataset.o='');t.selectItemByPosition(i);b.dataset.o=1;b.classList.add('sel')};
  (i>nB&&i<=nB+ADV.length?box:$('cats')).appendChild(b)});
 const l=document.createElement('button');l.textContent=i18t('+ Thư viện');l.style.background='#6b7280';l.style.marginTop='12px';l.onclick=openLib;$('cats').appendChild(l)}
