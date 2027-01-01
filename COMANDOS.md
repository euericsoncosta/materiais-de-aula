# Como atualizar o site

Site: https://euericsoncosta.github.io/materiais-de-aula/

## Antes de tudo

- **Este repositório é público.** Tudo o que for enviado para o GitHub fica visível para qualquer pessoa, **mesmo em um branch** e mesmo que não apareça no site.
- **A `main` é o site no ar.** Faça toda mudança em um branch, mostre o resultado e só publique na `main` depois de aprovado.
- Apagar um arquivo depois não o retira do histórico. Por isso, confira **antes** de enviar.

Você precisa ter instalados o [Git](https://git-scm.com) e o [Node.js](https://nodejs.org) (versão 18 ou mais nova).

## Preparar (uma vez por computador)

Abra o terminal na pasta onde quer guardar os projetos e rode:

```
git clone https://github.com/euericsoncosta/materiais-de-aula
git clone https://github.com/euericsoncosta/Disciplinas
```

As duas pastas ficam lado a lado. Os comandos abaixo são rodados **dentro de `materiais-de-aula`**:

```
cd materiais-de-aula
```

## Começar qualquer mudança

```
git switch main
git pull
git switch -c minha-mudanca
```

Troque `minha-mudanca` por um nome curto, sem espaços nem acentos, como `novo-pdf-redes`. Use um nome novo a cada mudança.

## Incluir um PDF novo

1. Dê ao arquivo um nome neste formato: `sigla-NN-tipo-tema.pdf`.
   - **sigla:** `bd`, `gc`, `lp` ou `rc`
   - **NN:** a posição na disciplina, com dois dígitos (`01`, `02`...). Não repita.
   - **tipo:** `apostila`, `slides`, `guia`, `lista`, `atividade`, `resumo` ou `avaliacao`
   - **tema:** curto, minúsculo, sem acento, com hífens
   - Exemplo: `rc-14-lista-enderecos-ip.pdf`
2. Copie o PDF para a pasta da disciplina, dentro de `disciplinas/`.
3. Rode:

   ```
   node gerar-indice.mjs
   ```

4. Para o título aparecer com acentos, abra o `_nomes.json`, ache a linha do arquivo, troque o texto da direita e rode o comando de novo:

   ```
   "disciplinas/redes-de-computadores/rc-14-lista-enderecos-ip.pdf": "Lista: Endereços IP",
   ```

O script **não lista** arquivos com `gabarito`, `professor`, `resposta`, `docente`, `_priv`, `notas` ou `controle` no nome, e avisa com `[bloqueado]`. **Atenção:** o arquivo continua na pasta e seria publicado mesmo assim. Tire-o da pasta antes de enviar. Se for um material normal com uma dessas palavras no tema, mude o nome.

## Trocar um PDF existente

1. Copie o arquivo novo por cima do antigo, **com o mesmo nome**.
2. Rode `node gerar-indice.mjs` (ele atualiza o tamanho mostrado no site).

Assim o link que você já enviou à turma continua funcionando.

Para **retirar** um PDF, apague o arquivo e rode o mesmo comando.

## Atualizar as aulas quando o Disciplinas mudar

```
git -C ../Disciplinas pull
node importar-aulas.mjs ../Disciplinas
node gerar-indice.mjs
```

Leia o que o importador mostrar em `[atenção]`: são aulas sem folha, sem exemplo ou com algum link para conferir. O site só guarda links, então mudar o texto de uma aula, sem mudar nomes de pastas, não exige nada aqui.

Se renomear ou mover pastas no Disciplinas, rode estes comandos logo depois. Até lá, os links antigos ficam quebrados.

## Conferir antes de publicar

Abra o `index.html` (dois cliques) e teste o que mudou. Depois, abra **cada PDF novo ou trocado** e passe **página por página**:

- [ ] Não há nome de aluno (nem só o primeiro nome em lista ou equipe).
- [ ] Não há nota, frequência, matrícula ou lista de entregas.
- [ ] Não há gabarito nem respostas, também no fim do arquivo e nos slides finais.
- [ ] Não há foto de alunos nem imagem que você não tenha permissão de usar.
- [ ] Não há senha, telefone ou e-mail pessoal.

A busca do leitor de PDF (`Ctrl + F`) por `gabarito`, `resposta`, `nota` e `aluno` ajuda, mas **não enxerga texto dentro de imagens**. Olhe as páginas.

Veja também a lista do que vai ser enviado:

```
git add -A
git status
```

Só devem aparecer PDFs, `index.html`, `_nomes.json`, `aulas.json` e o que você mudou de propósito. Planilhas, Word e PowerPoint **não** entram aqui. Se aparecer algo estranho, pare antes do próximo passo.

## Mostrar o resultado e publicar

Envie o branch (a partir daqui o conteúdo já é público):

```
git commit -m "Descreva a mudança"
git push -u origin minha-mudanca
```

Mostre o resultado a quem vai aprovar. **Depois da aprovação**, publique:

```
git switch main
git pull
git merge minha-mudanca
git push
```

Espere alguns minutos e abra o site para confirmar. Se ainda aparecer a versão antiga, recarregue com `Ctrl + F5`.

## Se um dado de aluno for publicado

Torne o repositório **privado** na hora (no GitHub: *Settings → Danger Zone → Change visibility*). Só depois cuide de apagar o arquivo e o histórico, com ajuda se precisar.
