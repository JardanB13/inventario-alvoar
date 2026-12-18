/* Inventário Alvoar · roteamento e início */
'use strict';

/* ---------- roteamento ---------- */
// #conferente-1, #conferente-2… (na ordem do cadastro), #analista ou a tela inicial
let timer;
function rota() {
  clearInterval(timer);
  const h = location.hash.slice(1);
  const m = /^conferente-(\d+)$/.exec(h);
  if (m && listaConferentes()[m[1] - 1]) return telaConferente(Number(m[1]));
  if (h === 'analista') return telaAnalista();
  telaInicio();
}
addEventListener('hashchange', rota);

function telaInicio() {
  document.body.dataset.arm = '';
  app.innerHTML = `<section class="inicio"><h1>Quem vai usar?</h1>
  <p class="muted">Conferentes anotam a contagem no celular. A analista recebe tudo no Painel de Controle.</p>
  <nav class="roles">
    ${listaConferentes().map((c, i) => `<a href="#conferente-${i + 1}"><span class="ico">${i + 1}</span><span><b>${esc(c)}</b><span class="muted">Anotar a contagem da folha</span></span><span class="seta" aria-hidden="true">›</span></a>`).join('')}
    <a href="#analista" class="analista"><span class="ico">A</span><span><b>Analista de inventário</b><span class="muted">Painel de Controle, divergências, importação e Excel</span></span><span class="seta" aria-hidden="true">›</span></a>
  </nav>
  ${usaApi ? '' : '<p class="warn small" style="margin-top:16px">Modo demonstração: os dados ficam só neste navegador.</p>'}</section>`;
}

/* ---------- início ---------- */
$('#brand-nome').textContent = CFG.EMPRESA || 'Inventário Alvoar';
// Abre a tela na hora com a cópia local; cadastros e produtos chegam depois e atualizam a tela
rota();
carregarCadastros().then(mudou => { if (mudou && !location.hash.startsWith('#analista') && !document.getElementById('f-mat')) rota(); });
carregarProdutos().then(() => { const m = document.getElementById('f-mat'); if (m && m.value) m.dispatchEvent(new Event('input')); });
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
