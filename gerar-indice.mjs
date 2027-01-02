#!/usr/bin/env node
/**
 * gerar-indice.mjs  (v2)
 *
 * Varre "disciplinas/", normaliza os nomes de pastas e arquivos para URLs
 * seguras (sem acento, sem espaço, minúsculas) e gera o index.html.
 *
 * O nome bonito continua aparecendo na tela: a primeira vez que um item é
 * renomeado, o título original fica guardado em _nomes.json.
 *
 * Rodar duas vezes não muda nada. É seguro repetir.
 *
 * Aulas do semestre: se existir aulas.json (gerado por importar-aulas.mjs), o site
 * mostra os LINKS para o repositório Disciplinas acima dos PDFs.
 *
 * Uso:  node gerar-indice.mjs
 *       SEMESTRE=programacao-web-js node gerar-indice.mjs   (só algumas disciplinas do semestre)
 */

import { readdirSync, statSync, writeFileSync, readFileSync, existsSync, renameSync } from 'node:fs';
import { join as juntar, extname, basename } from 'node:path';

/* ------------------------------------------------------------------ */
/* CONFIGURAÇÃO                                                        */
/* ------------------------------------------------------------------ */

const CONFIG = {
  escola: 'E.E.E.P. Lúcia Helena Viana Ribeiro',
  rede: 'SEDUC-CE · Eixo Informação e Comunicação',
  professor: 'Prof. Francisco Ericson Cornélio da Costa',
  cidade: 'Horizonte, Ceará',


  pastaRaiz: 'disciplinas',
  saida: 'index.html',
  registro: '_nomes.json',

  extensoes: ['.pdf'],

  // Arquivo ou pasta com estes termos no nome impede a geração do índice.
  bloqueio: [/gabarito/i, /professor/i, /respostas?/i, /docente/i, /_priv/i, /notas/i, /controle/i],
};

/* ------------------------------------------------------------------ */
/* NOMES                                                               */
/* ------------------------------------------------------------------ */

const nomes = existsSync(CONFIG.registro)
  ? JSON.parse(readFileSync(CONFIG.registro, 'utf8'))
  : {};

// Caminhos sempre com "/", em qualquer sistema operacional.
const barra = (caminho) => caminho.replaceAll('\\', '/');
const join = (...partes) => barra(juntar(...partes));
for (const chave of Object.keys(nomes)) {
  if (chave === barra(chave)) continue;
  nomes[barra(chave)] ??= nomes[chave];
  delete nomes[chave];
}

const renomeados = [];

function paraSlug(texto) {
  return texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'item';
}

/**
 * Renomeia no disco, se necessário, e devolve o nome final.
 * Guarda o título original em _nomes.json na primeira vez.
 */
function normalizar(pai, nome, ehPasta) {
  const ext = ehPasta ? '' : extname(nome).toLowerCase();
  const titulo = ehPasta ? nome : basename(nome, extname(nome));
  let alvo = paraSlug(titulo) + ext;

  if (alvo !== nome) {
    let n = 2;
    while (existsSync(join(pai, alvo))) alvo = `${paraSlug(titulo)}-${n++}${ext}`;
    renameSync(join(pai, nome), join(pai, alvo));
    renomeados.push(`${join(pai, nome)}  ->  ${alvo}`);
  }

  const chave = join(pai, alvo);
  if (!nomes[chave]) nomes[chave] = titulo;
  return alvo;
}

const tituloDe = (caminho, alternativo) => nomes[caminho] || alternativo;

const ordenar = (a, b) => a.localeCompare(b, 'pt-BR', { numeric: true, sensitivity: 'base' });

// Tira a numeração digitada à mão ("001 - ", "01_") do título exibido:
// o número mostrado no índice vem do NN do nome do arquivo.
const semPrefixo = (titulo) => titulo.replace(/^\d+[\s\-_.]+/, '') || titulo;

/* ------------------------------------------------------------------ */
/* LEITURA                                                             */
/* ------------------------------------------------------------------ */

const subpastas = (dir) =>
  readdirSync(dir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && !d.name.startsWith('_') && !d.name.startsWith('.'))
    .map((d) => d.name);

function formatarTamanho(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
}

function lerArquivos(dir) {
  return readdirSync(dir, { withFileTypes: true })
    .filter((d) => d.isFile() && !d.name.startsWith('_') && !d.name.startsWith('.'))
    .filter((d) => CONFIG.extensoes.includes(extname(d.name).toLowerCase()))
    .map((d) => {
      const arquivo = normalizar(dir, d.name, false);
      const caminho = join(dir, arquivo);
      const info = statSync(caminho);
      return {
        titulo: semPrefixo(tituloDe(caminho, basename(arquivo, extname(arquivo)))),
        tipo: extname(arquivo).slice(1),
        href: caminho,
        tamanho: formatarTamanho(info.size),
      };
    })
    // Ordem e número exibido vêm do NN do nome: sigla-NN-tipo-tema.pdf
    .sort((a, b) => ordenar(basename(a.href), basename(b.href)))
    .map((f, i) => ({ ...f, numero: /^[a-z]+-(\d{2})-/.exec(basename(f.href))?.[1] ?? String(i + 1).padStart(2, '0') }));
}

function lerMeta(dir) {
  const p = join(dir, '_disciplina.json');
  if (!existsSync(p)) return {};
  try {
    return JSON.parse(readFileSync(p, 'utf8'));
  } catch {
    console.warn(`  ! _disciplina.json invalido em ${dir}, ignorado`);
    return {};
  }
}

function coletar() {
  if (!existsSync(CONFIG.pastaRaiz)) {
    console.error(`Pasta "${CONFIG.pastaRaiz}/" nao encontrada.`);
    process.exit(1);
  }

  const disciplinas = subpastas(CONFIG.pastaRaiz).map((original) => {
    const pasta = normalizar(CONFIG.pastaRaiz, original, true);
    const dir = join(CONFIG.pastaRaiz, pasta);
    const meta = lerMeta(dir);

    const modulos = subpastas(dir)
      .map((origMod) => {
        const sub = normalizar(dir, origMod, true);
        const dirMod = join(dir, sub);
        return { titulo: tituloDe(dirMod, sub), itens: lerArquivos(dirMod) };
      })
      .filter((m) => m.itens.length > 0)
      .sort((a, b) => ordenar(a.titulo, b.titulo));

    const soltos = lerArquivos(dir);
    if (soltos.length) modulos.unshift({ titulo: 'Materiais gerais', itens: soltos });

    return {
      id: pasta,
      titulo: meta.titulo || tituloDe(dir, pasta),
      descricao: meta.descricao || '',
      carga: meta.carga || '',
      modulos,
      total: modulos.reduce((n, m) => n + m.itens.length, 0),
    };
  });

  return disciplinas.filter((d) => d.total > 0).sort((a, b) => ordenar(a.titulo, b.titulo));
}

/* ------------------------------------------------------------------ */
/* HTML                                                                */
/* ------------------------------------------------------------------ */

const esc = (s) =>
  String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const TIPOS = {
  apostila: 'Apostila', slides: 'Slides', guia: 'Guia', lista: 'Lista',
  atividade: 'Atividade', resumo: 'Resumo', avaliacao: 'Avaliação',
};

// Cor por disciplina: [tema claro, tema escuro]. Todas passam em WCAG AA.
const CORES = {
  'banco-de-dados': ['#0b5cad', '#7ab8ff'],
  'gerenciador-de-conteudo': ['#7a3db8', '#cda6ff'],
  'logica-de-programacao': ['#0f7048', '#5fd3a0'],
  'redes-de-computadores': ['#a3470a', '#ffab6b'],
};
const CORES_EXTRAS = [['#9d2a63', '#ff9cc8'], ['#0a6b74', '#5ed1dc']];

// Separa "sigla-NN-tipo-tema.pdf" em tipo e título legível.
function descrever(f) {
  const base = basename(f.href, '.pdf');
  const partes = /^[a-z]+-\d{2}-([a-z]+)-(.+)$/.exec(base);
  const tipo = partes && TIPOS[partes[1]] ? partes[1] : '';
  let titulo = nomes[f.href];
  if (!titulo || titulo === base) {
    titulo = (partes ? partes[2] : base).replace(/[-_]+/g, ' ');
  }
  titulo = semPrefixo(titulo).replace(/^(apostila|slides|guia( de revis[aã]o)?|lista|atividade|resumo|avalia[cç][aã]o):\s*/i, '');
  return { ...f, tipo, rotulo: TIPOS[tipo] || 'Material', titulo: titulo.charAt(0).toUpperCase() + titulo.slice(1) };
}

// Aulas do semestre: vêm do aulas.json (só links; nada é copiado).
function lerSemestre() {
  if (!existsSync('aulas.json')) return [];
  const so = process.env.SEMESTRE?.split(',');
  return JSON.parse(readFileSync('aulas.json', 'utf8')).disciplinas.filter((d) => !so || so.includes(d.id));
}

const CORES_SEMESTRE = {
  'programacao-web-js': ['#6b4d00', '#ffd666'],
  'laboratorio-de-software': ['#0a6b74', '#5ed1dc'],
  'gestao-de-startups': ['#9d2a63', '#ff9cc8'],
};
const limpo = (t) => t.replace(/[`*]/g, '');
const dois = (n) => String(n).padStart(2, '0');
const link = (url, rotulo, contexto, classe = 'baixar') =>
  `<a class="${classe}" href="${esc(url)}">${esc(rotulo)}<span class="so-leitor"> ${esc(contexto)}</span></a>`;

function secaoSemestre(d, estilo) {
  const nomeGrupo = d.tipo === 'bloco' ? 'Bloco' : 'Módulo';
  return `
    <section class="disciplina semestre" id="d-${esc(d.id)}" data-id="${esc(d.id)}" ${estilo}>
      <a class="voltar" href="#/">&#8592; Disciplinas</a>
      <h2 tabindex="-1">${esc(d.titulo)}</h2>
      ${d.zip ? `<div class="zip">${link(d.zip, 'Baixar todas as aulas (.zip)', d.titulo, 'abrir')}
        <p>Extraia o .zip: no computador, clique com o botão direito e escolha “Extrair tudo” (Windows) ou “Extrair aqui” (Linux). Depois, abra a pasta <strong>${esc(d.id)}</strong>. O arquivo traz o repositório inteiro.</p></div>` : ''}
      ${d.grupos.map((g, i) => {
    const grupo = g.preparacao ? limpo(g.titulo) : `${nomeGrupo} ${g.numero} · ${limpo(g.titulo)}`;
    return `<details class="modulo"${i === 0 ? ' open' : ''}>
        <summary>${esc(grupo)} <span>${g.aulas.length} aulas</span></summary>
        ${g.slides ? `<p class="acoes slides">${link(g.slides, 'Slides', grupo, 'abrir')}</p>` : ''}
        <ol class="aulas">${g.aulas.map((a) => {
      const titulo = `Aula ${a.rotulo || dois(a.numero)} · ${limpo(a.titulo)}`;
      const botoes = [
        a.roteiro && link(a.roteiro, 'Roteiro', titulo),
        a.pagina && link(a.pagina, 'Ver página', titulo),
        ...a.folhas.map((f) => link(f.url, f.rotulo, titulo)),
        ...a.exemplos.map((f) => link(f.url, f.rotulo, titulo)),
      ].filter(Boolean);
      return `
          <li data-busca="${esc(`${titulo} ${grupo} ${d.titulo}`)}">
            <h3>${esc(titulo)}</h3>
            <p class="info onde">${esc(d.titulo)} · ${esc(grupo)}</p>
            ${botoes.length ? `<p class="acoes">${botoes.join('')}</p>` : ''}
          </li>`;
    }).join('')}
        </ol>
      </details>`;
  }).join('\n      ')}
    </section>`;
}

const plural = (n) => `${n} ${n === 1 ? 'material' : 'materiais'}`;

function render(disciplinas, semestre) {
  const agora = new Date().toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' });
  let extra = 0;
  const lista = disciplinas.map((d) => {
    const cor = CORES[d.id] || CORES_EXTRAS[extra++ % CORES_EXTRAS.length];
    const itens = d.modulos.flatMap((m) => m.itens).map(descrever);
    return { ...d, cor, itens };
  });
  const estilo = (d) => `style="--claro:${d.cor[0]};--escuro:${d.cor[1]}"`;

  const cartoes = lista.map((d) => `
      <li><a class="cartao" href="#/${esc(d.id)}" ${estilo(d)}>
        <span class="cartao-nome">${esc(d.titulo)}</span>
        <span class="cartao-total">${plural(d.total)}</span>
      </a></li>`).join('');

  const secoes = lista.map((d) => {
    const tipos = Object.keys(TIPOS).filter((t) => d.itens.some((f) => f.tipo === t));
    return `
    <section class="disciplina" id="d-${esc(d.id)}" data-id="${esc(d.id)}" ${estilo(d)}>
      <a class="voltar" href="#/">&#8592; Disciplinas</a>
      <h2 tabindex="-1">${esc(d.titulo)}</h2>
      ${tipos.length > 1 ? `<div class="filtros" role="group" aria-label="Filtrar por tipo">
        <button type="button" data-tipo="" aria-pressed="true">Todos</button>
        ${tipos.map((t) => `<button type="button" data-tipo="${t}" aria-pressed="false">${TIPOS[t]}</button>`).join('')}
      </div>` : ''}
      <ol class="materiais">${d.itens.map((f) => `
        <li data-tipo="${f.tipo}" data-busca="${esc(`${f.titulo} ${f.rotulo} ${d.titulo}`)}">
          <h3>${esc(f.titulo)}</h3>
          <p class="info"><span class="selo">${f.rotulo}</span> PDF &middot; ${esc(f.tamanho)}<span class="onde"> &middot; ${esc(d.titulo)}</span></p>
          <p class="acoes">
            <a class="abrir" href="${esc(f.href)}">Abrir<span class="so-leitor"> ${esc(f.titulo)}</span></a>
            <a class="baixar" href="${esc(f.href)}" download>Baixar<span class="so-leitor"> ${esc(f.titulo)}</span></a>
          </p>
        </li>`).join('')}
      </ol>
    </section>`;
  }).join('');

  const aulas = semestre.map((d) => ({ ...d, cor: CORES_SEMESTRE[d.id] || CORES_EXTRAS[0] }));
  const cartoesAulas = aulas.map((d) => `
      <li><a class="cartao destaque" href="#/${esc(d.id)}" ${estilo(d)}>
        <span class="cartao-nome">${esc(d.titulo)}</span>
        <span class="cartao-total">${d.totalAulas} aulas${d.totalPreparacao ? ` + ${d.totalPreparacao} de preparação` : ''}</span>
      </a></li>`).join('');
  const secoesAulas = aulas.map((d) => secaoSemestre(d, estilo(d))).join('');

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<title>Materiais de aula</title>
<meta name="description" content="Apostilas, slides e exercícios em PDF.">
<style>
  :root{--fundo:#f5f7fa;--cartao:#fff;--texto:#17212b;--suave:#4a5968;--borda:#d5dce4;--controle:#6b7a89;--sobre:#fff;--foco:#17212b}
  @media (prefers-color-scheme:dark){
    :root{--fundo:#0f141a;--cartao:#19212b;--texto:#e9eff5;--suave:#adbac7;--borda:#2e3a47;--controle:#7d8c9b;--sobre:#0f141a;--foco:#fff}
  }
  [style]{--cor:var(--claro)}
  @media (prefers-color-scheme:dark){[style]{--cor:var(--escuro)}}
  *{box-sizing:border-box}
  [hidden]{display:none !important}
  html{-webkit-text-size-adjust:100%;text-size-adjust:100%}
  body{margin:0;background:var(--fundo);color:var(--texto);font:1rem/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;overflow-wrap:anywhere}
  .pagina{max-width:60rem;margin:0 auto;padding:1.25rem 1rem 3rem}
  h1{font-size:1.75rem;line-height:1.2;margin:0}
  h1 a{color:inherit;text-decoration:none}
  .orientacao{margin:.25rem 0 1rem;color:var(--suave)}
  label{display:block;font-weight:600;margin-bottom:.35rem}
  #busca{width:100%;min-height:3.25rem;padding:0 1rem;font:inherit;font-size:1.0625rem;color:inherit;background:var(--cartao);border:2px solid var(--controle);border-radius:.75rem}
  :focus-visible{outline:3px solid var(--foco);outline-offset:2px}
  ul,ol{list-style:none;margin:0;padding:0}
  .cartoes{display:grid;gap:.75rem;margin-top:1.25rem;grid-template-columns:repeat(auto-fill,minmax(min(100%,17rem),1fr))}
  .cartoes li{display:flex}
  .cartao{display:flex;flex-direction:column;justify-content:center;width:100%;min-height:6rem;padding:1rem 1.25rem;text-decoration:none;color:inherit;background:var(--cartao);border:1px solid var(--borda);border-left:.6rem solid var(--cor);border-radius:.75rem}
  .cartao:hover{border-color:var(--cor)}
  .cartao-nome{font-size:1.25rem;font-weight:700;color:var(--cor);line-height:1.3}
  .cartao-total{color:var(--suave)}
  .voltar{display:inline-flex;align-items:center;min-height:2.75rem;margin-top:.75rem;padding-right:1rem;color:var(--cor);font-weight:600}
  h2{font-size:1.5rem;line-height:1.25;margin:.25rem 0 .75rem;padding-bottom:.4rem;border-bottom:.25rem solid var(--cor)}
  .filtros{display:flex;flex-wrap:wrap;gap:.5rem;margin-bottom:1rem}
  .filtros button{min-height:2.75rem;min-width:2.75rem;padding:0 1rem;font:inherit;color:inherit;background:var(--cartao);border:1px solid var(--controle);border-radius:2rem;cursor:pointer}
  .filtros button[aria-pressed="true"]{background:var(--cor);border-color:var(--cor);color:var(--sobre);font-weight:700}
  .materiais{display:grid;gap:.75rem;grid-template-columns:repeat(auto-fill,minmax(min(100%,26rem),1fr))}
  .materiais li{display:flex;flex-direction:column;background:var(--cartao);border:1px solid var(--borda);border-radius:.75rem;padding:1rem}
  h3{font-size:1.125rem;line-height:1.35;margin:0 0 .35rem}
  .info{margin:0 0 .85rem;color:var(--suave);font-size:.9375rem}
  .selo{display:inline-block;padding:0 .5rem;margin-right:.35rem;border:1px solid var(--cor);color:var(--cor);border-radius:.35rem;font-weight:700}
  .onde{display:none}
  .buscando .onde{display:inline}
  .acoes{display:flex;gap:.5rem;margin:auto 0 0}
  .acoes a{flex:1;display:flex;align-items:center;justify-content:center;min-height:2.75rem;border-radius:.6rem;border:2px solid var(--cor);font-weight:700;text-decoration:none}
  .abrir{background:var(--cor);color:var(--sobre)}
  .baixar{color:var(--cor)}
  .buscando .voltar,.buscando h2,.buscando .filtros{display:none}
  .buscando .disciplina .materiais{margin-bottom:.75rem}
  #status{margin:1rem 0 .5rem;font-weight:600}
  #status:empty{display:none}
  .so-leitor{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
  h2.faixa{border:0;margin:1.5rem 0 0;padding:0;font-size:1.125rem}
  h2.faixa+.cartoes{margin-top:.5rem}
  .cartao.destaque{border:2px solid var(--cor);border-left-width:.6rem;min-height:7rem}
  .zip{margin-bottom:1rem}
  .zip a{display:inline-flex;align-items:center;min-height:2.75rem;padding:0 1.25rem;border-radius:.6rem;background:var(--cor);color:var(--sobre);font-weight:700;text-decoration:none}
  .zip p{margin:.4rem 0 0;color:var(--suave);font-size:.9375rem}
  .modulo{background:var(--cartao);border:1px solid var(--borda);border-radius:.75rem;margin-bottom:.75rem;padding:0 1rem}
  .modulo summary{min-height:3rem;padding:.75rem 0;cursor:pointer;font-weight:700}
  .modulo summary span{color:var(--suave);font-weight:400;white-space:nowrap}
  .acoes.slides{margin:0 0 .75rem}
  .aulas li{border-top:1px solid var(--borda);padding:.85rem 0}
  .aulas .acoes{flex-wrap:wrap}
  .aulas .acoes a{flex:1 1 9rem;text-align:center;padding:0 .5rem}
  .buscando .zip,.buscando .slides{display:none}
  .buscando .modulo summary{pointer-events:none}
  footer{margin-top:2.5rem;padding-top:1rem;border-top:1px solid var(--borda);font-size:.875rem;color:var(--suave)}
</style>
</head>
<body>
<div class="pagina">
  <header>
    <h1><a href="#/">Materiais de aula</a></h1>
    <p class="orientacao">Escolha a disciplina ou busque pelo assunto. Depois toque em Abrir.</p>
    <label for="busca">Buscar em todas as disciplinas</label>
    <input id="busca" type="search" autocomplete="off" enterkeyhint="search" placeholder="Ex.: SQL, relacionamentos">
  </header>
  <main>
    <p id="status" role="status"></p>
    <nav aria-label="Disciplinas" id="inicio">
    ${aulas.length ? `<h2 class="faixa">Aulas do semestre</h2><ul class="cartoes">${cartoesAulas}
    </ul>
    <h2 class="faixa">Materiais de apoio</h2>` : ''}
    <ul class="cartoes">${cartoes}
    </ul></nav>
${secoesAulas}
${secoes}
  </main>
  <footer>${esc(CONFIG.escola)} &middot; ${esc(CONFIG.professor)}<br>Atualizado em ${esc(agora)}</footer>
</div>
<script>
(function () {
  var campo = document.getElementById('busca');
  var status = document.getElementById('status');
  var inicio = document.getElementById('inicio');
  var secoes = [].slice.call(document.querySelectorAll('.disciplina'));

  function limpar(t) {
    return t.normalize('NFD').replace(/[\\u0300-\\u036f]/g, '').toLowerCase();
  }

  function mostrar() {
    var palavras = limpar(campo.value).split(/\\s+/).filter(Boolean);
    var buscando = palavras.length > 0;
    var id = location.hash.replace(/^#\\/?/, '');
    var atual = secoes.filter(function (s) { return s.dataset.id === id; })[0];
    var achados = 0;

    document.body.classList.toggle('buscando', buscando);
    inicio.hidden = buscando || !!atual;

    secoes.forEach(function (s) {
      [].forEach.call(s.querySelectorAll('details'), function (d) {
        if (buscando && d.dataset.antes === undefined) d.dataset.antes = d.open ? '1' : '';
        if (!buscando && d.dataset.antes !== undefined) { d.open = !!d.dataset.antes; delete d.dataset.antes; }
      });
      var marcado = s.querySelector('[aria-pressed="true"]');
      var tipo = marcado ? marcado.dataset.tipo : '';
      var visiveis = 0;
      [].forEach.call(s.querySelectorAll('li'), function (li) {
        var texto = limpar(li.dataset.busca);
        var ok = buscando
          ? palavras.every(function (p) { return texto.indexOf(p) > -1; })
          : !tipo || li.dataset.tipo === tipo;
        li.hidden = !ok;
        if (ok) visiveis++;
      });
      [].forEach.call(s.querySelectorAll('details'), function (d) {
        var tem = !!d.querySelector('li:not([hidden])');
        d.hidden = buscando && !tem;
        if (buscando) d.open = tem;
      });
      s.hidden = buscando ? visiveis === 0 : s !== atual;
      if (buscando) achados += visiveis;
    });

    status.textContent = !buscando ? ''
      : achados ? achados + (achados === 1 ? ' resultado' : ' resultados')
      : 'Nada encontrado para "' + campo.value.trim() + '". Tente outra palavra, como SQL ou lista.';
    document.title = atual && !buscando ? atual.querySelector('h2').textContent + ' · Materiais de aula' : 'Materiais de aula';
    return atual;
  }

  campo.addEventListener('input', mostrar);
  campo.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') { campo.value = ''; mostrar(); }
  });
  document.addEventListener('click', function (e) {
    var botao = e.target.closest('.filtros button');
    if (!botao) return;
    [].forEach.call(botao.parentNode.children, function (b) { b.setAttribute('aria-pressed', String(b === botao)); });
    mostrar();
  });
  window.addEventListener('hashchange', function () {
    campo.value = '';
    // Ao sair da disciplina, o filtro volta para "Todos".
    [].forEach.call(document.querySelectorAll('.filtros button'), function (b) { b.setAttribute('aria-pressed', String(!b.dataset.tipo)); });
    var atual = mostrar();
    window.scrollTo(0, 0);
    if (atual) atual.querySelector('h2').focus({ preventScroll: true });
  });
  mostrar();
})();
</script>
</body>
</html>
`;
}

/* ------------------------------------------------------------------ */
/* EXECUCAO                                                            */
/* ------------------------------------------------------------------ */

// Tudo o que está na pasta vai para o GitHub (e fica público), mesmo sem aparecer no
// índice. Por isso, um arquivo indevido interrompe o script antes de qualquer mudança.
function procurarIndevidos(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const caminho = join(dir, d.name);
    const motivo = CONFIG.bloqueio.some((re) => re.test(d.name)) ? 'nome bloqueado'
      : d.isDirectory() ? ''
      : !d.isFile() || extname(d.name).toLowerCase() !== '.pdf' ? 'não é PDF' : '';
    if (motivo) return [{ caminho, motivo }];
    return d.isDirectory() ? procurarIndevidos(caminho) : [];
  });
}

const indevidos = procurarIndevidos(CONFIG.pastaRaiz);
if (indevidos.length) {
  const [forte, normal] = process.stderr.isTTY ? ['\x1b[1;41;97m', '\x1b[0m'] : ['', ''];
  const linha = '!'.repeat(64);
  console.error(`\n${linha}\n${forte} ERRO: o índice NÃO foi gerado. ${normal}\n${linha}\n`);
  indevidos.forEach((x) => console.error(`  >>> ${forte}${x.caminho}${normal}  (${x.motivo})`));
  console.error('\nTire estes itens da pasta "disciplinas/" (ou mude o nome, se for material normal)');
  console.error('e rode o script de novo. NÃO envie nada para o GitHub antes disso.\n');
  process.exit(1);
}

const disciplinas = coletar();

writeFileSync(CONFIG.saida, render(disciplinas, lerSemestre()), 'utf8');
writeFileSync(CONFIG.registro, JSON.stringify(nomes, null, 2), 'utf8');
writeFileSync('.nojekyll', '');

console.log(`\n[ok] ${CONFIG.saida} gerado`);
disciplinas.forEach((d) => console.log(`  - ${d.titulo}: ${d.modulos.length} modulo(s), ${d.total} arquivo(s)`));

if (renomeados.length) {
  console.log(`\n[renomeado] ${renomeados.length} item(ns) ajustado(s) para URL segura:`);
  renomeados.forEach((r) => console.log(`  - ${r}`));
}
console.log('');
