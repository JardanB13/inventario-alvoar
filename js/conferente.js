/* Inventário Alvoar · app do conferente: anota a folha, guarda offline e envia */
'use strict';

/* =================== CONFERENTE =================== */
function telaConferente(n) {
  const nome = listaConferentes()[n - 1];
  const armazens = listaArmazens();
  // Fila no celular: cada linha tem um id próprio, então reenviar não duplica e reenviar corrigida atualiza.
  // status: pendente (falta enviar) · enviado · recusado (o servidor explicou o motivo)
  const kFila = `inv.fila.${n}`, kPref = `inv.pref.${n}`, kExcl = `inv.excl.${n}`;
  let fila = LS.get(kFila, []);
  let exclusoes = LS.get(kExcl, []); // ids já enviados que o conferente apagou: avisa o servidor no próximo envio
  const pref = Object.assign({ armazem: armazens[0] || 'FRIO', data: hoje(), pagina: 1, aba: 'contagem' }, LS.get(kPref, {}));
  if (!['contagem', 'exportar'].includes(pref.aba)) pref.aba = 'contagem';
  if (!armazens.includes(pref.armazem) && armazens.length) pref.armazem = armazens[0];
  let editando = null;
  const salvaPref = () => LS.set(kPref, pref);
  const salvaFila = () => { LS.set(kFila, fila); LS.set(kExcl, exclusoes); };
  const daPagina = () => fila.filter(r => r.inventario_data === pref.data && Number(r.pagina) === Number(pref.pagina)).sort((a, b) => a.numero - b.numero);
  // mostra o total em unidades quando o cadastro permite; sem o fator, mostra palete · caixas · unidades
  const quantTxt = r => { const t = qtdTotal(r, PRODUTOS.get(r.material)); return t != null ? fmtN(t) : [r.qtd_paletes && r.qtd_paletes + ' pal', r.qtd_caixas && r.qtd_caixas + ' cx', r.qtd_unidades && r.qtd_unidades + ' un'].filter(Boolean).join(' · '); };
  const proximoNumero = () => daPagina().reduce((mx, r) => Math.max(mx, Number(r.numero) || 0), 0) + 1;

  app.innerHTML = `
  <div class="pag-top"><h1>${esc(nome)}</h1></div>
  <div class="card cab">
    <div class="row">
      <div class="arm"><label>Armazém</label><div class="seg" id="c-arm">${armazens.map(a => `<button type="button" data-a="${esc(a)}">${esc(a)}</button>`).join('')}</div></div>
      <div><label for="c-data">Data do inventário</label><input type="date" id="c-data"></div>
      <div class="pag"><label for="c-pag">Página</label><div class="passo"><button type="button" id="c-pmenos" aria-label="Página anterior">−</button><input id="c-pag" inputmode="numeric"><button type="button" id="c-pmais" aria-label="Próxima página">+</button></div></div>
    </div>
  </div>
  <div class="tabs" role="tablist"><button role="tab" data-aba="contagem">Anotar</button><button role="tab" data-aba="exportar">Enviar <span class="cont" id="c-pend" hidden></span></button></div>
  <div id="c-corpo"></div>`;

  const segs = [...app.querySelectorAll('#c-arm button')];
  const setArm = a => { pref.armazem = a; document.body.dataset.arm = a; segs.forEach(b => b.setAttribute('aria-pressed', b.dataset.a === a)); salvaPref(); };
  segs.forEach(b => b.onclick = () => setArm(b.dataset.a)); setArm(pref.armazem);
  const fData = $('#c-data'); fData.value = pref.data; fData.onchange = () => { pref.data = fData.value || hoje(); salvaPref(); desenhaAba(); };
  const fPag = $('#c-pag'); fPag.value = pref.pagina;
  const setPag = p => { pref.pagina = Math.max(1, Number(p) || 1); fPag.value = pref.pagina; salvaPref(); editando = null; desenhaAba(); };
  fPag.onchange = () => setPag(fPag.value); $('#c-pmenos').onclick = () => setPag(pref.pagina - 1); $('#c-pmais').onclick = () => setPag(pref.pagina + 1);
  app.querySelectorAll('.tabs button').forEach(b => b.onclick = () => { pref.aba = b.dataset.aba; salvaPref(); desenhaAba(); });

  // quantas alterações ainda não foram para a analista (aparece na aba Enviar)
  function atualizaPend() {
    const n = fila.filter(r => r.status === 'pendente').length + exclusoes.length;
    const el = $('#c-pend'); el.textContent = n || ''; el.hidden = !n;
  }

  function desenhaAba() {
    atualizaPend();
    app.querySelectorAll('.tabs button').forEach(b => b.setAttribute('aria-selected', b.dataset.aba === pref.aba));
    if (pref.aba === 'exportar') abaExportar(); else abaContagem();
  }

  /* ---- aba Contagem: mesmo formato da folha ---- */
  function abaContagem() {
    $('#c-corpo').innerHTML = `
    <form class="card folha" id="c-form" autocomplete="off">
      <div class="cod"><label for="f-mat">Produto <span style="font-weight:400">(código)</span></label><input id="f-mat" inputmode="numeric" placeholder="402670" required></div>
      <div class="hint" id="f-desc"></div>
      <div id="f-novo" hidden><label for="f-novodesc">Item novo: descrição</label><input id="f-novodesc" placeholder="Descreva o produto"></div>
      <div class="row qv">
        <div class="q"><label for="f-pal">Palete</label><input id="f-pal" inputmode="decimal" placeholder="0"></div>
        <div class="q"><label for="f-cx">Caixas</label><input id="f-cx" inputmode="decimal" placeholder="0"></div>
        <div class="q"><label for="f-un">Unid.</label><input id="f-un" inputmode="decimal" placeholder="0"></div>
      </div>
      <div class="hint" id="f-tot"></div>
      <div class="val"><label for="f-val">Validade <span style="font-weight:400">(ex.: 24-1)</span></label><input id="f-val" inputmode="numeric" placeholder="24-1"></div>
      <div class="hint" id="f-valhint"></div>
      <details class="obs"><summary>Observação</summary><input id="f-obs" placeholder="Ex.: avaria, lote, posição"></details>
      <div class="acts"><button class="pri" id="f-add">Adicionar</button><button type="button" id="f-cancel" hidden>Cancelar</button><button type="button" id="f-del" hidden>Excluir</button></div>
    </form>
    <div class="card">
      <div class="pg-head"><h2>Página ${esc(pref.pagina)}</h2><span class="muted small" id="c-cont"></span></div>
      <div class="scroll"><table class="tfolha"><thead><tr><th class="num">Nº</th><th>Produto</th><th class="num">Quant.</th><th>Validade</th></tr></thead><tbody id="c-lista"></tbody></table></div>
      <p class="muted small" style="margin:8px 0 0">Toque numa linha para corrigir.</p>
    </div>`;
    const f = id => document.getElementById(id);
    const fMat = f('f-mat'), fPal = f('f-pal'), fCx = f('f-cx'), fUn = f('f-un'), fVal = f('f-val'), fObs = f('f-obs'), fNovo = f('f-novodesc');
    function limpa() { editando = null; [fMat, fPal, fCx, fUn, fVal, fObs, fNovo].forEach(i => i.value = ''); f('f-add').textContent = 'Adicionar'; f('f-cancel').hidden = f('f-del').hidden = true; atualizaMat(); }
    function atualizaMat() {
      const p = PRODUTOS.get(fMat.value.trim());
      f('f-desc').innerHTML = !fMat.value.trim() ? '' : p ? `<b>${esc(p.descricao)}</b>${p.un_por_caixa ? ` <span class="muted">· ${p.un_por_caixa} un/cx</span>` : ''}${p.un_por_palete ? ` <span class="muted">· ${p.un_por_palete} un/palete</span>` : ''}` : '<span class="muted">Código não está no cadastro: vai como item novo.</span>';
      f('f-novo').hidden = !fMat.value.trim() || !!p;
      atualizaTot(); atualizaVal();
    }
    // total em unidades enquanto digita (só quando o cadastro tem os fatores)
    function atualizaTot() {
      const r = { qtd_paletes: num(fPal.value), qtd_caixas: num(fCx.value), qtd_unidades: num(fUn.value) };
      if (r.qtd_paletes == null && r.qtd_caixas == null && r.qtd_unidades == null) { f('f-tot').innerHTML = ''; return; }
      const t = qtdTotal(r, PRODUTOS.get(fMat.value.trim()));
      f('f-tot').innerHTML = t != null ? `Total: <b>${fmtN(t)}</b> unidades` : '<span class="muted">Total: falta un/caixa ou un/palete no cadastro (a analista completa)</span>';
    }
    function atualizaVal() {
      if (!fVal.value.trim()) { f('f-valhint').innerHTML = ''; return; }
      const iso = parseData(fVal.value, pref.data);
      if (!iso) { f('f-valhint').innerHTML = '<span class="muted">Data incompleta ou inválida</span>'; return; }
      const c = criticidade(iso, PRODUTOS.get(fMat.value.trim()), pref.data);
      f('f-valhint').innerHTML = `${fmtBR(iso)} · ${c.dias} dias ${badge(c.nivel)}`;
    }
    fMat.oninput = atualizaMat; fVal.oninput = atualizaVal; [fPal, fCx, fUn].forEach(i => i.oninput = atualizaTot);
    fVal.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); f('f-add').click(); } });
    f('f-cancel').onclick = limpa;
    f('f-del').onclick = () => {
      if (!editando) return;
      // já estava no servidor: guarda o id para avisar a analista no próximo envio
      if (editando.enviado_alguma_vez || editando.status === 'enviado') exclusoes = [...new Set([...exclusoes, editando.id])];
      fila = fila.filter(r => r.id !== editando.id); salvaFila(); toast('Linha excluída'); limpa(); lista();
    };

    f('c-form').onsubmit = e => {
      e.preventDefault();
      const mat = fMat.value.trim().replace(/\s+/g, '');
      const pal = num(fPal.value), cx = num(fCx.value), un = num(fUn.value), nro = editando ? Number(editando.numero) : proximoNumero();
      const val = fVal.value.trim() ? parseData(fVal.value, pref.data) : null;
      if (!mat) return fMat.focus();
      if (pal == null && cx == null && un == null) { toast('Informe palete, caixas ou unidades'); return fPal.focus(); }
      if ([pal, cx, un].some(v => v != null && v < 0)) { toast('Quantidade não pode ser negativa'); return fPal.focus(); }
      if (fVal.value.trim() && !val) { toast('Data inválida. Use dia-mês, ex.: 24-1'); return fVal.focus(); }
      const p = PRODUTOS.get(mat);
      const item = {
        id: editando?.id || uid(), inventario_data: pref.data, conferente: nome, armazem: pref.armazem,
        pagina: Number(pref.pagina), numero: nro, material: mat, descricao: p?.descricao || fNovo.value.trim() || null, item_novo: !p,
        qtd_paletes: pal, qtd_caixas: cx, qtd_unidades: un, validade: val, obs: fObs.value.trim() || null,
        anotado_em: editando?.anotado_em || new Date().toISOString(), status: 'pendente',
        enviado_alguma_vez: !!(editando?.enviado_alguma_vez || editando?.status === 'enviado')
      };
      if (editando) fila = fila.map(r => r.id === editando.id ? item : r); else fila.push(item);
      salvaFila(); toast(editando ? 'Linha corrigida' : 'Adicionado'); limpa(); lista(); fMat.focus();
    };

    function lista() {
      const rows = daPagina();
      f('c-cont').textContent = `${rows.length} ${rows.length === 1 ? 'linha' : 'linhas'}`; atualizaPend();
      f('c-lista').innerHTML = rows.length ? rows.map(r => {
        const c = criticidade(r.validade, PRODUTOS.get(r.material), r.inventario_data);
        const sel = editando?.id === r.id ? ' sel' : '';
        return `<tr data-id="${esc(r.id)}" class="l1${sel}"><td class="num nro">${esc(r.numero)}</td><td class="cod"><b>${esc(r.material)}</b>${r.status === 'enviado' ? ' <span class="enviado" title="Enviado">✓</span>' : r.status === 'recusado' ? ` <span class="recusado" title="${esc(r.motivo || 'Recusada')}">!</span>` : ''}</td>
          <td class="num q">${quantTxt(r)}</td><td class="dt n-txt-${c.nivel || ''}">${r.validade ? fmtCurta(r.validade) : ''}</td></tr>
          <tr data-id="${esc(r.id)}" class="l2${sel}"><td></td><td colspan="3" class="small muted">${esc(r.descricao || 'Item novo')}</td></tr>`;
      }).join('') : '<tr><td colspan="4" class="muted">Nada anotado nesta página ainda.</td></tr>';
      f('c-lista').querySelectorAll('tr[data-id]').forEach(tr => tr.onclick = () => {
        const r = fila.find(x => x.id === tr.dataset.id); editando = r;
        fMat.value = r.material; fPal.value = r.qtd_paletes ?? ''; fCx.value = r.qtd_caixas ?? ''; fUn.value = r.qtd_unidades ?? '';
        fVal.value = r.validade ? fmtCurta(r.validade) : ''; fObs.value = r.obs || ''; fNovo.value = r.item_novo ? r.descricao || '' : '';
        f('f-add').textContent = 'Salvar correção'; f('f-cancel').hidden = f('f-del').hidden = false; atualizaMat(); lista();
        scrollTo({ top: 0, behavior: 'smooth' });
      });
    }
    limpa(); lista(); fMat.focus();
  }

  /* ---- aba Exportar ---- */
  function abaExportar() {
    atualizaPend();
    const doDia = fila.filter(r => r.inventario_data === pref.data);
    const pend = fila.filter(r => r.status === 'pendente');
    const recusadas = fila.filter(r => r.status === 'recusado');
    const aEnviar = pend.length + exclusoes.length;
    const paginas = [...new Set(doDia.map(r => r.pagina))].sort((a, b) => a - b);
    $('#c-corpo').innerHTML = `
    ${recusadas.length ? `<div class="card aviso"><h2>${recusadas.length === 1 ? '1 linha não entrou' : recusadas.length + ' linhas não entraram'}</h2>
      <ul class="small">${recusadas.map(r => `<li>Pág ${esc(r.pagina)} Nº ${esc(r.numero)} (${esc(r.material)}): ${esc(r.motivo || 'recusada pelo servidor')}</li>`).join('')}</ul>
      <p class="muted small">Corrija a linha em Anotar ou fale com a analista. Se ela reabrir o inventário, abra a linha, salve e envie de novo.</p></div>` : ''}
    <div class="card envio">
      <h2>Enviar para a analista</h2>
      <p class="muted">${aEnviar ? `${aEnviar} ${aEnviar === 1 ? 'alteração' : 'alterações'} para enviar.` : 'Tudo já foi enviado.'} Contagem de ${fmtBR(pref.data)}: ${doDia.length} ${doDia.length === 1 ? 'linha' : 'linhas'}${paginas.length ? (paginas.length === 1 ? ' na página ' + paginas[0] : ` em ${paginas.length} páginas`) : ''}.</p>
      <button class="pri wide grande" id="e-enviar" ${aEnviar ? '' : 'disabled'}>${aEnviar ? `Enviar agora (${aEnviar})` : 'Nada para enviar'}</button>
      <p class="muted small">Correções e exclusões de linhas já enviadas também vão. Sem internet, os dados ficam guardados no celular.</p>
    </div>
    <details class="card mais"><summary>Sem internet? Outras formas de enviar</summary>
      <div class="acoes">
        <button class="wide" id="e-arquivo" ${doDia.length ? '' : 'disabled'}>Baixar arquivo da contagem (Excel)</button>
        <button class="wide" id="e-share" ${doDia.length ? '' : 'disabled'} hidden>Compartilhar arquivo (WhatsApp, e-mail…)</button>
        <button class="wide" id="e-copiar" ${doDia.length ? '' : 'disabled'}>Copiar como texto</button>
        <p class="muted small">A analista importa o arquivo no painel. Linhas repetidas não duplicam.</p>
      </div>
    </details>`;
    const nomeArq = `Contagem ${nome} ${fmtBR(pref.data).replace(/\//g, '-')}`;
    $('#e-enviar').onclick = async () => {
      const b = $('#e-enviar'); b.disabled = true; b.textContent = 'Enviando…';
      try {
        let res = { novos: 0, corrigidos: 0, recusados: [] };
        if (pend.length) res = await DB.enviar(pend.map(({ status, motivo, enviado_alguma_vez, ...r }) => r));
        if (exclusoes.length) { await DB.excluirDoConferente(nome, exclusoes); exclusoes = []; }
        const recus = new Map((res.recusados || []).map(x => [x.id, x.motivo]));
        const ids = new Set(pend.map(r => r.id));
        fila = fila.map(r => !ids.has(r.id) ? r : recus.has(r.id) ? { ...r, status: 'recusado', motivo: recus.get(r.id) } : { ...r, status: 'enviado', enviado_alguma_vez: true, motivo: undefined });
        salvaFila();
        toast(recus.size ? `${pend.length - recus.size} enviadas, ${recus.size} não entraram (veja o motivo)` : `${aEnviar} alterações enviadas`);
      }
      catch (err) { toast(err.foraDoAr ? 'Servidor fora do ar agora. Nada se perdeu: as contagens estão guardadas no celular. Tente de novo mais tarde ou envie o arquivo.' : 'Não foi possível enviar (' + err.message + '). Os dados continuam no celular; use o arquivo ou tente de novo.', 6000); }
      abaExportar();
    };
    $('#e-arquivo').onclick = async () => { const blob = await arquivoConferente(doDia); if (blob) baixar(blob, nomeArq + '.xlsx'); };
    const podeShare = !!(navigator.canShare && navigator.canShare({ files: [new File([''], 'x.xlsx', { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })] }));
    if (podeShare) { $('#e-share').hidden = false; $('#e-share').onclick = async () => { const blob = await arquivoConferente(doDia); if (!blob) return; try { await navigator.share({ files: [new File([blob], nomeArq + '.xlsx', { type: blob.type })], title: nomeArq, text: `${nomeArq} · ${doDia.length} linhas` }); } catch (e) { if (e.name !== 'AbortError') toast('Não foi possível compartilhar'); } }; }
    $('#e-copiar').onclick = async () => {
      const txt = [`${nome} · ${pref.armazem} · ${fmtBR(pref.data)}`, 'PÁG;Nº;CÓD;DESCRIÇÃO;PALETE;CAIXAS;UNID;TOTAL;DATA']
        .concat(doDia.slice().sort((a, b) => a.pagina - b.pagina || a.numero - b.numero).map(r => [r.pagina, r.numero, r.material, r.descricao || '', r.qtd_paletes ?? '', r.qtd_caixas ?? '', r.qtd_unidades ?? '', qtdTotal(r, PRODUTOS.get(r.material)) ?? '', fmtCurta(r.validade)].join(';'))).join('\n');
      try { await navigator.clipboard.writeText(txt); toast('Texto copiado'); } catch { toast('Não foi possível copiar'); }
    };
  }
  desenhaAba();
}
