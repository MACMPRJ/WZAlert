# Alertas do Waze no celular

Página que mostra os alertas ativos do Waze numa região (trânsito, acidentes, buracos, alagamentos…),
agrupados por tipo. Atualiza sozinha a cada ~10 minutos pelo GitHub Actions e fica publicada no GitHub Pages.

## Passo a passo

1. Crie uma conta em github.com (se ainda não tiver).
2. Crie um repositório **público** chamado `alertas` (botão "New repository").
3. Clique em "uploading an existing file" e arraste **todo o conteúdo** desta pasta
   (incluindo a pasta `.github`). Clique em "Commit changes".
   - Dica: no Windows a pasta `.github` pode ficar oculta. Se o upload não pegar ela,
     crie manualmente o arquivo `.github/workflows/atualizar.yml` pelo botão "Add file > Create new file"
     e cole o conteúdo.
4. Vá em **Settings > Pages** e, em "Source", escolha **GitHub Actions**.
5. Edite o `config.json` (lápis no GitHub) com a sua região — veja abaixo.
6. Vá na aba **Actions**, abra "Atualizar alertas" e clique em **Run workflow**.
   Em 1–2 minutos deve ficar verde.
7. Abra `https://SEU-USUARIO.github.io/alertas` no celular e use
   "Adicionar à tela inicial" (Safari: botão compartilhar; Chrome: menu ⋮).
   Mande o mesmo link para quem mais for usar.

## Definir a região (config.json)

`top`/`bottom` são as latitudes norte/sul e `left`/`right` as longitudes oeste/leste.
Jeito fácil: abra http://bboxfinder.com, desenhe um retângulo na sua área e copie os 4 números
(a ordem lá é: left, bottom, right, top).

Use áreas de bairro/cidade. Áreas muito grandes fazem o Waze devolver os dados cortados.

Outras opções:
- `incluir_transito`: mostra lentidões (true/false)
- `nivel_minimo_transito`: de 1 (leve) a 5 (parado). Padrão 3.
- `max_geocodificacoes_por_execucao`: quantos endereços novos converter por rodada (1 por segundo).

## Se der erro

- **Ação vermelha com "Não consegui buscar os dados do Waze"**: o Waze bloqueou os servidores do GitHub.
  Nesse caso a solução é rodar o `coletar.py` num PC/Raspberry em casa (plano B).
- **A página mostra "dados antigos"**: a última atualização falhou; a página mantém a versão anterior.
- O GitHub desativa agendamentos de repositórios sem atividade por 60 dias.
  Se parar, vá em Actions e clique em "Enable workflow".

## Observações

- O número da casa vem do OpenStreetMap e é aproximado; quando não existe, aparece só a rua.
- Fonte não oficial (mapa ao vivo do Waze): pode mudar sem aviso. Uso pessoal.
- Repositório público = qualquer pessoa com o link consegue ver a página.
