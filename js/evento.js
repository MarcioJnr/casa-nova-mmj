/**
 * Data do café da tarde e "Adicionar à agenda" (Google Agenda e arquivo .ics para iPhone).
 * Expõe window.Evento.
 */
(function (global) {
  'use strict';

  const FUSO = 'America/Fortaleza';
  const DURACAO_PADRAO_HORAS = 4;
  const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  const DIAS = ['Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado'];

  /** "2027-02-13" -> { ano, mes, dia, semana } sem depender do fuso do aparelho. */
  function partes(dataIso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dataIso || ''));
    if (!m) return null;
    const ano = Number(m[1]);
    const mes = Number(m[2]);
    const dia = Number(m[3]);
    const semana = new Date(Date.UTC(ano, mes - 1, dia)).getUTCDay();
    return { ano: ano, mes: mes, dia: dia, semana: semana };
  }

  function doisDigitos(n) { return String(n).padStart(2, '0'); }

  /** "Sábado, 13 de fevereiro de 2027 · 12h30" */
  function descrever(dataIso, horario) {
    const p = partes(dataIso);
    if (!p) return '';
    let texto = DIAS[p.semana] + ', ' + p.dia + ' de ' + MESES[p.mes - 1] + ' de ' + p.ano;
    if (horario) {
      const [h, min] = horario.split(':');
      texto += ' · ' + Number(h) + 'h' + (min === '00' ? '' : min);
    }
    return horario ? texto : texto + ' · Horário a confirmar';
  }

  /** "Sábado, 13/02 · 12h" (versão curta para o topo do convite). */
  function descreverCurto(dataIso, horario) {
    const p = partes(dataIso);
    if (!p) return '';
    let texto = DIAS[p.semana] + ', ' + doisDigitos(p.dia) + '/' + doisDigitos(p.mes);
    if (horario) {
      const [h, min] = horario.split(':');
      texto += ' · ' + Number(h) + 'h' + (min === '00' ? '' : min);
    }
    return texto;
  }

  function somarDia(p) {
    const d = new Date(Date.UTC(p.ano, p.mes - 1, p.dia + 1));
    return d.getUTCFullYear() + doisDigitos(d.getUTCMonth() + 1) + doisDigitos(d.getUTCDate());
  }

  /** Datas no formato do Google/ICS: dia inteiro ou horário local de início/fim. */
  function intervalo(dataIso, horario) {
    const p = partes(dataIso);
    if (!p) return null;
    const dia = p.ano + doisDigitos(p.mes) + doisDigitos(p.dia);
    if (!horario) return { inteiro: true, inicio: dia, fim: somarDia(p) };
    const [h, min] = horario.split(':').map(Number);
    const fimHora = Math.min(23, h + DURACAO_PADRAO_HORAS);
    return {
      inteiro: false,
      inicio: dia + 'T' + doisDigitos(h) + doisDigitos(min) + '00',
      fim: dia + 'T' + doisDigitos(fimHora) + doisDigitos(fimHora === h + DURACAO_PADRAO_HORAS ? min : 59) + '00'
    };
  }

  function linkGoogle(opcoes) {
    const i = intervalo(opcoes.data, opcoes.horario);
    if (!i) return '';
    const params = new URLSearchParams({
      action: 'TEMPLATE',
      text: opcoes.titulo,
      dates: i.inicio + '/' + i.fim,
      details: opcoes.detalhes,
      ctz: FUSO
    });
    return 'https://calendar.google.com/calendar/render?' + params.toString();
  }

  function escaparIcs(texto) {
    return String(texto).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
  }

  function conteudoIcs(opcoes) {
    const i = intervalo(opcoes.data, opcoes.horario);
    if (!i) return '';
    const agora = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
    const inicio = i.inteiro ? 'DTSTART;VALUE=DATE:' + i.inicio : 'DTSTART;TZID=' + FUSO + ':' + i.inicio;
    const fim = i.inteiro ? 'DTEND;VALUE=DATE:' + i.fim : 'DTEND;TZID=' + FUSO + ':' + i.fim;
    return [
      'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//MMJ//Casa nova//PT', 'CALSCALE:GREGORIAN',
      'BEGIN:VEVENT',
      'UID:cafe-casa-nova-' + i.inicio + '@mmj',
      'DTSTAMP:' + agora,
      inicio, fim,
      'SUMMARY:' + escaparIcs(opcoes.titulo),
      'DESCRIPTION:' + escaparIcs(opcoes.detalhes),
      'BEGIN:VALARM', 'TRIGGER:-P1D', 'ACTION:DISPLAY', 'DESCRIPTION:' + escaparIcs(opcoes.titulo), 'END:VALARM',
      'END:VEVENT', 'END:VCALENDAR'
    ].join('\r\n') + '\r\n';
  }

  global.Evento = { descrever: descrever, descreverCurto: descreverCurto, linkGoogle: linkGoogle, conteudoIcs: conteudoIcs, partes: partes };
})(typeof window !== 'undefined' ? window : globalThis);
