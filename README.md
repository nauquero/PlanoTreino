# Just Butts (No ifs, just butts)

App de treino, medição corporal, alimentação, perfil (com ciclo menstrual) e calendário para a Mariana, a Élia e a Gabriela.
HTML/CSS/JS puro (sem build) + base de dados Supabase, publicada no GitHub Pages.

```
index.html          página única
css/style.css       estilos
js/config.js        URL e chave pública do Supabase  ← preencher
js/data.js          exercícios, refeições, significados (editar textos aqui)
js/api.js           ligação à base de dados (+ modo demo)
js/app.js           lógica da aplicação
supabase/setup.sql  tabelas, segurança e funções     ← correr no Supabase
```

## 1. Base de dados (Supabase, plano gratuito)

1. Cria conta em <https://supabase.com> → **New project** (guarda a password da base de dados).
2. No projeto: **SQL Editor → New query**, cola o conteúdo de `supabase/setup.sql` e carrega em **Run**.
3. Define os PINs. Ainda no SQL Editor, corre isto **com os teus códigos** (não os guardes no GitHub):

   ```sql
   update public.profiles set pin_hash = extensions.crypt('2108', extensions.gen_salt('bf')) where id = 'mariana';
   update public.profiles set pin_hash = extensions.crypt('3010', extensions.gen_salt('bf')) where id = 'elia';
   ```
4. **Project Settings → API**: copia o **Project URL** e a chave **anon / publishable** para `js/config.js`.

Para mudar um PIN mais tarde, repete o passo 3. Para desbloquear um perfil (5 tentativas erradas = 15 min de bloqueio):

```sql
update public.profiles set failed_attempts = 0, locked_until = null where id = 'mariana';
```

### Atualizar a base de dados (quando há novidades)
Quando saírem funcionalidades novas que precisem da base de dados, corre o ficheiro `supabase/atualizar.sql` (ou, se já tinhas corrido uma versão anterior, o pequeno `supabase/atualizar-metas.sql`) no SQL Editor (cola tudo e **Run**). É seguro repetir e **não apaga dados nem PINs**. Inclui: apagar/corrigir, desportos, datas seguras, login por utilizador, séries por dia, sono, exercícios personalizados, meta mensal e a limpeza de dias marcados no futuro.

### Pessoas e palavras-passe
O login é por **nome de utilizador + palavra-passe** (o utilizador não distingue maiúsculas de minúsculas). A splash não mostra nomes. Cada pessoa só vê os seus dados.
- **Definir o utilizador e a palavra-passe de quem já existe** (para não perder dados): ver o comando `update` em `supabase/novo-utilizador.sql`. Não guardes palavras-passe no GitHub.
- **Criar uma pessoa nova:** abre `supabase/novo-utilizador.sql`, muda os valores marcados com `<<<` e corre no SQL Editor do Supabase. O ficheiro tem também os comandos para ver quem existe, mudar uma palavra-passe e desbloquear alguém.
- Cada pessoa começa sem dados: define a meta do mês na aba Progresso e adiciona a primeira medição.

### Criar conta própria (com código de convite)
Quem recebe um convite cria a sua conta sozinha, em 3 passos (conta, sobre ela, objetivo e medidas). Para ativar corre `supabase/atualizar-conta-propria.sql` no SQL Editor e depois cria um código de convite com a linha de exemplo que está no fim desse ficheiro (`insert into public.invite_codes ...`). O link para enviar às pessoas é `https://nauquero.github.io/PlanoTreino/?convite=O-TEU-CODIGO`: a app abre no registo com o código já preenchido. Cada código tem um número máximo de contas e pode ser desativado.

### Estatísticas (acesso reservado)
Para veres quantas contas existem e números agregados (idade média, peso médio, altura média, género, objetivo, contas ativas nos últimos 7/30 dias, streak médio, treinos registados, uso de cada funcionalidade da Butty e contas novas por mês) de todas as pessoas, corre `supabase/estatisticas-admin.sql` e depois `supabase/atualizar-estatisticas-avancadas.sql` no SQL Editor e define a tua chave de acesso (instruções no topo do primeiro ficheiro; não a guardes no GitHub). Acede em `https://nauquero.github.io/PlanoTreino/?admin=1` e introduz essa chave — não é o PIN de nenhuma conta, é só teu. A página também mostra o contador de instalações da PWA e a taxa de conversão instalação → conta criada (ver abaixo); os números são sempre agregados, nunca por pessoa.

### Contador de instalações
Sempre que alguém instala a app no telemóvel (evento `appinstalled`, só em Android/Chrome — o iOS não dispara este evento), a app soma 1 num contador público e anónimo em `abacus.jasoncameron.dev`. Não identifica quem instalou, só o número total. Consultável na página de Estatísticas acima.

### Objetivo e temporizador
No Perfil cada pessoa escolhe o objetivo (hipertrofia, perda de gordura + hipertrofia, emagrecer com saúde, saúde e bem-estar), que ajusta a alimentação e as mensagens; o plano de treino base é igual para todas. O temporizador de descanso mostra a contagem numa notificação multimédia enquanto a app está em segundo plano e toca um alarme no fim (depende do telemóvel e do navegador).

### Perfil e ciclo menstrual
A aba Perfil guarda nome, apelido, género, data de nascimento e os dados do ciclo (última menstruação, duração do ciclo, gravidez, etc.). A aba Progresso mostra a fase do ciclo e o que esperar em cada dia. Para ativar corre `supabase/atualizar-perfil.sql` no SQL Editor (seguro repetir, não apaga dados).

### Butty, a mascote
A aba "Alimentação" passou a chamar-se "Saúde" e agora também tem o registo do sono (horas de deitar/acordar e qualidade). Na aba Início aparece a Butty, a mascote da app: tem XP, nível e conquistas que sobem conforme fazes exercício, dormes bem (7h+) e comes bem (registo rápido "Comi bem hoje?" na aba Saúde), e há também um check-in diário "Como te sentiste hoje?" com 5 estados de humor. Para ativar corre `supabase/atualizar-butty.sql` no SQL Editor (seguro repetir, não apaga dados).

Quem cria conta nova conhece a Butty numa apresentação interativa curta, antes das perguntas do plano de treino.

**Butty do mês:** a Butty muda de visual todos os meses (decoração, cores e frases próprias: Natal em dezembro, Halloween em outubro, etc.). Os temas estão em `js/butty-months.js`. Os meses com desenhos próprios (novembro, dezembro, janeiro e fevereiro) mostram um desenho diferente em cada dia. Os desenhos estão em `icons/butty/meses/` com o nome `MM-N.webp` (ex.: `12-3.webp` = 3.º desenho de dezembro). Para juntar desenhos a outro mês, põe lá os ficheiros e preenche `art` desse mês (`count` = quantos há, `hero` = o que aparece nos resumos, `faces` = que desenho substitui cada cara da Butty). Meses sem desenhos usam as caras normais com um acessório em emoji.

**Resumos da Butty:** no último dia do mês (a partir das 18h) e até ao dia 10 do mês seguinte, a app mostra uma vez o resumo do mês: treinos (e meta), maior sequência, recordes de carga, dias em pleno, peso levantado, cardio, exercício favorito, sono e a opinião da Butty. De 31 de dezembro (a partir das 18h) até 15 de janeiro mostra também o resumo do ano, mês a mês e com os pontos altos. Os resumos de meses e anos passados podem ser revistos na aba Progresso. Os cálculos estão em `js/recap.js`. No resumo do mês há o botão **Guardar imagem para partilhar**, que cria uma imagem (formato story, 1080×1920) com as principais conquistas e a frase da Butty: no telemóvel abre o menu de partilha, no computador descarrega o PNG. O desenho da imagem está em `js/share-card.js`.

**Aniversário:** no dia de anos (data de nascimento do Perfil) aparece um cartão especial de parabéns no Início, com confettis, e a Butty veste-se a rigor.

**Novidades:** depois de uma atualização, cada pessoa vê uma vez uma janela "Há novidades na app!". Para anunciar uma atualização nova, muda `NEWS_VERSION` e a lista `NEWS` em `js/app.js`.

**"Hoje descanso" / "Sim, bora!":** a escolha fica guardada durante o dia todo, mesmo que a app feche e volte a abrir.

### Treino da Gabriela
Uma pessoa com o objetivo `emagrecimento` (ver `supabase/novo-utilizador.sql`) vê um treino diferente: plano de 12 semanas (5 de outubro a 27 de dezembro) a fazer em casa, 3 sessões por semana. O plano está em `js/gaby-data.js` e os vídeos do treino principal em `plano-principal.json`. Para as restantes pessoas nada muda.

### Sessão
Depois de entrar, a sessão fica guardada neste dispositivo e só termina quando carregas em sair (ou se a palavra-passe mudar).

### Meta mensal
No início de cada mês cada pessoa define quantos dias quer treinar (aba **Progresso**; aparece um pontinho na aba enquanto não houver meta). Pode alterá-la durante o mês. Meses passados ficam como estão. A meta aparece no anel do calendário e no resumo.

### Como é protegido
- O URL e a chave `anon` **são públicos** (ficam no código do site). Não dão acesso a nada por si só.
- As tabelas têm RLS ligado e sem policies: a chave pública **não consegue** ler nem escrever nelas.
- Todo o acesso passa por funções (`login_user`, `get_data`, `add_log`, `set_profile`, …) que exigem a palavra-passe, verificada no servidor.
- Os PINs só existem na base de dados, com hash (bcrypt). Não estão no código nem no repositório.
- Limitação: um código de 4 dígitos é proteção leve. Para pessoas novas usa palavras-passe mais longas. O bloqueio após 5 falhas (15 min) dificulta adivinhar.

## 2. Instalar como app (PWA)

O site é uma PWA: pode ser instalado no telemóvel e abre em ecrã inteiro, com ícone próprio.

- **iPhone (Safari):** abre o site → botão Partilhar → **Adicionar ao ecrã principal**.
- **Android (Chrome):** abre o site → menu ⋮ → **Instalar app** (ou "Adicionar ao ecrã inicial").

Sem internet a app abre, mas para entrar e guardar dados é preciso ligação (os dados estão na base de dados online).
O ícone está em `icons/` (podes trocá-lo mantendo os nomes e tamanhos); o cache offline está em `sw.js`.

### Funcionalidades
- **Treino:** Pernas, Glúteos, Costas, Peito, Braços (Bíceps, Tríceps, Ombros), Abs, Cardio e Outros desportos, com aquecimento e alongamento em cada um. Séries por dia (3 por defeito, "+ série" para mais), melhor carga por exercício, corrigir/apagar, botão "+" para criar exercícios próprios.
- **Descanso:** temporizador flutuante com tempo recomendado por tipo de exercício (150 s / 120 s / 90 s / 60 s).
- **Medição, Alimentação (água, proteína, alimentos e quantidades) e Perfil** (dados pessoais e ciclo menstrual).
- **Progresso:** meta mensal definida por cada pessoa, resumo mensal bem-humorado, melhor carga de cada exercício e calendário. Cada registo marca automaticamente o dia; dias futuros nunca contam. Textos em `js/progress.js`.

### Som e visual
- Os botões fazem um "pop" (gerado no próprio browser, sem ficheiros de áudio). O botão do altifalante, no topo, liga e desliga o som e a preferência fica guardada. Em telemóveis com o modo silencioso ligado o iPhone pode não tocar.
- O tipo de letra (Poppins) está em `fonts/`, por isso não depende de servidores externos.
- A meta mensal é escolhida por cada pessoa na aba Progresso (as sugestões rápidas 8/12/16/20 estão em `js/data.js`, `GOAL_SUGGESTIONS`).

## 3. Testar localmente

Os módulos ES não funcionam com `file://`; usa um servidor local:

```bash
npx http-server -p 8080     # ou: python3 -m http.server 8080
```

Sem o `config.js` preenchido, o site corre em **modo demo** (dados só no browser; entra com qualquer nome de utilizador e uma palavra-passe de 4+ caracteres; aparece um aviso amarelo).

## 4. Publicar no GitHub Pages

1. No repositório: **Settings → Pages → Build and deployment → Source: Deploy from a branch**.
2. Branch **main**, pasta **/ (root)** → Save.
3. Ao fim de ~1 minuto o site fica em `https://<utilizador-ou-org>.github.io/<nome-do-repo>/`.

Depois de mudares `js/config.js`, faz commit e push e o site atualiza sozinho.
