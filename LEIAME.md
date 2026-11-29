# Atlas Odonto: como colocar no ar com login (Firebase)

O site tem login por e-mail e senha, troca de senha obrigatória no primeiro acesso, painel ADMIN e progresso de estudo salvo na conta de cada pessoa.

## Arquivos

```
site/
├── public/                  ← o que vai para a internet
│   ├── index.html           telas de login, perfil, painel ADMIN e layout
│   ├── app.js               lógica (login, cadastro, progresso, busca, calculadora)
│   └── firebase-config.js   ← você preenche com os dados do seu projeto
├── conteudo/
│   └── atlas-conteudo.html  o conteúdo das 5 disciplinas (você envia pelo painel ADMIN)
├── firestore.rules          regras de segurança do banco
└── firebase.json            configuração da hospedagem
```

O conteúdo das disciplinas **não fica nos arquivos públicos**. Ele fica no banco (Firestore) e só é entregue a quem está logado, liberado e já trocou a senha inicial.

## Passo a passo (uns 15 minutos)

### 1. Criar o projeto
1. Acesse https://console.firebase.google.com e clique em **Criar projeto** (plano gratuito Spark).
2. Dê um nome, por exemplo `atlas-odonto`. O Google Analytics pode ficar desligado.

### 2. Ligar o login por e-mail e senha
1. Menu **Authentication** > **Vamos começar**.
2. Aba **Método de login** > **E-mail/senha** > ative a primeira chave > **Salvar**.
3. (Opcional) Aba **Modelos** > troque o idioma dos e-mails para português.

### 3. Criar o banco
1. Menu **Firestore Database** > **Criar banco de dados** > escolha a região `southamerica-east1 (São Paulo)` > **modo de produção**.
2. Aba **Regras**: apague tudo, cole o conteúdo de `firestore.rules` e clique em **Publicar**.

### 4. Pegar a configuração do app
1. Engrenagem ⚙ > **Configurações do projeto** > em "Seus apps", clique no ícone **</>** (Web).
2. Dê um apelido e clique em **Registrar app** (não precisa marcar o Hosting aqui).
3. Copie o bloco `firebaseConfig` e cole em `public/firebase-config.js`, no lugar dos valores de exemplo.

### 5. Publicar (Firebase Hosting)
No seu computador, com o Node.js instalado:

```bash
npm install -g firebase-tools
```

```bash
firebase login
```

Dentro da pasta `site`:

```bash
firebase use --add
```

```bash
firebase deploy
```

O endereço aparece no final, algo como `https://atlas-odonto.web.app`.

> Sem instalar nada: você também pode arrastar a pasta `public` em https://app.netlify.com/drop. Nesse caso, adicione o domínio do Netlify em **Authentication > Configurações > Domínios autorizados** no Firebase.

### 6. Primeiro acesso do administrador
1. Abra o site, digite o e-mail de administrador (definido em `public/firebase-config.js`) no campo E-mail e, no campo Senha, a senha que você quer usar.
2. Clique em **Primeiro acesso do administrador**. Chega um e-mail de confirmação (veja o spam). Confirme e clique em **Já confirmei**.
3. Vá em **Painel ADMIN > Conteúdo do atlas**, escolha o arquivo `conteudo/atlas-conteudo.html` e clique em **Enviar conteúdo**.

### 7. Cadastrar as pessoas
No **Painel ADMIN**, informe nome e e-mail e clique em **Cadastrar**. Envie para a pessoa o endereço do site, o e-mail dela e a senha inicial definida em `public/firebase-config.js`. No primeiro login ela é obrigada a criar uma senha própria.

## O que o painel ADMIN faz
- Cadastra pessoas (nome + e-mail) com a senha inicial.
- Mostra situação (Ativo, Aguardando 1º acesso, Bloqueado), progresso por disciplina e último acesso.
- **Bloquear / Liberar**: a pessoa bloqueada perde o acesso na hora, mesmo logada.
- **Enviar redefinição de senha**: manda um link por e-mail para a pessoa criar uma senha nova.
- Atualiza o conteúdo do atlas (reenvie o arquivo quando ele mudar).

## Limites e cuidados
- Excluir uma conta de vez é feito no console: **Authentication > Usuários** (e o registro em **Firestore > usuarios**). No painel, use Bloquear.
- A senha inicial é a mesma para todos. Enquanto a pessoa não fizer o primeiro acesso, quem souber o e-mail dela e a senha inicial pode entrar antes. Peça para trocarem logo.
- Se mudar o e-mail do administrador, altere em `public/firebase-config.js` **e** em `firestore.rules`.
