# Avisa Aí

Trânsito, polícia e alertas da sua cidade, com avisos do Waze e da comunidade.

**Site:** https://macmprj.github.io/avisa-ai/

## Como funciona

- **Login (Supabase):** cadastro com nome completo, e-mail e senha, com confirmação por e-mail. Só quem confirmou o e-mail consegue usar o app.
- **Página (GitHub Pages, pasta `site/`):** ao entrar, a pessoa escolhe a cidade (as 20 mais próximas pelo GPS, ou buscando pelo nome). A coleta do Waze acontece ao escolher a cidade e no botão 🔄 Atualizar.
- **Servidor (Google Apps Script, pasta `apps-script/`):** confere o login de cada chamada, grava e lê os reports dos usuários numa planilha privada e pede as coletas do Waze ao Apify.
- **Waze (Apify):** uma coleta por cidade, sob demanda. Há um teto de coletas por dia.

## Segurança

- Nenhuma senha ou chave secreta fica neste repositório. O token do Apify fica só nas propriedades do Apps Script.
- A chave "publishable" do Supabase que aparece na página é pública por natureza.
- Reports passam pelo servidor, com limite diário por usuário.
- Reports somem sozinhos: trânsito, polícia e acidente em 3 h; buraco, alagamento e interdição em 48 h; o resto em 24 h. Nada fica guardado por mais de 48 h.
