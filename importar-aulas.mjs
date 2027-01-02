#!/usr/bin/env node
/**
 * importar-aulas.mjs
 *
 * Lê uma cópia LOCAL do repositório público "Disciplinas" (somente leitura) e gera o
 * aulas.json, com títulos, ordem e LINKS das aulas de Programação Web com JavaScript,
 * Laboratório de Software e Gestão de Startups. Nenhum arquivo das aulas é copiado para
 * este repositório: o site só aponta para o GitHub e para o GitHub Pages do Disciplinas.
 *
 * Uso:
 *   node importar-aulas.mjs [caminho-da-copia-local-do-Disciplinas]
 *   (sem argumento, procura ../Disciplinas ou $DISCIPLINAS_DIR)
 *
 * Os títulos vêm dos README (a linha "# Aula NN – Título" e a linha "**Módulo NN · Título**"),
 * nunca dos nomes das pastas. Pastas que começam com "_" (como _modelo) são ignoradas.
 * Rodar duas vezes com a mesma cópia gera o mesmo aulas.json.
 */

import { readdirSync, readFileSync, existsSync, writeFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';

/* ------------------------------------------------------------------ */
/* CONFIGURAÇÃO                                                        */
/* ------------------------------------------------------------------ */

const REPO = 'euericsoncosta/Disciplinas';
const BASES = {
  pages: 'https://euericsoncosta.github.io/Disciplinas/',
  github: `https://github.com/${REPO}/blob/main/`,
  zip: `https://github.com/${REPO}/archive/refs/heads/main.zip`,
};

// Ordem e tipo de cada disciplina do semestre. O resto vem dos README.
const DISCIPLINAS = [
  { id: 'programacao-web-js', tipo: 'modulo', pasta: 'programacao-web-js', roteiro: true, pagina: true, folhas: false, zip: true },
  { id: 'laboratorio-de-software', tipo: 'modulo', pasta: 'laboratorio-de-software', roteiro: true, pagina: false, folhas: false, zip: true },
  { id: 'gestao-de-startups', tipo: 'bloco', pasta: 'gestao-de-startups', roteiro: false, pagina: false, folhas: true, zip: false },
];

/* ------------------------------------------------------------------ */
/* UTILIDADES                                                          */
/* ------------------------------------------------------------------ */

const raiz = resolve(process.argv[2] || process.env.DISCIPLINAS_DIR || '../Disciplinas');
if (!existsSync(join(raiz, 'programacao-web-js'))) {
  console.error(`Não achei a cópia do Disciplinas em "${raiz}".\nUso: node importar-aulas.mjs <caminho-da-copia-local>`);
  process.exit(1);
}

const ler = (caminho) => readFileSync(caminho, 'utf8');
const dirs = (dir) =>
  readdirSync(dir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && !d.name.startsWith('_') && !d.name.startsWith('.'))
    .map((d) => d.name)
    .sort((a, b) => a.localeCompare(b, 'pt-BR', { numeric: true }));
const arquivos = (dir) =>
  readdirSync(dir, { withFileTypes: true }).filter((d) => d.isFile()).map((d) => d.name).sort((a, b) => a.localeCompare(b, 'pt-BR', { numeric: true }));

const urlPages = (...partes) => BASES.pages + partes.map((p) => p.split('/').map(encodeURIComponent).join('/')).join('/');
const urlGithub = (...partes) => BASES.github + partes.map((p) => p.split('/').map(encodeURIComponent).join('/')).join('/');

// Aulas que têm index.html, mas NÃO ganham o botão "Ver página".
// 00.1: o index.html é o arquivo inicial que o aluno vai preencher. Ele abre quase vazio
// (só o rodapé) e parece um erro. A 00.2 já começa com a página pronta e mantém o botão.
const SEM_VER_PAGINA = new Set(['programacao-web-js/modulo-00-pre-web/aula-00-1-revisao-html']);

const semAcento = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const palavras = (t) =>
  semAcento(t).replace(/[^a-z0-9]+/g, ' ').split(' ').filter((p) => p.length > 2 && !PARADAS.has(p));
const PARADAS = new Set(['aula', 'modulo', 'bloco', 'como', 'para', 'dos', 'das', 'uma', 'com', 'que', 'por', 'nao', 'sem']);
const raizDe = (p) => p.slice(0, 5); // compara pelo começo da palavra (plural, flexão)

/** Compara o título do README com o nome da pasta; devolve 0..1 (1 = muito parecidos). */
function semelhanca(titulo, pasta) {
  const a = new Set(palavras(titulo).map(raizDe));
  const b = new Set(palavras(pasta.replace(/^(aula|modulo|bloco)-\d+-?/, '')).map(raizDe));
  if (!a.size || !b.size) return 1;
  let comuns = 0;
  for (const p of b) if (a.has(p)) comuns++;
  return comuns / b.size; // quanto do nome da pasta aparece no título
}

const linhasDivergentes = []; // { tipo, onde, detalhe }
const avisos = [];
const marca = (tipo, onde, detalhe) => linhasDivergentes.push({ tipo, onde, detalhe });

/* ------------------------------------------------------------------ */
/* LEITURA DOS README                                                  */
/* ------------------------------------------------------------------ */

// "# Aula 33 – Título", "# Aula 01 · Título" (aceita – — · - :) e "# Aula 00.1 – Título" (preparação)
function tituloDaAula(texto) {
  const m = texto.match(/^#\s+Aula\s+(\d+(?:\.\d+)?)\s*[–—·:-]\s*(.+?)\s*$/m);
  return m ? { numero: Number(m[1]), titulo: m[2].trim() } : null;
}

// "**Módulo 07 · Funções**" (PWJ e Laboratório) ou "> Bloco 2: Problema e mercado · Gestão..." (GS)
function tituloDoGrupo(texto, tipo) {
  if (tipo === 'modulo') {
    const m = texto.match(/\*\*Módulo\s+(\d+)\s*[·:–—-]\s*([^*]+?)\*\*/);
    return m ? { numero: Number(m[1]), titulo: m[2].trim() } : null;
  }
  const m = texto.match(/^>\s*Bloco\s+(\d+)\s*[·:–—-]\s*([^·\n]+?)\s*·/m);
  return m ? { numero: Number(m[1]), titulo: m[2].trim() } : null;
}

// "# Módulo 03 – JavaScript moderno (aulas 18 a 24)"  /  "# Módulo 07: Projeto das equipes (aulas 45 a 56)"
function tituloDoReadmeDoModulo(texto) {
  const m = texto.match(/^#\s+Módulo\s+(\d+)\s*[·:–—-]\s*(.+?)\s*(?:\(aulas?[^)]*\))?\s*$/m);
  return m ? { numero: Number(m[1]), titulo: m[2].trim() } : null;
}

function descricaoDaDisciplina(pasta) {
  const texto = ler(join(raiz, pasta, 'README.md'));
  const titulo = (texto.match(/^#\s+(.+)$/m) || [])[1] || pasta;
  return titulo.trim();
}

/* ------------------------------------------------------------------ */
/* IMPORTAÇÃO                                                          */
/* ------------------------------------------------------------------ */

// Gestão de Startups: os botões saem dos links do README da aula (folhas/, portfolio/ e
// exemplo-startup/), porque uma aula pode usar folhas de outras (ex.: a 13 usa a 10, 11 e 12).
const NOMES_PORTFOLIO = { 'capa-e-indice': 'capa e índice', 'ficha-da-equipe': 'ficha da equipe', 'registro-de-contribuicao': 'registro de contribuição' };

function folhasGestao(texto, caminho) {
  const folhas = new Map();
  const exemplos = new Map();
  for (const [, alvo] of texto.matchAll(/\]\(([^)\s#]+\.html)[^)]*\)/g)) {
    const m = alvo.match(/(folhas|portfolio|exemplo-startup)\/([^/]+\.html)$/);
    if (!m) continue;
    const [, pasta, a] = m;
    const arquivo = `gestao-de-startups/${pasta}/${a}`;
    if (!existsSync(join(raiz, arquivo))) { marca('README aponta para arquivo que não existe', caminho, arquivo); continue; }
    const base = a.replace(/\.html$/, '');
    const sufixo = base.match(/^(?:folha-)?(\d+[a-z]?)-/)?.[1] || NOMES_PORTFOLIO[base] || base;
    (pasta === 'exemplo-startup' ? exemplos : folhas).set(arquivo, { sufixo, url: urlPages('gestao-de-startups', pasta, a), arquivo });
  }
  // README que aponta só para a pasta exemplo-startup/ (aula 02): valem os exemplos com o número da aula.
  if (!exemplos.size && /\]\([^)]*exemplo-startup\/(README\.md)?\)/.test(texto)) {
    const nn = caminho.match(/aula-(\d+)/)[1];
    for (const a of arquivos(join(raiz, 'gestao-de-startups', 'exemplo-startup'))) {
      if (!a.endsWith('.html') || !new RegExp(`^${nn}[a-z]?-`).test(a)) continue;
      const nome = a.slice(nn.length).replace(/^[a-z]?-|\.html$/g, '');
      exemplos.set(`gestao-de-startups/exemplo-startup/${a}`, { sufixo: NOMES_PORTFOLIO[nome] || nome, url: urlPages('gestao-de-startups', 'exemplo-startup', a), arquivo: `gestao-de-startups/exemplo-startup/${a}` });
    }
  }
  const ordem = (x) => [...x.values()].sort((a, b) => a.arquivo.localeCompare(b.arquivo, 'pt-BR', { numeric: true }));
  return { folhas: ordem(folhas), exemplos: ordem(exemplos) };
}

const rotulos = (lista, base) =>
  lista.map((l) => ({ rotulo: lista.length === 1 ? base : `${base} (${l.sufixo})`, url: l.url, arquivo: l.arquivo }));

function importarDisciplina(cfg) {
  const base = join(raiz, cfg.pasta);
  const grupos = [];
  const fonteGrupo = cfg.tipo === 'modulo' ? 'modulo-' : 'bloco-';

  for (const pastaGrupo of dirs(base).filter((d) => d.startsWith(fonteGrupo))) {
    const dirGrupo = join(base, pastaGrupo);
    const pastasAula = dirs(dirGrupo).filter((d) => /^aula-\d+/.test(d));
    const readmeGrupo = existsSync(join(dirGrupo, 'README.md')) ? tituloDoReadmeDoModulo(ler(join(dirGrupo, 'README.md'))) : null;

    // Título do módulo/bloco: linha "**Módulo NN · ...**" (ou "> Bloco N: ...") dos README das aulas;
    // o H1 do README do módulo só confere.
    let titGrupo = null;
    const aulas = [];
    for (const pastaAula of pastasAula) {
      const dirAula = join(dirGrupo, pastaAula);
      const caminho = `${cfg.pasta}/${pastaGrupo}/${pastaAula}`;
      const arqReadme = join(dirAula, 'README.md');
      // aula-05-...  vale 5;  aula-00-1-...  vale 0.1 (aulas de preparação, mostradas como "00.1")
      const [, inteiro, parte] = pastaAula.match(/^aula-(00(?=-\d+-)|\d+)(?:(?<=aula-00)-(\d+))?/);
      const numPasta = Number(parte ? `${Number(inteiro)}.${parte}` : inteiro);
      const aula = { numero: numPasta, ...(parte ? { rotulo: `${inteiro}.${parte}` } : {}), titulo: null, pasta: caminho, roteiro: null, pagina: null, folhas: [], exemplos: [] };

      if (existsSync(arqReadme)) {
        const texto = ler(arqReadme);
        const t = tituloDaAula(texto);
        if (t) {
          aula.titulo = t.titulo;
          if (t.numero !== numPasta) marca('número da aula diferente da pasta', caminho, `README diz "Aula ${t.numero}", a pasta é ${pastaAula}`);
          if (semelhanca(t.titulo, pastaAula) < 0.34) marca('título diverge do nome da pasta', caminho, `título "${t.titulo}" × pasta "${pastaAula}"`);
        } else {
          marca('README sem título "# Aula NN"', caminho, 'usei o nome da pasta como título provisório');
          aula.titulo = pastaAula.replace(/^aula-\d+-/, '').replace(/-/g, ' ');
        }
        if (!titGrupo) {
          const g = tituloDoGrupo(texto, cfg.tipo);
          if (g) titGrupo = g;
        }
        if (cfg.roteiro) aula.roteiro = urlGithub(caminho, 'README.md');
      } else {
        aula.titulo = pastaAula.replace(/^aula-\d+-/, '').replace(/-/g, ' ');
        marca('aula sem roteiro (README)', caminho, 'sem README.md');
      }

      if (cfg.pagina) {
        if (existsSync(join(dirAula, 'index.html'))) {
          aula.pagina = SEM_VER_PAGINA.has(caminho) ? null : urlPages(caminho, 'index.html');
        } else if (existsSync(arqReadme)) {
          // Pasta compartilhada: o README cita a pasta do projeto do módulo (ex.: projeto-cadastro).
          const compartilhadas = dirs(dirGrupo).filter((d) => !d.startsWith('aula-') && d !== 'slides' && existsSync(join(dirGrupo, d, 'index.html')));
          const texto = ler(arqReadme);
          // vale o nome da pasta (projeto-x) ou o da cópia que o aluno faz dela (meu-x)
          const citada = compartilhadas.find((d) => texto.includes(d) || texto.includes(d.replace(/^projeto-/, 'meu-')));
          if (citada) {
            aula.pagina = urlPages(cfg.pasta, pastaGrupo, citada, 'index.html');
            aula.paginaCompartilhada = `${cfg.pasta}/${pastaGrupo}/${citada}`;
          } else if (compartilhadas.length) {
            marca('aula de módulo com projeto compartilhado não cita a pasta do projeto', caminho, `o módulo tem ${compartilhadas.join(', ')}, mas o README da aula não o cita: ficou sem "Ver página"`);
          }
        }
      }

      if (cfg.folhas) {
        const { folhas, exemplos } = folhasGestao(existsSync(arqReadme) ? ler(arqReadme) : '', caminho);
        aula.folhas = rotulos(folhas, 'Folha para imprimir');
        aula.exemplos = rotulos(exemplos, 'Exemplo preenchido');
        if (!folhas.length) marca('aula sem folha para imprimir', caminho, 'o README não aponta para folha');
        if (!exemplos.length) marca('aula sem exemplo preenchido', caminho, 'o README não aponta para exemplo');
      }
      aulas.push(aula);
    }
    aulas.sort((a, b) => a.numero - b.numero);

    const numGrupo = Number(pastaGrupo.match(/^(?:modulo|bloco)-(\d+)/)[1]);
    const tituloFinal = titGrupo ? titGrupo.titulo : readmeGrupo ? readmeGrupo.titulo : pastaGrupo.replace(/^[a-z]+-\d+-/, '').replace(/-/g, ' ');
    if (!titGrupo) marca('módulo/bloco sem título nos README das aulas', `${cfg.pasta}/${pastaGrupo}`, readmeGrupo ? `usei o título do README do módulo: "${readmeGrupo.titulo}"` : 'usei o nome da pasta');
    if (titGrupo && titGrupo.numero !== numGrupo) marca('número do módulo/bloco diferente da pasta', `${cfg.pasta}/${pastaGrupo}`, `README diz ${titGrupo.numero}, a pasta é ${numGrupo}`);
    if (titGrupo && readmeGrupo && semAcento(titGrupo.titulo) !== semAcento(readmeGrupo.titulo)) {
      marca('título do módulo diverge entre README do módulo e README das aulas', `${cfg.pasta}/${pastaGrupo}`, `aulas: "${titGrupo.titulo}" × módulo: "${readmeGrupo.titulo}"`);
    }
    if (readmeGrupo && readmeGrupo.numero !== numGrupo) marca('número do módulo diferente da pasta', `${cfg.pasta}/${pastaGrupo}`, `README do módulo diz ${readmeGrupo.numero}`);

    const temSlides = existsSync(join(dirGrupo, 'slides', 'index.html'));
    if (!temSlides) marca(`${cfg.tipo === 'modulo' ? 'módulo' : 'bloco'} sem slides`, `${cfg.pasta}/${pastaGrupo}`, 'não há slides/index.html');
    if (!aulas.length) continue;

    grupos.push({
      tipo: cfg.tipo,
      numero: numGrupo,
      // O módulo 00 é a preparação: sem número na tela e fora da contagem de aulas.
      ...(numGrupo === 0 ? { preparacao: true } : {}),
      titulo: numGrupo === 0 ? tituloFinal.replace(/\s*\(.*\)$/, '') : tituloFinal,
      pasta: `${cfg.pasta}/${pastaGrupo}`,
      slides: temSlides ? urlPages(cfg.pasta, pastaGrupo, 'slides', 'index.html') : null,
      aulas,
    });
  }
  grupos.sort((a, b) => a.numero - b.numero);

  return {
    id: cfg.id,
    titulo: descricaoDaDisciplina(cfg.pasta),
    tipo: cfg.tipo,
    readme: urlGithub(cfg.pasta, 'README.md'),
    repositorio: `https://github.com/${REPO}/tree/main/${cfg.pasta}`,
    zip: cfg.zip ? BASES.zip : null,
    totalAulas: grupos.reduce((n, g) => n + (g.preparacao ? 0 : g.aulas.length), 0),
    totalPreparacao: grupos.reduce((n, g) => n + (g.preparacao ? g.aulas.length : 0), 0),
    grupos,
  };
}

/* ------------------------------------------------------------------ */
/* EXECUÇÃO                                                            */
/* ------------------------------------------------------------------ */

let commit = '';
try {
  commit = execFileSync('git', ['-C', raiz, 'rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).trim();
} catch { /* cópia sem git: tudo bem */ }

const saida = {
  fonte: { repositorio: REPO, commit: commit || null },
  bases: BASES,
  disciplinas: DISCIPLINAS.map(importarDisciplina),
  divergencias: linhasDivergentes,
};

writeFileSync('aulas.json', JSON.stringify(saida, null, 2) + '\n', 'utf8');

console.log(`\n[ok] aulas.json gerado a partir de ${raiz}${commit ? ` (commit ${commit})` : ''}`);
for (const d of saida.disciplinas) {
  const links = d.grupos.flatMap((g) => g.aulas);
  console.log(`  - ${d.titulo}: ${d.grupos.filter((g) => !g.preparacao).length} ${d.tipo === 'modulo' ? 'módulos' : 'blocos'}, ${d.totalAulas} aulas${d.totalPreparacao ? ` + ${d.totalPreparacao} de preparação` : ''}, ` +
    `${d.grupos.filter((g) => g.slides).length} slides, ${links.filter((a) => a.roteiro).length} roteiros, ${links.filter((a) => a.pagina).length} páginas, ` +
    `${links.reduce((n, a) => n + a.folhas.length, 0)} folhas, ${links.reduce((n, a) => n + a.exemplos.length, 0)} exemplos`);
}
if (linhasDivergentes.length) {
  console.log(`\n[atenção] ${linhasDivergentes.length} ocorrência(s) para conferir (também em aulas.json, campo "divergencias"):`);
  const porTipo = {};
  for (const x of linhasDivergentes) (porTipo[x.tipo] ||= []).push(x);
  for (const [tipo, xs] of Object.entries(porTipo)) {
    console.log(`  * ${tipo} (${xs.length})`);
    xs.forEach((x) => console.log(`      - ${x.onde}: ${x.detalhe}`));
  }
}
console.log('');
