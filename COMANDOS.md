# Como atualizar o site

1. Atualizar a cópia local do repositório das aulas (somente leitura):

       git -C ../Disciplinas pull

2. Gerar o `aulas.json` (títulos, ordem e links; nada é copiado):

       node importar-aulas.mjs ../Disciplinas

3. Gerar o `index.html`, juntando as aulas aos PDFs de `disciplinas/`:

       node gerar-indice.mjs

Pastas que começam com `_` (como `_modelo`) são ignoradas.
Um PDF novo aparece no site ao rodar o passo 3 (nome: `sigla-NN-tipo-tema.pdf`).
