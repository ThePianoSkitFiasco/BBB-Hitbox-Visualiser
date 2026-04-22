
let img=null,imgDataUrl=null,imgFileName='spritesheet',frameW=101,frameH=101,frames=[];
let hitboxes={},pushboxes={},currentFrame=0,onionOn=false,mirrorOn=false,currentTool='hitbox',scale=3;
let clipboard=null,undoStack=[],redoStack=[];
let interactMode='idle',selectedBox=null,drawStart={x:0,y:0},drawCurrent={x:0,y:0},dragOrigin=null,resizeHandle=null,resizeOrigin=null;
const AUTOSAVE_KEY='bbb_hitbox_autosave',HANDLE_R=5,MIN_BOX=4,MAX_HISTORY=60;
const $=id=>document.getElementById(id);
const dropzone=$('dropzone'),fileInput=$('fileInput'),setupRow=$('setupRow'),mainUI=$('mainUI'),canvas=$('spriteCanvas'),ctx=canvas.getContext('2d'),onionCanvas=$('onionCanvas'),octx=onionCanvas.getContext('2d'),frameStrip=$('frameStrip');

['Frame','Hit X','Hit Y','Hit W','Hit H','Push X','Push Y','Push W','Push H'].forEach((label,i)=>{
  const id=['statFrame','statHX','statHY','statHW','statHH','statPX','statPY','statPW','statPH'][i];
  const d=document.createElement('div');
  d.className='stat '+(label.startsWith('Hit')?'hitbox':label.startsWith('Push')?'pushbox':'');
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
function takeSnapshot(){return{hitboxes:clone(hitboxes),pushboxes:clone(pushboxes),currentFrame}}
function pushHistory(){undoStack.push(takeSnapshot());if(undoStack.length>MAX_HISTORY)undoStack.shift();redoStack=[];updateHistoryButtons()}
function updateHistoryButtons(){$('undoBtn').disabled=!undoStack.length;$('redoBtn').disabled=!redoStack.length}
function applySnapshot(snap){
  hitboxes=clone(snap.hitboxes);pushboxes=clone(snap.pushboxes);currentFrame=snap.currentFrame;
  clearSelection();drawFrame();buildStrip();updateStats();if(onionOn)drawOnion();autosave();updateHistoryButtons();
}
function doUndo(){if(!undoStack.length)return;redoStack.push(takeSnapshot());applySnapshot(undoStack.pop())}
function doRedo(){if(!redoStack.length)return;undoStack.push(takeSnapshot());applySnapshot(redoStack.pop())}
$('undoBtn').addEventListener('click',doUndo);$('redoBtn').addEventListener('click',doRedo);
document.addEventListener('keydown',e=>{
  const tag=document.activeElement?.tagName?.toLowerCase();
  if(tag==='input'||tag==='textarea')return;
  const mod=e.ctrlKey||e.metaKey;
  if(mod&&e.key==='z'&&!e.shiftKey){e.preventDefault();doUndo()}
  if(mod&&(e.key==='y'||(e.key==='z'&&e.shiftKey))){e.preventDefault();doRedo()}
});

function buildProjectData(){return{version:1,imgDataUrl,imgFileName,frameW,frameH,hitboxes:clone(hitboxes),pushboxes:clone(pushboxes),currentFrame,onionOn,mirrorOn,currentTool}}
function autosave(){if(!img)return;try{localStorage.setItem(AUTOSAVE_KEY,JSON.stringify(buildProjectData()))}catch(e){}}
function restoreFromData(data){
  return new Promise((resolve,reject)=>{
    if(!data?.imgDataUrl){reject('No image data');return}
    imgDataUrl=data.imgDataUrl;imgFileName=data.imgFileName||'spritesheet';frameW=data.frameW||101;frameH=data.frameH||101;
    hitboxes=data.hitboxes||{};pushboxes=data.pushboxes||{};onionOn=!!data.onionOn;mirrorOn=!!data.mirrorOn;currentTool=data.currentTool||'hitbox';
    undoStack=[];redoStack=[];clipboard=null;updateHistoryButtons();
    const i=new Image();
    i.onload=()=>{img=i;dropzone.style.display='none';setupRow.style.display='flex';$('frameW').value=frameW;$('frameH').value=frameH;sliceFrames(false);applyToolState();selectFrame(Math.min(data.currentFrame||0,frames.length-1));resolve()};
    i.onerror=()=>reject('Image failed to load');i.src=imgDataUrl;
  });
}
function applyToolState(){
  $('toolHitbox').className='btn'+(currentTool==='hitbox'?' active-hitbox':'');
  $('toolPushbox').className='btn'+(currentTool==='pushbox'?' active-pushbox':'');
  $('onionToggle').className='btn'+(onionOn?' active-onion':'');$('onionToggle').textContent=onionOn?'Onion skin: on':'Onion skin';
  $('mirrorToggle').className='btn'+(mirrorOn?' active-mirror':'');$('mirrorToggle').textContent=mirrorOn?'Mirror: on':'Mirror';
}
window.addEventListener('DOMContentLoaded',()=>{
  if(localStorage.getItem(AUTOSAVE_KEY)){$('restoreSessionBtn').style.display='inline-block';setStatus('You have a saved session - click Restore Last Session','warn')}
});
$('restoreSessionBtn').addEventListener('click',async()=>{try{await restoreFromData(JSON.parse(localStorage.getItem(AUTOSAVE_KEY)));$('restoreSessionBtn').style.display='none';setStatus('Last session restored','ok')}catch(e){setStatus('Could not restore session','warn')}});
$('saveProjectBtn').addEventListener('click',()=>{
  if(!img){setStatus('Nothing to save yet - load a spritesheet first','warn');return}
  const blob=new Blob([JSON.stringify(buildProjectData(),null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');
  a.href=url;a.download=imgFileName.replace(/\.[^.]+$/,'')+'-hitboxes.json';a.click();URL.revokeObjectURL(url);setStatus('Project saved as a file','ok');
});
$('loadProjectBtn').addEventListener('click',()=>$('loadProjectInput').click());
$('loadProjectInput').addEventListener('change',async e=>{const file=e.target.files[0];if(!file)return;try{await restoreFromData(JSON.parse(await file.text()));autosave();setStatus('Project loaded','ok')}catch(err){setStatus('Could not load that file','warn')}e.target.value=''});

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
  if(resetBoxes){hitboxes={};pushboxes={};undoStack=[];redoStack=[];clipboard=null;updateHistoryButtons()}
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
function thumbClass(i){return'frame-thumb'+(i===currentFrame?' selected':'')+(hitboxes[i]?' has-hit':'')+(pushboxes[i]?' has-push':'')}
function updateStripSelection(){document.querySelectorAll('.frame-thumb').forEach((t,i)=>t.className=thumbClass(i))}
function selectFrame(i){
  currentFrame=i;clearSelection();$('statFrame').textContent=i;
  const maxScale=Math.min(Math.floor(480/frameW),Math.floor(480/frameH));
  scale=Math.max(1,Math.min(maxScale,5));canvas.width=frameW*scale;canvas.height=frameH*scale;onionCanvas.width=canvas.width;onionCanvas.height=canvas.height;
  drawFrame();updateStripSelection();updateStats();if(onionOn)drawOnion();autosave();
}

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
  const hb=hitboxes[currentFrame],pb=pushboxes[currentFrame],hbSel=selectedBox?.kind==='hitbox',pbSel=selectedBox?.kind==='pushbox';
  drawStoredBox(hb,'#ff4444','rgba(255,68,68,.15)',hbSel);drawStoredBox(pb,'#00aaee','rgba(0,170,238,.15)',pbSel);
  if(selectedBox){const b=hbSel?hb:pb;if(b)drawHandles(b,hbSel?'#ff4444':'#00aaee')}
  if(interactMode==='drawing'){const r=getDrawRect(),col=currentTool==='hitbox'?'#00ff88':'#00ddff';ctx.strokeStyle=col;ctx.lineWidth=2;ctx.setLineDash([5,3]);ctx.strokeRect(r.x*scale,r.y*scale,r.w*scale,r.h*scale);ctx.setLineDash([])}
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
  const hb=hitboxes[prev],pb=pushboxes[prev];octx.lineWidth=2;octx.setLineDash([3,2]);
  if(hb){octx.strokeStyle='#ff8888';octx.strokeRect(hb.x*scale,hb.y*scale,hb.w*scale,hb.h*scale)}
  if(pb){octx.strokeStyle='#88ddff';octx.strokeRect(pb.x*scale,pb.y*scale,pb.w*scale,pb.h*scale)}
  octx.setLineDash([]);
}
function updateCursor(cx,cy){
  const boxes=[['hitbox',hitboxes[currentFrame]],['pushbox',pushboxes[currentFrame]]];
  if(selectedBox)boxes.unshift([selectedBox.kind,selectedBox.kind==='hitbox'?hitboxes[currentFrame]:pushboxes[currentFrame]]);
  for(const[,b]of boxes){if(!b)continue;const h=hitHandle(b,cx,cy);if(h==='nw'||h==='se'){canvas.style.cursor='nwse-resize';return}if(h==='ne'||h==='sw'){canvas.style.cursor='nesw-resize';return}if(hitBox(b,cx,cy)){canvas.style.cursor='move';return}}
  canvas.style.cursor='crosshair';
}

canvas.addEventListener('mousedown',e=>{
  const {x:cx,y:cy}=canvasPos(e),sp=spritePos(cx,cy),hb=hitboxes[currentFrame],pb=pushboxes[currentFrame];
  const checkResize=(b,kind)=>{if(!b)return false;const h=hitHandle(b,cx,cy);if(!h)return false;pushHistory();selectedBox={kind};interactMode='resizing';resizeHandle=h;resizeOrigin={mx:cx,my:cy,bx:b.x,by:b.y,bw:b.w,bh:b.h};return true};
  if(selectedBox&&checkResize(selectedBox.kind==='hitbox'?hb:pb,selectedBox.kind)){drawFrame();return}
  if(checkResize(hb,'hitbox')||checkResize(pb,'pushbox')){drawFrame();return}
  if(selectedBox){const b=selectedBox.kind==='hitbox'?hb:pb;if(b&&hitBox(b,cx,cy)){pushHistory();interactMode='moving';dragOrigin={mx:cx,my:cy,bx:b.x,by:b.y,bw:b.w,bh:b.h};drawFrame();return}}
  for(const[kind,b]of[['hitbox',hb],['pushbox',pb]])if(b&&hitBox(b,cx,cy)){selectedBox={kind};interactMode='idle';drawFrame();updateStats();return}
  clearSelection();interactMode='drawing';drawStart={x:sp.x,y:sp.y};drawCurrent={x:sp.x,y:sp.y};drawFrame();
});
canvas.addEventListener('mousemove',e=>{
  const {x:cx,y:cy}=canvasPos(e);updateCursor(cx,cy);
  if(interactMode==='drawing'){const sp=spritePos(cx,cy);drawCurrent={x:sp.x,y:sp.y};const r=getDrawRect(),p=currentTool==='hitbox'?'H':'P';['X','Y','W','H'].forEach((k,i)=>$('stat'+p+k).textContent=[r.x,r.y,r.w,r.h][i]);drawFrame();return}
  if(interactMode==='moving'&&selectedBox){const b=selectedBox.kind==='hitbox'?hitboxes[currentFrame]:pushboxes[currentFrame];if(!b)return;const dx=Math.round((cx-dragOrigin.mx)/scale),dy=Math.round((cy-dragOrigin.my)/scale);b.x=Math.max(0,Math.min(frameW-b.w,dragOrigin.bx+dx));b.y=Math.max(0,Math.min(frameH-b.h,dragOrigin.by+dy));updateStats();drawFrame();return}
  if(interactMode==='resizing'&&selectedBox){resizeBox(cx,cy);updateStats();drawFrame()}
});
function resizeBox(cx,cy){
  const b=selectedBox.kind==='hitbox'?hitboxes[currentFrame]:pushboxes[currentFrame];if(!b)return;
  const dx=Math.round((cx-resizeOrigin.mx)/scale),dy=Math.round((cy-resizeOrigin.my)/scale),o=resizeOrigin;
  if(resizeHandle==='nw'){const nx=Math.max(0,Math.min(o.bx+o.bw-MIN_BOX,o.bx+dx)),ny=Math.max(0,Math.min(o.by+o.bh-MIN_BOX,o.by+dy));b.w=o.bw-(nx-o.bx);b.h=o.bh-(ny-o.by);b.x=nx;b.y=ny}
  if(resizeHandle==='ne'){const ny=Math.max(0,Math.min(o.by+o.bh-MIN_BOX,o.by+dy));b.w=Math.max(MIN_BOX,Math.min(frameW-o.bx,o.bw+dx));b.h=o.bh-(ny-o.by);b.y=ny}
  if(resizeHandle==='sw'){const nx=Math.max(0,Math.min(o.bx+o.bw-MIN_BOX,o.bx+dx));b.w=o.bw-(nx-o.bx);b.x=nx;b.h=Math.max(MIN_BOX,Math.min(frameH-o.by,o.bh+dy))}
  if(resizeHandle==='se'){b.w=Math.max(MIN_BOX,Math.min(frameW-o.bx,o.bw+dx));b.h=Math.max(MIN_BOX,Math.min(frameH-o.by,o.bh+dy))}
}
canvas.addEventListener('mouseup',()=>{
  if(interactMode==='drawing'){const r=getDrawRect();if(r.w>2&&r.h>2){pushHistory();if(currentTool==='hitbox')hitboxes[currentFrame]=r;else pushboxes[currentFrame]=r;updateStats();buildStrip();autosave()}interactMode='idle';drawFrame();if(onionOn)drawOnion();return}
  if(interactMode==='moving'||interactMode==='resizing'){interactMode='idle';buildStrip();autosave();drawFrame()}
});
canvas.addEventListener('mouseleave',()=>{if(interactMode==='drawing'){interactMode='idle';drawFrame()}});

function updateStats(){
  const h=hitboxes[currentFrame],p=pushboxes[currentFrame];
  [['HX',h?.x],['HY',h?.y],['HW',h?.w],['HH',h?.h],['PX',p?.x],['PY',p?.y],['PW',p?.w],['PH',p?.h]].forEach(([id,v])=>$('stat'+id).textContent=v==null?'-':Math.round(v));
}
function copyBox(kind){
  const h=hitboxes[currentFrame],p=pushboxes[currentFrame];
  if(kind==='hitbox'){if(!h)return setStatus('No hitbox on this frame to copy','warn');clipboard={hitbox:clone(h),pushbox:null};setStatus('Hitbox copied','ok')}
  if(kind==='pushbox'){if(!p)return setStatus('No pushbox on this frame to copy','warn');clipboard={hitbox:null,pushbox:clone(p)};setStatus('Pushbox copied','ok')}
  if(kind==='both'){if(!h&&!p)return setStatus('Nothing on this frame to copy','warn');clipboard={hitbox:h?clone(h):null,pushbox:p?clone(p):null};setStatus('Boxes copied','ok')}
}
function applyPaste(targetFrame){if(!clipboard){setStatus('Nothing copied yet','warn');return false}pushHistory();if(clipboard.hitbox)hitboxes[targetFrame]=clone(clipboard.hitbox);if(clipboard.pushbox)pushboxes[targetFrame]=clone(clipboard.pushbox);return true}
$('copyHitbox').addEventListener('click',()=>copyBox('hitbox'));$('copyPushbox').addEventListener('click',()=>copyBox('pushbox'));$('copyBoth').addEventListener('click',()=>copyBox('both'));
$('pasteHere').addEventListener('click',()=>{if(!applyPaste(currentFrame))return;clearSelection();drawFrame();updateStats();buildStrip();autosave();setStatus('Pasted onto this frame','ok')});
$('pasteNext').addEventListener('click',()=>{if(currentFrame>=frames.length-1)return setStatus('Already on the last frame','warn');if(!applyPaste(currentFrame+1))return;buildStrip();autosave();selectFrame(currentFrame+1);setStatus('Pasted onto next frame','ok')});

$('toolHitbox').addEventListener('click',()=>{currentTool='hitbox';applyToolState();autosave()});
$('toolPushbox').addEventListener('click',()=>{currentTool='pushbox';applyToolState();autosave()});
$('onionToggle').addEventListener('click',()=>{onionOn=!onionOn;applyToolState();if(onionOn)drawOnion();else onionCanvas.style.display='none';autosave()});
$('mirrorToggle').addEventListener('click',()=>{mirrorOn=!mirrorOn;applyToolState();drawFrame();autosave()});
$('clearFrame').addEventListener('click',()=>{pushHistory();delete hitboxes[currentFrame];delete pushboxes[currentFrame];clearSelection();drawFrame();updateStats();buildStrip();autosave()});
$('clearAll').addEventListener('click',()=>{if(!confirm('Clear all hitboxes and pushboxes on every frame?'))return;pushHistory();hitboxes={};pushboxes={};clearSelection();drawFrame();updateStats();buildStrip();autosave()});

function generateExport(){
  const lines=['// BBB Hitbox + Pushbox Config','// Paste into your Phaser combat / physics setup','',`const spriteConfig = {`,`  frameWidth: ${frameW},`,`  frameHeight: ${frameH},`,`  totalFrames: ${frames.length},`,'','  frames: {'];
  frames.forEach((_,i)=>{const h=hitboxes[i],p=pushboxes[i];if(!h&&!p)return;lines.push(`    ${i}: {`);if(h)lines.push(`      hitbox: { x: ${Math.round(h.x)}, y: ${Math.round(h.y)}, w: ${Math.round(h.w)}, h: ${Math.round(h.h)} },`);if(p)lines.push(`      pushbox: { x: ${Math.round(p.x)}, y: ${Math.round(p.y)}, w: ${Math.round(p.w)}, h: ${Math.round(p.h)} },`);lines.push('    },')});
  lines.push('  }','};');return lines.join('\n');
}
$('exportBtn').addEventListener('click',()=>{$('exportBox').textContent=generateExport();$('exportBox').style.display='block'});
$('copyBtn').addEventListener('click',()=>navigator.clipboard.writeText(generateExport()).then(()=>{const s=$('copySuccess');s.style.display='inline';setTimeout(()=>s.style.display='none',2000)}));
