# Detalhe Usuário — design (aprovado em 29/11/2026)

**Intenção:** clicar em um usuário na lista abre direto a tela de abas (Perfil), sem a tela intermediária.

**Escopo**
- Lista geral de Usuários → tela de abas; voltar retorna à lista. A aba Usuários da empresa continua voltando à empresa.
- Título "Detalhe Usuário" ao ver outra pessoa; no próprio acesso continua "Perfil".
- A tela antiga (`UserViewScreen`, `user-details`) é removida; status Ativo/Inativo e "Membro desde" deixam de aparecer.
- Ao ver outra pessoa: sem Sair, tema, "Visual novo" e kit; disponibilidade só para leitura.
- Edição segue no menu ⋮ → "Editar Perfil", permissões inalteradas.

**Abordagens:** (a) reusar a tela de abas — escolhida; (b) copiar o visual das abas para a tela antiga — duplicaria ~1.600 linhas.
