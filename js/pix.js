/**
 * Gerador de BR Code (PIX estático "copia e cola") seguindo o padrão EMV do Banco Central.
 * Expõe window.Pix.gerar({ chave, nome, cidade, valor, descricao }).
 */
(function (global) {
  'use strict';

  const ID_FORMATO = '00';
  const ID_CONTA_PIX = '26';
  const ID_GUI = '00';
  const ID_CHAVE = '01';
  const ID_DESCRICAO = '02';
  const ID_MCC = '52';
  const ID_MOEDA = '53';
  const ID_VALOR = '54';
  const ID_PAIS = '58';
  const ID_NOME = '59';
  const ID_CIDADE = '60';
  const ID_ADICIONAL = '62';
  const ID_TXID = '05';
  const ID_CRC = '63';

  const FORMATO_PADRAO = '01';
  const GUI_PIX = 'br.gov.bcb.pix';
  const MCC_PADRAO = '0000';
  const MOEDA_BRL = '986';
  const PAIS_BR = 'BR';
  const TXID_PADRAO = '***';
  const TAMANHO_MAXIMO_CAMPO = 99;
  const TAMANHO_MAXIMO_NOME = 25;
  const TAMANHO_MAXIMO_CIDADE = 15;
  const TAMANHO_CABECALHO_CAMPO = 4;
  const TAMANHO_CRC = 4;
  const POLINOMIO_CRC = 0x1021;
  const SEMENTE_CRC = 0xffff;

  /** Monta um campo EMV no formato ID + tamanho (2 dígitos) + valor. */
  function campo(id, valor) {
    return id + String(valor.length).padStart(2, '0') + valor;
  }

  /** Remove acentos e caracteres fora do conjunto aceito pelos bancos. */
  function normalizar(texto, limite) {
    return String(texto || '')
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[^A-Za-z0-9 .\-]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, limite)
      .trim();
  }

  /** CRC16-CCITT-FALSE, exigido no campo 63 do BR Code. */
  function crc16(payload) {
    let crc = SEMENTE_CRC;
    for (let i = 0; i < payload.length; i++) {
      crc ^= payload.charCodeAt(i) << 8;
      for (let bit = 0; bit < 8; bit++) {
        crc = (crc & 0x8000) ? ((crc << 1) ^ POLINOMIO_CRC) : (crc << 1);
        crc &= 0xffff;
      }
    }
    return crc.toString(16).toUpperCase().padStart(TAMANHO_CRC, '0');
  }

  /** Gera o código PIX copia e cola. */
  function gerar(opcoes) {
    let conta = campo(ID_GUI, GUI_PIX) + campo(ID_CHAVE, opcoes.chave);
    const espaco = TAMANHO_MAXIMO_CAMPO - conta.length - TAMANHO_CABECALHO_CAMPO;
    const descricao = normalizar(opcoes.descricao, espaco);
    if (descricao) conta += campo(ID_DESCRICAO, descricao);

    let payload = campo(ID_FORMATO, FORMATO_PADRAO)
      + campo(ID_CONTA_PIX, conta)
      + campo(ID_MCC, MCC_PADRAO)
      + campo(ID_MOEDA, MOEDA_BRL);

    if (opcoes.valor > 0) payload += campo(ID_VALOR, Number(opcoes.valor).toFixed(2));

    payload += campo(ID_PAIS, PAIS_BR)
      + campo(ID_NOME, normalizar(opcoes.nome, TAMANHO_MAXIMO_NOME).toUpperCase())
      + campo(ID_CIDADE, normalizar(opcoes.cidade, TAMANHO_MAXIMO_CIDADE).toUpperCase())
      + campo(ID_ADICIONAL, campo(ID_TXID, TXID_PADRAO))
      + ID_CRC + String(TAMANHO_CRC).padStart(2, '0');

    return payload + crc16(payload);
  }

  global.Pix = { gerar: gerar, crc16: crc16 };
})(typeof window !== 'undefined' ? window : globalThis);
