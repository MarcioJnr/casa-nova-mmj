// Executar com PGlite disponível no NODE_PATH. Não usa rede nem credenciais.
const { PGlite } = require('@electric-sql/pglite');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const sql = nome => fs.readFileSync('supabase/' + nome + '.sql', 'utf8');
async function testar() {
  const banco = new PGlite();
  const executar = texto => banco.exec(texto);
  const linhas = async texto => (await banco.query(texto)).rows;
  try {
    const estrutura = sql('01_estrutura');
    const melhorias = sql('12_melhorias');
    await executar(`
      create role anon;
      create role authenticated;
      ${estrutura.slice(estrutura.indexOf('create table public.presentes'), estrutura.indexOf('create table public.admins'))}
      alter table presentes add column ativo boolean default true, add column valor numeric;
      alter table contribuicoes add column forma text, add column origem_hash text, add column avisado_em timestamptz;
      create table configuracao_site(lista_encerrada boolean);
      create table pix_recebidos(id uuid, situacao text, presente_id text, contribuicao_id uuid, valor numeric, recebido_em timestamptz);
      create function public.is_admin() returns boolean language sql as $$select current_setting('teste.admin',true)='sim'$$;
      create function public.origem_requisicao() returns text language sql as $$select 'local'$$;
      create function public.verificar_limite_origem(text) returns void language sql as $$select null::void$$;
      ${melhorias.slice(melhorias.indexOf('create or replace function public.reservar'), melhorias.indexOf('create function public.verificar_limite_origem'))}
      insert into presentes(id,cotas,valor) values ('tapete',6,300),('outro',6,300);
      insert into contribuicoes(presente_id,partes,valor,forma) values ('outro',1,50,'no_dia');
    `);
    await executar(sql('14_experiencia'));
    await executar('set role anon');
    await assert.rejects(executar("select reservar('tapete',1,50,'Teste','no_dia')"), /entrega_integral/);
    await assert.rejects(executar("select reservar('outro',6,300,'Teste','no_dia')"), /sem_partes/);
    await executar("select reservar('tapete',6,300,'Teste','no_dia'); select reservar(null,1,50,'Teste','no_dia')");
    await assert.rejects(executar("select reservar('tapete',6,300,'Teste','no_dia')"), /sem_partes/);
    await executar("select reservar('outro',1,50.12,'Teste','pix')");
    const id = crypto.randomUUID();
    await executar(`select responder_convite('${id}','Grupo',2,1,'');
      select responder_convite('${id}','Grupo',0,0,'');
      select enviar_recado('Teste','restrito',false);
      select enviar_recado('Teste','permitido',true)`);
    await assert.rejects(executar('select * from presencas'), /permission denied/);
    await assert.rejects(executar('select * from recados'), /permission denied/);
    assert.deepEqual(await linhas('select * from recados_publicos()'), []);
    await executar('set role authenticated');
    assert.deepEqual(await linhas('select * from presencas'), []);
    await executar("set teste.admin='sim'");
    assert.deepEqual(await linhas('select adultos from presencas'), [{adultos:0}]);
    await assert.rejects(executar('update recados set aprovado=true where not autorizado'), /check constraint/);
    await executar('update recados set aprovado=true where autorizado; set role anon');
    assert.deepEqual(await linhas('select mensagem from recados_publicos()'), [{mensagem:'permitido'}]);
    console.log('Banco isolado OK · entrega, saldo, Pix, presença, privacidade e moderação');
  } finally { await banco.close(); }
}
testar().catch(erro => { console.error(erro.message); process.exitCode = 1; });
