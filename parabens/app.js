(function(){
const C = window.CONFIG, $ = s => document.querySelector(s);
const PARTY = new URLSearchParams(location.search).has('festa'); // ?festa para pré-visualizar o dia

/* textos personalizados */
$('#nome').textContent = C.nome;
$('#remetente').textContent = C.remetente;
document.querySelectorAll('.idade').forEach(e => e.textContent = C.idade);
document.title = `Parabéns, ${C.nome}! 🐱🎂`;

/* ---------- confetti ---------- */
const cv = $('#confetti'), cx = cv.getContext('2d');
let parts = [], raf = 0;
const COLORS = ['#8fd3b2','#3f9b78','#b9e1f4','#6cb8de','#ffffff','#cfeee0'];
function size(){ cv.width = innerWidth; cv.height = innerHeight; }
addEventListener('resize', size); size();
function burst(n = 140, x = innerWidth/2, y = innerHeight*.35){
  for(let i=0;i<n;i++){
    const a = Math.random()*Math.PI*2, v = 4+Math.random()*9;
    parts.push({x,y,vx:Math.cos(a)*v,vy:Math.sin(a)*v-5,g:.22,s:5+Math.random()*7,
      c:COLORS[i%COLORS.length],r:Math.random()*6,vr:(Math.random()-.5)*.4,
      e:Math.random()<.12?'🐾':null,life:150+Math.random()*80});
  }
  if(!raf) loop();
}
function loop(){
  cx.clearRect(0,0,cv.width,cv.height);
  parts = parts.filter(p => p.life-- > 0 && p.y < cv.height+30);
  for(const p of parts){
    p.vy += p.g; p.vx *= .99; p.x += p.vx; p.y += p.vy; p.r += p.vr;
    cx.save(); cx.translate(p.x,p.y); cx.rotate(p.r); cx.globalAlpha = Math.min(1,p.life/40);
    if(p.e){ cx.font = p.s*2.4+'px serif'; cx.fillText(p.e,0,0); }
    else { cx.fillStyle = p.c; cx.fillRect(-p.s/2,-p.s/3,p.s,p.s*.66); }
    cx.restore();
  }
  raf = parts.length ? requestAnimationFrame(loop) : 0;
}
const rain = () => { for(let i=0;i<5;i++) setTimeout(()=>burst(60,Math.random()*innerWidth,-10),i*250); };
const party = () => { burst(180); setTimeout(rain,400); };
$('#partyBtn').onclick = party;

/* ---------- contagem decrescente ---------- */
const target = new Date(C.data.ano, C.data.mes-1, C.data.dia, 0,0,0);
const two = n => String(n).padStart(2,'0');
let celebrated = false;
function tick(){
  let ms = target - Date.now();
  if(PARTY) ms = 0;
  if(ms <= 0){
    $('#countdown').style.display = 'none';
    $('#cdLabel').textContent = '🎉 É hoje! (ou foi há pouco, o bolo ainda deve existir)';
    $('#heroSub').textContent = 'PARABÉNS! Que comece a temporada!';
    $('#partyBtn').textContent = '🎂 Mais confetti!';
    if(!celebrated){ celebrated = true; setTimeout(party,600); }
    return;
  }
  const s = Math.floor(ms/1000);
  $('#cd-d').textContent = Math.floor(s/86400);
  $('#cd-h').textContent = two(Math.floor(s%86400/3600));
  $('#cd-m').textContent = two(Math.floor(s%3600/60));
  $('#cd-s').textContent = two(s%60);
}
tick(); setInterval(tick,1000);

/* ---------- gatas ---------- */
function catSVG(c){
  return `<svg viewBox="0 0 120 120" style="--fur:${c.pelo};--fur2:${c.pelo2}" role="img" aria-label="Gata ${c.nome}">
    <path class="tail fur2" d="M88 108c22 2 30-14 24-30-3-8 4-10 6-3 8 24-6 46-32 40z"/>
    <ellipse class="fur" cx="60" cy="90" rx="34" ry="26"/>
    <ellipse class="fur2" cx="44" cy="112" rx="10" ry="6"/><ellipse class="fur2" cx="76" cy="112" rx="10" ry="6"/>
    <polygon class="fur" points="30,38 34,6 58,28"/><polygon class="fur" points="90,38 86,6 62,28"/>
    <polygon fill="#f6b6c1" points="36,30 38,15 50,27"/><polygon fill="#f6b6c1" points="84,30 82,15 70,27"/>
    <ellipse class="fur" cx="60" cy="54" rx="31" ry="27"/>
    <path class="fur2" d="M52 30q8-6 16 0-8 6-16 0zM60 26v10" opacity=".6"/>
    <g class="eye"><ellipse cx="46" cy="52" rx="7" ry="8" fill="#6fcf97"/><ellipse cx="46" cy="52" rx="2.6" ry="6" fill="#16352c"/><circle cx="48" cy="49" r="1.6" fill="#fff"/></g>
    <g class="eye"><ellipse cx="74" cy="52" rx="7" ry="8" fill="#6fcf97"/><ellipse cx="74" cy="52" rx="2.6" ry="6" fill="#16352c"/><circle cx="76" cy="49" r="1.6" fill="#fff"/></g>
    <path d="M56 62h8l-4 5z" fill="#f08aa0"/>
    <path d="M60 67q-4 6-9 3M60 67q4 6 9 3" fill="none" stroke="#5a4a4a" stroke-width="1.6" stroke-linecap="round"/>
    <g stroke="#ffffffcc" stroke-width="1.3" stroke-linecap="round"><path d="M34 62l-16-3M34 66l-16 4M86 62l16-3M86 66l16 4"/></g>
    <ellipse cx="38" cy="64" rx="5" ry="3" fill="#f6b6c1" opacity=".5"/><ellipse cx="82" cy="64" rx="5" ry="3" fill="#f6b6c1" opacity=".5"/>
  </svg><div class="nm">${c.nome}</div>`;
}
let pets = 0;
const SAYS = ['prrr 💕','miau!','🐾','💚','💙','prrrrr','✨'];
C.gatas.forEach(c => {
  const el = document.createElement('div');
  el.className = 'cat'; el.innerHTML = catSVG(c);
  el.onclick = e => {
    pets++; $('#petCount').textContent = pets;
    el.classList.remove('pet'); void el.offsetWidth; el.classList.add('pet');
    const f = document.createElement('span'); f.className = 'float';
    f.textContent = SAYS[Math.floor(Math.random()*SAYS.length)];
    const r = el.getBoundingClientRect();
    f.style.left = (e.clientX-r.left-10)+'px'; f.style.top = (e.clientY-r.top-10)+'px';
    el.appendChild(f); setTimeout(()=>f.remove(),1200);
    if(pets === 26){ burst(100,e.clientX,e.clientY); }
  };
  $('#cats').appendChild(el);
});

/* ---------- treino ---------- */
let reps = 0;
const GYM = ['Boa! Aquecimento feito.','Já se sente o glúteo a agradecer.','Mais uma! O espelho aprova.','Isto já conta como cardio.','Estás a meio, não desistas!','As gatas assistem, impressionadas.','Reta final, respira!'];
$('#repBtn').onclick = () => {
  if(reps >= C.idade){ reps = 0; }
  reps++;
  $('#reps').textContent = reps;
  $('#prog').style.strokeDashoffset = 326.7*(1-reps/C.idade);
  const ring = $('#ring'); ring.classList.remove('bump'); void ring.offsetWidth; ring.classList.add('bump');
  if(reps === C.idade){
    $('#gymMsg').textContent = '🏆 Série completa! Direito a bolo (e a descansar). Toca outra vez para repetir.';
    burst(160);
  } else $('#gymMsg').textContent = GYM[Math.floor(reps/C.idade*GYM.length)];
};

/* ---------- biscoito ---------- */
const FORTUNES = [
  'Vais receber uma proposta de trabalho. A taxa de conversão será espetacular.',
  'Alguém no ginásio vai perguntar-te como se faz. Tu vais saber.',
  'As gatas decidem-se por ti hoje: dormir no sítio onde estavas sentada.',
  'Vais ter um dia em que tudo corre bem. Desconfia, mas aproveita.',
  'Vais citar o Friends numa conversa e só uma pessoa vai perceber. Essa é a pessoa certa.',
  'Capricórnio previsto: planos cumpridos com 3 dias de avanço.',
  'Um carrinho de compras abandonado vai ser recuperado graças a ti. 🛒',
  'Este ano é o The One Where Tudo Corre Bem.',
  'Uma coisa pequenina e fofa vai alegrar-te o dia. Provavelmente tem bigodes.',
  'Vais encontrar o equilíbrio entre treino, trabalho e sofá. Mas o sofá ganha.',
  'Could this year BE any better? Sim.',
  'Vais rir tanto de uma série que vais perder o fio à meada, e não há mal nenhum.'
];
let fi = -1;
$('#cookieBtn').onclick = e => {
  let n; do { n = Math.floor(Math.random()*FORTUNES.length); } while(n === fi);
  fi = n; $('#fortune').textContent = FORTUNES[n];
  const b = e.currentTarget; b.classList.remove('open'); void b.offsetWidth; b.classList.add('open');
  const r = b.getBoundingClientRect(); burst(30, r.left+r.width/2, r.top+r.height/2);
};

/* ---------- coisas fofas (26) ---------- */
const FOFAS = ['🐱 gatas','🐾 patinhas','🧸 peluches','☕ cafezinho','🍵 chá verde','🌿 plantinhas','🧁 cupcakes','🍓 morangos','🎀 lacinhos','🌸 florzinhas','🕯️ velinhas','📓 cadernos','🖍️ canetas giras','🍪 bolachinhas','🐥 pintainhos','🦋 borboletas','🍀 trevos','☁️ nuvens','⭐ estrelinhas','🧦 meias fofas','🎧 playlists','🛍️ encomendas a chegar','🎬 maratonas de séries','🥑 abacates','💚 verde','💙 azul clarinho'];
FOFAS.slice(0,C.idade).forEach(t => {
  const d = document.createElement('span'); d.className = 'chip'; d.textContent = t;
  d.addEventListener('touchstart',()=>d.classList.toggle('on'),{passive:true});
  $('#chips').appendChild(d);
});

/* ---------- segredo ---------- */
const sec = $('#secret');
const open = () => { $('#secretMsg').hidden = false; sec.style.display='none'; burst(80); };
sec.onclick = open; sec.onkeydown = e => (e.key==='Enter'||e.key===' ') && open();

/* ---------- revelar ao scroll ---------- */
document.querySelectorAll('.card,h2,.cat').forEach(e => e.classList.add('rv'));
const io = new IntersectionObserver(es => es.forEach(en => {
  if(!en.isIntersecting) return;
  en.target.classList.add('in'); io.unobserve(en.target);
  if(en.target.id === 'bars' || en.target.querySelector?.('#bars')){
    document.querySelectorAll('.bar').forEach(b => b.querySelector('i').style.width = b.dataset.v+'%');
  }
}),{threshold:.15});
document.querySelectorAll('.rv').forEach(e => io.observe(e));
new IntersectionObserver((es,o)=>es.forEach(en=>{ if(en.isIntersecting){
  document.querySelectorAll('.bar').forEach(b => b.querySelector('i').style.width = b.dataset.v+'%'); o.disconnect(); }
}),{threshold:.3}).observe($('#bars'));
})();
