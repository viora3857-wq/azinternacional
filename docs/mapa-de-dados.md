# Mapa de dados (LGPD) — LOFY

Versão: 2026-11-18 · Cobre o que o código da **Fase 1** coleta. Cada fase nova atualiza este documento.

Base legal resumida: consentimento do titular (LGPD art. 7º I); execução do serviço (art. 7º V);
segurança e prevenção a fraude (art. 7º IX).

**Público:** estudantes a partir de 13 anos (decisão do produto, 2026-11-18). O consentimento parental
específico do art. 14 §1º vale para crianças (até 12 anos) e não se aplica. Para adolescentes vale o
melhor interesse (art. 14 caput; Enunciado CD/ANPD nº 1/2023). A plataforma **não verifica idade**:
a regra depende do vínculo escolar (só e-mail de escola cadastrada cria conta). Confirmar com o jurídico.

## Dados coletados

| Dado                                                                                    | Onde fica                                                       | Finalidade                               | Base legal                                  | Retenção                                                                         | Quem acessa                                     |
| --------------------------------------------------------------------------------------- | --------------------------------------------------------------- | ---------------------------------------- | ------------------------------------------- | -------------------------------------------------------------------------------- | ----------------------------------------------- |
| E-mail institucional                                                                    | `public.users.email`                                            | Login, identificação                     | Consentimento / execução                    | Até excluir a conta                                                              | Próprio aluno; admin da escola; owner           |
| Nome de exibição                                                                        | `public.users.display_name`                                     | Identificação na interface               | Consentimento                               | Até excluir a conta                                                              | Próprio aluno; admin da escola; owner           |
| Idioma                                                                                  | `public.users.locale`                                           | Interface e e-mails no idioma certo      | Execução                                    | Até excluir a conta                                                              | Próprio aluno; staff                            |
| Escola                                                                                  | `public.users.school_id`                                        | Vincular aluno à escola; escopo do admin | Execução                                    | Até excluir a conta                                                              | Próprio aluno; staff                            |
| Hash da senha (scrypt)                                                                  | `private.user_credentials`                                      | Login com senha                          | Execução / segurança                        | Até excluir a conta                                                              | Só back-end                                     |
| Data de confirmação do e-mail                                                           | `public.users.email_verified_at`                                | Garantir que o e-mail é do titular       | Segurança                                   | Até excluir a conta                                                              | Próprio aluno; staff                            |
| Hash dos links de confirmação e de nova senha                                           | `private.email_tokens`                                          | Confirmar e-mail, recuperar senha        | Execução / segurança                        | 24 h / 30 min de validade; registro: até 30 dias (limpeza automática a cada 6 h) | Só back-end                                     |
| Aceite de termos e privacidade (versão, data, IP pseudonimizado)                        | `public.consents`                                               | Prova do consentimento                   | Obrigação legal (art. 8º §2º)               | Até excluir a conta                                                              | Próprio aluno; staff                            |
| Hash do link de acesso                                                                  | `private.magic_link_tokens`                                     | Login sem senha                          | Execução                                    | Link vale 15 min; registro: até 30 dias (limpeza automática a cada 6 h)          | Só back-end                                     |
| Hash da sessão, datas de criação/último uso                                             | `private.sessions`                                              | Manter login, revogar sessões            | Execução / segurança                        | 7 dias de validade; registro: até 30 dias após expirar (limpeza automática)      | Só back-end                                     |
| Segredo TOTP (cifrado AES-256-GCM)                                                      | `private.user_mfa`                                              | Verificação em duas etapas               | Segurança                                   | Até desativar 2FA ou excluir a conta                                             | Só back-end                                     |
| Desafios de 2FA (hash, tentativas)                                                      | `private.mfa_challenges`                                        | Limitar tentativas de código             | Segurança                                   | 5 min de validade; registro: até 30 dias (limpeza automática a cada 6 h)         | Só back-end                                     |
| Auditoria (ação, data, id do autor, IP pseudonimizado)                                  | `private.audit_logs`                                            | Segurança, investigação de incidentes    | Legítimo interesse / segurança (art. 7º IX) | 12 meses (limpeza automática); ao excluir conta, perde o vínculo com a pessoa    | Só back-end (painel owner na Fase 6)            |
| Notas de boletim (disciplina, notas, escala), rótulo                                    | `public.report_cards`                                           | Médias e pontos fortes/fracos            | Execução                                    | Até o aluno apagar ou excluir a conta                                            | Próprio aluno; staff                            |
| Foto do boletim                                                                         | **Não armazenada.** Só em memória durante a análise             | Extrair notas via IA                     | Execução                                    | Descartada ao fim da requisição                                                  | Ninguém                                         |
| Credenciais de exame (tipo, nota, data)                                                 | `public.credentials`                                            | Acompanhar evolução em exames oficiais   | Execução                                    | Até o aluno apagar ou excluir a conta                                            | Próprio aluno; staff                            |
| Diplomas, certificados e resultados (tipo, título, instituição, resultado, horas, data) | `public.achievements`                                           | Montar o histórico acadêmico             | Execução                                    | Até o aluno apagar ou excluir a conta                                            | Próprio aluno                                   |
| Turma do aluno                                                                          | `public.users.class_name`                                       | Filtro e relatórios da escola            | Execução                                    | Até excluir a conta                                                              | Próprio aluno; staff                            |
| E-mails liberados e turma, informados pela escola                                       | `public.school_allowed_emails`                                  | Permitir o cadastro do aluno             | Execução                                    | Até a escola remover                                                             | Admin da escola; owner                          |
| Conferência de diploma (situação, data, quem conferiu)                                  | `public.achievements`                                           | Confirmar documento com o original       | Execução                                    | Junto do documento                                                               | Próprio aluno; staff só depois que o aluno pede |
| Foto de diploma ou comprovante                                                          | **Não armazenada.** Só em memória durante a leitura             | Extrair os dados via IA                  | Execução                                    | Descartada ao fim da requisição                                                  | Ninguém                                         |
| Faculdades acompanhadas (dados públicos gerados pela IA)                                | `public.saved_universities`                                     | Acompanhamento e custo                   | Execução                                    | Até o aluno apagar ou excluir a conta                                            | Próprio aluno; staff                            |
| Planos de estudo (pedido, plano gerado, tarefas concluídas)                             | `public.study_plans`                                            | Plano semanal e acompanhamento           | Execução                                    | Até o aluno apagar ou excluir a conta                                            | Próprio aluno; staff                            |
| Provas (pedido, questões e gabarito, respostas, notas e comentários)                    | `public.exams`                                                  | Treino e correção; evolução por matéria  | Execução                                    | Até o aluno apagar ou excluir a conta                                            | Próprio aluno; staff                            |
| Redações (tema, texto, notas e comentários da IA)                                       | `public.essays`                                                 | Treino de escrita e correção             | Execução                                    | Até o aluno apagar ou excluir a conta                                            | Próprio aluno; staff                            |
| Conversa de orientação vocacional (falas do aluno e da IA) e resultado                  | `public.vocational_sessions`                                    | Sugerir áreas e cursos                   | Execução                                    | Até o aluno apagar ou excluir a conta                                            | Próprio aluno; staff                            |
| Uso diário de tokens de IA                                                              | `private.ai_usage`                                              | Limites diário e mensal                  | Segurança / custo                           | 62 dias (mês atual e anterior; limpeza automática)                               | Só back-end                                     |
| Cache de buscas (faculdades, testes externos), explicações e slides (sem id de usuário) | `private.ai_cache`                                              | Reduzir custo e latência                 | Legítimo interesse                          | 7 dias de validade                                                               | Só back-end                                     |
| IP                                                                                      | Não armazenado em claro. Só HMAC com pepper secreto (`ip_hash`) | Limite de taxa, auditoria                | Segurança                                   | Junto do registro onde aparece                                                   | Só back-end                                     |

## Dados que NÃO coletamos

CPF, RG, endereço, telefone, data de nascimento, idade, dados de responsável, foto de perfil,
geolocalização. Logs de aplicação
não registram IP, cookies, query string, corpo de requisição nem e-mail (redação no pino).

## Operadores (compartilhamento)

| Operador                     | Uso                                                                     | Transferência internacional                                         |
| ---------------------------- | ----------------------------------------------------------------------- | ------------------------------------------------------------------- |
| Supabase                     | Banco Postgres                                                          | Depende da região escolhida no projeto (escolher `sa-east-1` evita) |
| Resend                       | Envio de e-mail transacional (destinatário, assunto, corpo)             | Sim (EUA)                                                           |
| Cloudflare                   | Proxy/DNS/proteção (vê IP e tráfego)                                    | Sim                                                                 |
| Hospedagem da API e do front | Executa o código                                                        | Depende do provedor                                                 |
| Google Gemini API (Fase 2+)  | IA: boletim, faculdades, planos, explicações e slides (sem e-mail/nome) | Sim (EUA)                                                           |

## Exclusão

`POST /api/account/delete` apaga a linha em `public.users`; as FKs `on delete cascade` apagam
consentimentos, sessões, senha, 2FA, desafios e tokens de e-mail. Tokens de login do e-mail são
apagados explicitamente. Na auditoria, `actor_id` vira `null` (o evento fica, sem vínculo). Teste:
`apps/api/test/integration/account.test.ts`.

## Pendências de conformidade

1. ~~Job de limpeza~~: feito (`apps/api/src/modules/maintenance/retention.ts`, ao subir e a cada 6 h).
2. ~~Exportação de dados (portabilidade, art. 18 V)~~: feito (Configurações → Privacidade → Baixar meus dados).
3. ~~Contas nunca concluídas~~: cadastro sem onboarding é apagado após 30 dias (mesma limpeza).
4. Preencher controlador, CNPJ e encarregado na política; revisão jurídica dos textos.

## Último acesso, professores e logo

- `public.users.last_seen_at`: data do último acesso, para a escola acompanhar alunos parados. Fica até excluir a conta. Veem: próprio aluno, professor da turma, admin da escola e owner.
- `private.teacher_classes`: turmas de cada professor. O professor vê nome, e-mail, turma, último acesso, contagens e médias só dos alunos dessas turmas. No banco, a única tabela de alunos liberada a ele é a lista de contas; notas, provas, redações, conversas e diplomas não são.
- `public.schools.logo`: imagem da escola (não é dado pessoal).

## Escola de demonstração

A escola com `schools.is_demo = true` só contém pessoas e notas fictícias, com e-mails em `@demo.example` (domínio reservado). O servidor recusa liberar e-mails reais nela, e ela não entra nos números gerais do owner.
