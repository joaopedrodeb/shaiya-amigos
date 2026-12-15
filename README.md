# Shaiya Amigos

Frontend estático público do portal Shaiya Amigos, publicado pelo GitHub Pages.

## Estado da integração

O site ainda não está conectado à API AWS nem ao serviço HTTPS de autenticação
GM. Enquanto essas integrações não forem configuradas, os formulários de
solicitação e o login administrativo permanecem desativados; o site não coleta
nem envia dados.

Depois de implantar o backend e disponibilizar o serviço de autenticação por
HTTPS, configure estas variáveis em **Settings → Secrets and variables →
Actions → Variables**:

| Variável | Valor |
|---|---|
| `SHAIYA_PORTAL_API_URL` | URL HTTPS da API de solicitações |
| `SHAIYA_PORTAL_AUTH_URL` | origem HTTPS pública do serviço de autenticação GX |

As URLs são públicas. Nunca coloque senhas, tokens ou credenciais AWS nessas
variáveis ou neste repositório. O domínio `github.io` hospeda somente os
arquivos estáticos e não substitui o endpoint HTTPS do serviço GX.
