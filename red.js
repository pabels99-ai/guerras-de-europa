/* Guerras de Europa fuera de Claude: sala online por codigo, con conexion directa entre navegadores (PeerJS/WebRTC).
   Imita la API "room" que el juego usa en Claude (emit/on/presence/peers/onPeers), asi el juego no cambia.
   Quien crea la sala hace de centralita: recibe a los demas y reenvia mensajes y presencias. */
(function(){
  const L={},PL=[],CL=[],others=new Map(),conns=new Map(),hubState=new Map();
  let pres={},me="yo",peer=null,hub=null,isHub=false,connected=false,code="",cur=null;
  const $=id=>document.getElementById(id);
  const snap=()=>Object.freeze([{peer:me,isMe:true,sameTab:true,kind:"viewer",guest:false,by:null,presence:Object.freeze({...pres}),updatedAt:Date.now()},...others.values()]);
  cur=snap();
  function fire(){cur=snap();const ch={peers:cur,joined:[],left:[],updated:[]};PL.forEach(f=>{try{f(ch)}catch(e){console.error(e)}});ui()}
  function setConn(v){if(connected===v)return;connected=v;CL.forEach(f=>{try{f(v)}catch(e){}});ui()}
  function deliver(topic,data,from){(L[topic]||[]).forEach(f=>{try{f({topic,data,peer:from,isMe:from===me,sameTab:from===me,kind:"viewer",guest:false,by:null})}catch(e){console.error(e)}})}
  function setOthers(list){others.clear();
    for(const p of list)if(p&&typeof p.peer==="string"&&p.peer!==me)others.set(p.peer,Object.freeze({peer:p.peer,isMe:false,sameTab:false,kind:"viewer",guest:false,by:null,
      presence:Object.freeze(p.pres&&typeof p.pres==="object"?p.pres:{}),updatedAt:Date.now()}));fire()}
  // ---- centralita (quien crea la sala) ----
  function hubList(){const list=[...hubState].map(([peer,pres])=>({peer,pres}));list.push({peer:me,pres});return list}
  function hubBroadcast(){const list=hubList();for(const c of conns.values())if(c.open)c.send({k:"peers",list});setOthers(list)}
  function hubAccept(c){conns.set(c.peer,c);
    c.on("data",d=>{if(!d||typeof d!=="object")return;
      if(d.k==="p"){hubState.set(c.peer,d.pres&&typeof d.pres==="object"?d.pres:{});hubBroadcast()}
      else if(d.k==="e"&&typeof d.topic==="string"){deliver(d.topic,d.data,c.peer);for(const [id,o] of conns)if(id!==c.peer&&o.open)o.send({k:"e",topic:d.topic,data:d.data,from:c.peer})}});
    c.on("open",()=>c.send({k:"peers",list:hubList()}));
    const bye=()=>{conns.delete(c.peer);hubState.delete(c.peer);hubBroadcast()};c.on("close",bye);c.on("error",bye)}
  // ---- API que espera el juego ----
  const room={
    emit:async(topic,data)=>{if(!connected)return;deliver(topic,data,me);
      if(isHub){for(const o of conns.values())if(o.open)o.send({k:"e",topic,data,from:me})}else if(hub&&hub.open)hub.send({k:"e",topic,data})},
    on:(t,f)=>{(L[t]=L[t]||[]).push(f);return()=>{L[t]=L[t].filter(x=>x!==f)}},
    presence:async patch=>{const n={...pres};for(const k in patch){if(patch[k]===null)delete n[k];else n[k]=patch[k]}pres=n;
      if(isHub)hubBroadcast();else{if(hub&&hub.open)hub.send({k:"p",pres});fire()}},
    peers:()=>cur,
    onPeers:f=>{PL.push(f);setTimeout(()=>f({peers:cur,joined:cur,left:[],updated:[]}),0);return()=>{const i=PL.indexOf(f);if(i>=0)PL.splice(i,1)}},
    connected:()=>connected,
    onConnection:f=>{CL.push(f);setTimeout(()=>f(connected),0);return()=>{}}};
  // ---- entrar / crear / salir ----
  const idOf=c=>"guerras-de-europa-"+c.toLowerCase();
  const newCode=()=>{const A="ABCDEFGHJKLMNPQRSTUVWXYZ";let s="";for(let i=0;i<4;i++)s+=A[Math.random()*A.length|0];return s+(10+Math.random()*90|0)};
  const clean=c=>String(c||"").toUpperCase().replace(/[^A-Z0-9]/g,"").slice(0,8);
  function msg(t){const m=$("salaMsg");if(m)m.textContent=t}
  function leave(){try{peer&&peer.destroy()}catch(e){}peer=null;hub=null;isHub=false;code="";conns.clear();hubState.clear();me="yo";setOthers([]);setConn(false);
    try{history.replaceState(null,"",location.pathname)}catch(e){}}
  function create(tries){if(typeof Peer!=="function"){msg("No se pudo cargar la conexión online. Revisa tu internet y recarga.");return}
    leave();code=newCode();msg("Creando sala…");isHub=true;peer=new Peer(idOf(code));
    peer.on("open",id=>{me=id;hubBroadcast();setConn(true);msg("");try{history.replaceState(null,"","?sala="+code)}catch(e){}});
    peer.on("connection",hubAccept);
    peer.on("error",e=>{if(e.type==="unavailable-id"&&(tries||0)<5){create((tries||0)+1);return}msg("Error de conexión ("+e.type+"). Prueba otra vez.")});
    peer.on("disconnected",()=>{try{peer.reconnect()}catch(e){}})}
  function join(c){c=clean(c);if(!c){msg("Escribe el código de la sala.");return}
    if(typeof Peer!=="function"){msg("No se pudo cargar la conexión online. Revisa tu internet y recarga.");return}
    leave();code=c;msg("Entrando en la sala "+c+"…");peer=new Peer();
    peer.on("open",id=>{me=id;fire();hub=peer.connect(idOf(c),{reliable:true});
      hub.on("open",()=>{setConn(true);msg("");hub.send({k:"p",pres});try{history.replaceState(null,"","?sala="+c)}catch(e){}});
      hub.on("data",d=>{if(!d||typeof d!=="object")return;if(d.k==="peers"&&Array.isArray(d.list))setOthers(d.list);else if(d.k==="e"&&typeof d.topic==="string")deliver(d.topic,d.data,d.from)});
      hub.on("close",()=>{const was=connected;leave();if(was)msg("La sala se ha cerrado (quien la creó se ha ido).")})});
    peer.on("error",e=>{if(e.type==="peer-unavailable"){leave();msg("No existe la sala "+c+", o quien la creó ya no está.")}else msg("Error de conexión ("+e.type+").")})}
  // ---- caja de sala dentro del menu del juego ----
  function ui(){const box=$("sala");if(!box)return;const inRoom=!!code&&connected;
    $("salaIn").style.display=inRoom?"none":"";$("salaOn").style.display=inRoom?"":"none";
    if(inRoom){$("salaCodeTxt").textContent=code;$("salaCount").textContent=(others.size+1)+(others.size?" conectados":" conectado (tú)")}}
  function mountUI(){if($("sala"))return;const games=$("games");if(!games)return;
    const box=document.createElement("div");box.id="sala";box.style.marginBottom="10px";
    box.innerHTML='<div id="salaIn"><p class="note" style="margin-top:0">Crea una sala y pasa el código a tus amigos, o escribe el código de un amigo.</p>'+
      '<div class="lrow"><input type="text" id="salaCode" maxlength="8" placeholder="CÓDIGO" aria-label="Código de sala" style="width:96px;text-transform:uppercase">'+
      '<button class="lbtn" id="salaGo">Entrar</button><button class="lbtn" id="salaNew">Crear sala</button></div></div>'+
      '<div id="salaOn" style="display:none"><p style="margin:0 0 6px">Sala <b id="salaCodeTxt" style="color:var(--gold);letter-spacing:1px"></b> · <span id="salaCount"></span></p>'+
      '<div class="lrow"><button class="lbtn" id="salaCopy">Copiar enlace</button><button class="lbtn" id="salaOut">Salir de la sala</button></div></div>'+
      '<p class="note" id="salaMsg" aria-live="polite"></p>';
    games.parentNode.insertBefore(box,games);
    $("salaGo").onclick=()=>join($("salaCode").value);$("salaCode").onkeydown=e=>{if(e.key==="Enter")join($("salaCode").value)};
    $("salaNew").onclick=()=>create(0);$("salaOut").onclick=()=>{leave();msg("")};
    $("salaCopy").onclick=async()=>{const u=location.origin+location.pathname+"?sala="+code;
      try{await navigator.clipboard.writeText(u);msg("Enlace copiado: "+u)}catch(e){msg("Pasa este enlace: "+u)}};
    ui();const q=clean(new URLSearchParams(location.search).get("sala"));if(q)join(q)}
  function patchGame(){                           // textos del menu pensados para Claude -> versión web
    if(typeof window.renderGames!=="function"||window.renderGames.__web)return;const orig=window.renderGames;
    const f=function(){orig.apply(this,arguments);const n=$("netInfo");
      if(n)n.textContent="Para jugar con amigos: crea una sala, añade huecos «Amigo online» y pásales el código o el enlace. Cuando entren, verán tu partida aquí y podrán unirse.";
      const g=$("games");if(g&&!others.size&&g.textContent.indexOf("Aún no hay")>=0&&!connected)g.firstChild.textContent="Entra en una sala para ver las partidas de tus amigos."};
    f.__web=true;window.renderGames=f}
  window.claude={use:async n=>{if(n!=="room")return null;mountUI();patchGame();return room}};
})();
