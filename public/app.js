import { firebaseConfig, ADMIN_EMAIL } from './firebase-config.js';
import { instalarEstudo } from './estudo.js';
import { initializeApp, deleteApp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import {
  getAuth, initializeAuth, inMemoryPersistence, onAuthStateChanged, signInWithEmailAndPassword, signOut,
  updatePassword, createUserWithEmailAndPassword, sendPasswordResetEmail, sendEmailVerification,
  EmailAuthProvider, reauthenticateWithCredential
} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import {
  getFirestore, doc, getDoc, setDoc, updateDoc, collection, onSnapshot, serverTimestamp, arrayUnion, arrayRemove, writeBatch, addDoc, deleteDoc
} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';

const $ = id => document.getElementById(id);
const SCREENS = ['s-carregando', 's-config', 's-login', 's-trocar', 's-verificar', 's-bloqueado', 's-app'];
const tela = id => SCREENS.forEach(s => { $(s).hidden = s !== id; });
const ADM = ADMIN_EMAIL.trim().toLowerCase();
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const slug = s => norm(s).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const msg = (el, t, tipo) => { el.textContent = t || ''; el.className = 'msg' + (tipo ? ' ' + tipo : ''); };
const fmtData = ts => ts && ts.toDate ? ts.toDate().toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '—';

/* ---------- config ---------- */
if (!firebaseConfig.apiKey || firebaseConfig.apiKey.startsWith('COLE')) { tela('s-config'); throw new Error('firebase-config.js não preenchido'); }
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

/* ---------- estado ---------- */
let user = null, perfil = null, isAdmin = false, unsubPerfil = null, unsubUsers = null;
let revisados = new Set();
let BIB = null;              // biblioteca carregada
const IX = { r: new Map(), tema: new Map(), livro: new Map(), assunto: new Map(), temaOrdem: new Map() };

function erroPt(e) {
  const c = (e && e.code) || '';
  const m = {
    'auth/invalid-credential': 'E-mail ou senha incorretos.', 'auth/wrong-password': 'E-mail ou senha incorretos.',
    'auth/user-not-found': 'E-mail ou senha incorretos.', 'auth/invalid-email': 'Digite um e-mail válido.',
    'auth/too-many-requests': 'Muitas tentativas. Aguarde alguns minutos e tente de novo.',
    'auth/email-already-in-use': 'Este e-mail já tem uma conta.', 'auth/weak-password': 'Senha fraca: use pelo menos 8 caracteres.',
    'auth/requires-recent-login': 'Por segurança, saia e entre de novo antes de trocar a senha.',
    'auth/network-request-failed': 'Sem conexão. Verifique a internet.', 'permission-denied': 'Sem permissão para esta ação.'
  };
  return m[c] || ('Não foi possível concluir (' + (c || e.message) + ').');
}
let senhaDoLogin = '';   // senha usada no login (só em memória), para exigir uma nova diferente
function checaSenha(nova, conf) {
  return { len: nova.length >= 8, mix: /[a-zA-Z]/.test(nova) && /\d/.test(nova), dif: !senhaDoLogin || nova !== senhaDoLogin, eq: nova.length > 0 && nova === conf };
}

/* ---------- login ---------- */
$('f-login').addEventListener('submit', async ev => {
  ev.preventDefault();
  const email = $('l-email').value.trim(), senha = $('l-senha').value, out = $('login-msg');
  if (!email || !senha) return msg(out, 'Preencha e-mail e senha.', 'err');
  const b = ev.submitter; b.disabled = true; msg(out, 'Entrando…');
  try { senhaDoLogin = senha; await signInWithEmailAndPassword(auth, email, senha); msg(out, ''); }
  catch (e) { msg(out, erroPt(e), 'err'); } finally { b.disabled = false; }
});
$('b-esqueci').addEventListener('click', async () => {
  const email = $('l-email').value.trim(), out = $('login-msg');
  if (!email) return msg(out, 'Digite seu e-mail no campo acima e clique de novo em "Esqueci minha senha".', 'err');
  try { await sendPasswordResetEmail(auth, email); msg(out, 'Se o e-mail estiver cadastrado, você vai receber um link para criar uma nova senha.', 'ok'); }
  catch (e) { msg(out, erroPt(e), 'err'); }
});
$('b-adm1').addEventListener('click', async () => {
  const email = $('l-email').value.trim().toLowerCase(), senha = $('l-senha').value, out = $('login-msg');
  if (email !== ADM) return msg(out, 'Esta opção é só para o e-mail do administrador. Digite-o no campo E-mail.', 'err');
  const r = checaSenha(senha, senha);
  if (!r.len || !r.mix || !r.dif) return msg(out, 'Digite no campo Senha a senha que você quer usar: 8+ caracteres, letras e números, diferente da senha inicial.', 'err');
  try { const cred = await createUserWithEmailAndPassword(auth, email, senha); await sendEmailVerification(cred.user); }
  catch (e) { msg(out, e.code === 'auth/email-already-in-use' ? 'A conta do administrador já existe. Use Entrar (ou "Esqueci minha senha").' : erroPt(e), 'err'); }
});
document.querySelectorAll('[data-sair]').forEach(b => b.addEventListener('click', () => signOut(auth)));

$('b-ver-ok').addEventListener('click', async () => {
  await user.reload();
  if (!auth.currentUser.emailVerified) return msg($('ver-msg'), 'Ainda não aparece como confirmado. Clique no link do e-mail e tente de novo.', 'err');
  await auth.currentUser.getIdToken(true); decidir(auth.currentUser);
});
$('b-ver-reenviar').addEventListener('click', async () => {
  try { await sendEmailVerification(auth.currentUser); msg($('ver-msg'), 'E-mail reenviado.', 'ok'); } catch (e) { msg($('ver-msg'), erroPt(e), 'err'); }
});

function pintaRegras() {
  const r = checaSenha($('t-nova').value, $('t-conf').value);
  document.querySelectorAll('#t-regras li').forEach(li => li.classList.toggle('ok', r[li.dataset.r]));
  return Object.values(r).every(Boolean);
}
['t-nova', 't-conf'].forEach(id => $(id).addEventListener('input', pintaRegras));
$('f-trocar').addEventListener('submit', async ev => {
  ev.preventDefault();
  const out = $('trocar-msg');
  if (!pintaRegras()) return msg(out, 'A nova senha ainda não atende a todos os itens acima.', 'err');
  const b = ev.submitter; b.disabled = true; msg(out, 'Salvando…');
  try {
    await updatePassword(auth.currentUser, $('t-nova').value);
    await updateDoc(doc(db, 'usuarios', user.uid), { trocarSenha: false });
    $('f-trocar').reset(); pintaRegras(); msg(out, ''); perfil.trocarSenha = false; entrarNoApp();
  } catch (e) { msg(out, erroPt(e), 'err'); if (e.code === 'auth/requires-recent-login') setTimeout(() => signOut(auth), 2500); }
  finally { b.disabled = false; }
});

/* ---------- decisão após autenticar ---------- */
onAuthStateChanged(auth, u => decidir(u));
async function decidir(u) {
  if (unsubPerfil) { unsubPerfil(); unsubPerfil = null; }
  if (unsubUsers) { unsubUsers(); unsubUsers = null; }
  user = u; perfil = null; isAdmin = false; BIB = null;
  if (!u) { tela('s-login'); return; }
  tela('s-carregando');
  const email = (u.email || '').toLowerCase();
  try {
    if (email === ADM) {
      if (!u.emailVerified) { $('ver-email').textContent = u.email; tela('s-verificar'); return; }
      isAdmin = true;
      const ref = doc(db, 'usuarios', u.uid);
      if (!(await getDoc(ref)).exists()) await setDoc(ref, { nome: 'Administrador', email, ativo: true, trocarSenha: false, revisados: [], admin: true, criadoEm: serverTimestamp() });
    }
    const snap = await getDoc(doc(db, 'usuarios', u.uid));
    if (!snap.exists()) { $('bloq-msg').textContent = 'Este e-mail não está cadastrado no Atlas. Peça acesso ao administrador.'; tela('s-bloqueado'); return; }
    perfil = snap.data();
    if (!perfil.ativo && !isAdmin) { $('bloq-msg').textContent = 'Seu acesso está bloqueado. Fale com o administrador.'; tela('s-bloqueado'); return; }
    if (perfil.trocarSenha && !isAdmin) { tela('s-trocar'); $('t-nova').focus(); return; }
    entrarNoApp();
  } catch (e) { $('bloq-msg').textContent = erroPt(e); tela('s-bloqueado'); }
}

async function entrarNoApp() {
  tela('s-app');
  $('nav-admin').hidden = !isAdmin;
  const nome = perfil.nome || user.email;
  $('u-nome').textContent = nome; $('u-ini').textContent = (nome.trim()[0] || '?').toUpperCase();
  revisados = new Set(perfil.revisados || []);
  updateDoc(doc(db, 'usuarios', user.uid), { ultimoAcesso: serverTimestamp() }).catch(() => {});
  unsubPerfil = onSnapshot(doc(db, 'usuarios', user.uid), s => {
    if (!s.exists()) return;
    perfil = s.data();
    if (!perfil.ativo && !isAdmin) { $('bloq-msg').textContent = 'Seu acesso foi bloqueado pelo administrador.'; tela('s-bloqueado'); signOut(auth); return; }
    revisados = new Set(perfil.revisados || []); navTemas();
  });
  $('view').innerHTML = '<p class="empty">Carregando a biblioteca…</p>';
  await carregarBiblioteca();
  if (isAdmin) iniciarAdmin();
  route();
}

/* ---------- biblioteca ---------- */
async function carregarBiblioteca() {
  try {
    const meta = await getDoc(doc(db, 'conteudo', 'meta'));
    if (!meta.exists()) { BIB = null; return; }
    const n = meta.data().partes || 0;
    const partes = await Promise.all(Array.from({ length: n }, (_, i) => getDoc(doc(db, 'conteudo', 'parte-' + i))));
    indexar(JSON.parse(partes.map(p => p.data().json).join('')));
    BIB.atualizadoEm = meta.data().atualizadoEm;
    if (isAdmin) $('ct-status').textContent = 'Publicada em ' + fmtData(BIB.atualizadoEm) + ' · versão ' + BIB.versao + ' · ' + BIB.resumos.length + ' resumos.';
  } catch (e) { BIB = null; console.error(e); }
}

function indexar(b) {
  BIB = b; IX.r.clear(); IX.tema.clear(); IX.livro.clear(); IX.assunto.clear(); IX.temaOrdem.clear();
  b.temas.forEach(t => { IX.tema.set(t.id, t); IX.temaOrdem.set(t.id, []); });
  b.livros.forEach(l => IX.livro.set(l.id, l));
  b.resumos.forEach(r => {
    r._txt = norm([r.titulo, r.assuntos.join(' '), IX.tema.get(r.tema)?.nome,
      r.refs.map(x => { const l = IX.livro.get(x.livro); return l ? l.titulo + ' ' + l.autores : ''; }).join(' '),
      r.html.replace(/<[^>]+>/g, ' ')].join(' '));
    r._plain = r.html.replace(/<svg[\s\S]*?<\/svg>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    IX.r.set(r.id, r);
    IX.temaOrdem.get(r.tema)?.push(r.id);
    r.assuntos.forEach(a => { const k = slug(a); if (!IX.assunto.has(k)) IX.assunto.set(k, { nome: a, ids: [] }); IX.assunto.get(k).ids.push(r.id); });
  });
  IX.temaOrdem.forEach(ids => ids.sort((a, b) => { const A = IX.r.get(a), B = IX.r.get(b); return A.nivel - B.nivel || A.ordem - B.ordem; }));
  navTemas();
}

const cor = t => 'var(' + (IX.tema.get(t)?.cor || '--ink') + ')';
const nivelNome = n => (BIB.niveis.find(x => x.n === n) || {}).nome || ('Nível ' + n);
const progTema = t => { const ids = IX.temaOrdem.get(t) || []; return { n: ids.filter(i => revisados.has(i)).length, tot: ids.length }; };
const proximo = t => (IX.temaOrdem.get(t) || []).find(i => !revisados.has(i));
const passoDe = id => { const r = IX.r.get(id), ids = IX.temaOrdem.get(r.tema); return { k: ids.indexOf(id) + 1, tot: ids.length, ids }; };

function navTemas() {
  const ul = $('nav-temas'); if (!ul) return;
  if (!BIB) { ul.innerHTML = ''; return; }
  ul.innerHTML = BIB.temas.map(t => { const p = progTema(t.id); return `<li><a href="#tema/${t.id}" data-v="tema/${t.id}" style="--c:var(${t.cor})"><span class="ring"></span>${esc(t.nome)}<span class="pc">${p.n}/${p.tot}</span></a></li>`; }).join('');
  marcaNav();
}
function marcaNav() {
  const h = (location.hash || '#inicio').slice(1);
  document.querySelectorAll('.side a[data-v], .tabbar a[data-v]').forEach(a => {
    const v = a.dataset.v, on = h === v || (!v.includes('/') && h.startsWith(v + '/')) || (v === 'livros' && h.startsWith('livro/')) || (v === 'assuntos' && h.startsWith('assunto/'))
      || (v.startsWith('tema/') && h.startsWith('resumo/') && IX.r.get(h.slice(7))?.tema === v.slice(5));
    on ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current');
  });
}

/* ---------- componentes ---------- */
function itemResumo(r, extra) {
  const ok = revisados.has(r.id);
  return `<a class="ritem" href="#resumo/${r.id}" style="--c:${cor(r.tema)}"><span class="dot"></span><span><span class="t">${esc(r.titulo)}</span>
    <span class="m">${esc(IX.tema.get(r.tema)?.nome)} · ${esc(nivelNome(r.nivel))}${r.refs.some(x => x.tipo === 'fonte') ? ' · com fonte' : ''}</span>${extra || ''}</span>
    ${ok ? '<span class="chk-ok">Revisado ✓</span>' : '<span></span>'}</a>`;
}
function capa(l) {
  const t = (l.temas || [])[0];
  return `<a class="book" href="#livro/${l.id}" style="--c:${cor(t)}"><span class="cover ${l.tipo === 'diretriz' ? 'diretriz' : ''}"><b>${esc(l.titulo)}</b><span>${esc(l.autores.split(',')[0])}${l.edicao ? ' · ' + esc(l.edicao) : ''}</span></span>
    <small>${esc(l.tipo === 'diretriz' ? 'Diretriz/artigo' : (l.editora + (l.ano ? ', ' + l.ano : '')))} · ${contaLivro(l.id)} resumos</small></a>`;
}
const contaLivro = id => BIB.resumos.filter(r => r.refs.some(x => x.livro === id)).length;
function semBiblioteca() {
  return `<div class="pg-h"><span class="eyebrow">Atlas Odonto</span><h1>Biblioteca ainda não publicada</h1><p>${isAdmin ? 'Vá ao Painel ADMIN e envie o arquivo biblioteca.json em "Biblioteca de conteúdo".' : 'O administrador ainda não publicou o conteúdo. Tente mais tarde.'}</p></div>`;
}

/* ---------- páginas ---------- */
function pgInicio() {
  if (!BIB) return semBiblioteca();
  const tot = BIB.resumos.length, feitos = BIB.resumos.filter(r => revisados.has(r.id)).length;
  let cont = '';
  const temaAtual = BIB.temas.map(t => t.id).find(t => { const p = progTema(t); return p.n > 0 && p.n < p.tot; }) || BIB.temas[0]?.id;
  const nx = temaAtual && proximo(temaAtual);
  if (nx) { const r = IX.r.get(nx), p = passoDe(nx);
    cont = `<div class="cta" style="--acc:${cor(r.tema)}"><div class="txt"><small>${feitos ? 'Continue de onde parou' : 'Comece por aqui'}</small><b>${esc(r.titulo)}</b><span>${esc(IX.tema.get(r.tema).nome)} · passo ${p.k} de ${p.tot} · ${esc(nivelNome(r.nivel))}</span></div><a class="btn" href="#resumo/${nx}">Abrir resumo</a></div>`; }
  const topAss = [...IX.assunto.entries()].sort((a, b) => b[1].ids.length - a[1].ids.length).slice(0, 18);
  return `<div class="pg-h" style="--acc:var(--c-farm)"><span class="eyebrow">Biblioteca de consulta</span><h1>Resumos de odontologia com a fonte de cada informação</h1>
    <p>Navegue pela trilha de cada tema, do básico ao aprofundamento, ou consulte por livro e por assunto. Cada resumo indica o livro, o capítulo e as páginas que o sustentam.</p>
    <div class="stats-line"><span><b>${tot}</b>resumos</span><span><b>${BIB.livros.length}</b>referências</span><span><b>${IX.assunto.size}</b>assuntos</span><span><b>${feitos}</b>revisados por você</span></div></div>
    ${cont}
    ${E.widgetInicio()}
    <div class="sec"><h3>Trilhas por tema</h3><div class="discs">${BIB.temas.map(t => { const p = progTema(t.id); const pct = p.tot ? Math.round(p.n / p.tot * 100) : 0;
      return `<a class="dcard" href="#tema/${t.id}" style="--c:var(${t.cor})"><div class="row"><span class="ring"></span><h3>${esc(t.nome)}</h3></div><p>${esc(t.descricao)}</p><span class="meta">${p.tot} passos · ${p.n} revisados</span><div class="bar"><i style="width:${pct}%"></i></div></a>`; }).join('')}</div></div>
    <div class="sec"><h3>Biblioteca <a href="#livros">Ver todos</a></h3><div class="shelf">${BIB.livros.filter(l => l.tipo === 'livro').map(capa).join('')}</div></div>
    <div class="sec"><h3>Assuntos mais conectados <a href="#assuntos">Ver todos</a></h3><div class="tags">${topAss.map(([k, a]) => `<a class="tag-l" href="#assunto/${k}">${esc(a.nome)}<i>${a.ids.length}</i></a>`).join('')}</div></div>`;
}

function pgTema(id) {
  const t = IX.tema.get(id); if (!t) return pgInicio();
  const p = progTema(id), nx = proximo(id), ids = IX.temaOrdem.get(id);
  const livros = BIB.livros.filter(l => BIB.resumos.some(r => r.tema === id && r.refs.some(x => x.livro === l.id)));
  let k = 0;
  const niveis = BIB.niveis.map(nv => {
    const itens = ids.filter(i => IX.r.get(i).nivel === nv.n); if (!itens.length) return '';
    const feitoN = itens.every(i => revisados.has(i));
    return `<div class="nivel ${feitoN ? 'feito' : ''}"><span class="num">${nv.n}</span><div><h3>${esc(nv.nome)}</h3><p>${esc(nv.desc)}</p>
      ${itens.map(i => { k++; const r = IX.r.get(i), ok = revisados.has(i), pr = i === nx;
        return `<a class="passo ${ok ? 'feito' : ''} ${pr ? 'prox' : ''}" href="#resumo/${i}"><span class="k">${String(k).padStart(2, '0')}</span><span class="tt">${esc(r.titulo)}<small>${esc(r.tipo || '')}${r.verificado ? ' · conferido no livro' : ''}</small></span><span class="st">${ok ? 'Revisado ✓' : pr ? 'Próximo' : ''}</span></a>`; }).join('')}</div></div>`;
  }).join('');
  return `<nav class="crumbs"><a href="#inicio">Início</a><span aria-hidden="true">›</span><span>Trilha</span></nav>
    <div class="pg-h" style="--acc:var(${t.cor})"><span class="eyebrow">Trilha de estudo</span><h1>${esc(t.nome)}</h1><p>${esc(t.descricao)} Siga os passos na ordem: cada nível prepara o seguinte.</p>
    <div class="stats-line"><span><b>${p.n}/${p.tot}</b>passos revisados</span><span><b>${livros.length}</b>referências</span></div></div>
    ${nx ? `<div class="cta" style="--acc:var(${t.cor})"><div class="txt"><small>Próximo passo</small><b>${esc(IX.r.get(nx).titulo)}</b><span>${esc(nivelNome(IX.r.get(nx).nivel))}</span></div><a class="btn" href="#resumo/${nx}">Continuar</a></div>`
      : `<div class="cta"><div class="txt"><small>Trilha completa</small><b>Você revisou todos os passos de ${esc(t.nome)}.</b></div></div>`}
    <div class="sec trilha" style="--acc:var(${t.cor})">${niveis}</div>
    <div class="sec"><h3>Referências deste tema</h3><div class="shelf">${livros.map(capa).join('')}</div></div>`;
}

function pgLivros() {
  const g = tipo => BIB.livros.filter(l => l.tipo === tipo);
  return `<div class="pg-h" style="--acc:var(--ink)"><span class="eyebrow">Biblioteca</span><h1>Livros e diretrizes</h1><p>As referências usadas nos resumos. Abra um livro para ver os resumos que saíram dele, por capítulo.</p></div>
    <div class="sec"><h3>Livros</h3><div class="shelf">${g('livro').map(capa).join('')}</div></div>
    <div class="sec"><h3>Diretrizes e artigos</h3><div class="shelf">${g('diretriz').map(capa).join('')}</div></div>`;
}

function pgLivro(id) {
  const l = IX.livro.get(id); if (!l) return pgLivros();
  const fonte = [], consulta = [];
  BIB.resumos.forEach(r => r.refs.filter(x => x.livro === id).forEach(x => (x.tipo === 'fonte' ? fonte : consulta).push({ r, x })));
  const vistos = new Set(fonte.map(o => o.r.id));
  const consultaU = consulta.filter(o => !vistos.has(o.r.id) && (vistos.add(o.r.id) || true));
  fonte.sort((a, b) => (parseInt(a.x.pags) || 0) - (parseInt(b.x.pags) || 0));
  return `<nav class="crumbs"><a href="#livros">Biblioteca</a><span aria-hidden="true">›</span><span>${esc(l.titulo)}</span></nav>
    <div class="pg-h" style="--acc:${cor((l.temas || [])[0])}"><span class="eyebrow">${l.tipo === 'diretriz' ? 'Diretriz / artigo' : 'Livro'}</span><h1>${esc(l.titulo)}</h1><p>${esc(l.autores)}${l.edicao ? ' · ' + esc(l.edicao) : ''}${l.editora ? ' · ' + esc(l.editora) : ''}${l.ano ? ', ' + l.ano : ''}</p></div>
    <div class="fontes"><h3>Como citar</h3><p style="margin:0">${esc(l.abnt)}</p></div>
    <div class="sec"><h3>Resumos escritos a partir deste livro</h3>${fonte.length ? `<div class="rlist">${fonte.map(o => itemResumo(o.r, `<span class="snip">${esc(o.x.cap || '')}${o.x.pags ? ' · p. ' + esc(o.x.pags) : ''}</span>`)).join('')}</div>` : '<p class="note-b">Ainda não há resumos conferidos neste livro. Eles entram à medida que o livro é processado.</p>'}</div>
    ${consultaU.length ? `<div class="sec"><h3>Indicado para conferir também</h3><div class="rlist">${consultaU.map(o => itemResumo(o.r)).join('')}</div></div>` : ''}`;
}

function pgAssuntos() {
  const lista = [...IX.assunto.entries()].sort((a, b) => a[1].nome.localeCompare(b[1].nome, 'pt-BR'));
  const grupos = {}; lista.forEach(([k, a]) => { const L = norm(a.nome)[0].toUpperCase(); (grupos[L] = grupos[L] || []).push([k, a]); });
  return `<div class="pg-h" style="--acc:var(--ink)"><span class="eyebrow">Assuntos</span><h1>Consulte por assunto</h1><p>Cada assunto liga resumos de temas diferentes. Por exemplo, "anestesia local" aparece em cirurgia e em farmacologia.</p></div>
    <div class="az">${Object.keys(grupos).sort().map(L => `<div><h4>${L}</h4><div class="tags">${grupos[L].map(([k, a]) => `<a class="tag-l" href="#assunto/${k}">${esc(a.nome)}<i>${a.ids.length}</i></a>`).join('')}</div></div>`).join('')}</div>`;
}

function pgAssunto(k) {
  const a = IX.assunto.get(k); if (!a) return pgAssuntos();
  const rel = new Map();
  a.ids.forEach(i => IX.r.get(i).assuntos.forEach(x => { const s = slug(x); if (s !== k) rel.set(s, (rel.get(s) || 0) + 1); }));
  const rs = a.ids.map(i => IX.r.get(i)).sort((x, y) => x.tema.localeCompare(y.tema) || x.nivel - y.nivel || x.ordem - y.ordem);
  return `<nav class="crumbs"><a href="#assuntos">Assuntos</a><span aria-hidden="true">›</span><span>${esc(a.nome)}</span></nav>
    <div class="pg-h" style="--acc:var(--ink)"><span class="eyebrow">Assunto</span><h1>${esc(a.nome)}</h1><p>${rs.length} resumo${rs.length > 1 ? 's' : ''} em ${new Set(rs.map(r => r.tema)).size} tema(s).</p></div>
    <div class="rlist">${rs.map(r => itemResumo(r)).join('')}</div>
    ${rel.size ? `<div class="sec"><h3>Assuntos relacionados</h3><div class="tags">${[...rel.entries()].sort((x, y) => y[1] - x[1]).slice(0, 14).map(([s]) => `<a class="tag-l" href="#assunto/${s}">${esc(IX.assunto.get(s).nome)}</a>`).join('')}</div></div>` : ''}`;
}

function pgResumo(id) {
  const r = IX.r.get(id); if (!r) return pgInicio();
  const t = IX.tema.get(r.tema), p = passoDe(id), ok = revisados.has(id);
  const ant = p.ids[p.k - 2] && IX.r.get(p.ids[p.k - 2]), prox = p.ids[p.k] && IX.r.get(p.ids[p.k]);
  const score = new Map(); const meus = new Set(r.assuntos.map(slug));
  BIB.resumos.forEach(o => { if (o.id === id) return; const n = o.assuntos.filter(a => meus.has(slug(a))).length; if (n) score.set(o.id, n); });
  const rel = [...score.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([i]) => IX.r.get(i));
  const fontes = r.refs.map(x => { const l = IX.livro.get(x.livro); if (!l) return '';
    return `<li><a href="#livro/${l.id}">${esc(l.titulo)}</a> · <span class="badge ${x.tipo === 'fonte' ? 'ok' : ''}">${x.tipo === 'fonte' ? 'Fonte deste resumo' : 'Para conferir e aprofundar'}</span>
      ${x.cap || x.pags ? `<span class="onde">${esc(x.cap || '')}${x.pags ? ' · p. ' + esc(x.pags) : ''}</span>` : ''}<span class="abnt">${esc(l.abnt)}</span></li>`; }).join('');
  const B = E.blocoResumo(r);
  const selos = (r.atualizado ? `<span class="badge">Atualizado em ${esc(r.atualizado)}</span>` : '') + (r.diretriz ? `<span class="badge ok">Segue ${esc(r.diretriz)}</span>` : '');
  const status = r.verificado ? '<span class="badge ok">Conferido no livro</span>' : `<span class="badge wait" title="${esc(r.parcial || 'Resumo escrito antes da conferência capítulo a capítulo')}">${r.parcial ? 'Conferido em parte' : 'Aguardando conferência no livro'}</span>`;
  return `<nav class="crumbs"><a href="#tema/${t.id}">${esc(t.nome)}</a><span aria-hidden="true">›</span><span>${esc(nivelNome(r.nivel))}</span><span aria-hidden="true">›</span><span>Passo ${p.k} de ${p.tot}</span></nav>
    <article style="--acc:var(${t.cor})">
      <header class="r-head"><span class="tag">${esc(r.tipo || '')}</span><h1>${esc(r.titulo)}</h1>
        <div class="r-meta">${status}${selos}${r.assuntos.map(a => `<a class="tag-l" href="#assunto/${slug(a)}">${esc(a)}</a>`).join('')}</div>${B.topo}</header>
      <div class="t-body r-body">${B.aviso}${r.html}</div>
      ${B.meio}
      ${r.modelo3d ? `<div id="v3d-box" data-m="${esc(r.modelo3d.join(','))}"></div>` : ''}
      <div class="sec fontes"><h3>Referências</h3><ol>${fontes}</ol>${!r.verificado ? `<p class="note-b" style="margin:10px 0 0">${esc(r.parcial || 'Este resumo ainda será conferido capítulo a capítulo no livro indicado. Até lá, use-o como roteiro e confirme os detalhes na fonte.')}</p>` : ''}</div>
      <div class="done-row"><button class="rev" type="button" id="b-rev" aria-pressed="${ok}">${ok ? 'Revisado ✓' : 'Marcar como revisado'}</button>
        ${prox ? `<a class="btn" href="#resumo/${prox.id}" id="b-seguir">${ok ? 'Próximo passo' : 'Marcar e seguir para o próximo'}</a>` : `<a class="btn ghost" href="#tema/${t.id}">Voltar à trilha</a>`}</div>
      ${B.fim}
      ${rel.length ? `<div class="sec"><h3>Relacionados por assunto</h3><div class="rlist">${rel.map(o => itemResumo(o)).join('')}</div></div>` : ''}
      <nav class="pager">${ant ? `<a href="#resumo/${ant.id}"><small>← Passo anterior</small><b>${esc(ant.titulo)}</b></a>` : '<span></span>'}${prox ? `<a class="nx" href="#resumo/${prox.id}"><small>Próximo passo →</small><b>${esc(prox.titulo)}</b></a>` : ''}</nav>
    </article>`;
}

function posResumo(id) {
  const b = $('b-rev'); if (b) b.addEventListener('click', () => toggleRev(id));
  const s = $('b-seguir'); if (s && !revisados.has(id)) s.addEventListener('click', () => { toggleRev(id, true); });
  const box = $('v3d-box'); if (box && window.Atlas3D) window.Atlas3D.mount(box, box.dataset.m.split(','));
  ligarCalculadora();
  E.posResumo(IX.r.get(id));
}

async function toggleRev(id, soMarcar) {
  const on = revisados.has(id); if (soMarcar && on) return;
  on ? revisados.delete(id) : revisados.add(id);
  const b = $('b-rev'); if (b) { b.setAttribute('aria-pressed', !on); b.textContent = !on ? 'Revisado ✓' : 'Marcar como revisado'; }
  navTemas();
  try { await updateDoc(doc(db, 'usuarios', user.uid), { revisados: on ? arrayRemove(id) : arrayUnion(id) }); }
  catch (e) { on ? revisados.add(id) : revisados.delete(id); navTemas(); alertaStatus(erroPt(e)); }
}
function alertaStatus(t) { const s = $('status'); if (!s) return; s.hidden = false; s.textContent = t; setTimeout(() => { s.hidden = true; }, 4000); }

/* ---------- busca ---------- */
function pgBusca(q) {
  const term = norm(q.trim()); if (term.length < 2) return pgInicio();
  const words = term.split(/\s+/).filter(Boolean);
  const hit = BIB.resumos.filter(r => words.every(w => r._txt.includes(w)))
    .map(r => ({ r, s: (norm(r.titulo).includes(term) ? 10 : 0) + (r.assuntos.some(a => norm(a).includes(term)) ? 5 : 0) }))
    .sort((a, b) => b.s - a.s);
  const livros = BIB.livros.filter(l => words.every(w => norm(l.titulo + ' ' + l.autores).includes(w)));
  const ass = [...IX.assunto.entries()].filter(([, a]) => norm(a.nome).includes(term));
  const snip = r => { const t = r._plain, i = norm(t).indexOf(words[0]); if (i < 0) return '';
    const a = Math.max(0, i - 60), frag = t.slice(a, i + 120);
    return `<span class="snip">${a ? '…' : ''}${esc(frag).replace(new RegExp('(' + words[0].replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')', 'i'), '<mark>$1</mark>')}…</span>`; };
  return `<div class="pg-h" style="--acc:var(--ink)"><span class="eyebrow">Busca</span><h1>“${esc(q.trim())}”</h1><p>${hit.length} resumo(s)${livros.length ? ', ' + livros.length + ' livro(s)' : ''}${ass.length ? ', ' + ass.length + ' assunto(s)' : ''}.</p></div>
    ${ass.length ? `<div class="sec" style="margin-top:0"><h3>Assuntos</h3><div class="tags">${ass.map(([k, a]) => `<a class="tag-l" href="#assunto/${k}">${esc(a.nome)}<i>${a.ids.length}</i></a>`).join('')}</div></div>` : ''}
    ${livros.length ? `<div class="sec"><h3>Livros</h3><div class="shelf">${livros.map(capa).join('')}</div></div>` : ''}
    <div class="sec"><h3>Resumos</h3>${hit.length ? `<div class="rlist">${hit.map(o => itemResumo(o.r, snip(o.r))).join('')}</div>` : '<p class="note-b">Nada encontrado. Tente outro termo, como "anestesia", "Black" ou "obturação".</p>'}</div>`;
}
let tBusca = null;
$('q').addEventListener('input', () => { clearTimeout(tBusca); tBusca = setTimeout(() => render(), 160); });

/* ---------- módulo de estudo ---------- */
const E = instalarEstudo({
  esc, norm, slug, $, IX, cor, nivelNome, itemResumo, ligarCalculadora,
  BIB: () => BIB, revisados: () => revisados, perfil: () => perfil,
  perfilLocal: o => { if (perfil) Object.assign(perfil, o); },
  atualizar: o => updateDoc(doc(db, 'usuarios', user.uid), o).catch(e => alertaStatus(erroPt(e))),
  enviarCorrecao: d => addDoc(collection(db, 'correcoes'), { ...d, uid: user.uid, nome: perfil?.nome || '', email: user.email, status: 'aberta', criadoEm: serverTimestamp() }),
  render: () => render()
});

/* ---------- roteamento ---------- */
function render() {
  const h = decodeURIComponent((location.hash || '#inicio').slice(1));
  const [rota, arg] = [h.split('/')[0], h.split('/').slice(1).join('/')];
  const view = $('view');
  ['v-perfil', 'v-admin'].forEach(v => { $(v).hidden = true; });
  view.hidden = false;
  if (rota === 'perfil') { view.hidden = true; $('v-perfil').hidden = false; renderPerfil(); marcaNav(); return; }
  if (rota === 'admin' && isAdmin) { view.hidden = true; $('v-admin').hidden = false; marcaNav(); return; }
  const q = $('q').value;
  let html;
  let hook = null;
  if (!BIB) html = semBiblioteca();
  else if (q.trim().length >= 2) html = pgBusca(q);
  else if (E.rotas[rota]) { const [h, f] = E.rotas[rota](arg); html = h; hook = f; }
  else html = ({ tema: () => pgTema(arg), livros: () => pgLivros(), livro: () => pgLivro(arg), assuntos: () => pgAssuntos(),
    assunto: () => pgAssunto(arg), resumo: () => pgResumo(arg) }[rota] || pgInicio)();
  view.innerHTML = html;
  if (hook && !q.trim()) hook();
  if (rota === 'resumo' && !q.trim() && BIB) posResumo(arg);
  const nd = $('n-dev'); if (nd) { const n = E.contagens().devidos; nd.textContent = n ? n : ''; }
  marcaNav();
}
function route() { fecharMenu(); if ($('q').value) $('q').value = ''; render(); window.scrollTo(0, 0); }

/* ---------- menu lateral no celular ---------- */
function abrirMenu() { document.body.classList.add('menu-aberto'); $('b-menu').setAttribute('aria-expanded', 'true'); }
function fecharMenu() { document.body.classList.remove('menu-aberto'); $('b-menu').setAttribute('aria-expanded', 'false'); }
['b-menu', 'b-menu2'].forEach(id => $(id).addEventListener('click', () => document.body.classList.contains('menu-aberto') ? fecharMenu() : abrirMenu()));
$('scrim').addEventListener('click', fecharMenu);
$('menu-lateral').addEventListener('click', ev => { if (ev.target.closest('a')) fecharMenu(); });
document.addEventListener('keydown', ev => { if (ev.key === 'Escape') fecharMenu(); });
window.addEventListener('hashchange', () => { if (!$('s-app').hidden) route(); });

/* ---------- perfil ---------- */
function renderPerfil() {
  if (!perfil) return;
  $('pf-nome').textContent = perfil.nome || '—';
  $('pf-email').textContent = user.email + (isAdmin ? ' · administrador' : '');
  const tot = BIB ? BIB.resumos.length : 0, feitos = BIB ? BIB.resumos.filter(r => revisados.has(r.id)).length : 0;
  const pct = tot ? Math.round(feitos / tot * 100) : 0;
  $('pf-pct').textContent = pct + '%';
  $('pf-arc').style.strokeDashoffset = String(314.16 * (1 - pct / 100));
  const r = $('pf-resumo'); r.textContent = '';
  r.append('Você revisou ', Object.assign(document.createElement('strong'), { textContent: feitos + ' de ' + tot + ' resumos' }), '. ');
  r.append(feitos === 0 ? 'Abra uma trilha e siga os passos na ordem.' : feitos === tot ? 'Todas as trilhas concluídas!' : 'Continue pelas trilhas abaixo.');
  const box = $('pf-discs'); box.innerHTML = '';
  (BIB ? BIB.temas : []).forEach(t => {
    const p = progTema(t.id), pc = p.tot ? Math.round(p.n / p.tot * 100) : 0;
    const a = document.createElement('a'); a.className = 'pf-d'; a.href = '#tema/' + t.id; a.style.setProperty('--c', 'var(' + t.cor + ')');
    a.innerHTML = '<div class="row"><span></span><span></span></div><div class="bar"><i></i></div>';
    a.querySelector('.row span').textContent = t.nome; a.querySelector('.row span:last-child').textContent = p.n + '/' + p.tot + ' · ' + pc + '%';
    a.querySelector('.bar i').style.width = pc + '%'; box.appendChild(a);
  });
  const lista = $('pf-lista'); lista.innerHTML = '';
  (BIB ? BIB.temas : []).forEach(t => {
    const ids = (IX.temaOrdem.get(t.id) || []).filter(i => revisados.has(i)); if (!ids.length) return;
    const div = document.createElement('div'); const h = document.createElement('h4'); h.textContent = t.nome; const ul = document.createElement('ul');
    ids.forEach(i => { const li = document.createElement('li'); const a = document.createElement('a'); a.href = '#resumo/' + i; a.textContent = IX.r.get(i).titulo; li.appendChild(a); ul.appendChild(li); });
    div.append(h, ul); lista.appendChild(div);
  });
  if (!lista.children.length) { const p = document.createElement('p'); p.style.cssText = 'color:var(--muted);margin:0'; p.textContent = 'Nenhum resumo revisado ainda.'; lista.appendChild(p); }
}
$('f-senha').addEventListener('submit', async ev => {
  ev.preventDefault();
  const out = $('senha-msg'), atual = $('p-atual').value, nova = $('p-nova').value, conf = $('p-conf').value, r = checaSenha(nova, conf);
  if (!atual) return msg(out, 'Digite sua senha atual.', 'err');
  if (!r.len || !r.mix) return msg(out, 'A nova senha precisa ter 8+ caracteres, com letras e números.', 'err');
  if (!r.dif) return msg(out, 'A nova senha não pode ser a senha inicial.', 'err');
  if (!r.eq) return msg(out, 'As duas senhas novas não são iguais.', 'err');
  const b = ev.submitter; b.disabled = true;
  try { await reauthenticateWithCredential(auth.currentUser, EmailAuthProvider.credential(auth.currentUser.email, atual)); await updatePassword(auth.currentUser, nova); $('f-senha').reset(); msg(out, 'Senha alterada.', 'ok'); }
  catch (e) { msg(out, erroPt(e), 'err'); } finally { b.disabled = false; }
});

/* ---------- admin ---------- */
let usuarios = [];
let turmas = [], materiais = [], correcoes = [], unsubAdm = [];
function iniciarAdmin() {
  unsubUsers = onSnapshot(collection(db, 'usuarios'), snap => {
    usuarios = snap.docs.map(d => ({ uid: d.id, ...d.data() })).sort((a, b) => (b.admin ? 1 : 0) - (a.admin ? 1 : 0) || (a.nome || '').localeCompare(b.nome || '', 'pt-BR'));
    renderAdmin();
  }, e => msg($('adm-msg'), erroPt(e), 'err'));
  unsubAdm.forEach(f => f()); unsubAdm = [
    onSnapshot(collection(db, 'turmas'), s => { turmas = s.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (a.nome || '').localeCompare(b.nome || '', 'pt-BR')); renderAdmin(); }),
    onSnapshot(collection(db, 'materiais'), s => { materiais = s.docs.map(d => ({ id: d.id, ...d.data() })); renderMateriais(); }),
    onSnapshot(collection(db, 'correcoes'), s => { correcoes = s.docs.map(d => ({ id: d.id, ...d.data() })); renderCorrecoes(); })
  ];
}
const tsMs = t => t && t.toMillis ? t.toMillis() : 0;
function opcoesTurma(sel, comTodas) {
  const el = $(sel); if (!el) return; const v = el.value;
  el.innerHTML = (comTodas ? '<option value="">Todas as turmas</option>' : '<option value="">Sem turma</option>') + turmas.map(t => `<option value="${esc(t.id)}">${esc(t.nome)}</option>`).join('');
  el.value = turmas.some(t => t.id === v) ? v : '';
}
function renderAdmin() {
  const temas = BIB ? BIB.temas : [], tot = BIB ? BIB.resumos.length : 0;
  opcoesTurma('filtro-turma', true); opcoesTurma('filtro-turma-m', true);
  const lt = $('lista-turmas'); if (lt) lt.innerHTML = turmas.map(t => `<span class="tag-l">${esc(t.nome)}<i>${usuarios.filter(u => u.turma === t.id).length}</i></span>`).join('') || '<span class="note-b">Nenhuma turma ainda.</span>';
  const ft = $('filtro-turma').value;
  const lista = usuarios.filter(u => !ft || u.turma === ft || u.admin);
  const alunos = lista.filter(u => !u.admin), ativos = alunos.filter(u => u.ativo).length, aguard = alunos.filter(u => u.ativo && u.trocarSenha).length;
  const valida = u => (u.revisados || []).filter(i => IX.r.has(i));
  const media = alunos.length && tot ? Math.round(alunos.reduce((s, u) => s + valida(u).length, 0) / alunos.length / tot * 100) : 0;
  const st = $('adm-stats'); st.innerHTML = '';
  [[alunos.length, 'pessoas' + (ft ? ' na turma' : ' cadastradas')], [ativos, 'com acesso liberado'], [aguard, 'aguardando 1º acesso'], [media + '%', 'progresso médio']]
    .forEach(([v, l]) => { const d = document.createElement('div'); d.className = 'stat'; d.innerHTML = '<b></b><span></span>'; d.querySelector('b').textContent = v; d.querySelector('span').textContent = l; st.appendChild(d); });
  const tb = document.querySelector('#t-users tbody'); tb.innerHTML = '';
  if (!lista.length) { tb.innerHTML = '<tr><td colspan="8" style="font-weight:400;color:var(--muted)">Ninguém nesta lista.</td></tr>'; renderMapa(); return; }
  lista.forEach(u => {
    const tr = document.createElement('tr'), td = () => { const c = document.createElement('td'); tr.appendChild(c); return c; };
    td().textContent = u.nome || '—';
    const m = td(); m.className = 'mail'; m.textContent = u.email || '';
    const tt = td();
    if (!u.admin) { const sel = document.createElement('select'); sel.className = 'sel-sm'; sel.setAttribute('aria-label', 'Turma de ' + (u.nome || ''));
      sel.innerHTML = '<option value="">Sem turma</option>' + turmas.map(t => `<option value="${esc(t.id)}">${esc(t.nome)}</option>`).join(''); sel.value = u.turma || '';
      sel.onchange = () => updateDoc(doc(db, 'usuarios', u.uid), { turma: sel.value || null }).catch(e => msg($('adm-msg'), erroPt(e), 'err')); tt.appendChild(sel); }
    const pill = document.createElement('span');
    if (u.admin) { pill.className = 'pill adm'; pill.textContent = 'Administrador'; }
    else if (!u.ativo) { pill.className = 'pill off'; pill.textContent = 'Bloqueado'; }
    else if (u.trocarSenha) { pill.className = 'pill wait'; pill.textContent = 'Aguardando 1º acesso'; }
    else { pill.className = 'pill on'; pill.textContent = 'Ativo'; }
    td().appendChild(pill);
    const set = new Set(valida(u)), pct = tot ? Math.round(set.size / tot * 100) : 0;
    const pc = td(); pc.innerHTML = '<div class="prog"><small></small><div class="bar" style="--c:var(--c-cir)"><i></i></div><small></small></div>';
    const sm = pc.querySelectorAll('small');
    sm[0].textContent = pct + '% · ' + set.size + '/' + tot;
    sm[1].textContent = temas.map(t => t.nome.slice(0, 4) + ' ' + (IX.temaOrdem.get(t.id) || []).filter(i => set.has(i)).length + '/' + (IX.temaOrdem.get(t.id) || []).length).join(' · ');
    pc.querySelector('.bar i').style.width = pct + '%';
    const sims = u.simulados || [], tq = sims.reduce((s, x) => s + x.n, 0), ta = sims.reduce((s, x) => s + x.acertos, 0);
    const sc = td(); sc.className = 'n'; sc.textContent = sims.length ? `${sims.length} · ${Math.round(ta / tq * 100)}%` : '—';
    const ua = td(); ua.className = 'n'; ua.textContent = fmtData(u.ultimoAcesso);
    const ac = td(), box = document.createElement('div'); box.className = 'acts'; ac.appendChild(box);
    if (!u.admin) {
      const b1 = document.createElement('button'); b1.type = 'button'; b1.className = 'btn ghost sm'; b1.textContent = u.ativo ? 'Bloquear' : 'Liberar';
      b1.addEventListener('click', async () => { b1.disabled = true;
        try { await updateDoc(doc(db, 'usuarios', u.uid), { ativo: !u.ativo }); msg($('adm-msg'), (u.ativo ? 'Acesso bloqueado: ' : 'Acesso liberado: ') + u.nome, 'ok'); }
        catch (e) { msg($('adm-msg'), erroPt(e), 'err'); b1.disabled = false; } });
      const b2 = document.createElement('button'); b2.type = 'button'; b2.className = 'btn ghost sm'; b2.textContent = 'Enviar redefinição de senha';
      b2.addEventListener('click', async () => { try { await sendPasswordResetEmail(auth, u.email); msg($('adm-msg'), 'Link de redefinição enviado para ' + u.email + '.', 'ok'); } catch (e) { msg($('adm-msg'), erroPt(e), 'err'); } });
      box.append(b1, b2);
    }
    tb.appendChild(tr);
  });
  renderMapa();
}
function renderMapa() {
  const box = $('mapa'); if (!box || !BIB) return;
  const ft = $('filtro-turma-m').value, al = usuarios.filter(u => !u.admin && (!ft || u.turma === ft));
  const agg = {}; al.forEach(u => Object.entries(u.respostas || {}).forEach(([q, v]) => { const a = agg[q] || (agg[q] = { a: 0, e: 0 }); a.a += v.a; a.e += v.e; }));
  const qs = Object.entries(agg).filter(([, v]) => v.a + v.e >= 1).map(([q, v]) => { const [rid, k] = q.split('#q'); const r = IX.r.get(rid); const qq = r && (r.questoes || [])[+k];
    return qq ? { r, qq, v, taxa: v.e / (v.a + v.e) } : null; }).filter(Boolean).sort((a, b) => b.taxa - a.taxa || (b.v.e - a.v.e)).slice(0, 8);
  const rev = BIB.resumos.map(r => ({ r, n: al.filter(u => (u.revisados || []).includes(r.id)).length })).sort((a, b) => a.n - b.n).slice(0, 8);
  box.innerHTML = `<div class="form-card"><h3>Questões mais erradas</h3>${qs.length ? `<ol class="mapa-l">${qs.map(x => `<li><a href="#resumo/${x.r.id}">${esc(x.qq.q.slice(0, 110))}${x.qq.q.length > 110 ? '…' : ''}</a> <small>${Math.round(x.taxa * 100)}% de erro · ${x.v.a + x.v.e} respostas</small></li>`).join('')}</ol>` : '<p class="note-b">Ainda não há respostas de simulado.</p>'}</div>
    <div class="form-card"><h3>Resumos menos revisados</h3><ol class="mapa-l">${rev.map(x => `<li><a href="#resumo/${x.r.id}">${esc(x.r.titulo)}</a> <small>${x.n}/${al.length} alunos</small></li>`).join('')}</ol></div>`;
}
function renderMateriais() {
  const box = $('lista-mat'); if (!box) return;
  const ls = [...materiais].sort((a, b) => tsMs(b.criadoEm) - tsMs(a.criadoEm));
  box.innerHTML = ls.length ? '' : '<p class="note-b">Nenhum material registrado.</p>';
  ls.forEach(m => { const d = document.createElement('div'); d.className = 'ritem';
    d.innerHTML = '<span class="dot" style="--c:var(--c-cir)"></span><span><span class="t"></span><span class="m"></span><span class="snip"></span></span><span class="acts"></span>';
    d.querySelector('.t').textContent = m.titulo || '(sem título)'; d.querySelector('.m').textContent = (m.status || 'aguardando') + ' · ' + fmtData(m.criadoEm);
    const sn = d.querySelector('.snip'); if (m.link && /^https:\/\//.test(m.link)) { const a = document.createElement('a'); a.href = m.link; a.target = '_blank'; a.rel = 'noopener'; a.textContent = 'Abrir link'; sn.append(a, ' '); } if (m.obs) sn.append(m.obs);
    const acts = d.querySelector('.acts');
    [['processado', 'Marcar processado'], ['remover', 'Remover']].forEach(([k, t]) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'btn ghost sm'; b.textContent = t;
      b.onclick = () => (k === 'remover' ? deleteDoc(doc(db, 'materiais', m.id)) : updateDoc(doc(db, 'materiais', m.id), { status: 'processado' })).catch(e => msg($('mat-msg'), erroPt(e), 'err')); acts.appendChild(b); });
    box.appendChild(d); });
}
function renderCorrecoes() {
  const box = $('lista-corr'); if (!box) return;
  const ls = [...correcoes].sort((a, b) => (a.status === 'aberta' ? 0 : 1) - (b.status === 'aberta' ? 0 : 1) || tsMs(b.criadoEm) - tsMs(a.criadoEm));
  box.innerHTML = ls.length ? '' : '<p class="note-b">Nenhum pedido de correção.</p>';
  ls.forEach(c => { const d = document.createElement('div'); d.className = 'ritem';
    d.innerHTML = '<span class="dot" style="--c:var(--c-perio)"></span><span><a class="t"></a><span class="m"></span><span class="snip"></span></span><span class="acts"></span>';
    const t = d.querySelector('.t'); t.textContent = c.titulo || c.rid; t.href = '#resumo/' + c.rid;
    d.querySelector('.m').textContent = (c.status === 'aberta' ? 'Aberta' : 'Resolvida') + ' · ' + (c.nome || c.email || '') + ' · ' + fmtData(c.criadoEm);
    d.querySelector('.snip').textContent = c.texto || '';
    const acts = d.querySelector('.acts');
    if (c.status === 'aberta') { const b = document.createElement('button'); b.type = 'button'; b.className = 'btn ghost sm'; b.textContent = 'Marcar resolvida'; b.onclick = () => updateDoc(doc(db, 'correcoes', c.id), { status: 'resolvida' }); acts.appendChild(b); }
    const x = document.createElement('button'); x.type = 'button'; x.className = 'btn ghost sm'; x.textContent = 'Excluir'; x.onclick = () => deleteDoc(doc(db, 'correcoes', c.id)); acts.appendChild(x);
    box.appendChild(d); });
}
$('filtro-turma').addEventListener('change', renderAdmin);
$('filtro-turma-m').addEventListener('change', renderMapa);
$('f-turma').addEventListener('submit', async ev => { ev.preventDefault(); const n = $('t-nome').value.trim(); if (!n) return msg($('turma-msg'), 'Digite o nome da turma.', 'err');
  try { await addDoc(collection(db, 'turmas'), { nome: n, criadoEm: serverTimestamp() }); $('t-nome').value = ''; msg($('turma-msg'), 'Turma criada. Atribua as pessoas na tabela abaixo.', 'ok'); } catch (e) { msg($('turma-msg'), erroPt(e), 'err'); } });
$('f-mat').addEventListener('submit', async ev => { ev.preventDefault(); const t = $('m-tit').value.trim(), l = $('m-link').value.trim(), o = $('m-obs').value.trim();
  if (!t) return msg($('mat-msg'), 'Informe o título ou a disciplina.', 'err');
  if (l && !/^https:\/\//.test(l)) return msg($('mat-msg'), 'O link precisa começar com https://', 'err');
  try { await addDoc(collection(db, 'materiais'), { titulo: t, link: l, obs: o, status: 'aguardando', criadoEm: serverTimestamp() }); ev.target.reset(); msg($('mat-msg'), 'Material registrado. Ele aparece na lista para ser processado.', 'ok'); } catch (e) { msg($('mat-msg'), erroPt(e), 'err'); } });
$('f-cad').addEventListener('submit', async ev => {
  ev.preventDefault();
  const out = $('cad-msg'), nome = $('c-nome').value.trim(), email = $('c-email').value.trim().toLowerCase(), inicial = $('c-senha').value;
  if (!nome) return msg(out, 'Digite o nome.', 'err');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return msg(out, 'Digite um e-mail válido.', 'err');
  if (usuarios.some(u => (u.email || '').toLowerCase() === email)) return msg(out, 'Este e-mail já está na lista.', 'err');
  if (inicial.length < 8 || !/[a-zA-Z]/.test(inicial) || !/\d/.test(inicial)) return msg(out, 'A senha inicial precisa ter 8+ caracteres, com letras e números.', 'err');
  const b = ev.submitter; b.disabled = true; msg(out, 'Cadastrando…');
  const sec = initializeApp(firebaseConfig, 'cadastro-' + Date.now());
  try {
    const sAuth = initializeAuth(sec, { persistence: inMemoryPersistence });
    const cred = await createUserWithEmailAndPassword(sAuth, email, inicial);
    await signOut(sAuth);
    await setDoc(doc(db, 'usuarios', cred.user.uid), { nome, email, ativo: true, trocarSenha: true, revisados: [], criadoEm: serverTimestamp(), ultimoAcesso: null });
    $('f-cad').reset(); msg(out, nome + ' cadastrado(a). Envie o e-mail e a senha inicial para a pessoa por um canal privado.', 'ok');
  } catch (e) {
    msg(out, e.code === 'auth/email-already-in-use' ? 'Este e-mail já tem conta no Firebase, mas não está na lista. Remova-o em Authentication no console do Firebase e cadastre de novo.' : erroPt(e), 'err');
  } finally { b.disabled = false; deleteApp(sec).catch(() => {}); }
});

$('b-ct').addEventListener('click', async () => {
  const out = $('ct-msg'), f = $('ct-file').files[0];
  if (!f) return msg(out, 'Escolha o arquivo biblioteca.json.', 'err');
  let dados;
  try { dados = JSON.parse(await f.text()); } catch { return msg(out, 'O arquivo não é um JSON válido.', 'err'); }
  if (!Array.isArray(dados.resumos) || !Array.isArray(dados.livros) || !Array.isArray(dados.temas)) return msg(out, 'Esse arquivo não parece ser a biblioteca.json do Atlas.', 'err');
  if (dados.resumos.some(r => /<script/i.test(r.html || ''))) return msg(out, 'O conteúdo não pode conter scripts.', 'err');
  msg(out, 'Publicando…');
  try {
    const txt = JSON.stringify(dados), TAM = 700000, partes = [];
    for (let i = 0; i < txt.length; i += TAM) partes.push(txt.slice(i, i + TAM));
    const antes = await getDoc(doc(db, 'conteudo', 'meta')); const nAntes = antes.exists() ? (antes.data().partes || 0) : 0;
    const bt = writeBatch(db);
    partes.forEach((p, i) => bt.set(doc(db, 'conteudo', 'parte-' + i), { json: p }));
    for (let i = partes.length; i < nAntes; i++) bt.delete(doc(db, 'conteudo', 'parte-' + i));
    bt.set(doc(db, 'conteudo', 'meta'), { partes: partes.length, versao: dados.versao || '', total: dados.resumos.length, atualizadoEm: serverTimestamp() });
    await bt.commit();
    msg(out, 'Biblioteca publicada: ' + dados.resumos.length + ' resumos.', 'ok');
    await carregarBiblioteca(); renderAdmin();
  } catch (e) { msg(out, erroPt(e), 'err'); }
});

/* ---------- calculadora de tubetes ---------- */
function ligarCalculadora() {
  if (!$('calc-peso')) return;
  const AN = {
    lido: { mg: 36, kg: 4.4, max: 300, epi: 0.018 }, lido200: { mg: 36, kg: 4.4, max: 300, epi: 0.009 },
    mepi2: { mg: 36, kg: 4.4, max: 300, epi: 0.018 }, mepi3: { mg: 54, kg: 4.4, max: 300, epi: 0 },
    arti100: { mg: 72, kg: 7, max: 500, epi: 0.018 }, arti200: { mg: 72, kg: 7, max: 500, epi: 0.009 },
    prilo: { mg: 54, kg: 6, max: 400, epi: 0, feli: true }, bupi: { mg: 9, kg: 1.3, max: 90, epi: 0.009 }
  };
  const fmt = (n, d = 1) => n.toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });
  function calc() {
    const peso = parseFloat($('calc-peso').value), a = AN[$('calc-an').value], card = $('calc-card').checked, gest = $('calc-gest') && $('calc-gest').checked;
    const out = $('calc-tub'), note = $('calc-note');
    if (!(peso > 0)) { out.innerHTML = '—<small>tubetes</small>'; note.textContent = 'Informe o peso em kg.'; return; }
    const byKg = peso * a.kg; let tubes = Math.min(byKg, a.max) / a.mg, lim = byKg > a.max ? 'máx. absoluto' : 'peso';
    const notes = [];
    if (card) {
      if (a.epi > 0) { const t = 0.04 / a.epi; if (t < tubes) { tubes = t; lim = 'epinefrina (0,04 mg)'; } notes.push('Doença cardiovascular controlada: no máximo 0,04 mg de epinefrina por sessão, com aspiração e injeção lenta.'); }
      else if (a.feli) { if (3 < tubes) { tubes = 3; lim = 'felipressina (3 tubetes)'; } notes.push('Felipressina em hipertensos: até 3 tubetes por sessão.'); }
    }
    if (gest) { if (2 < tubes) { tubes = 2; lim = 'gestante (2 tubetes)'; } notes.push('Gestante: até 2 tubetes por sessão; prefira lidocaína 2% com epinefrina.'); if (a.feli) notes.push('Prilocaína/felipressina não é a primeira escolha na gestação.'); }
    if (a.feli && !gest) notes.push('Prilocaína: em anemia ou oxigenação comprometida, reduzir para 2,5 mg/kg (risco de metemoglobinemia).');
    if (peso < 30) notes.push('Criança: o cálculo pelo peso é o que manda.');
    const t = Math.floor(tubes * 10) / 10;
    out.innerHTML = fmt(t) + '<small>tubetes</small>';
    $('calc-mg').textContent = fmt(/^(peso|máx)/.test(lim) ? Math.min(byKg, a.max) : t * a.mg, 0) + ' mg'; $('calc-kg').textContent = fmt(byKg, 0) + ' mg'; $('calc-lim').textContent = lim;
    note.textContent = notes.join(' ');
  }
  ['calc-peso', 'calc-an', 'calc-card', 'calc-gest'].forEach(id => { const el = $(id); if (el) { el.addEventListener('input', calc); el.addEventListener('change', calc); } });
  calc();
}
