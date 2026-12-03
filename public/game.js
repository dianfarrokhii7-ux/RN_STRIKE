import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.161.0/build/three.module.js";
import { GLTFLoader } from "https://cdn.jsdelivr.net/npm/three@0.161.0/examples/jsm/loaders/GLTFLoader.js";

const $ = id => document.getElementById(id);
const assets = "/assets/";
const loader = new GLTFLoader();
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x9caab5);
scene.fog = new THREE.Fog(0x9caab5, 65, 180);
const camera = new THREE.PerspectiveCamera(76, innerWidth/innerHeight, .05, 300);
camera.rotation.order = "YXZ";
const renderer = new THREE.WebGLRenderer({canvas:$("view"),antialias:false,powerPreference:"high-performance"});
renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));
renderer.setSize(innerWidth,innerHeight);
renderer.shadowMap.enabled = false;
renderer.outputColorSpace = THREE.SRGBColorSpace;
const hemi = new THREE.HemisphereLight(0xdce9ff,0x64594b,2.1); scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffe2bf,2.0); sun.position.set(-35,60,25); scene.add(sun);
const floor = new THREE.Mesh(new THREE.PlaneGeometry(240,240),new THREE.MeshStandardMaterial({color:0x9c927e,roughness:1}));
floor.rotation.x=-Math.PI/2; floor.position.y=-.12; scene.add(floor);
const grid = new THREE.GridHelper(240,60,0x746e62,0x8e887b); grid.position.y=-.1; grid.material.transparent=true; grid.material.opacity=.12; scene.add(grid);

let mapRoot=null, weapon=null, weaponMixer=null, clips={}, activeAction=null, soldierTemplate=null, g3Weapon=null, activeGun='M4A1';
let mode="offline", team="RN GROUP", myName="OPERATOR", online=false, socket=null, myId=null;
let players=new Map(), bots=[], bullets=[], effects=[], keys={}, yaw=0,pitch=0, ammo=30,reserve=90,hp=100,kills=0,deaths=0;
let reloading=false, firing=false, started=false, lastShot=0, gameTime=120, lastTick=performance.now(), move={x:0,z:0}, touchLook=null, joy={x:0,y:0};
const clock = new THREE.Clock();
const spawnPoints=[[-9,0,-8],[-11,0,8],[-4,0,14],[10,0,-10],[12,0,7],[3,0,-15],[0,0,0]];
function status(s){$("loadtext").textContent=s;}
function progress(n){$("loadbar").style.width=n+"%";}
function loadGLB(file){return new Promise((resolve,reject)=>loader.load(assets+file,resolve,undefined,reject));}
function normalizeModel(root, desired=1){const box=new THREE.Box3().setFromObject(root);const size=box.getSize(new THREE.Vector3());const max=Math.max(size.x,size.y,size.z);root.scale.setScalar(desired/max);const b=new THREE.Box3().setFromObject(root);root.position.sub(b.getCenter(new THREE.Vector3()));return root;}
async function loadAssets(){
  status("LOADING DUST II ENVIRONMENT...");progress(12);
  try{
    const gltf=await loadGLB("de_dust2_-_cs_map.glb");
    mapRoot=gltf.scene;
    const b=new THREE.Box3().setFromObject(mapRoot), center=b.getCenter(new THREE.Vector3());
    mapRoot.position.x-=center.x; mapRoot.position.y-=b.min.y; mapRoot.position.z-=center.z;
    mapRoot.traverse(o=>{if(o.isMesh){o.castShadow=false;o.receiveShadow=false;if(o.material){o.material.side=THREE.DoubleSide;o.material.roughness=1;}}});
    scene.add(mapRoot);
  }catch(e){console.warn("Map failed",e);}
  progress(45);status("LOADING OPERATOR MODEL...");
  try{const g=await loadGLB("low_poly_soldier.glb");soldierTemplate=normalizeModel(g.scene,2.15);}catch(e){console.warn(e);}
  progress(70);status("LOADING M4 WEAPON + ANIMATIONS...");
  try{
    const g=await loadGLB("m4_-_fps_weapon_animations_pack_v.1.glb");
    weapon=g.scene; weapon.scale.setScalar(.52); weapon.position.set(.34,-.32,-.62); weapon.rotation.set(0,Math.PI,0);
    camera.add(weapon); weaponMixer=new THREE.AnimationMixer(weapon);
    for(const c of g.animations) clips[c.name]=c;
    scene.add(camera);
    playWeapon("Draw");
  }catch(e){console.warn("M4 pack failed",e); addFallbackWeapon();}
  try{
    const g3=await loadGLB("low-poly_hk_g3.glb");
    g3Weapon=normalizeModel(g3.scene,.92);
    g3Weapon.position.set(.35,-.34,-.72);g3Weapon.rotation.set(0,Math.PI,0);g3Weapon.visible=false;camera.add(g3Weapon);
  }catch(e){console.warn("G3 failed",e);}
  progress(100);status("READY");await new Promise(r=>setTimeout(r,350));
  $("loading").classList.add("hidden");$("menu").classList.remove("hidden");
}
function addFallbackWeapon(){
  const g=new THREE.Group(), body=new THREE.Mesh(new THREE.BoxGeometry(.13,.14,.72),new THREE.MeshStandardMaterial({color:0x242b2c,metalness:.7,roughness:.4}));
  body.position.set(.32,-.3,-.55);g.add(body);camera.add(g);weapon=g;scene.add(camera);
}
function playWeapon(name){
  if(!weaponMixer||!clips[name])return;
  if(activeAction)activeAction.fadeOut(.08);
  activeAction=weaponMixer.clipAction(clips[name]);activeAction.reset();activeAction.setLoop(THREE.LoopOnce,1);activeAction.clampWhenFinished=true;activeAction.fadeIn(.08).play();
}
function makeSoldier(color){
  if(soldierTemplate){
    const obj=soldierTemplate.clone(true);
    obj.traverse(n=>{if(n.isMesh){n.material=n.material.clone();if(color)n.material.color.set(color);}});
    return obj;
  }
  const g=new THREE.Group(), m=new THREE.Mesh(new THREE.CapsuleGeometry(.42,.9,4,8),new THREE.MeshStandardMaterial({color:color||0x567b65}));m.position.y=.9;g.add(m);return g;
}
function makeBot(i){
  const bot={id:"bot"+i,name:["VIPER","GHOST","RAVEN","FALCON","NOMAD","REAPER","ECHO","WOLF","BLADE","ZERO","COBRA","ONYX"][i%12],team:i%2===0?(team==="RN GROUP"?"STRIKE GROUP":"RN GROUP"):(team==="RN GROUP"?"RN GROUP":"STRIKE GROUP"),hp:100,kills:0,deaths:0,ai:true,fireAt:0};
  bot.obj=makeSoldier(bot.team==="RN GROUP"?0x4789d0:0xb8494c);
  const p=spawnPoints[(i+2)%spawnPoints.length];bot.obj.position.set(p[0]+(Math.random()-.5)*3,0,p[2]+(Math.random()-.5)*3);
  bot.obj.rotation.y=Math.random()*Math.PI*2;scene.add(bot.obj);bot.x=bot.obj.position.x;bot.z=bot.obj.position.z;
  return bot;
}
function spawnMe(){
  const p=team==="RN GROUP"?[-12,1.7,-8]:[12,1.7,8];
  camera.position.set(...p);yaw=team==="RN GROUP"?0:Math.PI;pitch=0;camera.rotation.set(pitch,yaw,0);
}
function joinOnline(){
  socket=io({transports:["websocket","polling"]});
  socket.on("connect",()=>socket.emit("join",{room:$("room").value||"PUBLIC",name:myName,team}));
  socket.on("joined",data=>{
    myId=data.id; online=true;
    for(const p of data.players){if(p.id!==myId)addRemote(p);}
    feed("CONNECTED TO "+$("room").value.toUpperCase());
  });
  socket.on("playerJoined",addRemote);
  socket.on("playerMoved",p=>{const r=players.get(p.id);if(r){r.target.set(p.x,1.08,p.z);r.obj.rotation.y=p.ry;}});
  socket.on("playerLeft",id=>{const r=players.get(id);if(r){scene.remove(r.obj);players.delete(id);}});
  socket.on("playerHit",p=>{const r=players.get(p.id);if(r)r.hp=p.hp;if(p.id===myId){hp=p.hp;$("health").textContent=hp;}});
  socket.on("playerKilled",d=>{feed(`${d.killerName}  ▸  ${d.victimName}`);if(d.killer===myId)kills++;if(d.victim===myId){deaths++;hp=100;$("health").textContent=100;spawnMe();}});
  socket.on("connect_error",()=>feed("SERVER CONNECTION ERROR"));
}
function addRemote(p){
  if(players.has(p.id))return;
  const obj=makeSoldier(p.team==="RN GROUP"?0x4789d0:0xb8494c);obj.position.set(p.x,1.08,p.z);scene.add(obj);
  players.set(p.id,{...p,obj,target:new THREE.Vector3(p.x,1.08,p.z)});
}
function startGame(){
  mode=document.querySelector(".mode-card.selected").dataset.mode;
  team=$("team").value;myName=$("playername").value.trim()||"OPERATOR";
  $("menu").classList.add("hidden");$("game").classList.remove("hidden");started=true;spawnMe();
  if(mode==="offline"){
    const n=+$("botcount").value;
    for(let i=0;i<n;i++)bots.push(makeBot(i));
    feed("OFFLINE TRAINING DEPLOYED");
  }else{feed("CONNECTING TO MULTIPLAYER...");joinOnline();}
  if(innerWidth>750)renderer.domElement.requestPointerLock?.();
  gameTime=120;hp=100;ammo=30;reserve=90;kills=0;deaths=0;updateHUD();
}
function updateHUD(){$("health").textContent=hp;$("ammo").textContent=ammo;$("blueScore").textContent=bots.filter(b=>b.team==="RN GROUP").reduce((a,b)=>a+b.kills,0)+(team==="RN GROUP"?kills:0);$("redScore").textContent=bots.filter(b=>b.team==="STRIKE GROUP").reduce((a,b)=>a+b.kills,0)+(team==="STRIKE GROUP"?kills:0);}
function feed(s){const d=document.createElement("div");d.innerHTML=s.replace(/</g,"&lt;");$("feed").prepend(d);while($("feed").children.length>5)$("feed").lastChild.remove();setTimeout(()=>d.remove(),5000);}
function damageBot(bot,amount=34){
  bot.hp-=amount;
  if(bot.hp<=0){bot.hp=100;bot.deaths++;const sp=spawnPoints[Math.floor(Math.random()*spawnPoints.length)];bot.obj.position.set(sp[0],1.08,sp[2]);if(bot.team!==team){kills++;feed(`<b>${myName}</b>  ▸  ${bot.name}`);}else feed(`${bot.name} was eliminated`);updateHUD();}
}
function switchGun(){
  if(!started||!g3Weapon)return;
  if(activeGun==="M4A1"){activeGun="HK G3";if(weapon)weapon.visible=false;g3Weapon.visible=true;}
  else{activeGun="M4A1";if(weapon)weapon.visible=true;g3Weapon.visible=false;}
  $("weaponName").textContent=activeGun;
  feed("WEAPON: "+activeGun);
}
function shoot(){
  if(!started||reloading||performance.now()-lastShot<125)return;
  if(ammo<=0){reload();return;}lastShot=performance.now();ammo--;updateHUD();playWeapon("Fire");
  const origin=camera.position.clone(),dir=new THREE.Vector3();camera.getWorldDirection(dir);
  const ray=new THREE.Raycaster(origin,dir,0,90);
  let targets=[];
  if(mode==="offline")targets=bots.filter(b=>b.team!==team).map(b=>({obj:b.obj,bot:b}));
  else targets=[...players.values()].filter(p=>p.team!==team).map(p=>({obj:p.obj,remote:p}));
  const hits=[];
  for(const t of targets){const box=new THREE.Box3().setFromObject(t.obj);if(ray.ray.intersectsBox(box))hits.push({t,d:box.getCenter(new THREE.Vector3()).distanceTo(origin)});}
  hits.sort((a,b)=>a.d-b.d);
  if(hits.length){
    const h=hits[0].t;
    if(h.bot)damageBot(h.bot);
    else if(h.remote&&socket)socket.emit("shot",{targetId:h.remote.id});
  }
  if(mode==="offline"&&Math.random()<.14)playWeapon("Fire");
}
function reload(){
  if(reloading||ammo===30||reserve<=0)return;reloading=true;playWeapon("Reload");
  setTimeout(()=>{const n=Math.min(30-ammo,reserve);ammo+=n;reserve-=n;reloading=false;updateHUD();playWeapon("Draw");},clips.Reload?2200:1400);
}
function movePlayer(dt){
  const f=(keys.KeyW?1:0)-(keys.KeyS?1:0)-joy.y;
  const s=(keys.KeyD?1:0)-(keys.KeyA?1:0)+joy.x;
  const speed=(keys.ShiftLeft?8:5.2)*dt;
  const forward=new THREE.Vector3(-Math.sin(yaw),0,-Math.cos(yaw));
  const right=new THREE.Vector3(Math.cos(yaw),0,-Math.sin(yaw));
  camera.position.addScaledVector(forward,f*speed);camera.position.addScaledVector(right,s*speed);
  camera.position.x=THREE.MathUtils.clamp(camera.position.x,-29,29);camera.position.z=THREE.MathUtils.clamp(camera.position.z,-33,33);
  camera.position.y=1.7;
  if(online&&socket&&socket.connected)socket.emit("move",{x:camera.position.x,y:camera.position.y,z:camera.position.z,ry:yaw});
}
function botAI(dt,now){
  for(const b of bots){
    const enemyDist=camera.position.distanceTo(b.obj.position);
    if(b.team!==team){
      const dx=camera.position.x-b.x,dz=camera.position.z-b.z,dist=Math.hypot(dx,dz)||1;
      if(dist>5){b.x+=dx/dist*dt*1.35;b.z+=dz/dist*dt*1.35;}
      b.obj.rotation.y=Math.atan2(dx,dz);b.obj.position.x=b.x;b.obj.position.z=b.z;
      if(enemyDist<22&&now>b.fireAt){b.fireAt=now+850+Math.random()*800;if(Math.random()<.34){hp=Math.max(0,hp-7);$("health").textContent=hp;if(hp<=0){deaths++;hp=100;spawnMe();feed("YOU WERE ELIMINATED");}}}
    }else{
      const target=bots.find(x=>x.team!==b.team);
      if(target){const dx=target.x-b.x,dz=target.z-b.z,dist=Math.hypot(dx,dz)||1;if(dist>7){b.x+=dx/dist*dt*.9;b.z+=dz/dist*dt*.9;}b.obj.position.set(b.x,1.08,b.z);b.obj.rotation.y=Math.atan2(dx,dz);}
    }
  }
}
function animate(){
  requestAnimationFrame(animate);
  const dt=Math.min(clock.getDelta(),.05),now=performance.now();
  if(started){
    movePlayer(dt);
    if(mode==="offline")botAI(dt,now);
    for(const p of players.values())p.obj.position.lerp(p.target,Math.min(1,dt*12));
    if(weaponMixer)weaponMixer.update(dt);
    if(mode==="offline"){
      gameTime-=dt;if(gameTime<0)gameTime=120;
      $("timer").textContent=`${String(Math.floor(gameTime/60)).padStart(2,"0")}:${String(Math.floor(gameTime%60)).padStart(2,"0")}`;
    }
    updateHUD();
  }
  renderer.render(scene,camera);
}
document.querySelectorAll(".mode-card").forEach(b=>b.addEventListener("click",()=>{document.querySelectorAll(".mode-card").forEach(x=>x.classList.remove("selected"));b.classList.add("selected");const online=b.dataset.mode==="online";$("botslabel").classList.toggle("hidden",online);$("roomlabel").classList.toggle("hidden",!online);}));
$("play").addEventListener("click",startGame);
$("leave").addEventListener("click",()=>{started=false;if(socket){socket.disconnect();socket=null;}for(const b of bots)scene.remove(b.obj);bots=[];for(const p of players.values())scene.remove(p.obj);players.clear();$("game").classList.add("hidden");$("menu").classList.remove("hidden");document.exitPointerLock?.();});
document.addEventListener("keydown",e=>{keys[e.code]=true;if(e.code==="KeyR")reload();if(e.code==="Digit1"||e.code==="Digit2")switchGun();if(e.code==="KeyF"){if(!document.fullscreenElement)document.documentElement.requestFullscreen?.();else document.exitFullscreen?.();}});
document.addEventListener("keyup",e=>keys[e.code]=false);
document.addEventListener("mousemove",e=>{if(document.pointerLockElement===renderer.domElement&&started){yaw-=e.movementX*.0022;pitch-=e.movementY*.0022;pitch=THREE.MathUtils.clamp(pitch,-1.45,1.45);camera.rotation.set(pitch,yaw,0);}});
renderer.domElement.addEventListener("click",()=>{if(started&&innerWidth>750&&document.pointerLockElement!==renderer.domElement)renderer.domElement.requestPointerLock?.();});
document.addEventListener("mousedown",e=>{if(e.button===0&&started&&document.pointerLockElement===renderer.domElement)shoot();});
$("reloadTouch").addEventListener("click",reload);$("fireTouch").addEventListener("touchstart",e=>{e.preventDefault();shoot();});
const joyEl=$("joystick"),stick=$("stick");
joyEl.addEventListener("touchmove",e=>{const r=joyEl.getBoundingClientRect(),t=e.touches[0],cx=r.left+r.width/2,cy=r.top+r.height/2;let dx=t.clientX-cx,dy=t.clientY-cy;const l=Math.hypot(dx,dy),m=35;if(l>m){dx=dx/l*m;dy=dy/l*m;}stick.style.transform=`translate(${dx}px,${dy}px)`;joy.x=dx/m;joy.y=dy/m;},{passive:false});
joyEl.addEventListener("touchend",()=>{joy={x:0,y:0};stick.style.transform="";});
$("view").addEventListener("touchstart",e=>{if(e.touches.length===1)touchLook={x:e.touches[0].clientX,y:e.touches[0].clientY};},{passive:true});
$("view").addEventListener("touchmove",e=>{if(!touchLook||!started)return;const t=e.touches[0],dx=t.clientX-touchLook.x,dy=t.clientY-touchLook.y;yaw-=dx*.006;pitch=THREE.MathUtils.clamp(pitch-dy*.006,-1.4,1.4);camera.rotation.set(pitch,yaw,0);touchLook={x:t.clientX,y:t.clientY};},{passive:true});
$("view").addEventListener("touchend",()=>touchLook=null);
window.addEventListener("resize",()=>{camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight);renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));});
await loadAssets();
animate();
