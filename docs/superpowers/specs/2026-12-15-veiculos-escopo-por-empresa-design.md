# Veículos: escopo por empresa e modo consulta

## Intenção
Usuários com `company_id <> 1` veem só os veículos da própria empresa. Quem só tem consulta não vê ações de escrita. A empresa 1 continua vendo tudo.

## Objetivos
- Filtrar dados por empresa para `company_id <> 1`.
- Esconder +, editar e excluir conforme `canCreate`/`canEdit`/`canDelete` de `dashboard_vehicles_crud`.
- Esconder a barra de empresas e o avatar por linha quando o escopo é uma única empresa.
- Aplicar o mesmo escopo às abas Custos Mensais e Contratos.

## Não objetivos
- Mudar o visual da empresa 1.
- Alterar permissões cadastradas.

## Restrições
- Migrations são aplicadas manualmente; conferir o banco vivo com `supabase-ro` antes de escrever a RLS.
- Novo método de dados segue o padrão serviço + proxy no `dataService`.

## Abordagens
1. Só filtro no front: simples, mas não protege os dados (RLS aberta). Descartada.
2. Filtro no serviço + UI por permissão + RLS em `vehicles`: defesa em profundidade. **Escolhida** (recomendada).
3. Só RLS: o front ainda mostraria controles sem efeito. Descartada.

## Calls minhas
- O escopo por empresa vale para todo usuário `company_id <> 1`, independente de ter edição; os botões seguem a permissão.
- A tela exibe um cabeçalho com nome da empresa e contagem.
