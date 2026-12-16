/**
 * Desenhos dos móveis da planta (coordenadas absolutas da planta).
 * FIXOS: o que a casa já tem. ITENS: um desenho por presente (chave = id do presente).
 * Item sem desenho aqui continua funcionando, só não aparece na planta.
 */
(function (global) {
  'use strict';

  const FIXOS = [
    // Cozinha: bancada, pia, fogão, geladeira e mesa com cadeiras
    '<rect x="520" y="6" width="180" height="38" rx="4" class="f"/>',
    '<rect x="558" y="12" width="40" height="26" rx="7" class="f2"/>',
    '<rect x="630" y="10" width="54" height="30" rx="3" class="f2"/>',
    '<circle cx="643" cy="18" r="5" class="f3"/><circle cx="671" cy="18" r="5" class="f3"/><circle cx="643" cy="32" r="5" class="f3"/><circle cx="671" cy="32" r="5" class="f3"/>',
    '<rect x="706" y="6" width="38" height="56" rx="5" class="f"/><line x1="706" y1="26" x2="744" y2="26" class="fl"/>',
    '<rect x="580" y="90" width="22" height="18" rx="5" class="f2"/><rect x="648" y="90" width="22" height="18" rx="5" class="f2"/>',
    '<rect x="580" y="182" width="22" height="18" rx="5" class="f2"/><rect x="648" y="182" width="22" height="18" rx="5" class="f2"/>',
    '<rect x="565" y="106" width="120" height="78" rx="10" class="f"/>',
    // Sala: sofá e rack com TV
    '<rect x="160" y="8" width="170" height="48" rx="12" class="f"/><rect x="160" y="8" width="170" height="14" rx="7" class="f2"/>',
    '<rect x="160" y="8" width="16" height="48" rx="7" class="f2"/><rect x="314" y="8" width="16" height="48" rx="7" class="f2"/>',
    '<rect x="114" y="226" width="126" height="14" rx="3" class="f2"/><rect x="132" y="220" width="90" height="6" rx="2" class="f3"/>',
    // Banheiros: pia, vaso e box
    '<rect x="18" y="254" width="44" height="30" rx="9" class="f"/><rect x="88" y="252" width="32" height="12" rx="3" class="f"/><ellipse cx="104" cy="282" rx="15" ry="19" class="f"/>',
    '<line x1="176" y1="250" x2="176" y2="355" class="vidro"/><circle cx="210" cy="300" r="4" class="f3"/>',
    '<rect x="523" y="254" width="44" height="30" rx="9" class="f"/><rect x="593" y="252" width="32" height="12" rx="3" class="f"/><ellipse cx="609" cy="282" rx="15" ry="19" class="f"/>',
    '<line x1="681" y1="250" x2="681" y2="355" class="vidro"/><circle cx="715" cy="300" r="4" class="f3"/>',
    // Suíte: cama de casal e criados-mudos
    '<rect x="90" y="448" width="140" height="164" rx="8" class="f"/><rect x="86" y="604" width="148" height="10" rx="3" class="f3"/>',
    '<rect x="56" y="588" width="26" height="22" rx="4" class="f2"/><rect x="238" y="588" width="26" height="22" rx="4" class="f2"/>',
    // Escritório: escrivaninha, cadeira e cômoda (que já temos)
    '<rect x="380" y="368" width="92" height="26" rx="4" class="f"/>',
    '<circle cx="425" cy="422" r="15" class="f"/><rect x="410" y="440" width="30" height="8" rx="4" class="f2"/>',
    '<rect x="640" y="556" width="100" height="56" rx="4" class="f"/><line x1="640" y1="575" x2="740" y2="575" class="fl"/><line x1="640" y1="594" x2="740" y2="594" class="fl"/>',
    // Serviço: tanque e máquina de lavar
    '<rect x="760" y="8" width="42" height="36" rx="5" class="f"/><rect x="767" y="14" width="28" height="22" rx="5" class="f2"/>',
    '<rect x="880" y="8" width="52" height="52" rx="6" class="f"/><circle cx="906" cy="34" r="16" class="f2"/><circle cx="906" cy="34" r="9" class="vidro-f"/>'
  ].join('');

  const ITENS = {
    // Cozinha
    'cz-jantar': '<circle cx="590" cy="128" r="12" fill="#fff" stroke="#d9774f" stroke-width="2.5"/><circle cx="660" cy="128" r="12" fill="#fff" stroke="#d9774f" stroke-width="2.5"/><circle cx="590" cy="162" r="12" fill="#fff" stroke="#d9774f" stroke-width="2.5"/><circle cx="660" cy="162" r="12" fill="#fff" stroke="#d9774f" stroke-width="2.5"/><circle cx="590" cy="128" r="6" fill="#ffd6cc"/><circle cx="660" cy="128" r="6" fill="#ffd6cc"/><circle cx="590" cy="162" r="6" fill="#ffd6cc"/><circle cx="660" cy="162" r="6" fill="#ffd6cc"/>',
    'cz-microondas': '<rect x="707" y="68" width="38" height="26" rx="3" fill="#e9ecef" stroke="#495057" stroke-width="1.8"/><rect x="711" y="72" width="22" height="18" rx="2" fill="#343a40"/><circle cx="739" cy="76" r="1.8" fill="#495057"/><circle cx="739" cy="84" r="1.8" fill="#495057"/>',
    'cz-liquidificador': '<path d="M706 196h14l-2 18h-10z" fill="#bde0fe" stroke="#4a6fa5" stroke-width="1.5"/><rect x="705" y="214" width="16" height="11" rx="2" fill="#d9774f"/>',
    'cz-cafeteira': '<rect x="727" y="195" width="17" height="30" rx="3" fill="#343a40"/><rect x="730" y="211" width="11" height="11" rx="2" fill="#a0673a"/>',
    'cz-airfryer': '<rect x="680" y="202" width="23" height="24" rx="6" fill="#343a40"/><rect x="684" y="214" width="15" height="9" rx="2" fill="#6c757d"/><circle cx="691.5" cy="207" r="2" fill="#e8c25a"/>',
    'cz-escorredor': '<rect x="524" y="66" width="32" height="20" rx="3" fill="#e9ecef" stroke="#6c757d" stroke-width="1.6"/><path d="M530 66v-8M536 66v-10M542 66v-10M548 66v-8" stroke="#4a6fa5" stroke-width="3" stroke-linecap="round"/>',
    'cz-copos': '<circle cx="608" cy="140" r="4.5" fill="#bde0fe" stroke="#4a6fa5" stroke-width="1.5"/><circle cx="617" cy="148" r="4.5" fill="#bde0fe" stroke="#4a6fa5" stroke-width="1.5"/><circle cx="606" cy="152" r="4.5" fill="#bde0fe" stroke="#4a6fa5" stroke-width="1.5"/>',
    'cz-tacas': '<circle cx="640" cy="142" r="5.5" fill="#ffe5ec" stroke="#b65c6f" stroke-width="1.8"/><circle cx="645" cy="153" r="5.5" fill="#ffe5ec" stroke="#b65c6f" stroke-width="1.8"/>',
    'cz-garrafa': '<circle cx="625" cy="124" r="7" fill="#d9774f" stroke="#9d2f1b" stroke-width="1.5"/><circle cx="625" cy="124" r="2.5" fill="#9d2f1b"/>',
    'cz-faqueiro': '<rect x="614" y="160" width="3" height="16" rx="1.5" fill="#8d99ae"/><rect x="620" y="160" width="3" height="16" rx="1.5" fill="#8d99ae"/><rect x="626" y="160" width="3" height="16" rx="1.5" fill="#8d99ae"/><rect x="632" y="160" width="3" height="16" rx="1.5" fill="#8d99ae"/>',
    'cz-facas': '<rect x="604" y="16" width="20" height="22" rx="3" fill="#a0673a" stroke="#6b3f1d" stroke-width="1.5"/><line x1="609" y1="16" x2="609" y2="24" stroke="#222" stroke-width="2.5"/><line x1="614" y1="16" x2="614" y2="24" stroke="#222" stroke-width="2.5"/><line x1="619" y1="16" x2="619" y2="24" stroke="#222" stroke-width="2.5"/>',
    'cz-tabuas': '<rect x="526" y="13" width="26" height="24" rx="5" fill="#d4a373" stroke="#9c6b3c" stroke-width="1.5"/><circle cx="531" cy="25" r="2.2" fill="#9c6b3c"/>',
    'cz-utensilios': '<line x1="507" y1="64" x2="507" y2="112" stroke="#6c757d" stroke-width="2"/><rect x="509" y="68" width="8" height="12" rx="4" fill="#d9774f"/><rect x="509" y="84" width="8" height="12" rx="2" fill="#d9a23c"/><rect x="509" y="100" width="8" height="10" rx="4" fill="#5fa497"/>',
    'cz-potes': '<rect x="506" y="124" width="14" height="14" rx="4" fill="#e0fbfc" stroke="#0fa3b1" stroke-width="2"/><rect x="522" y="124" width="14" height="14" rx="4" fill="#e0fbfc" stroke="#0fa3b1" stroke-width="2"/><rect x="514" y="140" width="14" height="14" rx="4" fill="#e0fbfc" stroke="#0fa3b1" stroke-width="2"/>',
    'cz-assadeiras': '<rect x="506" y="164" width="34" height="22" rx="4" fill="#ced4da" stroke="#6c757d" stroke-width="2"/><rect x="512" y="169" width="22" height="12" rx="3" fill="#f4a261"/>',
    'cz-panos': '<rect x="733" y="118" width="11" height="26" rx="2" fill="#d9a23c"/><line x1="733" y1="126" x2="744" y2="126" stroke="#c0504d" stroke-width="2"/><rect x="733" y="150" width="11" height="26" rx="2" fill="#c0504d"/><line x1="733" y1="158" x2="744" y2="158" stroke="#fff" stroke-width="2"/>',
    // Sala
    'sl-tapete': '<rect x="168" y="86" width="168" height="104" rx="14" fill="#ffe3a3" stroke="#d9a23c" stroke-width="3"/><rect x="184" y="100" width="136" height="76" rx="8" fill="none" stroke="#d9774f" stroke-width="2" stroke-dasharray="7 5"/><circle cx="252" cy="138" r="14" fill="#d9774f" opacity=".5"/>',
    'sl-almofadas': '<rect x="182" y="26" width="24" height="22" rx="7" fill="#d9a23c" stroke="#c98a00" stroke-width="1.5"/><rect x="284" y="26" width="24" height="22" rx="7" fill="#d9774f" stroke="#c1452a" stroke-width="1.5"/>',
    'sl-manta': '<rect x="222" y="24" width="48" height="30" rx="4" fill="#5fa497" stroke="#178a80" stroke-width="1.5"/><line x1="226" y1="54" x2="226" y2="60" stroke="#178a80" stroke-width="2"/><line x1="236" y1="54" x2="236" y2="60" stroke="#178a80" stroke-width="2"/><line x1="246" y1="54" x2="246" y2="60" stroke="#178a80" stroke-width="2"/><line x1="256" y1="54" x2="256" y2="60" stroke="#178a80" stroke-width="2"/><line x1="266" y1="54" x2="266" y2="60" stroke="#178a80" stroke-width="2"/>',
    'sl-luminaria': '<circle cx="128" cy="74" r="24" fill="#e8c25a" opacity=".28"/><circle cx="128" cy="74" r="13" fill="#fff3b0" stroke="#d9a23c" stroke-width="2.5"/><circle cx="128" cy="74" r="4" fill="#d9a23c"/>',
    'sl-quadros': '<rect x="486" y="46" width="9" height="40" rx="2" fill="#4a6fa5"/><rect x="486" y="96" width="9" height="30" rx="2" fill="#d9774f"/><rect x="486" y="136" width="9" height="24" rx="2" fill="#5fa497"/>',
    // Varanda
    'vr-rede': '<line x1="12" y1="48" x2="24" y2="62" stroke="#6b3f1d" stroke-width="2"/><line x1="94" y1="158" x2="84" y2="148" stroke="#6b3f1d" stroke-width="2"/><path d="M24 62 Q72 90 84 148 Q38 122 24 62Z" fill="#d9774f" stroke="#c1121f" stroke-width="2"/><path d="M34 76 Q66 96 76 136" fill="none" stroke="#e8c25a" stroke-width="4"/><path d="M28 70 Q70 92 80 142" fill="none" stroke="#5fa497" stroke-width="3"/>',
    'vr-plantas': '<circle cx="24" cy="196" r="14" fill="#8aa04a"/><circle cx="24" cy="196" r="7" fill="#4f772d"/><circle cx="32" cy="226" r="12" fill="#6a994e"/><circle cx="32" cy="226" r="5" fill="#d9a23c"/>',
    'vr-cadeiras': '<rect x="54" y="24" width="18" height="18" rx="5" fill="#d4a373" stroke="#9c6b3c" stroke-width="1.8"/><rect x="78" y="24" width="18" height="18" rx="5" fill="#d4a373" stroke="#9c6b3c" stroke-width="1.8"/><rect x="54" y="20" width="18" height="5" rx="2" fill="#9c6b3c"/><rect x="78" y="20" width="18" height="5" rx="2" fill="#9c6b3c"/>',
    'vr-churrasco': '<rect x="48" y="198" width="18" height="14" rx="3" fill="#343a40"/><path d="M51 202h12M51 206h12M51 210h12" stroke="#adb5bd" stroke-width="1"/><path d="M52 212l-3 14M62 212l3 14" stroke="#343a40" stroke-width="2"/><line x1="70" y1="196" x2="70" y2="224" stroke="#8d99ae" stroke-width="2"/><circle cx="70" cy="194" r="2.5" fill="#a0673a"/>',
    'vr-luzes': '<path d="M6 10 Q30 22 52 10 Q76 22 100 10" fill="none" stroke="#6c757d" stroke-width="1.5"/><circle cx="18" cy="15" r="4" fill="#e8c25a"/><circle cx="36" cy="16" r="4" fill="#d9774f"/><circle cx="64" cy="15" r="4" fill="#5fa497"/><circle cx="84" cy="16" r="4" fill="#e8c25a"/>',
    // Suíte
    'st-jogocama': '<rect x="96" y="470" width="128" height="132" rx="6" fill="#f1d3d6" stroke="#b65c6f" stroke-width="1.5"/>',
    'st-edredom': '<rect x="93" y="451" width="134" height="80" rx="7" fill="#b65c6f"/><path d="M93 471H227M93 491H227M93 511H227" stroke="#d68a99" stroke-width="2"/>',
    'st-travesseiros': '<rect x="102" y="578" width="52" height="22" rx="9" fill="#fff" stroke="#b65c6f" stroke-width="2"/><rect x="166" y="578" width="52" height="22" rx="9" fill="#fff" stroke="#b65c6f" stroke-width="2"/>',
    'st-espelho': '<rect x="351" y="398" width="10" height="96" rx="4" fill="#caf0f8" stroke="#0fa3b1" stroke-width="2"/><line x1="354" y1="408" x2="358" y2="420" stroke="#fff" stroke-width="2"/>',
    // Quarto
    'qt-luminaria': '<circle cx="460" cy="381" r="8" fill="#ffd166" stroke="#c98a00" stroke-width="1.8"/><circle cx="460" cy="381" r="3" fill="#c98a00"/>',
    'qt-decoracao': '<rect x="492" y="366" width="26" height="18" rx="2" fill="#fff" stroke="#984929" stroke-width="2"/><rect x="524" y="366" width="18" height="24" rx="2" fill="#fff" stroke="#395d4c" stroke-width="2"/><rect x="548" y="366" width="30" height="9" rx="2" fill="#d4a373"/><circle cx="556" cy="371" r="3" fill="#5fa497"/>',
    'qt-caixas': '<rect x="390" y="562" width="32" height="26" rx="3" fill="#d9a23c" stroke="#c98a00" stroke-width="1.5"/><rect x="426" y="568" width="28" height="20" rx="3" fill="#5fa497" stroke="#178a80" stroke-width="1.5"/><rect x="396" y="538" width="24" height="20" rx="3" fill="#d9774f" stroke="#c1452a" stroke-width="1.5"/>',
    // Banheiros
    'bh-toalhas': '<rect x="136" y="252" width="30" height="11" rx="3" fill="#4f9fb5"/><line x1="136" y1="258" x2="166" y2="258" stroke="#fff" stroke-width="1.5"/><rect x="641" y="252" width="30" height="11" rx="3" fill="#d9774f"/><line x1="641" y1="258" x2="671" y2="258" stroke="#fff" stroke-width="1.5"/>',
    'bh-tapetes': '<rect x="190" y="320" width="42" height="26" rx="8" fill="#90e0ef" stroke="#4f9fb5" stroke-width="2"/><rect x="695" y="320" width="42" height="26" rx="8" fill="#ffd6cc" stroke="#d9774f" stroke-width="2"/>',
    'bh-kit': '<circle cx="533" cy="300" r="5" fill="#d9a23c"/><circle cx="546" cy="300" r="4.5" fill="#b65c6f"/><rect x="555" y="294" width="9" height="12" rx="3" fill="#5fa497"/>',
    // Serviço
    'sv-lixeiras': '<rect x="816" y="16" width="18" height="24" rx="3" fill="#6c757d"/><rect x="814" y="12" width="22" height="5" rx="2" fill="#495057"/><rect x="842" y="16" width="18" height="24" rx="3" fill="#5fa497"/><rect x="840" y="12" width="22" height="5" rx="2" fill="#3d7a6f"/>',
    'sv-filtros': '<rect x="884" y="68" width="40" height="11" rx="3" fill="#f8f9fa" stroke="#6c757d" stroke-width="1.5"/><circle cx="893" cy="73.5" r="2" fill="#6c757d"/><circle cx="904" cy="73.5" r="2" fill="#6c757d"/><circle cx="915" cy="73.5" r="2" fill="#6c757d"/><path d="M884 74 Q872 77 870 90" fill="none" stroke="#6c757d" stroke-width="1.5"/>',
    'sv-aspirador': '<rect x="846" y="50" width="6" height="36" rx="3" fill="#8aa04a"/><rect x="838" y="84" width="22" height="9" rx="3" fill="#343a40"/><circle cx="849" cy="52" r="5" fill="#343a40"/>',
    'sv-cesto': '<circle cx="922" cy="106" r="12" fill="#e9c46a" stroke="#b5892c" stroke-width="2"/><path d="M913 102H931M913 108H931" stroke="#b5892c" stroke-width="1.5"/>',
    'sv-limpeza': '<circle cx="774" cy="62" r="10" fill="#4f9fb5" stroke="#0077b6" stroke-width="2"/><line x1="790" y1="50" x2="800" y2="82" stroke="#8b5a2b" stroke-width="3"/><rect x="793" y="80" width="15" height="8" rx="2" fill="#d9a23c"/>',
    'sv-ferramentas': '<rect x="870" y="102" width="34" height="22" rx="4" fill="#c0504d" stroke="#9d0208" stroke-width="2"/><path d="M880 102V96H894V102" fill="none" stroke="#9d0208" stroke-width="2.5"/>'
  };

  global.Moveis = { FIXOS: FIXOS, ITENS: ITENS };
})(window);
