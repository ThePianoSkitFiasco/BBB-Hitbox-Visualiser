let img=null,imgDataUrl=null,imgFileName='spritesheet',frameW=101,frameH=101,frames=[];
let hitboxes={},pushboxes={},attackboxes={},currentFrame=0,onionOn=false,mirrorOn=false,currentTool='hitbox',scale=3;
let clipboard=null,undoStack=[],redoStack=[],mobileUI=false;
let interactMode='idle',selectedBox=null,drawStart={x:0,y:0},drawCurrent={x:0,y:0},dragOrigin=null,resizeHandle=null,resizeOrigin=null;
const AUTOSAVE_KEY='bbb_hitbox_autosave',MOBILE_UI_KEY='bbb_hitbox_mobile_ui',HANDLE_R=5,MIN_BOX=4,MAX_HISTORY=60;
const $=id=>document.getElementById(id);
const dropzone=$('dropzone'),fileInput=$('fileInput'),setupRow=$('setupRow'),mainUI=$('mainUI'),canvas=$('spriteCanvas'),ctx=canvas.getContext('2d'),onionCanvas=$('onionCanvas'),octx=onionCanvas.getContext('2d'),frameStrip=$('frameStrip'),canvasWrap=document.querySelector('.canvas-wrap');
const BOX_TYPES={
  hitbox:{label:'Hurtbox',plural:'Hurtboxes',store:()=>hitboxes,setStore:v=>hitboxes=v,stroke:'#ff4444',fill:'rgba(255,68,68,.15)',onion:'#ff8888',drawPreview:'#00ff88',activeClass:'active-hitbox',buttonId:'toolHitbox',statPrefix:'H',statLabel:'Hurt',exportKey:'hitbox',markerClass:'has-hit'},
  pushbox:{label:'Pushbox',plural:'Pushboxes',store:()=>pushboxes,setStore:v=>pushboxes=v,stroke:'#00aaee',fill:'rgba(0,170,238,.15)',onion:'#88ddff',drawPreview:'#00ddff',activeClass:'active-pushbox',buttonId:'toolPushbox',statPrefix:'P',statLabel:'Push',exportKey:'pushbox',markerClass:'has-push'},
  attackbox:{label:'Attack Box',plural:'Attack Boxes',store:()=>attackboxes,setStore:v=>attackboxes=v,stroke:'#ffaa00',fill:'rgba(255,170,0,.15)',onion:'#ffcc66',drawPreview:'#ffaa00',activeClass:'active-attackbox',buttonId:'toolAttackbox',statPrefix:'A',statLabel:'Attack',exportKey:'attackbox',markerClass:'has-attack'}
};
const BOX_TYPE_ORDER=['hitbox','pushbox','attackbox'];
const BOTH_BOX_TYPES=['hitbox','pushbox'];
function boxType(kind){return BOX_TYPES[kind]}
function getBox(kind,frame=currentFrame){return boxType(kind)?.store()[frame]||null}
function setBox(kind,frame,box){boxType(kind).store()[frame]=box}
function deleteBox(kind,frame=currentFrame){delete boxType(kind).store()[frame]}
function clearAllBoxes(){BOX_TYPE_ORDER.forEach(kind=>boxType(kind).setStore({}))}
function boxesForFrame(frame=currentFrame){return BOX_TYPE_ORDER.map(kind=>[kind,getBox(kind,frame)])}

function applyMobileUI(){
  document.body.classList.toggle('mobile-ui',mobileUI);
  $('mobileUIToggle').className='btn mobile-ui-toggle'+(mobileUI?' active':'');
  $('mobileUIToggle').textContent='Toggle Mobile UI';
  $('mobileUIToggle').setAttribute('aria-pressed',mobileUI?'true':'false');
  if(frames.length)selectFrame(currentFrame);
}
$('mobileUIToggle').addEventListener('click',()=>{
  mobileUI=!mobileUI;
  localStorage.setItem(MOBILE_UI_KEY,mobileUI?'1':'0');
  applyMobileUI();
});

const statDefs=[['Frame','statFrame','']].concat(BOX_TYPE_ORDER.flatMap(kind=>{
  const t=boxType(kind),p=t.statPrefix;
  return[['X','x'],['Y','y'],['W','w'],['H','h']].map(([label,prop])=>[`${t.statLabel} ${label}`,'stat'+p+label,kind,prop]);
}));
statDefs.forEach(([label,id,kind])=>{
  const d=document.createElement('div');
  d.className='stat '+(kind||'');
  d.innerHTML='<div class="stat-label">'+label+'</div><div class="stat-value" id="'+id+'">-</div>';
  $('statsRow').appendChild(d);
});

function setStatus(msg,type=''){
  const el=$('statusMsg');
  el.textContent=msg;
  el.className='status-msg'+(type?' '+type:'');
  if(type){clearTimeout(el._t);el._t=setTimeout(()=>{el.textContent='Saved in this browser automatically';el.className='status-msg'},2800)}
}
function clone(v){return JSON.parse(JSON.stringify(v))}
function takeSnapshot(){return{hitboxes:clone(hitboxes),pushboxes:clone(pushboxes),attackboxes:clone(attackboxes),currentFrame}}
function pushHistory(){undoStack.push(takeSnapshot());if(undoStack.length>MAX_HISTORY)undoStack.shift();redoStack=[];updateHistoryButtons()}
function updateHistoryButtons(){$('undoBtn').disabled=!undoStack.length;$('redoBtn').disabled=!redoStack.length}
function applySnapshot(snap){
  hitboxes=clone(snap.hitboxes);pushboxes=clone(snap.pushboxes);attackboxes=clone(snap.attackboxes||{});currentFrame=snap.currentFrame;
  clearSelection();drawFrame();buildStrip();updateStats();if(onionOn)drawOnion();autosave();updateHistoryButtons();
}
function doUndo(){if(!undoStack.length)return;redoStack.push(takeSnapshot());applySnapshot(undoStack.pop())}
function doRedo(){if(!redoStack.length)return;undoStack.push(takeSnapshot());applySnapshot(redoStack.pop())}
$('undoBtn').addEventListener('click',doUndo);$('redoBtn').addEventListener('click',doRedo);
function setTool(kind){if(!boxType(kind))return;currentTool=kind;applyToolState();autosave()}
function stepFrame(delta){if(!frames.length)return;selectFrame(Math.max(0,Math.min(frames.length-1,currentFrame+delta)))}
function currentSelectedBox(){
  if(!selectedBox)return null;
  const b=getBox(selectedBox.kind);
  return b?b:null;
}
function deleteSelectedBox(){
  if(!selectedBox)return;
  const kind=selectedBox.kind,b=currentSelectedBox();if(!b)return;
  pushHistory();deleteBox(kind);
  clearSelection();drawFrame();updateStats();buildStrip();autosave();setStatus(`${boxType(kind).label} deleted`,'ok');
}
function nudgeSelectedBox(dx,dy){
  const b=currentSelectedBox();if(!b)return;
  const nx=Math.max(0,Math.min(frameW-b.w,b.x+dx)),ny=Math.max(0,Math.min(frameH-b.h,b.y+dy));
  if(nx===b.x&&ny===b.y)return;
  pushHistory();b.x=nx;b.y=ny;drawFrame();updateStats();autosave();
}
function pasteCurrentFrame(){
  if(!applyPaste(currentFrame))return;
  clearSelection();drawFrame();updateStats();buildStrip();autosave();setStatus('Pasted onto this frame','ok');
}
function copyShortcut(){
  if(selectedBox){copyBox(selectedBox.kind);return}
  copyBox('both');
}
document.addEventListener('keydown',e=>{
  const tag=document.activeElement?.tagName?.toLowerCase();
  if(tag==='input'||tag==='textarea'||tag==='select'||document.activeElement?.isContentEditable)return;
  const mod=e.ctrlKey||e.metaKey;
  if(mod&&e.key==='z'&&!e.shiftKey){e.preventDefault();doUndo();return}
  if(mod&&(e.key==='y'||(e.key==='z'&&e.shiftKey))){e.preventDefault();doRedo();return}
  if(mod||e.altKey)return;
  const key=e.key.toLowerCase();
  if(key==='a'){e.preventDefault();stepFrame(-1);return}
  if(key==='d'){e.preventDefault();stepFrame(1);return}
  if(e.key==='1'){e.preventDefault();setTool('hitbox');return}
  if(e.key==='2'){e.preventDefault();setTool('pushbox');return}
  if(e.key==='3'){e.preventDefault();setTool('attackbox');return}
  if(e.key==='Delete'){e.preventDefault();deleteSelectedBox();return}
  if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key)){
    e.preventDefault();const n=e.shiftKey?5:1;
    if(e.key==='ArrowLeft')nudgeSelectedBox(-n,0);
    if(e.key==='ArrowRight')nudgeSelectedBox(n,0);
    if(e.key==='ArrowUp')nudgeSelectedBox(0,-n);
    if(e.key==='ArrowDown')nudgeSelectedBox(0,n);
    return;
  }
  if(key==='c'){e.preventDefault();copyShortcut();return}
  if(key==='v'){e.preventDefault();pasteCurrentFrame();return}
  if(key==='o'){e.preventDefault();onionOn=!onionOn;applyToolState();if(onionOn)drawOnion();else onionCanvas.style.display='none';autosave();return}
  if(key==='m'){e.preventDefault();mirrorOn=!mirrorOn;applyToolState();drawFrame();autosave()}
});

function buildProjectData(){return{version:1,imgDataUrl,imgFileName,frameW,frameH,hitboxes:clone(hitboxes),pushboxes:clone(pushboxes),attackboxes:clone(attackboxes),currentFrame,onionOn,mirrorOn,currentTool}}
function autosave(){if(!img)return;try{localStorage.setItem(AUTOSAVE_KEY,JSON.stringify(buildProjectData()))}catch(e){}}
function restoreFromData(data){
  return new Promise((resolve,reject)=>{
    if(!data?.imgDataUrl){reject('No image data');return}
    imgDataUrl=data.imgDataUrl;imgFileName=data.imgFileName||'spritesheet';frameW=data.frameW||101;frameH=data.frameH||101;
    hitboxes=data.hitboxes||{};pushboxes=data.pushboxes||{};attackboxes=data.attackboxes||{};onionOn=!!data.onionOn;mirrorOn=!!data.mirrorOn;currentTool=boxType(data.currentTool)?data.currentTool:'hitbox';
    undoStack=[];redoStack=[];clipboard=null;updateHistoryButtons();
    const i=new Image();
    i.onload=()=>{img=i;dropzone.style.display='none';setupRow.style.display='flex';$('frameW').value=frameW;$('frameH').value=frameH;sliceFrames(false);applyToolState();selectFrame(Math.min(data.currentFrame||0,frames.length-1));resolve()};
    i.onerror=()=>reject('Image failed to load');i.src=imgDataUrl;
  });
}
function applyToolState(){
  BOX_TYPE_ORDER.forEach(kind=>{
    const t=boxType(kind),btn=$(t.buttonId);
    if(btn)btn.className='btn'+(currentTool===kind?' '+t.activeClass:'');
  });
  $('onionToggle').className='btn'+(onionOn?' active-onion':'');$('onionToggle').textContent=onionOn?'Onion skin: on':'Onion skin';
  $('mirrorToggle').className='btn'+(mirrorOn?' active-mirror':'');$('mirrorToggle').textContent=mirrorOn?'Mirror: on':'Mirror';
}
window.addEventListener('DOMContentLoaded',()=>{
  mobileUI=localStorage.getItem(MOBILE_UI_KEY)==='1';applyMobileUI();
  if(localStorage.getItem(AUTOSAVE_KEY)){$('restoreSessionBtn').style.display='inline-block';setStatus('You have a saved session - click Restore Last Session','warn')}
});
$('restoreSessionBtn').addEventListener('click',async()=>{try{await restoreFromData(JSON.parse(localStorage.getItem(AUTOSAVE_KEY)));$('restoreSessionBtn').style.display='none';setStatus('Last session restored','ok')}catch(e){setStatus('Could not restore session','warn')}});
$('saveProjectBtn').addEventListener('click',()=>{
  if(!img){setStatus('Nothing to save yet - load a spritesheet first','warn');return}
  const blob=new Blob([JSON.stringify(buildProjectData(),null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');
  a.href=url;a.download=imgFileName.replace(/\.[^.]+$/,'')+'-hurtboxes.json';a.click();URL.revokeObjectURL(url);setStatus('Project saved as a file','ok');
});
$('loadProjectBtn').addEventListener('click',()=>$('loadProjectInput').click());
$('loadProjectInput').addEventListener('change',async e=>{const file=e.target.files[0];if(!file)return;try{await restoreFromData(JSON.parse(await file.text()));autosave();setStatus('Project loaded','ok')}catch(err){setStatus('Could not load that file','warn')}e.target.value=''});
$('importConfigBtn').addEventListener('click',()=>$('importConfigInput').click());
$('importConfigInput').addEventListener('change',async e=>{const file=e.target.files[0];if(!file)return;try{importBoxConfig(await file.text())}catch(err){setStatus(err?.message||'Could not read that config file','warn')}e.target.value=''});

function parseBoxConfigText(text){
  try{return JSON.parse(text)}catch(e){}
  const match=text.match(/const\s+spriteConfig\s*=\s*({[\s\S]*?});?\s*$/);
  if(!match)throw new Error('That file does not look like a box config');
  const jsonish=match[1]
    .replace(/([{,]\s*)([A-Za-z_]\w*|\d+)\s*:/g,'$1"$2":')
    .replace(/,\s*([}\]])/g,'$1');
  try{return JSON.parse(jsonish)}catch(e){throw new Error('Could not read that config file')}
}
function cleanImportedBox(box){
  if(!box||typeof box!=='object')return null;
  const x=Number(box.x),y=Number(box.y),w=Number(box.w),h=Number(box.h);
  if(!Number.isFinite(x)||!Number.isFinite(y)||!Number.isFinite(w)||!Number.isFinite(h)||w<=0||h<=0)return null;
  return{x:Math.max(0,Math.min(frameW-MIN_BOX,Math.round(x))),y:Math.max(0,Math.min(frameH-MIN_BOX,Math.round(y))),w:Math.max(MIN_BOX,Math.round(w)),h:Math.max(MIN_BOX,Math.round(h))};
}
function fitImportedBox(box){
  if(!box)return null;
  box.w=Math.min(box.w,frameW-box.x);box.h=Math.min(box.h,frameH-box.y);
  return box.w>=MIN_BOX&&box.h>=MIN_BOX?box:null;
}
function importBoxConfig(text){
  if(!frames.length)throw new Error('Load and slice a spritesheet first');
  const data=parseBoxConfigText(text);
  if(!data||typeof data!=='object'||!data.frames||typeof data.frames!=='object')throw new Error('That file does not look like a box config');
  const importedStores=Object.fromEntries(BOX_TYPE_ORDER.map(kind=>[kind,{}]));let imported=0,skipped=0;
  const frameCountMismatch=Number.isFinite(Number(data.totalFrames))&&Number(data.totalFrames)!==frames.length;
  Object.entries(data.frames).forEach(([frameKey,boxData])=>{
    const i=Number(frameKey);
    if(!Number.isInteger(i)||i<0||i>=frames.length){skipped++;return}
    if(!boxData||typeof boxData!=='object')return;
    BOX_TYPE_ORDER.forEach(kind=>{
      const b=fitImportedBox(cleanImportedBox(boxData[boxType(kind).exportKey]));
      if(b){importedStores[kind][i]=b;imported++}
    });
  });
  if(!imported)throw new Error(skipped?'No matching frames found in that config':'That file does not look like a box config');
  pushHistory();BOX_TYPE_ORDER.forEach(kind=>boxType(kind).setStore(importedStores[kind]));clearSelection();
  currentFrame=Math.min(currentFrame,frames.length-1);drawFrame();buildStrip();updateStats();if(onionOn)drawOnion();autosave();
  const msg=skipped?'Boxes imported. Some frames were skipped because they do not exist in this sheet':frameCountMismatch?'Boxes imported. Frame counts did not match this sheet':'Boxes imported';
  setStatus(msg,skipped||frameCountMismatch?'warn':'ok');
}

dropzone.addEventListener('click',()=>fileInput.click());
dropzone.addEventListener('dragover',e=>{e.preventDefault();dropzone.classList.add('drag-over')});
dropzone.addEventListener('dragleave',()=>dropzone.classList.remove('drag-over'));
dropzone.addEventListener('drop',e=>{e.preventDefault();dropzone.classList.remove('drag-over');loadFile(e.dataTransfer.files[0])});
fileInput.addEventListener('change',e=>loadFile(e.target.files[0]));
function loadFile(file){
  if(!file)return;imgFileName=file.name;
  const reader=new FileReader();
  reader.onload=ev=>{imgDataUrl=ev.target.result;img=new Image();img.onload=()=>{dropzone.style.display='none';setupRow.style.display='flex';$('frameW').value=frameW;$('frameH').value=frameH};img.src=imgDataUrl};
  reader.readAsDataURL(file);
}
function sliceFrames(resetBoxes=true){
  frameW=parseInt($('frameW').value)||101;frameH=parseInt($('frameH').value)||101;frames=[];
  if(resetBoxes){clearAllBoxes();undoStack=[];redoStack=[];clipboard=null;updateHistoryButtons()}
  const cols=Math.floor(img.naturalWidth/frameW),rows=Math.floor(img.naturalHeight/frameH);
  for(let r=0;r<rows;r++)for(let c=0;c<cols;c++)frames.push({col:c,row:r});
  if(!frames.length){alert('No frames found - check your frame dimensions');return false}
  mainUI.style.display='block';clearSelection();buildStrip();autosave();return true;
}
$('sliceBtn').addEventListener('click',()=>{if(sliceFrames(true))selectFrame(0)});

function buildStrip(){
  frameStrip.innerHTML='';
  frames.forEach((f,i)=>{
    const wrap=document.createElement('div');wrap.className=thumbClass(i);
    const c=document.createElement('canvas');c.width=frameW;c.height=frameH;
    const cx=c.getContext('2d');cx.imageSmoothingEnabled=false;cx.drawImage(img,f.col*frameW,f.row*frameH,frameW,frameH,0,0,frameW,frameH);
    const num=document.createElement('div');num.className='frame-num';num.textContent=i;
    wrap.append(c,num);wrap.addEventListener('click',()=>selectFrame(i));frameStrip.appendChild(wrap);
  });
}
function thumbClass(i){
  return 'frame-thumb'+(i===currentFrame?' selected':'')+BOX_TYPE_ORDER.map(kind=>getBox(kind,i)?' '+boxType(kind).markerClass:'').join('');
}
function updateStripSelection(){document.querySelectorAll('.frame-thumb').forEach((t,i)=>t.className=thumbClass(i))}
function selectFrame(i){
  currentFrame=i;clearSelection();$('statFrame').textContent=i;
  const canvasLimit=mobileUI?Math.min(480,Math.max(220,canvasWrap.clientWidth-18,window.innerWidth-40)):480;
  const maxScale=Math.min(Math.floor(canvasLimit/frameW),Math.floor(canvasLimit/frameH));
  scale=Math.max(1,Math.min(maxScale,5));canvas.width=frameW*scale;canvas.height=frameH*scale;onionCanvas.width=canvas.width;onionCanvas.height=canvas.height;
  drawFrame();updateStripSelection();updateStats();if(onionOn)drawOnion();autosave();
}
window.addEventListener('resize',()=>{if(frames.length)selectFrame(currentFrame)});

function clearSelection(){selectedBox=null;interactMode='idle'}
function getHandles(b){const x=b.x*scale,y=b.y*scale,w=b.w*scale,h=b.h*scale;return{nw:{x,y},ne:{x:x+w,y},sw:{x,y:y+h},se:{x:x+w,y:y+h}}}
function hitHandle(b,cx,cy){for(const[name,pt]of Object.entries(getHandles(b)))if(Math.abs(cx-pt.x)<=HANDLE_R+2&&Math.abs(cy-pt.y)<=HANDLE_R+2)return name;return null}
function hitBox(b,cx,cy){return cx>=b.x*scale&&cx<=(b.x+b.w)*scale&&cy>=b.y*scale&&cy<=(b.y+b.h)*scale}
function canvasPos(e){const r=canvas.getBoundingClientRect();return{x:e.clientX-r.left,y:e.clientY-r.top}}
function spritePos(cx,cy){return{x:Math.floor(cx/scale),y:Math.floor(cy/scale)}}
function getDrawRect(){return{x:Math.min(drawStart.x,drawCurrent.x),y:Math.min(drawStart.y,drawCurrent.y),w:Math.abs(drawCurrent.x-drawStart.x),h:Math.abs(drawCurrent.y-drawStart.y)}}

function drawFrame(){
  if(!frames.length)return;ctx.clearRect(0,0,canvas.width,canvas.height);ctx.imageSmoothingEnabled=false;
  const f=frames[currentFrame];ctx.drawImage(img,f.col*frameW,f.row*frameH,frameW,frameH,0,0,canvas.width,canvas.height);
  if(mirrorOn){ctx.save();ctx.translate(canvas.width,0);ctx.scale(-1,1);ctx.globalAlpha=.2;ctx.drawImage(img,f.col*frameW,f.row*frameH,frameW,frameH,0,0,canvas.width,canvas.height);ctx.restore();ctx.globalAlpha=1}
  BOX_TYPE_ORDER.forEach(kind=>{
    const t=boxType(kind);
    drawStoredBox(getBox(kind),t.stroke,t.fill,selectedBox?.kind===kind);
  });
  if(selectedBox){const b=getBox(selectedBox.kind),t=boxType(selectedBox.kind);if(b&&t)drawHandles(b,t.stroke)}
  if(interactMode==='drawing'){const r=getDrawRect(),t=boxType(currentTool);ctx.strokeStyle=t.drawPreview;ctx.lineWidth=2;ctx.setLineDash([5,3]);ctx.strokeRect(r.x*scale,r.y*scale,r.w*scale,r.h*scale);ctx.setLineDash([])}
}
function drawStoredBox(b,stroke,fill,isSelected){
  if(!b)return;ctx.strokeStyle=stroke;ctx.lineWidth=isSelected?2.5:1.5;ctx.strokeRect(b.x*scale,b.y*scale,b.w*scale,b.h*scale);
  ctx.fillStyle=isSelected?fill.replace('.15','.28'):fill;ctx.fillRect(b.x*scale,b.y*scale,b.w*scale,b.h*scale);
  ctx.fillStyle=stroke;ctx.font='bold '+Math.max(9,scale*2)+'px monospace';ctx.fillText(Math.round(b.w)+'x'+Math.round(b.h),b.x*scale+3,b.y*scale+12);
  if(isSelected){ctx.strokeStyle='#fff';ctx.lineWidth=1;ctx.setLineDash([3,3]);ctx.strokeRect(b.x*scale-1,b.y*scale-1,b.w*scale+2,b.h*scale+2);ctx.setLineDash([])}
}
function drawHandles(b,color){Object.values(getHandles(b)).forEach(pt=>{ctx.fillStyle='#fff';ctx.beginPath();ctx.arc(pt.x,pt.y,HANDLE_R,0,Math.PI*2);ctx.fill();ctx.strokeStyle=color;ctx.lineWidth=2;ctx.stroke()})}
function drawOnion(){
  octx.clearRect(0,0,onionCanvas.width,onionCanvas.height);const prev=currentFrame-1;
  if(prev<0){onionCanvas.style.display='none';return}onionCanvas.style.display='block';
  octx.lineWidth=2;octx.setLineDash([3,2]);
  BOX_TYPE_ORDER.forEach(kind=>{
    const b=getBox(kind,prev);if(!b)return;
    octx.strokeStyle=boxType(kind).onion;octx.strokeRect(b.x*scale,b.y*scale,b.w*scale,b.h*scale);
  });
  octx.setLineDash([]);
}
function updateCursor(cx,cy){
  const boxes=boxesForFrame();
  if(selectedBox)boxes.unshift([selectedBox.kind,getBox(selectedBox.kind)]);
  for(const[,b]of boxes){if(!b)continue;const h=hitHandle(b,cx,cy);if(h==='nw'||h==='se'){canvas.style.cursor='nwse-resize';return}if(h==='ne'||h==='sw'){canvas.style.cursor='nesw-resize';return}if(hitBox(b,cx,cy)){canvas.style.cursor='move';return}}
  canvas.style.cursor='crosshair';
}

canvas.addEventListener('mousedown',e=>{
  const {x:cx,y:cy}=canvasPos(e),sp=spritePos(cx,cy);
  const checkResize=(b,kind)=>{if(!b)return false;const h=hitHandle(b,cx,cy);if(!h)return false;pushHistory();selectedBox={kind};interactMode='resizing';resizeHandle=h;resizeOrigin={mx:cx,my:cy,bx:b.x,by:b.y,bw:b.w,bh:b.h};return true};
  if(selectedBox&&checkResize(getBox(selectedBox.kind),selectedBox.kind)){drawFrame();return}
  for(const[kind,b]of boxesForFrame())if(checkResize(b,kind)){drawFrame();return}
  if(selectedBox){const b=getBox(selectedBox.kind);if(b&&hitBox(b,cx,cy)){pushHistory();interactMode='moving';dragOrigin={mx:cx,my:cy,bx:b.x,by:b.y,bw:b.w,bh:b.h};drawFrame();return}}
  for(const[kind,b]of boxesForFrame())if(b&&hitBox(b,cx,cy)){selectedBox={kind};interactMode='idle';drawFrame();updateStats();return}
  clearSelection();interactMode='drawing';drawStart={x:sp.x,y:sp.y};drawCurrent={x:sp.x,y:sp.y};drawFrame();
});
canvas.addEventListener('mousemove',e=>{
  const {x:cx,y:cy}=canvasPos(e);updateCursor(cx,cy);
  if(interactMode==='drawing'){const sp=spritePos(cx,cy);drawCurrent={x:sp.x,y:sp.y};const r=getDrawRect(),p=boxType(currentTool).statPrefix;['X','Y','W','H'].forEach((k,i)=>$('stat'+p+k).textContent=[r.x,r.y,r.w,r.h][i]);drawFrame();return}
  if(interactMode==='moving'&&selectedBox){const b=getBox(selectedBox.kind);if(!b)return;const dx=Math.round((cx-dragOrigin.mx)/scale),dy=Math.round((cy-dragOrigin.my)/scale);b.x=Math.max(0,Math.min(frameW-b.w,dragOrigin.bx+dx));b.y=Math.max(0,Math.min(frameH-b.h,dragOrigin.by+dy));updateStats();drawFrame();return}
  if(interactMode==='resizing'&&selectedBox){resizeBox(cx,cy);updateStats();drawFrame()}
});
function resizeBox(cx,cy){
  const b=getBox(selectedBox.kind);if(!b)return;
  const dx=Math.round((cx-resizeOrigin.mx)/scale),dy=Math.round((cy-resizeOrigin.my)/scale),o=resizeOrigin;
  if(resizeHandle==='nw'){const nx=Math.max(0,Math.min(o.bx+o.bw-MIN_BOX,o.bx+dx)),ny=Math.max(0,Math.min(o.by+o.bh-MIN_BOX,o.by+dy));b.w=o.bw-(nx-o.bx);b.h=o.bh-(ny-o.by);b.x=nx;b.y=ny}
  if(resizeHandle==='ne'){const ny=Math.max(0,Math.min(o.by+o.bh-MIN_BOX,o.by+dy));b.w=Math.max(MIN_BOX,Math.min(frameW-o.bx,o.bw+dx));b.h=o.bh-(ny-o.by);b.y=ny}
  if(resizeHandle==='sw'){const nx=Math.max(0,Math.min(o.bx+o.bw-MIN_BOX,o.bx+dx));b.w=o.bw-(nx-o.bx);b.x=nx;b.h=Math.max(MIN_BOX,Math.min(frameH-o.by,o.bh+dy))}
  if(resizeHandle==='se'){b.w=Math.max(MIN_BOX,Math.min(frameW-o.bx,o.bw+dx));b.h=Math.max(MIN_BOX,Math.min(frameH-o.by,o.bh+dy))}
}
canvas.addEventListener('mouseup',()=>{
  if(interactMode==='drawing'){const r=getDrawRect();if(r.w>2&&r.h>2){pushHistory();setBox(currentTool,currentFrame,r);updateStats();buildStrip();autosave()}interactMode='idle';drawFrame();if(onionOn)drawOnion();return}
  if(interactMode==='moving'||interactMode==='resizing'){interactMode='idle';buildStrip();autosave();drawFrame()}
});
canvas.addEventListener('mouseleave',()=>{if(interactMode==='drawing'){interactMode='idle';drawFrame()}});

function updateStats(){
  statDefs.forEach(([,id,kind,prop])=>{
    if(!kind)return;
    const b=getBox(kind),v=b?.[prop];
    $(id).textContent=v==null?'-':Math.round(v);
  });
}
function copyBox(kind){
  if(kind==='both'){
    const next={};let any=false;
    BOTH_BOX_TYPES.forEach(k=>{const b=getBox(k);next[k]=b?clone(b):null;if(b)any=true});
    if(!any)return setStatus('Nothing on this frame to copy','warn');
    clipboard=next;setStatus('Boxes copied','ok');return;
  }
  const b=getBox(kind),t=boxType(kind);
  if(!b)return setStatus(`No ${t.label.toLowerCase()} on this frame to copy`,'warn');
  clipboard={[kind]:clone(b)};setStatus(`${t.label.charAt(0).toUpperCase()+t.label.slice(1)} copied`,'ok');
}
function applyPaste(targetFrame){if(!clipboard){setStatus('Nothing copied yet','warn');return false}pushHistory();BOX_TYPE_ORDER.forEach(kind=>{if(clipboard[kind])setBox(kind,targetFrame,clone(clipboard[kind]))});return true}
$('copyHitbox').addEventListener('click',()=>copyBox('hitbox'));$('copyPushbox').addEventListener('click',()=>copyBox('pushbox'));$('copyBoth').addEventListener('click',()=>copyBox('both'));$('copyAttackbox').addEventListener('click',()=>copyBox('attackbox'));
$('pasteHere').addEventListener('click',()=>{if(!applyPaste(currentFrame))return;clearSelection();drawFrame();updateStats();buildStrip();autosave();setStatus('Pasted onto this frame','ok')});
$('pasteNext').addEventListener('click',()=>{if(currentFrame>=frames.length-1)return setStatus('Already on the last frame','warn');if(!applyPaste(currentFrame+1))return;buildStrip();autosave();selectFrame(currentFrame+1);setStatus('Pasted onto next frame','ok')});

function getFrameRange(){
  if(!frames.length){setStatus('Load and slice a spritesheet first','warn');return null}
  let start=parseInt($('rangeStart').value),end=parseInt($('rangeEnd').value);
  if(Number.isNaN(start)||Number.isNaN(end)){setStatus('Enter a start frame and end frame','warn');return null}
  if(start>end){const t=start;start=end;end=t}
  start=Math.max(0,Math.min(frames.length-1,start));end=Math.max(0,Math.min(frames.length-1,end));
  if(start>end){setStatus('No frames in that range','warn');return null}
  $('rangeStart').value=start;$('rangeEnd').value=end;return{start,end};
}
function finishRangeAction(message){
  clearSelection();drawFrame();updateStats();buildStrip();autosave();setStatus(message,'ok');
}
function applyCopiedToRange(kind){
  const range=getFrameRange();if(!range)return;
  if(!clipboard){setStatus('Nothing copied to apply','warn');return}
  if(kind!=='both'&&!clipboard[kind]){setStatus(`No copied ${boxType(kind).label.toLowerCase()} to apply`,'warn');return}
  if(kind==='both'&&!BOTH_BOX_TYPES.some(k=>clipboard[k])){setStatus('Nothing copied to apply','warn');return}
  pushHistory();
  for(let i=range.start;i<=range.end;i++){
    const targets=kind==='both'?BOTH_BOX_TYPES:[kind];
    targets.forEach(k=>{if(clipboard[k])setBox(k,i,clone(clipboard[k]))});
  }
  const label=kind==='both'?'Boxes':boxType(kind).label;
  finishRangeAction(`${label} applied across frames ${range.start} to ${range.end}`);
}
function clearRange(kind){
  const range=getFrameRange();if(!range)return;
  pushHistory();
  for(let i=range.start;i<=range.end;i++){
    const targets=kind==='both'?BOTH_BOX_TYPES:[kind];
    targets.forEach(k=>deleteBox(k,i));
  }
  const label=kind==='both'?'Boxes':boxType(kind).plural;
  finishRangeAction(`${label} cleared from frames ${range.start} to ${range.end}`);
}
$('applyHitboxRange').addEventListener('click',()=>applyCopiedToRange('hitbox'));
$('applyPushboxRange').addEventListener('click',()=>applyCopiedToRange('pushbox'));
$('applyBothRange').addEventListener('click',()=>applyCopiedToRange('both'));
$('applyAttackboxRange').addEventListener('click',()=>applyCopiedToRange('attackbox'));
$('clearHitboxRange').addEventListener('click',()=>clearRange('hitbox'));
$('clearPushboxRange').addEventListener('click',()=>clearRange('pushbox'));
$('clearBothRange').addEventListener('click',()=>clearRange('both'));
$('clearAttackboxRange').addEventListener('click',()=>clearRange('attackbox'));

$('toolHitbox').addEventListener('click',()=>setTool('hitbox'));
$('toolPushbox').addEventListener('click',()=>setTool('pushbox'));
$('toolAttackbox').addEventListener('click',()=>setTool('attackbox'));
$('onionToggle').addEventListener('click',()=>{onionOn=!onionOn;applyToolState();if(onionOn)drawOnion();else onionCanvas.style.display='none';autosave()});
$('mirrorToggle').addEventListener('click',()=>{mirrorOn=!mirrorOn;applyToolState();drawFrame();autosave()});
$('clearFrame').addEventListener('click',()=>{pushHistory();BOX_TYPE_ORDER.forEach(kind=>deleteBox(kind));clearSelection();drawFrame();updateStats();buildStrip();autosave()});
$('clearAll').addEventListener('click',()=>{if(!confirm('Clear all hurtboxes and pushboxes on every frame?'))return;pushHistory();clearAllBoxes();clearSelection();drawFrame();updateStats();buildStrip();autosave()});
$('clearCanvas').addEventListener('click',()=>{if(!confirm('Clear all hurtboxes and pushboxes on every frame?'))return;pushHistory();clearAllBoxes();clearSelection();drawFrame();updateStats();buildStrip();autosave();setStatus('Canvas cleared','ok')});

function generateExport(){
  const lines=['// BBB Hurtbox + Pushbox Config','// Paste into your Phaser combat / physics setup','',`const spriteConfig = {`,`  frameWidth: ${frameW},`,`  frameHeight: ${frameH},`,`  totalFrames: ${frames.length},`,'','  frames: {'];
  frames.forEach((_,i)=>{
    const present=BOX_TYPE_ORDER.map(kind=>[kind,getBox(kind,i)]).filter(([,b])=>b);
    if(!present.length)return;lines.push(`    ${i}: {`);
    present.forEach(([kind,b])=>lines.push(`      ${boxType(kind).exportKey}: { x: ${Math.round(b.x)}, y: ${Math.round(b.y)}, w: ${Math.round(b.w)}, h: ${Math.round(b.h)} },`));
    lines.push('    },');
  });
  lines.push('  }','};');return lines.join('\n');
}
$('exportBtn').addEventListener('click',()=>{$('exportBox').textContent=generateExport();$('exportBox').style.display='block'});
$('copyBtn').addEventListener('click',()=>navigator.clipboard.writeText(generateExport()).then(()=>{const s=$('copySuccess');s.style.display='inline';setTimeout(()=>s.style.display='none',2000)}));
