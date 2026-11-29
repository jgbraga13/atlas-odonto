/* Recursos de estudo do Atlas: flashcards (revisão espaçada), simulados, procedimentos,
   fichas, glossário, calculadoras, notas, destaques, favoritos e plano de estudos. */
export function instalarEstudo(C) {
  const { esc, norm, slug, $ } = C;
  const INTERVALOS = [0, 1, 3, 7, 15, 30];          // dias por caixa (Leitner)
  const hoje = () => new Date().toISOString().slice(0, 10);
  const maisDias = n => { const d = new Date(); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
  const P = () => C.perfil() || {};
  const salvar = (campo, valor) => C.atualizar({ [campo]: valor });

  /* ---------- dados derivados ---------- */
  function cartoes(filtroRid) {
    const out = [];
    C.BIB().resumos.forEach(r => (r.flashcards || []).forEach((f, i) => { if (!filtroRid || filtroRid === r.id) out.push({ id: r.id + '#f' + i, r, p: f[0], a: f[1] }); }));
    return out;
  }
  function questoes(tema, nivel) {
    const out = [];
    C.BIB().resumos.forEach(r => { if ((tema && r.tema !== tema) || (nivel && r.nivel !== +nivel)) return;
      (r.questoes || []).forEach((q, i) => out.push({ id: r.id + '#q' + i, r, ...q })); });
    return out;
  }
  const srs = () => P().srs || {};
  const devidos = () => cartoes().filter(c => { const s = srs()[c.id]; return s && s.d <= hoje(); });
  // Cartões ainda não estudados: primeiro os dos resumos já revisados, depois os demais.
  const novos = () => cartoes().filter(c => !srs()[c.id])
    .sort((a, b) => (C.revisados().has(b.r.id) ? 1 : 0) - (C.revisados().has(a.r.id) ? 1 : 0));
  const glossario = () => C.BIB().glossario || [];
  const fichas = () => C.BIB().fichas || [];

  /* ---------- widget da página inicial ---------- */
  function widgetInicio() {
    if (!C.BIB()) return '';
    const dv = devidos().length, nv = novos().length, fav = (P().favoritos || []).length;
    const ult = P().ultimoResumo && C.IX.r.get(P().ultimoResumo);
    const pl = P().plano, hojeItens = pl ? itensDoPlano(pl).find(d => d.data === hoje()) : null;
    return `<div class="hoje">
      <a class="hcard" href="#revisar"><small>Revisão de hoje</small><b>${dv + Math.min(nv, 20)}</b><span>${dv} para revisar · ${Math.min(nv, 20)} novos hoje</span></a>
      <a class="hcard" href="#simulado"><small>Simulado</small><b>${questoes().length}</b><span>questões disponíveis</span></a>
      ${hojeItens ? `<a class="hcard" href="#plano"><small>Plano de hoje</small><b>${hojeItens.ids.length}</b><span>passos até a prova de ${esc(fmtD(pl.data))}</span></a>`
        : `<a class="hcard" href="#plano"><small>Plano de estudos</small><b>+</b><span>Defina a data da sua prova</span></a>`}
      ${ult ? `<a class="hcard" href="#resumo/${ult.id}"><small>Último resumo aberto</small><b class="t">${esc(ult.titulo)}</b><span>Continuar leitura</span></a>`
        : `<a class="hcard" href="#estante"><small>Minha estante</small><b>${fav}</b><span>favoritos, notas e destaques</span></a>`}
    </div>`;
  }
  const fmtD = s => s ? s.split('-').reverse().join('/') : '';

  /* ---------- flashcards ---------- */
  let sessao = null;
  function pgRevisar(arg) {
    const rid = arg || '';
    let fila = rid ? cartoes(rid) : [...devidos(), ...novos().slice(0, 20)];
    if (!fila.length) return `${titulo('Revisão espaçada', 'Flashcards')}
      <div class="cta"><div class="txt"><small>Tudo em dia</small><b>Nenhum cartão para revisar agora.</b><span>Você já estudou todos os cartões disponíveis. Cada um volta em 1, 3, 7, 15 ou 30 dias, conforme você respondeu.</span></div><a class="btn" href="#inicio">Voltar</a></div>`;
    fila = fila.sort(() => Math.random() - .5);
    sessao = { fila, i: 0, virado: false, certos: 0, rid };
    return `${titulo('Revisão espaçada', rid ? 'Flashcards: ' + C.IX.r.get(rid).titulo : 'Flashcards de hoje')}<div id="fc"></div>`;
  }
  function desenhaCartao() {
    const box = $('fc'); if (!box || !sessao) return;
    const s = sessao;
    if (s.i >= s.fila.length) { box.innerHTML = `<div class="cta"><div class="txt"><small>Sessão concluída</small><b>${s.certos} de ${s.fila.length} lembrados</b><span>Os que você errou voltam amanhã.</span></div><a class="btn" href="${s.rid ? '#resumo/' + s.rid : '#inicio'}">Concluir</a></div>`; return; }
    const c = s.fila[s.i];
    box.innerHTML = `<div class="fc-prog"><span>${s.i + 1} de ${s.fila.length}</span><a href="#resumo/${c.r.id}">${esc(c.r.titulo)}</a></div>
      <button class="flash ${s.virado ? 'virado' : ''}" type="button" id="fc-card" aria-live="polite"><span class="lado">${s.virado ? 'Resposta' : 'Pergunta'}</span><b>${esc(s.virado ? c.a : c.p)}</b>${s.virado ? '' : '<small>Toque para ver a resposta</small>'}</button>
      <div class="fc-acts" ${s.virado ? '' : 'hidden'}><button class="btn ghost" type="button" data-r="0">Não lembrei</button><button class="btn ghost" type="button" data-r="1">Lembrei com esforço</button><button class="btn" type="button" data-r="2">Lembrei fácil</button></div>`;
    $('fc-card').onclick = () => { s.virado = !s.virado; desenhaCartao(); };
    box.querySelectorAll('[data-r]').forEach(b => b.onclick = () => responder(c, +b.dataset.r));
  }
  function responder(c, nota) {
    const atual = srs()[c.id] || { b: 0 };
    const b = nota === 0 ? 1 : Math.min(5, (atual.b || 0) + (nota === 2 ? 2 : 1));
    const novo = { b, d: maisDias(INTERVALOS[b]) };
    const m = Object.assign({}, srs(), { [c.id]: novo });
    C.perfilLocal({ srs: m }); salvar('srs', m);
    if (nota > 0) sessao.certos++;
    sessao.i++; sessao.virado = false; desenhaCartao();
  }

  /* ---------- simulados ---------- */
  let sim = null;
  function pgSimulado(arg) {
    const [tema, nivel] = (arg || '').split('/');
    const temas = C.BIB().temas;
    if (!tema) {
      const hist = (P().simulados || []).slice(-6).reverse();
      return `${titulo('Simulados', 'Teste o que você estudou')}<p class="note-b">Escolha um tema. São até 10 questões sorteadas, com explicação e link para o resumo de cada resposta.</p>
        <div class="discs">${temas.map(t => { const n = questoes(t.id).length;
          return `<div class="dcard" style="--c:var(${t.cor})"><div class="row"><span class="ring"></span><h3>${esc(t.nome)}</h3></div><span class="meta">${n} questões</span>
          ${n ? `<div class="sim-nv"><a class="tag-l" href="#simulado/${t.id}">Todas</a>${C.BIB().niveis.map(nv => questoes(t.id, nv.n).length ? `<a class="tag-l" href="#simulado/${t.id}/${nv.n}">${esc(nv.nome)}</a>` : '').join('')}</div>` : '<span class="note-b">Questões em preparação.</span>'}</div>`; }).join('')}</div>
        ${hist.length ? `<div class="sec"><h3>Seus últimos simulados</h3><div class="rlist">${hist.map(h => `<div class="ritem"><span class="dot" style="--c:var(${C.IX.tema.get(h.tema)?.cor || '--ink'})"></span><span><span class="t">${esc(C.IX.tema.get(h.tema)?.nome || h.tema)}</span><span class="m">${esc(fmtD(h.data))}</span></span><span class="chk-ok">${h.acertos}/${h.n}</span></div>`).join('')}</div></div>` : ''}`;
    }
    const pool = questoes(tema, nivel).sort(() => Math.random() - .5).slice(0, 10);
    sim = { tema, pool, i: 0, acertos: 0, resp: null };
    return `${titulo('Simulado', (C.IX.tema.get(tema)?.nome || '') + (nivel ? ' · ' + C.nivelNome(+nivel) : ''))}<div id="sim"></div>`;
  }
  function desenhaQuestao() {
    const box = $('sim'); if (!box || !sim) return;
    const s = sim;
    if (!s.pool.length) { box.innerHTML = '<p class="note-b">Ainda não há questões para este filtro.</p>'; return; }
    if (s.i >= s.pool.length) {
      box.innerHTML = `<div class="cta"><div class="txt"><small>Resultado</small><b>${s.acertos} de ${s.pool.length} acertos (${Math.round(s.acertos / s.pool.length * 100)}%)</b><span>Revise os resumos das questões que errou.</span></div><a class="btn" href="#simulado">Outro simulado</a></div>`;
      const h = (P().simulados || []).concat([{ tema: s.tema, n: s.pool.length, acertos: s.acertos, data: hoje() }]).slice(-30);
      C.perfilLocal({ simulados: h }); salvar('simulados', h); return;
    }
    const q = s.pool[s.i], r = s.resp;
    box.innerHTML = `<div class="fc-prog"><span>Questão ${s.i + 1} de ${s.pool.length}</span><span>${s.acertos} acertos</span></div>
      <div class="q"><p class="q-enun">${esc(q.q)}</p><div class="q-ops">${q.o.map((op, k) => `<button type="button" class="q-op ${r !== null ? (k === q.c ? 'ok' : k === r ? 'no' : '') : ''}" data-k="${k}" ${r !== null ? 'disabled' : ''}><span>${'ABCDE'[k]}</span>${esc(op)}</button>`).join('')}</div>
      ${r !== null ? `<div class="q-exp ${r === q.c ? 'ok' : 'no'}"><b>${r === q.c ? 'Correto.' : 'Incorreto.'}</b> ${esc(q.e || '')} <a href="#resumo/${q.r.id}">Ver resumo: ${esc(q.r.titulo)}</a></div><button class="btn" type="button" id="q-next">${s.i + 1 < s.pool.length ? 'Próxima questão' : 'Ver resultado'}</button>` : ''}</div>`;
    box.querySelectorAll('.q-op').forEach(b => b.onclick = () => {
      s.resp = +b.dataset.k; const ok = s.resp === q.c; if (ok) s.acertos++;
      const rs = Object.assign({}, P().respostas || {}); const at = rs[q.id] || { a: 0, e: 0 }; ok ? at.a++ : at.e++; rs[q.id] = at;
      C.perfilLocal({ respostas: rs }); salvar('respostas', rs); desenhaQuestao();
    });
    const nx = $('q-next'); if (nx) nx.onclick = () => { s.i++; s.resp = null; desenhaQuestao(); window.scrollTo(0, 0); };
  }

  /* ---------- procedimentos ---------- */
  const comProc = () => C.BIB().resumos.filter(r => r.procedimento);
  function pgProcedimentos() {
    const ps = comProc();
    return `${titulo('Procedimentos', 'Passo a passo clínico')}<p class="note-b">Cada procedimento mostra instrumental, checklist antes de começar e uma etapa por tela, com o erro mais comum de cada passo. Bom para abrir no celular, na clínica ou no laboratório.</p>
      ${ps.length ? `<div class="rlist">${ps.map(r => `<a class="ritem" href="#proc/${r.id}" style="--c:${C.cor(r.tema)}"><span class="dot"></span><span><span class="t">${esc(r.procedimento.titulo || r.titulo)}</span><span class="m">${esc(C.IX.tema.get(r.tema)?.nome)} · ${r.procedimento.etapas.length} etapas</span></span><span class="chk-ok">Abrir →</span></a>`).join('')}</div>` : '<p class="note-b">Procedimentos em preparação.</p>'}`;
  }
  let proc = null;
  function pgProc(rid) {
    const r = C.IX.r.get(rid); if (!r || !r.procedimento) return pgProcedimentos();
    proc = { r, i: -1 };
    return `<nav class="crumbs"><a href="#procedimentos">Procedimentos</a><span aria-hidden="true">›</span><span>${esc(C.IX.tema.get(r.tema)?.nome)}</span></nav><div id="proc" style="--acc:${C.cor(r.tema)}"></div>`;
  }
  function desenhaProc() {
    const box = $('proc'); if (!box || !proc) return;
    const { r } = proc, pr = r.procedimento, n = pr.etapas.length, i = proc.i;
    const barra = `<div class="pbar">${Array.from({ length: n + 1 }, (_, k) => `<i class="${k <= i + 1 ? 'on' : ''}"></i>`).join('')}</div>`;
    if (i < 0) {
      box.innerHTML = `<h1 class="p-tit">${esc(pr.titulo || r.titulo)}</h1>${barra}
        <div class="p-grid"><div class="p-box"><h3>Instrumental e material</h3><ul>${(pr.instrumental || []).map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>
        <div class="p-box"><h3>Checklist antes de começar</h3>${(pr.checklist || []).map((x, k) => `<label class="ck"><input type="checkbox" id="ck-${k}"> ${esc(x)}</label>`).join('')}</div></div>
        <div class="p-nav"><a class="btn ghost" href="#resumo/${r.id}">Ler o resumo</a><button class="btn" type="button" id="p-next">Começar: etapa 1 de ${n}</button></div>`;
    } else if (i >= n) {
      box.innerHTML = `<h1 class="p-tit">${esc(pr.titulo || r.titulo)}</h1>${barra}<div class="cta"><div class="txt"><small>Procedimento concluído</small><b>Você percorreu as ${n} etapas.</b><span>Revise o resumo e os flashcards para fixar.</span></div><a class="btn" href="#resumo/${r.id}">Ir para o resumo</a></div>
        <div class="p-nav"><button class="btn ghost" type="button" id="p-prev">← Última etapa</button></div>`;
    } else {
      const e = pr.etapas[i];
      box.innerHTML = `<h1 class="p-tit">${esc(pr.titulo || r.titulo)}</h1>${barra}
        <div class="p-step"><span class="p-k">Etapa ${i + 1} de ${n}</span><h2>${esc(e.t)}</h2><p>${esc(e.txt)}</p>
        ${e.erro ? `<div class="p-erro"><b>Erro comum</b>${esc(e.erro)}</div>` : ''}</div>
        <div class="p-nav"><button class="btn ghost" type="button" id="p-prev">← ${i ? 'Etapa ' + i : 'Instrumental'}</button><button class="btn" type="button" id="p-next">${i + 1 < n ? 'Etapa ' + (i + 2) + ' →' : 'Concluir'}</button></div>`;
    }
    const nx = $('p-next'), pv = $('p-prev');
    if (nx) nx.onclick = () => { proc.i++; desenhaProc(); window.scrollTo(0, 0); };
    if (pv) pv.onclick = () => { proc.i--; desenhaProc(); window.scrollTo(0, 0); };
  }

  /* ---------- fichas de bolso ---------- */
  function pgFichas(id) {
    const fs = fichas();
    const f = id && fs.find(x => x.id === id);
    if (f) {
      const refs = (f.refs || []).map(x => { const l = C.IX.livro.get(x.livro); return l ? `<li><a href="#livro/${l.id}">${esc(l.titulo)}</a>${x.cap ? ' · <span class="onde">' + esc(x.cap) + (x.pags ? ', p. ' + esc(x.pags) : '') + '</span>' : ''}</li>` : ''; }).join('');
      return `<nav class="crumbs"><a href="#fichas">Fichas de bolso</a><span aria-hidden="true">›</span><span>${esc(f.titulo)}</span></nav>
        <div class="ficha" style="--acc:${C.cor(f.tema)}"><span class="eyebrow">${esc(C.IX.tema.get(f.tema)?.nome || '')}</span><h1>${esc(f.titulo)}</h1><div class="t-body">${f.html}</div>${refs ? `<div class="fontes"><h3>Fonte</h3><ol>${refs}</ol></div>` : ''}</div>`;
    }
    return `${titulo('Fichas de bolso', 'Revisão relâmpago')}<p class="note-b">Uma página por assunto, com o essencial para consultar na hora.</p>
      <div class="fichas">${fs.map(x => `<a class="fcard" href="#fichas/${x.id}" style="--c:${C.cor(x.tema)}"><small>${esc(C.IX.tema.get(x.tema)?.nome || '')}</small><b>${esc(x.titulo)}</b></a>`).join('') || '<p class="note-b">Fichas em preparação.</p>'}</div>`;
  }

  /* ---------- glossário ---------- */
  function pgGlossario() {
    const g = [...glossario()].sort((a, b) => a.termo.localeCompare(b.termo, 'pt-BR'));
    return `${titulo('Glossário', 'Termos técnicos')}<p class="note-b">Nos resumos, os termos do glossário aparecem sublinhados. Toque neles para ver a definição.</p>
      <dl class="glos">${g.map(t => `<div id="g-${slug(t.termo)}"><dt>${esc(t.termo)}</dt><dd>${esc(t.def)}</dd></div>`).join('')}</dl>`;
  }
  function marcarGlossario(el) {
    const termos = glossario().filter(t => t.termo.length > 2).sort((a, b) => b.termo.length - a.termo.length);
    if (!termos.length || !el) return;
    const usados = new Set();
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, { acceptNode: n => n.parentElement.closest('svg,table,a,abbr,h4,.calc,script,style') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT });
    const nodes = []; while (walker.nextNode()) nodes.push(walker.currentNode);
    nodes.forEach(node => {
      for (const t of termos) {
        if (usados.has(t.termo)) continue;
        const i = norm(node.nodeValue).indexOf(norm(t.termo)); if (i < 0) continue;
        const antes = node.nodeValue[i - 1], depois = node.nodeValue[i + t.termo.length];
        if ((antes && /[\wÀ-ú]/.test(antes)) || (depois && /[\wÀ-ú]/.test(depois))) continue;
        const r = document.createRange(); r.setStart(node, i); r.setEnd(node, i + t.termo.length);
        const ab = document.createElement('abbr'); ab.className = 'gl'; ab.tabIndex = 0; ab.dataset.def = t.def; ab.title = t.def;
        r.surroundContents(ab); usados.add(t.termo); break;
      }
    });
    el.addEventListener('click', ev => { const a = ev.target.closest('abbr.gl'); if (!a) return; mostraDef(a); });
    el.addEventListener('keydown', ev => { const a = ev.target.closest && ev.target.closest('abbr.gl'); if (a && ev.key === 'Enter') mostraDef(a); });
  }
  function mostraDef(a) {
    document.querySelectorAll('.gl-pop').forEach(p => p.remove());
    const p = document.createElement('span'); p.className = 'gl-pop'; p.textContent = a.dataset.def; p.setAttribute('role', 'tooltip');
    a.after(p); setTimeout(() => document.addEventListener('click', function f(e) { if (!p.contains(e.target) && e.target !== a) { p.remove(); document.removeEventListener('click', f); } }), 0);
  }

  /* ---------- notas, destaques, favoritos ---------- */
  function blocoResumo(r) {
    const fav = (P().favoritos || []).includes(r.id), nota = (P().notas || {})[r.id] || '';
    const nf = (r.flashcards || []).length, nq = (r.questoes || []).length;
    return {
      topo: `<div class="r-tools"><button class="tbtn ${fav ? 'on' : ''}" type="button" id="b-fav" aria-pressed="${fav}">${fav ? '★ Favorito' : '☆ Favoritar'}</button>
        ${nf ? `<a class="tbtn" href="#revisar/${r.id}">Flashcards (${nf})</a>` : ''}${nq ? `<a class="tbtn" href="#simulado/${r.tema}">Simulado do tema</a>` : ''}
        ${r.procedimento ? `<a class="tbtn" href="#proc/${r.id}">Modo procedimento</a>` : ''}<span class="r-sel" id="r-sel" hidden><button class="tbtn on" type="button" id="b-dest">Destacar trecho</button></span></div>`,
      aviso: r.aviso ? `<div class="aviso"><b>Aviso clínico</b>Doses e condutas de referência para estudo. Antes de aplicar em paciente, confirme na bula e com o professor responsável.</div>` : '',
      meio: [
        (r.prova || []).length ? `<div class="key prova"><b>Cai em prova</b><ul>${r.prova.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>` : '',
        (r.comparar || []).length ? `<div class="sec"><h3>Quando as fontes divergem</h3>${r.comparar.map(c => `<div class="cmp"><p class="cmp-t">${esc(c.tema)}</p><div class="cmp-g">${[c.a, c.b].map(x => `<div><small>${esc(x.fonte)}</small><p>${esc(x.texto)}</p></div>`).join('')}</div>${c.nota ? `<p class="note-b">${esc(c.nota)}</p>` : ''}</div>`).join('')}</div>` : ''
      ].join(''),
      fim: `<div class="sec"><h3>Minhas anotações</h3><textarea id="r-nota" class="nota" rows="4" placeholder="Escreva aqui o que quer lembrar deste resumo. Só você vê.">${esc(nota)}</textarea><p class="msg" id="r-nota-msg"></p></div>
        <details class="corr"><summary>Encontrei um erro neste resumo</summary><form id="f-corr"><textarea id="corr-txt" rows="3" maxlength="2000" placeholder="Descreva o erro e, se souber, a fonte correta."></textarea><button class="btn sm" type="submit">Enviar ao administrador</button><p class="msg" id="corr-msg"></p></form></details>`
    };
  }
  function posResumo(r) {
    C.perfilLocal({ ultimoResumo: r.id }); salvar('ultimoResumo', r.id);
    const body = document.querySelector('.r-body');
    marcarGlossario(body);
    pintaDestaques(r.id, body);
    const bf = $('b-fav'); if (bf) bf.onclick = () => {
      const f = new Set(P().favoritos || []); f.has(r.id) ? f.delete(r.id) : f.add(r.id); const v = [...f];
      C.perfilLocal({ favoritos: v }); salvar('favoritos', v); bf.classList.toggle('on', f.has(r.id)); bf.setAttribute('aria-pressed', f.has(r.id)); bf.textContent = f.has(r.id) ? '★ Favorito' : '☆ Favoritar';
    };
    const ta = $('r-nota'); let t = null;
    if (ta) ta.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => {
      const n = Object.assign({}, P().notas || {}); const v = ta.value.trim(); v ? n[r.id] = v.slice(0, 4000) : delete n[r.id];
      C.perfilLocal({ notas: n }); salvar('notas', n); const m = $('r-nota-msg'); m.textContent = 'Anotação salva.'; m.className = 'msg ok'; }, 700); });
    const fc = $('f-corr'); if (fc) fc.onsubmit = async ev => { ev.preventDefault();
      const tx = $('corr-txt').value.trim(), m = $('corr-msg'); if (tx.length < 5) { m.textContent = 'Descreva o erro.'; m.className = 'msg err'; return; }
      try { await C.enviarCorrecao({ rid: r.id, titulo: r.titulo, texto: tx }); $('corr-txt').value = ''; m.textContent = 'Obrigado! O administrador vai analisar.'; m.className = 'msg ok'; }
      catch (e) { m.textContent = 'Não foi possível enviar agora.'; m.className = 'msg err'; } };
    // destaque de trecho selecionado
    const sel = $('r-sel'), bd = $('b-dest');
    document.onselectionchange = () => { const s = document.getSelection(); const ok = s && !s.isCollapsed && body && body.contains(s.anchorNode) && s.toString().trim().length >= 4; if (sel) sel.hidden = !ok; };
    if (bd) bd.onmousedown = ev => ev.preventDefault();
    if (bd) bd.onclick = () => { const s = document.getSelection(); const tx = s.toString().trim().replace(/\s+/g, ' ').slice(0, 300); if (!tx) return;
      const d = Object.assign({}, P().destaques || {}); d[r.id] = [...new Set([...(d[r.id] || []), tx])].slice(-30);
      C.perfilLocal({ destaques: d }); salvar('destaques', d); s.removeAllRanges(); sel.hidden = true; pintaDestaques(r.id, body); };
    if (proc && $('proc')) desenhaProc();
  }
  function pintaDestaques(rid, el) {
    const lista = ((P().destaques || {})[rid] || []); if (!el || !lista.length) return;
    el.querySelectorAll('mark.dest').forEach(m => m.replaceWith(...m.childNodes));
    lista.forEach(tx => {
      const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); let n;
      while ((n = w.nextNode())) { const i = n.nodeValue.indexOf(tx); if (i >= 0 && !n.parentElement.closest('svg')) { const r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + tx.length); const m = document.createElement('mark'); m.className = 'dest'; r.surroundContents(m); break; } }
    });
  }
  function pgEstante() {
    const fav = (P().favoritos || []).map(i => C.IX.r.get(i)).filter(Boolean);
    const notas = Object.entries(P().notas || {}).filter(([i]) => C.IX.r.has(i));
    const dest = Object.entries(P().destaques || {}).filter(([i, l]) => C.IX.r.has(i) && l.length);
    return `${titulo('Minha estante', 'Favoritos, anotações e destaques')}
      <div class="sec" style="margin-top:0"><h3>Favoritos</h3>${fav.length ? `<div class="rlist">${fav.map(r => C.itemResumo(r)).join('')}</div>` : '<p class="note-b">Use ☆ Favoritar em qualquer resumo.</p>'}</div>
      <div class="sec"><h3>Minhas anotações</h3>${notas.length ? `<div class="rlist">${notas.map(([i, t]) => C.itemResumo(C.IX.r.get(i), `<span class="snip">${esc(t.slice(0, 220))}</span>`)).join('')}</div>` : '<p class="note-b">As anotações ficam no fim de cada resumo.</p>'}</div>
      <div class="sec"><h3>Destaques</h3>${dest.length ? `<div class="rlist">${dest.map(([i, l]) => C.itemResumo(C.IX.r.get(i), l.map(x => `<span class="snip"><mark class="dest">${esc(x)}</mark></span>`).join(''))).join('')}</div>` : '<p class="note-b">Selecione um trecho de um resumo e toque em "Destacar trecho".</p>'}</div>`;
  }

  /* ---------- plano de estudos ---------- */
  function itensDoPlano(pl) {
    const ids = []; (pl.temas || []).forEach(t => (C.IX.temaOrdem.get(t) || []).forEach(i => { if (!C.revisados().has(i)) ids.push(i); }));
    const dias = Math.max(1, Math.round((new Date(pl.data) - new Date(hoje())) / 864e5));
    const estudo = Math.max(1, dias - 1);                 // véspera reservada para revisão
    const porDia = Math.ceil(ids.length / estudo) || 0, out = [];
    for (let d = 0; d < estudo && ids.length; d++) out.push({ data: maisDias(d), ids: ids.splice(0, porDia) });
    if (dias >= 1) out.push({ data: maisDias(dias - 1), ids: [], revisao: true });
    return out;
  }
  function pgPlano() {
    const pl = P().plano, temas = C.BIB().temas;
    const form = `<form id="f-plano" class="form-card"><h3>${pl ? 'Alterar plano' : 'Criar plano'}</h3>
      <div class="fld"><label for="pl-data">Data da prova</label><input id="pl-data" type="date" min="${maisDias(1)}" value="${esc(pl ? pl.data : maisDias(14))}"></div>
      <fieldset class="pl-temas"><legend>Temas da prova</legend>${temas.map(t => `<label class="ck"><input type="checkbox" value="${t.id}" ${pl && pl.temas.includes(t.id) ? 'checked' : ''}> ${esc(t.nome)}</label>`).join('')}</fieldset>
      <button class="btn" type="submit">Gerar plano</button>${pl ? ' <button class="btn ghost" type="button" id="pl-apagar">Apagar plano</button>' : ''}<p class="msg" id="pl-msg"></p></form>`;
    if (!pl) return `${titulo('Plano de estudos', 'Até o dia da prova')}<p class="note-b">Informe a data e os temas. Os passos da trilha que você ainda não revisou são distribuídos pelos dias, e a véspera fica para revisão com flashcards e simulado.</p>${form}`;
    const dias = itensDoPlano(pl);
    return `${titulo('Plano de estudos', 'Prova em ' + fmtD(pl.data))}
      <div class="plano">${dias.map(d => `<div class="pdia ${d.data === hoje() ? 'hoje-d' : ''}"><b>${d.data === hoje() ? 'Hoje' : esc(fmtD(d.data))}</b>${d.revisao ? '<span class="note-b">Revisão geral: <a href="#revisar">flashcards</a> e <a href="#simulado">simulado</a>.</span>' : `<div class="rlist">${d.ids.map(i => C.itemResumo(C.IX.r.get(i))).join('')}</div>`}</div>`).join('') || '<p class="note-b">Todos os passos destes temas já foram revisados. Use flashcards e simulados até a prova.</p>'}</div>
      <div class="sec">${form}</div>`;
  }
  function posPlano() {
    const f = $('f-plano'); if (!f) return;
    f.onsubmit = ev => { ev.preventDefault(); const data = $('pl-data').value, ts = [...f.querySelectorAll('.pl-temas input:checked')].map(i => i.value), m = $('pl-msg');
      if (!data || data <= hoje()) { m.textContent = 'Escolha uma data futura.'; m.className = 'msg err'; return; }
      if (!ts.length) { m.textContent = 'Marque pelo menos um tema.'; m.className = 'msg err'; return; }
      const pl = { data, temas: ts }; C.perfilLocal({ plano: pl }); salvar('plano', pl); C.render(); };
    const ap = $('pl-apagar'); if (ap) ap.onclick = () => { C.perfilLocal({ plano: null }); salvar('plano', null); C.render(); };
  }

  /* ---------- calculadoras ---------- */
  function pgFerramentas(arg) {
    const abas = [['tubetes', 'Tubetes anestésicos'], ['analgesia', 'Analgesia por porte'], ['pediatria', 'Doses pediátricas'], ['profilaxia', 'Profilaxia de endocardite']];
    const at = abas.some(a => a[0] === arg) ? arg : 'tubetes';
    return `${titulo('Calculadoras clínicas', 'Ferramentas')}
      <div class="abas">${abas.map(([k, n]) => `<a class="tag-l ${k === at ? 'on' : ''}" href="#ferramentas/${k}">${n}</a>`).join('')}</div>
      <div class="aviso"><b>Aviso clínico</b>Ferramentas de estudo baseadas nas fontes indicadas. Confirme sempre na bula e com o professor antes de usar em paciente.</div>
      <div id="ferr">${({ tubetes: ferrTubetes, analgesia: ferrAnalgesia, pediatria: ferrPediatria, profilaxia: ferrProfilaxia })[at]()}</div>`;
  }
  const fonte = t => `<p class="note-b">Fonte: ${t}</p>`;
  function ferrTubetes() {
    const r = C.IX.r.get('fa-doses');
    return r ? r.html.slice(r.html.indexOf('<div class="calc"')) + fonte('Andrade, Terapêutica medicamentosa em odontologia, 3. ed., caps. 5, 17 e 18.') : '<p class="note-b">Publique a biblioteca para usar.</p>';
  }
  function ferrAnalgesia() {
    return `<div class="calc"><div class="fields">
        <div><label for="an-porte">Procedimento</label><select id="an-porte">
          <option value="leve">Pouco invasivo (exodontia simples, pequena cirurgia de tecido mole)</option>
          <option value="alto">Mais invasivo (inclusos, cirurgia periodontal, implantes múltiplos, enxertos)</option></select></div>
        <label class="chk" for="an-cort"><input id="an-cort" type="checkbox"> Corticoide contraindicado (herpes, micose sistêmica, alergia)</label>
        <label class="chk" for="an-gest"><input id="an-gest" type="checkbox"> Paciente gestante</label></div>
      <div class="out" id="an-out"></div></div>${fonte('Andrade, cap. 6 (regimes analgésicos, Tabela 6.4) e cap. 10 (protocolo de exodontia de inclusos).')}`;
  }
  function calcAnalgesia() {
    const o = $('an-out'); if (!o) return;
    const porte = $('an-porte').value, sc = $('an-cort').checked, g = $('an-gest').checked;
    let h = '';
    if (g) h = `<span class="eyebrow">Gestante</span><p><b>Analgésico:</b> paracetamol 500–750 mg a cada 6 h, pelo menor tempo possível.</p><p><b>Anti-inflamatório, se necessário:</b> dexametasona ou betametasona 2–4 mg em dose única. Evitar AINEs e dipirona no 1º trimestre e no fim da gestação.</p>`;
    else if (porte === 'leve') h = `<span class="eyebrow">Analgesia preventiva</span><p>Resposta inflamatória mínima: basta um analgésico de ação periférica.</p><p><b>Dipirona</b> 500 mg–1 g a cada 4 h ou <b>paracetamol</b> 500–750 mg a cada 6 h, começando ao fim do procedimento, por curto prazo.</p>`;
    else h = `<span class="eyebrow">Analgesia perioperatória</span>
      <p><b>1 h antes:</b> ${sc ? 'AINE (nimesulida 100 mg, ibuprofeno 600 mg ou cetorolaco 10 mg sublingual), primeira dose antes do procedimento' : 'dexametasona 4–8 mg (ou betametasona)'}.</p>
      <p><b>Ao terminar:</b> dipirona 1 g (40 gotas). <b>Depois:</b> 500 mg a cada 4 h por 24 h.</p>
      <p><b>Se a dor persistir após 24 h:</b> nimesulida 100 mg ou cetorolaco 10 mg sublingual a cada 12 h, no máximo 48 h. Dor intensa após 48–72 h sugere complicação: reavaliar.</p>`;
    o.innerHTML = h;
  }
  function ferrPediatria() {
    return `<div class="calc"><div class="fields">
        <div><label for="pd-peso">Peso da criança (kg)</label><input id="pd-peso" type="number" min="3" max="60" value="20"></div></div>
      <div class="out" id="pd-out"></div></div>${fonte('Andrade, cap. 6 (Doses pediátricas: regra prática) e cap. 14 (Odontopediatria, Quadro 14.1).')}`;
  }
  function calcPediatria() {
    const o = $('pd-out'); if (!o) return; const p = parseFloat($('pd-peso').value);
    if (!(p > 0)) { o.innerHTML = '<p>Informe o peso.</p>'; return; }
    const lin = (n, d, x) => `<div class="row"><span>${n}</span><span>${d}</span></div>${x ? `<p class="note">${x}</p>` : ''}`;
    const gd = Math.min(Math.round(p / 2), 20), gp = Math.min(Math.round(p), 35), gi = Math.min(Math.round(p), 40);
    o.innerHTML = `<span class="eyebrow">Para ${p} kg</span>
      ${lin('Dipirona gotas (500 mg/mL)', gd + ' gotas a cada 4 h', 'Meia gota por kg (≈15 mg/kg), máx. 20 gotas e 4 doses ao dia.')}
      ${lin('Paracetamol gotas (200 mg/mL)', gp + ' gotas a cada 6 h', '1 gota/kg (10–15 mg/kg), máx. 35 gotas; não passar de 5 doses em 24 h.')}
      ${lin('Ibuprofeno gotas (50 mg/mL)', gi + ' gotas a cada 6–8 h', '1 gota/kg (5 mg/kg); acima de 30 kg, máx. 40 gotas (200 mg).')}
      ${lin('Betametasona gotas (0,5 mg/mL)', Math.round(p) + ' gotas, dose única', '1 gota/kg, 30 min a 1 h antes de procedimento mais invasivo.')}
      ${lin('Midazolam (sedação mínima)', (p * 0.25).toFixed(1).replace('.', ',') + '–' + (p * 0.5).toFixed(1).replace('.', ',') + ' mg', '0,25–0,5 mg/kg por via oral, 30 min antes.')}
      ${lin('Amoxicilina (profilaxia de endocardite)', Math.round(p * 50) + ' mg, dose única', '50 mg/kg antes do procedimento, só em crianças de alto risco.')}
      <p class="note">Codeína e tramadol não são recomendados para crianças.</p>`;
  }
  function ferrProfilaxia() {
    return `<div class="calc"><div class="fields">
      <fieldset><legend class="lg">O paciente tem alguma destas condições?</legend>
        ${['Prótese valvar ou material protético usado em reparo de válvula', 'Endocardite infecciosa prévia', 'Cardiopatia congênita cianótica não reparada', 'Cardiopatia congênita reparada com material protético (até 6 meses) ou com defeito residual', 'Transplante cardíaco com valvopatia'].map((x, k) => `<label class="chk"><input type="checkbox" class="pf-c" id="pf-c${k}"> ${x}</label>`).join('')}</fieldset>
      <label class="chk" for="pf-proc"><input id="pf-proc" type="checkbox" checked> O procedimento manipula gengiva ou região periapical, ou perfura a mucosa</label>
      <label class="chk" for="pf-al"><input id="pf-al" type="checkbox"> Alergia à penicilina</label>
      <label class="chk" for="pf-ana"><input id="pf-ana" type="checkbox"> A alergia foi anafilaxia, angioedema ou urticária</label>
      <div><label for="pf-peso">Peso (kg), se criança</label><input id="pf-peso" type="number" min="0" max="200" placeholder="Deixe vazio para adulto"></div></div>
      <div class="out" id="pf-out"></div></div>${fonte('American Heart Association, 2021 (Wilson et al.) e Andrade, cap. 14 (Quadro 14.1).')}`;
  }
  function calcProfilaxia() {
    const o = $('pf-out'); if (!o) return;
    const risco = [...document.querySelectorAll('.pf-c')].some(i => i.checked), proc = $('pf-proc').checked, al = $('pf-al').checked, ana = $('pf-ana').checked;
    const peso = parseFloat($('pf-peso').value), cri = peso > 0;
    if (!risco || !proc) { o.innerHTML = `<span class="eyebrow">Resultado</span><div class="big" style="font-size:1.6rem">Não indicada</div><p>${!risco ? 'A profilaxia é reservada às condições de alto risco listadas.' : 'O procedimento não envolve manipulação gengival, periapical ou perfuração da mucosa.'}</p>`; return; }
    const d = (adulto, mgkg) => cri ? Math.round(Math.min(peso * mgkg, adulto)) + ' mg' : (adulto >= 1000 ? adulto / 1000 + ' g' : adulto + ' mg');
    let reg;
    if (!al) reg = `Amoxicilina ${d(2000, 50)}`;
    else if (!ana) reg = `Cefalexina ${d(2000, 50)} <span class="note">(ou azitromicina/claritromicina ${d(500, 15)}, ou doxiciclina ${cri && peso < 45 ? Math.round(peso * 2.2) + ' mg' : '100 mg'})</span>`;
    else reg = `Azitromicina ou claritromicina ${d(500, 15)} <span class="note">(ou doxiciclina ${cri && peso < 45 ? Math.round(peso * 2.2) + ' mg' : '100 mg'}). Não usar cefalosporina.</span>`;
    o.innerHTML = `<span class="eyebrow">Profilaxia indicada</span><p style="font-size:1.05rem"><b>${reg}</b></p><p>Dose única por via oral, 30–60 min antes do procedimento.</p><p class="note">A clindamicina deixou de ser recomendada pela AHA em 2021.</p>`;
  }
  function posFerramentas() {
    if ($('calc-peso')) C.ligarCalculadora();
    [['an-porte', 'an-cort', 'an-gest', calcAnalgesia], ['pd-peso', calcPediatria], ['pf-proc', 'pf-al', 'pf-ana', 'pf-peso', calcProfilaxia]].forEach(g => {
      const fn = g[g.length - 1]; g.slice(0, -1).forEach(id => { const el = $(id); if (el) { el.addEventListener('input', fn); el.addEventListener('change', fn); } });
      if (g.slice(0, -1).some(id => $(id))) { document.querySelectorAll('.pf-c').forEach(i => i.addEventListener('change', calcProfilaxia)); fn(); }
    });
  }

  const titulo = (eb, h) => `<div class="pg-h" style="--acc:var(--c-farm)"><span class="eyebrow">${esc(eb)}</span><h1>${esc(h)}</h1></div>`;

  return {
    widgetInicio, blocoResumo, posResumo,
    rotas: {
      revisar: a => [pgRevisar(a), desenhaCartao], simulado: a => [pgSimulado(a), desenhaQuestao],
      procedimentos: () => [pgProcedimentos()], proc: a => [pgProc(a), desenhaProc],
      fichas: a => [pgFichas(a)], glossario: () => [pgGlossario()], ferramentas: a => [pgFerramentas(a), posFerramentas],
      estante: () => [pgEstante()], plano: () => [pgPlano(), posPlano]
    },
    contagens: () => ({ devidos: C.BIB() ? devidos().length : 0 })
  };
}
