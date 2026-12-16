# Shaiya Amigos

Portal público: https://joaopedrodeb.github.io/shaiya-amigos/.
O GitHub Pages publica a raiz da branch `main`.

`/manager/` usa login e senha de uma conta GM ativa do jogo. O navegador conversa
apenas com a API HTTPS da AWS. A API verifica cada operação administrativa no
autenticador GX com validação TLS pela CA privada do serviço. Sessões duram
15 minutos; Sair revoga a sessão no servidor.

Após implantar a stack do projeto adjacente `shaiya-gx-aws`, configure:

```js
window.SHAIYA_PORTAL_CONFIG = { apiUrl: "https://API.execute-api.us-east-2.amazonaws.com" };
```

O GM aprova pedidos; o jogador consulta seu protocolo e código privado e define
a própria senha. O worker cria uma conta comum no jogo. O painel nunca recebe
a senha do jogador. Também permite recusar pedidos, repetir tentativas com falha
e alterar o link HTTPS de download.

Senhas, tokens, chaves privadas e credenciais AWS não devem entrar no Git.
O endereço da API é público. Consulte `shaiya-gx-aws/docs/portal.md` para implantar
e criar uma conta GM.
