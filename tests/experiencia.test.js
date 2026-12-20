const test = require('node:test');
const assert = require('node:assert/strict');
global.window = global;
for (const modulo of ['valores','reservas','catalogo','meus-presentes','convite','ajuda']) require('../js/' + modulo);
const tapete = { id: 'tapete', valor: 300, cotas: 6, cotasPresenteadas: 0, reservadas: 0 };
const iniciado = { ...tapete, id: 'outro', reservadas: 1 };
const saldo = item => item.cotas - item.reservadas - item.cotasPresenteadas;

test('Pix livre não altera centavos nem aceita expoentes', () => {
  for (const valor of ['50.90','50,90','1e3','-10','0','100001','', '10px']) assert.equal(Valores.ler(valor), null);
  for (const valor of ['1','50','100000']) assert.equal(Valores.ler(valor), Number(valor));
});
test('atalhos respeitam o saldo', () => {
  assert.deepEqual(Valores.atalhos(2), [1,2]);
  assert.deepEqual(Valores.atalhos(6), [1,2,3,6]);
});
test('produto físico exige todas as partes livres', () => {
  assert.equal(Reservas.integral(tapete), true);
  assert.equal(Reservas.integral(iniciado), false);
  assert.equal(Reservas.integral({ ...tapete, cotasPresenteadas: 1 }), false);
});
test('filtro por orçamento distingue parte e produto', () => {
  const itens = [tapete, iniciado];
  assert.deepEqual(Catalogo.filtrar(itens, { limite: 50 }, saldo), itens);
  assert.deepEqual(Catalogo.filtrar(itens, { limite: 50, entrega: true }, saldo), []);
  assert.deepEqual(Catalogo.filtrar(itens, { limite: -200, base: 'inteiro' }, saldo), [tapete]);
  assert.deepEqual(Catalogo.filtrar(itens, { entrega: true }, saldo), [tapete]);
});
test('ordenação e disponibilidade não alteram o catálogo', () => {
  const barato = { ...tapete, valor: 20, cotas: 1 };
  const itens = [tapete, barato, { ...tapete, reservadas: 6 }];
  assert.deepEqual(Catalogo.filtrar(itens, { ordem: 'valor', disponiveis: true }, saldo), [barato,tapete]);
  assert.equal(itens[0], tapete);
});
test('bloqueia operações com catálogo local, resumo ausente ou lista encerrada', () => {
  const ok = { online: true, catalogoOk: true, config: {} };
  assert.equal(Reservas.disponivel(ok), true);
  for (const parcial of [{ online:false }, { catalogoOk:false }, { config:null }, { config:{lista_encerrada:true} }])
    assert.equal(Reservas.disponivel({ ...ok, ...parcial }), false);
});
test('erro de entrega nunca pede Pix', () => {
  for (const esgotou of [true,false]) assert.doesNotMatch(Reservas.erro(true, esgotou), /pix/i);
  assert.match(Reservas.erro(false, true), /não repita/);
});
test('histórico não oferece cancelamento de confirmação', () => {
  const area = {};
  const alvo = { querySelector: () => area };
  MeusPresentes.render(alvo, { minhas: [{id:'a',valor:50}], situacao: { a:'confirmado' } }, () => 'Teste', {format:String}, String);
  assert.match(area.innerHTML, /Confirmado/);
  assert.doesNotMatch(area.innerHTML, /cancelar/i);
});
test('convite lê o código do encontro no link', () => {
  assert.equal(Convite.codigo('?s'), 's');
  assert.equal(Convite.codigo('?e=d'), 'd');
  assert.equal(Convite.codigo('?p&fbclid=abc'), 'p');
  for (const busca of ['', '?', '?sab', '?S', '?e=zz', '?x=1']) assert.equal(Convite.codigo(busca), null);
});
test('data prevista avisa que pode mudar; confirmada não', () => {
  const descrever = () => 'Sábado, 13 de fevereiro de 2027 · 12h';
  const prevista = Convite.textos({ data: '2027-02-13', horario: '12:00', data_confirmada: false }, descrever);
  assert.equal(prevista.data, 'Data prevista: sábado, 13 de fevereiro de 2027 · 12h');
  assert.match(prevista.aviso, /pode mudar/);
  assert.deepEqual(Convite.textos({ data_confirmada: true }, descrever), { data: 'Sábado, 13 de fevereiro de 2027 · 12h', aviso: '' });
});
test('ajuda fala com quem atende o encontro', () => {
  assert.equal(Ajuda.rotulo('Maísa'), 'Fale com a Maísa no WhatsApp');
  assert.equal(Ajuda.rotulo('Márcio'), 'Fale com o Márcio no WhatsApp');
  assert.equal(Ajuda.rotulo(''), 'Fale com o Márcio no WhatsApp');
  assert.equal(Ajuda.link('558500000000', 'Oi'), 'https://wa.me/558500000000?text=Oi');
  assert.equal(Ajuda.link('8500000000'), '');
});
test('como chegar só aceita link do Google Maps', () => {
  assert.equal(Convite.linkMapa('https://maps.app.goo.gl/abc123'), 'https://maps.app.goo.gl/abc123');
  assert.equal(Convite.linkMapa('https://www.google.com/maps/place/x'), 'https://www.google.com/maps/place/x');
  for (const ruim of ['', null, 'http://maps.app.goo.gl/abc', 'https://evil.com/maps/x', 'javascript:alert(1)', 'https://maps.app.goo.gl.evil.com/x'])
    assert.equal(Convite.linkMapa(ruim), '');
});
