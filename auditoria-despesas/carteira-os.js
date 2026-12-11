// Carteira de OS direto dos arquivos do Globalthings e do cadastro de colaboradores, lida no navegador.
//  - PDF "Listagem das Ordens de Serviços" (abertas/pendentes ou fechadas): cabeçalho, reclamação e atividades
//    (PE pendência, OC ocorrência, SE serviço externo, MO mão de obra com horário, MT material com preço, SO solução).
//  - Planilha "OrdemServico" (.xlsx: OS, Código, Equipamento/Setor, Tipo de Manutenção, Situação, Abertura, Fechamento).
//  - Colaboradores (.xls/.xlsx ou PDF: Matrícula, Nome, Cargo).
// Monta o mesmo payload "carteira_os" que a aba Ordens de serviço já desenha (resumo + os[]), mais as fechadas resumidas
// (para ligar despesas e requisições a OS já fechadas e refazer a carteira quando só um dos arquivos mudar).
// Funciona em navegador e em Node (para teste): não usa nada da página.
const CarteiraOS = (() => {
  const VERSAO = 2;
  const nrm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/\s+/g, ' ').trim();
  const num = v => { const s = String(v ?? '').trim(); if (!s) return 0; return Number(s.replace(/\./g, '').replace(',', '.')) || 0; };
  const r2 = v => Math.round((Number(v) || 0) * 100) / 100;
  const mediana = a => { a = a.filter(v => v != null && !isNaN(v)).sort((x, y) => x - y); if (!a.length) return null; const m = a.length >> 1; return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2; };
  const soma = a => a.reduce((t, v) => t + (Number(v) || 0), 0);
  // "dd/mm/aaaa[ hh:mm]" -> Date (hora local)
  const dt = s => { const m = /(\d{2})\/(\d{2})\/(\d{4})(?:\D+(\d{2}):(\d{2}))?/.exec(String(s || '')); return m ? new Date(+m[3], m[2] - 1, +m[1], +(m[4] || 0), +(m[5] || 0)) : null; };
  const iso = d => d ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` : '';
  const br = d => d ? `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}` : '';
  const brH = d => d ? `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` : '';
  const dias = (a, b) => (a && b) ? Math.floor((b - a) / 864e5) : null;
  const horas = s => { const m = /^(\d+):(\d\d)$/.exec(String(s || '').trim()); return m ? +m[1] + m[2] / 60 : 0; };

  // ---------- PDF -> linhas (como o pdftotext -layout: colunas separadas por 2+ espaços) ----------
  async function linhasPdf(pdfjs, bytes, aoPagina, maxPag) {
    const doc = await pdfjs.getDocument({data: bytes, isEvalSupported: false}).promise, paginas = [];
    for (let p = 1; p <= Math.min(doc.numPages, maxPag || Infinity); p++) {
      const tc = await (await doc.getPage(p)).getTextContent();
      const it = tc.items.filter(i => i.str && i.str.trim()).map(i => ({s: i.str, x: i.transform[4], y: i.transform[5], w: i.width, h: Math.abs(i.transform[3]) || 8}));
      it.sort((a, b) => b.y - a.y || a.x - b.x);
      const L = [];
      for (const i of it) { const l = L[L.length - 1]; if (l && Math.abs(l.y - i.y) <= Math.max(2, i.h * 0.35)) l.it.push(i); else L.push({y: i.y, it: [i]}); }
      paginas.push(L.map(l => { l.it.sort((a, b) => a.x - b.x); let s = '', fim = null;
        for (const i of l.it) { if (fim != null) { const g = i.x - fim; s += g > i.h * 0.6 ? '   ' : g > i.h * 0.12 ? ' ' : (/\s$/.test(s) || /^\s/.test(i.s) ? '' : ''); } s += i.s; fim = i.x + i.w; }
        return '  ' + s.replace(/\s+$/, ''); }));
      if (aoPagina) aoPagina(p, doc.numPages);
    }
    return paginas;
  }
  function tipoPdf(paginas) {
    const t = nrm((paginas[0] || []).join('\n'));
    if (/LISTAGEM DAS ORDENS DE SERVI/.test(t)) { const k = t.indexOf('DA OS:'), h = k >= 0 ? t.slice(0, k) : t;
      return /\bFECHADAS\b/.test(h) && !/\bABERTAS\b|\bPENDENTES\b/.test(h) ? 'os_fechadas' : 'os_abertas'; }
    if (/COLABORADORES/.test(t) && /MATRICULA/.test(t) && /NOME/.test(t)) return 'colaboradores';
    return null;
  }
  // data em que o relatório foi gerado (canto da 1ª página) -> aaaa-mm-dd
  const dataPdf = paginas => { const m = /(\d\d\/\d\d\/\d{4}) \d\d:\d\d/.exec((paginas[0] || []).slice(0, 6).join(' ')); return m ? iso(dt(m[1])) : ''; };
  const AT = /^\s*(PE|OC|SE|MO|MT|FT|TR|SO|CO|CT|PO|PR|LR|LI|AN|OB|AS)\s+(\d\d\/\d\d\/\d{4})\s+(.*?)\s*$/;
  // mesma leitura do ferramentas/os_parse.py
  function parseOS(paginas) {
    const body = [];
    for (const P of paginas) {
      let L = P.slice();
      const k = L.findIndex(l => /SERVIÇOS INTERNOS\/EXTERNOS|SERVICOS INTERNOS\/EXTERNOS/i.test(l)); if (k >= 0) L = L.slice(k + 1);
      else { const k2 = L.findIndex(l => /Nº da OS:/.test(l)); const h = L.findIndex(l => /Listagem das Ordens/i.test(l)); if (h >= 0) L = L.slice(k2 >= 0 ? Math.min(k2, h + 8) : h + 1); }
      const f = L.findIndex(l => /^\s*Legenda:/.test(l)); if (f >= 0) L = L.slice(0, f);
      L = L.filter(l => !/^\s*(Gerado por:|Globalthings®|\d\d\/\d\d\/\d{4} \d\d:\d\d\s*$|Obras, AS - Assinaturas)/.test(l));
      if (body.length && L.length) { const fl = L.find(l => l.trim()), last = [...body].reverse().find(l => l.trim()); if (fl && last && fl.trim() === last.trim()) L = L.slice(L.indexOf(fl) + 1); }
      body.push(...L);
    }
    const blocos = []; let cur = null;
    for (const l of body) { if (/Nº da OS:/.test(l)) { cur = [l]; blocos.push(cur); } else if (cur) cur.push(l); }
    return blocos.map(b => {
      const o = {atividades: []}, t = b.join('\n');
      const m = /Nº da OS:\s*(\d+)\s+(Setor|Equipamento):\s+(.+?)(?:\s{2,}(Pendente|Aberta|Fechada|Cancelada|\S[^\n]*?))?\s*$/.exec(b[0]) || [];
      o.os = m[1] || ''; o.equipamento = m[2] === 'Equipamento' ? (m[3] || '').trim() : ''; o.setor_cod = m[2] === 'Setor' ? (m[3] || '').trim() : ''; o.status = (m[4] || '').trim();
      const g = (re, d = '') => { const x = re.exec(t); return x ? x[1].trim() : d; };
      o.tipo = g(/Tipo da OS:\s+(.+?)(?:\s{2,}|\n|$)/);
      o.oficina = g(/Oficina:\s+(\S+)/);
      o.aberta_em = g(/Aberta em (\d\d\/\d\d\/\d{4} \d\d:\d\d)/);
      o.fechada_em = g(/Fechada em (\d\d\/\d\d\/\d{4} \d\d:\d\d)/);
      o.avaliacao = g(/Avaliação:\s+(\S+)/);
      o.setor = g(/\n\s+Setor:\s+(.+?)\s{2,}Prioridade/) || g(/\n\s+Setor:\s+(.+?)\s*\n/);
      o.prioridade = g(/Prioridade:\s+(\S+)/);
      o.responsavel = g(/Responsável:[ \t]+(\S.*?)\s{2,}Patrimônio/);
      if (/Patrimônio/.test(o.responsavel) || /^Patrim/.test(o.responsavel)) o.responsavel = '';
      o.requisitante = g(/Requisitante:\s+(.+?)\s{2,}Nº Chamado/);
      o.chamado = g(/Nº Chamado:\s+(\d+)/);
      const multi = (lbl, stops) => { const i = b.findIndex(l => l.trim().startsWith(lbl)); if (i < 0) return '';
        const out = [b[i].split(lbl)[1].trim()];
        for (const l of b.slice(i + 1)) { const s = l.trim(); if (stops.some(x => s.startsWith(x))) break; if (s.startsWith(lbl)) { out.length = 0; out.push(s.split(lbl)[1].trim()); continue; } if (s) out.push(s); }
        return out.filter(Boolean).join(' '); };
      o.reclamacao = multi('Reclamação:', ['Observação:', 'ATIVIDADES']).replace(/\s+Avaliação:\s+\S+/, '').trim();
      o.observacao = multi('Observação:', ['ATIVIDADES']);
      const ia = b.findIndex(l => l.trim().startsWith('ATIVIDADES')); let a = null;
      for (const l of (ia >= 0 ? b.slice(ia + 1) : [])) {
        const x = AT.exec(l);
        if (x) {
          const [, cod, data, rest] = x;
          const mq = /\s{2,}(\d+(?:[.,]\d+)?\s+[A-Z]{1,4}|\d\d:\d\d)\s+(?:(\d[\d.]*,\d\d)\s+)?(\d[\d.]*,\d\d)\s*$/.exec(rest);
          const vals = rest.match(/\d[\d.]*,\d\d/g) || [];
          let desc, q = '', unit = null, tot;
          if (mq) { desc = rest.slice(0, mq.index).trim(); q = mq[1].trim(); unit = mq[2] ? num(mq[2]) : null; tot = num(mq[3]); }
          else { desc = rest.replace(/\s+(\d[\d.]*,\d\d)(\s+\d[\d.]*,\d\d)*\s*$/, '').trim(); tot = vals.length ? num(vals[vals.length - 1]) : 0; }
          a = {cod, data, hora: '', desc, qtd: q, unit, det: '', total: tot}; o.atividades.push(a); continue;
        }
        const s = l.trim();
        if (s.startsWith('Total:')) { const v = s.match(/\d[\d.]*,\d\d/g); o.total = v ? num(v[v.length - 1]) : 0; continue; }
        if (!s || !a) continue;
        if (/^\d\d:\d\d$/.test(s)) a.hora = s; else a.det = (a.det + ' ' + s).trim();
      }
      return o;
    }).filter(o => o.os);
  }
  // Colaboradores em PDF: Matrícula | Nome | Cargo | Celular
  function parseColabPdf(paginas) {
    const out = [];
    for (const P of paginas) for (const l of P) {
      const s = l.trim(); if (!/^\d{1,9}\s/.test(s)) continue;
      let p = s.split(/\s{3,}/);
      if (p.length < 3) { const m = /^(\d+)\s+(.+?)\s+((?:T[EÉ]CNICO|AUXILIAR|ASSIST|ANALISTA|ELETRICISTA|ENCARREGADO|SUPERVISOR|COORDENADOR|GERENTE|PEDREIRO|PINTOR|SERRALHEIRO|MARCENEIRO|AJUDANTE|MOTORISTA|ENCANADOR)\S*(?:\s+\S+)*)$/i.exec(s); if (m) p = [m[1], m[2], m[3]]; }
      if (p.length >= 2 && /^\d+$/.test(p[0].trim())) out.push({matricula: p[0].trim(), nome: p[1].trim(), cargo: (p[2] || '').trim(), celular: (p[3] || '').trim()});
    }
    return out;
  }

  // ---------- planilhas ----------
  function lerPlanilha(XLSX, wb) {
    for (const nome of wb.SheetNames) {
      const rows = XLSX.utils.sheet_to_json(wb.Sheets[nome], {header: 1, raw: false, defval: ''});
      for (let i = 0; i < Math.min(rows.length, 15); i++) {
        const h = rows[i].map(nrm);
        const iOS = h.indexOf('OS'), iSit = h.findIndex(c => c.startsWith('SITUA')), iEq = h.findIndex(c => c.startsWith('EQUIPAMENTO'));
        if (iOS >= 0 && iEq >= 0 && iSit >= 0) {
          const col = re => h.findIndex(c => re.test(c));
          const iCod = col(/^CODIGO/), iTp = col(/^TIPO/), iAb = col(/ABERTURA/), iFe = col(/FECHAMENTO/);
          const os = rows.slice(i + 1).filter(r => String(r[iOS]).trim()).map(r => {
            const eq = String(r[iEq] || '').split(/\r?\n/).map(x => x.trim()).filter(Boolean);
            const st = String(r[iSit] || '').trim().toUpperCase();
            return {os: String(r[iOS]).trim(), setor_cod: String(r[iCod] || '').trim(), equipamento: eq.length > 1 ? eq[0] : '', setor: eq[eq.length - 1] || '',
              tipo: String(r[iTp] || '').trim(), status: st === 'F' ? 'Fechada' : st === 'P' ? 'Pendente' : st === 'A' ? 'Aberta' : st === 'C' ? 'Cancelada' : st,
              aberta_em: dataCel(r[iAb]), fechada_em: iFe >= 0 ? dataCel(r[iFe]) : '', atividades: [], fonte: 'planilha'};
          });
          const fech = os.filter(o => o.status === 'Fechada').length;
          return {tipo: fech > os.length / 2 ? 'os_fechadas' : 'os_abertas', dados: os};
        }
        const iMat = h.findIndex(c => c.startsWith('MATRICULA')), iNome = h.indexOf('NOME');
        if (iMat >= 0 && iNome >= 0) {
          const iCg = h.findIndex(c => c.startsWith('CARGO') || c.startsWith('FUNCAO')), iCel = h.findIndex(c => c.startsWith('CELULAR')), iSt = h.findIndex(c => c.startsWith('SITUA'));
          const dados = rows.slice(i + 1).filter(r => String(r[iNome]).trim()).map(r => ({matricula: String(r[iMat]).trim(), nome: String(r[iNome]).trim(), cargo: iCg >= 0 ? String(r[iCg]).trim() : '', celular: iCel >= 0 ? String(r[iCel]).trim() : '', situacao: iSt >= 0 ? String(r[iSt]).trim() : ''}));
          return {tipo: 'colaboradores', dados};
        }
      }
    }
    return null;
  }
  function dataCel(v) {
    const s = String(v ?? '').trim(); if (!s) return '';
    let m = /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})(.*)$/.exec(s);
    if (m) { const y = m[3].length === 2 ? '20' + m[3] : m[3]; return `${m[1].padStart(2, '0')}/${m[2].padStart(2, '0')}/${y}${m[4] ? ' ' + m[4].trim() : ''}`.trim(); }
    m = /^(\d{4})-(\d\d)-(\d\d)/.exec(s); return m ? `${m[3]}/${m[2]}/${m[1]}` : s;
  }

  // ---------- classificação ----------
  const SERV = [
    ['Ar-condicionado / refrigeração', /AR.?CONDICION|\bSPLIT|SPLITAO|REFRIGER|CORTINA DE AR|NAO (ESTA )?GELA|\bGELA(NDO)?\b|CLIMATIZ|EXAUST|\bACD\b|\bAR\b|EVAPORADOR|CONDENSADOR/],
    ['Fachada e comunicação visual', /FACHADA|\bACM\b|LETREIRO|LUMINOSO|\bLETRAS?\b|ADESIV|TOTEM|NOME ESPOSENDE|COMUNICACAO VISUAL|\bLONA\b|BANNER|PLACA DE/],
    ['Iluminação', /LAMPADA|LUMINARIA|PLAFON|\bSPOTS?\b|CANHAO|REFLETOR|ILUMINA|\bLEDS?\b|TRILHO ELETRIF|QUEIMAD|ARANDELA/],
    ['Serralheria / porta de aço', /PORTA DE ACO|PORTA DE ENROLAR|ENROLAR|SERRALH|\bGRADES?\b|PORTAO|\bSOLDA|METALON|CORTINA DE ACO/],
    ['Portas, vitrines e fechaduras', /FECHADURA|VITRINE|\bVIDROS?\b|ESPELHO|DOBRADICA|PUXADOR|MACANETA|PROVADOR|\bPORTAS?\b|TRINCO|\bCHAVES?\b|FERROLHO|CADEADO/],
    ['Infiltração / telhado', /INFILTRA|GOTEIRA|TELHADO|\bTELHAS?\b|\bCALHAS?\b|CHOVE|CHUVA|IMPERMEAB|MOFO|UMIDADE/],
    ['Hidráulica / louças', /VAZAMENTO|VAZANDO|TORNEIRA|DESCARGA|\bVASO|SANITARI|\bPIAS?\b|\bCANOS?\b|ENCANA|ENTUP|HIDRAUL|CAIXA D|MICTORIO|\bAGUA\b|ESGOTO|RALO|BEBEDOURO/],
    ['Piso / revestimento', /\bPISOS?\b|PORCELANATO|CERAMICA|REVESTIMENTO|REJUNTE|RODAPE|CARPETE|TAPETE|VINILICO/],
    ['Pintura', /PINTUR|PINTAR|\bTINTA|RETOQUE/],
    ['Expositores e carrinhos (BRT)', /CARRINHO|EXPOSITOR|CANALETAD|GANCHO|\bBRT\b|\bARARAS?\b|PRATELEIRA|INJETAD|GONDOLA|\bCESTOS?\b|MANEQUIM|PAREDAO/],
    ['Cadeiras e equipamentos', /CADEIRA|LONGARINA|\bBANCOS?\b|BANQUETA|MICRO.?ONDAS|GELADEIRA|FRIGOBAR|VENTILADOR|ESCADA DE ALUMINIO|\bMESAS?\b|CAFETEIRA|IMPRESSORA/],
    ['Marcenaria / móveis', /MOVEIS?\b|BALCAO|ARMARIO|\bPDV|CHECK.?OUT|GAVETA|\bMDF\b|MADEIRA|MARCENAR|ESTANTE|\bCAIXA\b.*\bPDV/],
    ['Civil (parede, teto, escada, gesso)', /PAREDE|\bTETO|\bFORRO|GESSO|DRYWALL|REBOCO|RACHADUR|ALVENARIA|DEGRAU|ESCADA|BURACO|CIVIL|ALAMBRADO|MURO/],
    ['Elétrica (tomada, fiação, disjuntor)', /TOMADA|DISJUNTOR|FIACAO|\bFIOS?\b|CURTO|ENERGIA|ELETRIC|QUADRO|SEM LUZ|DESARM|\bCABOS?\b|INTERRUPTOR|GERADOR|NOBREAK|ESTABILIZADOR/]
  ];
  function servico(o) {
    const oc = (o.atividades || []).filter(a => a.cod === 'OC').map(a => a.desc + ' ' + a.det).join(' ');
    const t = nrm([o.reclamacao, oc, o.equipamento].join(' '));
    for (const [k, re] of SERV) if (re.test(t)) return k;
    const of = nrm(o.oficina);
    if (of === 'REFRIGERACAO') return 'Ar-condicionado / refrigeração';
    if (of === 'ELETRICA') return 'Elétrica (tomada, fiação, disjuntor)';
    return 'Outros';
  }
  function lojaDe(o) {
    const m = /LOJA\s*0*(\d{1,3})\b/i.exec([o.setor, o.setor_cod, o.requisitante, o.equipamento].join(' | '));
    const n = m ? Number(m[1]) : null, setor = String(o.setor || o.setor_cod || '').trim(), req = String(o.requisitante || '').trim();
    if (!n) return {n: null, cod: '', loja: setor || req || 'sem setor'};
    const sp = setor.split(' - '), base = /^LOJA/i.test(req) ? req : sp.length >= 3 ? sp.slice(0, -1).join(' - ') : setor;
    const resto = base.replace(/^LOJA\s*0*\d+\s*-?\s*/i, '').trim();
    return {n, cod: String(900 + n), loja: `${900 + n} - LOJA ${String(n).padStart(2, '0')}${resto ? ' - ' + resto : ''}`};
  }
  // famílias de material: preço pelas OS fechadas (MT) ou pela carteira anterior (cupons)
  const FAM = [
    ['Plafon 24W', /PLAFON.{0,15}24|24\s*W?.{0,10}PLAFON/],
    ['Plafon 18W', /PLAFON.{0,15}18|18\s*W?.{0,10}PLAFON/],
    ['Plafon', /PLAFON/],
    ['Spot (canhão)', /\bSPOTS?\b|CANHAO/],
    ['Luminária linear LED', /LUMINARIA|LINEAR|\bSLIM\b/],
    ['Lâmpada tubular LED', /TUBULAR|LAMPADAS? (DE )?LED|LAMPADAS? T(5|8|10)\b|LAMPADAS? (FLUORESCENTE|TUBO)/],
    ['Trilho eletrificado', /TRILHO ELETRIF/],
    ['Refletor', /REFLETOR/],
    ['Lâmpada', /LAMPADA/],
    ['Tinta', /\bTINTA/],
    ['Cadeira', /CADEIRA/],
    ['Móvel PDV', /MOVEL PDV|\bPDV\b.{0,10}MADEIRA/],
    ['Assento sanitário', /ASSENTO/],
    ['Fechadura', /FECHADURA/],
    ['Porcelanato', /PORCELANATO/],
    ['Fluido limpeza do ar', /FLUIDO|LIMPA.{0,6}(AR|SPLIT)/],
    ['BRT', /\bBRT\b|CANALETAD|GANCHO/]
  ];
  const famDe = t => { t = nrm(t); const f = FAM.find(f => f[1].test(t)); return f ? f[0] : null; };
  function qtdAntes(t, re) {
    const m = re.exec(t); if (!m) return null;
    const antes = t.slice(Math.max(0, m.index - 14), m.index);
    if (/LOJA\s*\d*\D*$/.test(antes)) return 1;
    const q = /(\d{1,2})\s*(?:UN\w*|PC\w*|PECAS?|X)?\s*(?:DE\s+|DO\s+|DA\s+)?\S{0,10}\s*$/.exec(antes);
    const n = q ? Number(q[1]) : 1; return n > 0 && n <= 40 ? n : 1;
  }
  // feriados (nacionais, Pernambuco e Recife) com Páscoa calculada
  function feriados(ano) {
    const a = ano % 19, b = Math.floor(ano / 100), c = ano % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3),
      h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451),
      mes = Math.floor((h + l - 7 * m + 114) / 31), dia = ((h + l - 7 * m + 114) % 31) + 1, pas = new Date(ano, mes - 1, dia);
    const mv = (n, nome) => { const x = new Date(pas); x.setDate(x.getDate() + n); return [iso(x), nome]; };
    const fx = [['01-01', 'Confraternização'], ['03-06', 'Revolução Pernambucana'], ['04-21', 'Tiradentes'], ['05-01', 'Dia do Trabalho'], ['06-24', 'São João'], ['07-16', 'N. Sra. do Carmo (Recife)'],
      ['09-07', 'Independência'], ['10-12', 'N. Sra. Aparecida'], ['11-02', 'Finados'], ['11-15', 'Proclamação da República'], ['11-20', 'Consciência Negra'], ['12-08', 'N. Sra. da Conceição (Recife)'], ['12-25', 'Natal']];
    return new Map([...fx.map(([md, n]) => [ano + '-' + md, n]), mv(-48, 'Carnaval'), mv(-47, 'Carnaval'), mv(-2, 'Sexta-feira Santa'), mv(60, 'Corpus Christi')]);
  }
  const FER = {}; const feriado = d => { const y = d.getFullYear(); return (FER[y] ||= feriados(y)).get(iso(d)) || null; };

  // ---------- registro enxuto de cada OS (o que a carteira usa e o que fica guardado para refazer depois) ----------
  function enxuta(o) {
    const L = lojaDe(o), A = o.atividades || [];
    const pe = A.filter(a => a.cod === 'PE').map(a => ({d: dt(a.data + ' ' + (a.hora || '00:00')), a})).sort((x, y) => (y.d || 0) - (x.d || 0))[0];
    const mo = A.filter(a => a.cod === 'MO').map(a => { const ini = dt(a.data + ' ' + (a.hora || '00:00')), fm = /ate às (\d\d\/\d\d\/\d{4} \d\d:\d\d)/i.exec(a.det || '');
      return [a.desc.trim(), ini ? br(ini) + ' ' + String(ini.getHours()).padStart(2, '0') + ':' + String(ini.getMinutes()).padStart(2, '0') : a.data, fm ? fm[1] : '', r2(horas(a.qtd))]; });
    const mt = A.filter(a => a.cod === 'MT').map(a => { const q = num((/^[\d.,]+/.exec(a.qtd) || [''])[0]) || 1; return [a.desc.replace(/^\d+\s*-\s*/, '').trim(), q, a.unit != null ? a.unit : r2(a.total / q), a.total]; });
    const se = A.filter(a => a.cod === 'SE').map(a => [a.desc.trim(), a.total, /Orçamento Não Necessário/i.test(a.det || '') ? 'nao_necessario' : /aprovad/i.test(a.det || '') ? 'aprovado' : '']);
    return {os: o.os, status: o.status || '', tipo_os: o.tipo || '', oficina: o.oficina || '—', prioridade: (o.prioridade || '').toUpperCase() || '—', setor: o.setor || o.setor_cod || '',
      loja: L.loja, loja_cod: L.cod, aberta_em: o.aberta_em || '', fechada_em: o.fechada_em || '', responsavel: o.responsavel || '', reclamacao: (o.reclamacao || '').slice(0, 400),
      observacao: (o.observacao || '').slice(0, 300), avaliacao: o.avaliacao || '', servico: servico(o), externa: /Externa/i.test(o.tipo || '') || se.length > 0,
      pendencia: pe ? pe.a.desc : (o.fonte === 'planilha' ? '(planilha: sem pendência)' : 'sem pendência lançada'),
      finalizada: !!(pe && /FINALIZAD/.test(nrm(pe.a.desc))) || A.some(a => a.cod === 'SO'), prestador: se.map(s => s[0]).filter(Boolean)[0] || '', se, mo, mt,
      total: o.total || soma(A.map(a => a.total)), fonte: o.fonte || 'pdf'};
  }
  const CAMPOS = ['os', 'status', 'tipo_os', 'oficina', 'prioridade', 'setor', 'loja', 'loja_cod', 'aberta_em', 'fechada_em', 'responsavel', 'reclamacao', 'observacao', 'avaliacao', 'servico', 'externa', 'pendencia', 'finalizada', 'prestador', 'se', 'mo', 'mt', 'total', 'fonte'];
  // junta PDF e planilha da mesma lista: o PDF manda; a planilha completa o que faltar
  function juntar(pdf, pl) {
    const m = new Map((pdf || []).map(o => [String(o.os), o]));
    for (const o of (pl || [])) if (!m.has(String(o.os))) m.set(String(o.os), o);
    return [...m.values()];
  }

  // ---------- monta a carteira ----------
  // ent: {abertas_pdf, abertas_pl, fechadas_pdf, fechadas_pl, colaboradores, snapshot (aaaa-mm-dd), fontes[]}; ant = payload anterior (ou null)
  function montar(ent, ant) {
    ant = ant && ant.tipo === 'carteira_os' ? ant : null;
    const antV2 = ant && ant.versao >= VERSAO;
    let A = (ent.abertas_pdf || ent.abertas_pl) ? juntar(ent.abertas_pdf, ent.abertas_pl).filter(o => o.status !== 'Fechada' && o.status !== 'Cancelada').map(enxuta) : (antV2 ? ant.os.map(x => Object.fromEntries(CAMPOS.map(k => [k, x[k]]))) : null);
    if (!A) throw new Error('falta a lista de OS abertas (PDF ou planilha) — a carteira anterior foi feita na versão antiga e não dá para reaproveitar');
    let F = (ent.fechadas_pdf || ent.fechadas_pl) ? juntar(ent.fechadas_pdf, ent.fechadas_pl).filter(o => !o.status || o.status === 'Fechada').map(enxuta) : (antV2 ? (ant.fechadas || []).map(o => ({se: [], mo: [], mt: [], reclamacao: '', observacao: '', avaliacao: '', prestador: '', externa: false, ...o})) : []);
    const C = ent.colaboradores || (ant && ant.colaboradores) || null;
    const snap = ent.snapshot || (ant && ant.snapshot) || iso(new Date()), hoje = dt(snap.split('-').reverse().join('/'));
    const fontes = [...new Set([...(ent.fontes || []), ...(!(ent.abertas_pdf || ent.abertas_pl) && ant ? ['abertas da carteira de ' + br(dt(ant.snapshot.split('-').reverse().join('/')))] : []),
      ...(!(ent.fechadas_pdf || ent.fechadas_pl) && antV2 && F.length ? ['fechadas da carteira anterior'] : [])])];
    const colab = C ? new Map(C.map(c => [nrm(c.nome), c])) : null;
    const naEquipe = nome => { if (!colab) return '?'; const n = nrm(nome); if (colab.has(n)) return 'sim';
      for (const k of colab.keys()) if (k.length > 6 && (k.startsWith(n) || n.startsWith(k))) return 'sim'; return 'NÃO'; };

    // referência herdada (deslocamento por visita, estacionamento, cidade/base, preços de cupom, pernoite)
    const ref = antV2 && ant.ref ? JSON.parse(JSON.stringify(ant.ref)) : {visita: {}, estac: {}, cidade: {}, precos: {}, pernoite: []};
    if (ant && !antV2) {
      for (const x of (ant.os || [])) { const c = String(x.loja_cod || ''); if (!c) continue; ref.visita[c] = r2((ref.visita[c] || 0) + (Number(x.desloc) || 0)); if (x.estac) ref.estac[c] = Math.max(ref.estac[c] || 0, Number(x.estac) || 0); }
      for (const l of ((ant.resumo || {}).lojas || [])) ref.cidade[String(l.cod)] = {cidade: l.cidade || '', base: l.base || ''};
      for (const p of ((ant.resumo || {}).precos_base || [])) { const f = famDe(p.chave); if (f && !ref.precos[f]) ref.precos[f] = {preco: p.preco, fonte: p.fonte}; }
      ref.pernoite = (((ant.resumo || {}).custo || {}).pernoite) || [];
    }

    // ----- base das fechadas -----
    const porTipo = {};
    F.forEach(o => { o.dprazo = dias(dt(o.aberta_em), dt(o.fechada_em)); o.h = soma(o.mo.map(m => m[3])); o.mat = soma(o.mt.map(m => m[3])); o.prest = soma(o.se.map(s => s[1])); (porTipo[o.servico] ||= []).push(o); });
    const base_tipo = Object.fromEntries(Object.entries(porTipo).map(([k, L]) => { const comMat = L.filter(o => o.mat > 0), ext = L.filter(o => o.externa), extV = ext.filter(o => o.prest > 0);
      return [k, {n: L.length, prazo_mediano: mediana(L.map(o => o.dprazo)), horas_medianas: mediana(L.filter(o => o.h > 0).map(o => o.h)), pct_material: Math.round(comMat.length / L.length * 100),
        material_mediano: mediana(comMat.map(o => o.mat)), pct_externo: Math.round(ext.length / L.length * 100), prestador_mediano: mediana(extV.map(o => o.prest))}]; }));
    const fd = F.map(o => dt(o.fechada_em)).filter(Boolean).sort((a, b) => a - b);
    const fechadas = {total: F.length, periodo: fd.length ? br(fd[0]) + ' a ' + br(fd[fd.length - 1]) : '—', os_com_material: F.filter(o => o.mat > 0).length, material_lancado: r2(soma(F.map(o => o.mat))),
      os_externas: F.filter(o => o.externa).length, externas_com_valor: F.filter(o => o.externa && o.prest > 0).length, prestador_lancado: r2(soma(F.map(o => o.prest)))};

    // preços de material lançados nas fechadas
    const porItem = {};
    F.forEach(o => o.mt.forEach(([item, q, u, t]) => (porItem[item] ||= []).push({q, u, t})));
    const precos_mt = Object.entries(porItem).map(([item, L]) => { const us = L.map(x => x.u).filter(u => u > 0); if (!us.length) return null; const mn = Math.min(...us);
      return {item, n: L.length, min: mn, max: Math.max(...us), mediana: mediana(us), gasto: r2(soma(L.map(x => x.t))), economia_no_menor: Math.max(0, r2(soma(L.map(x => x.q * x.u)) - soma(L.map(x => x.q * mn))))}; })
      .filter(x => x && x.max > x.min).sort((a, b) => b.gasto - a.gasto);
    const precoFam = {};
    F.forEach(o => o.mt.forEach(([item, q, u]) => { const f = famDe(item); if (f && u > 0) (precoFam[f] ||= []).push(u); }));
    const precos = {};
    for (const [f] of FAM) { if (precoFam[f]) precos[f] = {preco: r2(mediana(precoFam[f])), fonte: `mediana de ${precoFam[f].length} lançamento(s) nas OS fechadas`}; else if (ref.precos[f]) precos[f] = ref.precos[f]; }
    ref.precos = Object.fromEntries(Object.entries(precos));

    // ----- OS abertas: idade, custo previsto e alertas -----
    const fechPorLoja = {}; F.forEach(o => { if (o.loja_cod) (fechPorLoja[o.loja_cod] ||= []).push(o); });
    const tokens = s => new Set(nrm(s).split(/[^A-Z0-9]+/).filter(w => w.length >= 4));
    const parecido = (a, b) => { const A1 = tokens(a), B1 = tokens(b); if (!A1.size || !B1.size) return 0; let i = 0; A1.forEach(w => B1.has(w) && i++); return i / Math.min(A1.size, B1.size); };
    const internasLoja = {}; A.forEach(o => { if (o.loja_cod && !o.externa) internasLoja[o.loja_cod] = (internasLoja[o.loja_cod] || 0) + 1; });
    const retrabalho = [], duplicadas = [];
    const L = A.map(b => {
      const ab = dt(b.aberta_em), x = {...b};
      x.dias = Math.max(0, dias(ab, hoje) ?? 0);
      x.aberta_em = b.aberta_em;
      // custo previsto
      const t = nrm(b.reclamacao), itens = [];
      for (const [f, re] of FAM) { if (!precos[f] || itens.some(i => i.fam === f || (f === 'Plafon' && /Plafon/.test(i.fam)) || (f === 'Lâmpada' && /Lâmpada|Plafon|Spot|Luminária/.test(i.fam)))) continue;
        if (re.test(t)) itens.push({fam: f, item: f, qtd: qtdAntes(t, re) || 1, preco: precos[f].preco}); }
      const bt = base_tipo[b.servico] || {};
      x.material_itens = itens.map(({item, qtd, preco}) => ({item, qtd, preco}));
      x.material = r2(soma(itens.map(i => i.qtd * i.preco)));
      if (!itens.length && bt.material_mediano && bt.pct_material >= 25) x.material = r2(bt.material_mediano);
      x.prestador_estimado = b.externa ? r2(soma(b.se.map(s => s[1])) || bt.prestador_mediano || 0) : 0;
      x.desloc = !b.externa && b.loja_cod && ref.visita[b.loja_cod] ? r2(ref.visita[b.loja_cod] / (internasLoja[b.loja_cod] || 1)) : 0;
      x.estac = !b.externa && b.loja_cod && ref.estac[b.loja_cod] ? r2(ref.estac[b.loja_cod] / (internasLoja[b.loja_cod] || 1)) : 0;
      x.horas_previstas = b.externa ? 0 : r2(bt.horas_medianas || 0);
      x.custo_previsto = r2(x.material + x.prestador_estimado + x.desloc + x.estac);
      x.sem_preco = (b.externa && !x.prestador_estimado) || (!itens.length && !x.material && !b.externa && bt.pct_material >= 25);
      x.confianca = itens.length ? 'média: material citado na reclamação' : x.material ? 'baixa: mediana do material nas fechadas do mesmo serviço' : b.externa ? (x.prestador_estimado ? 'baixa: mediana dos prestadores do mesmo serviço' : 'sem preço: pedir orçamento') : 'só deslocamento e mão de obra';
      // alertas
      const al = [];
      if (!b.responsavel) al.push('Sem responsável');
      if (b.prioridade === 'ALTA' && x.dias > 15) al.push('Prioridade alta parada há mais de 15 dias');
      if (x.dias > 90) al.push('Aberta há mais de 90 dias');
      if (b.finalizada) al.push('Atendida e não baixada');
      if (b.externa && !soma(b.se.map(s => s[1])) && !b.se.some(s => s[2] === 'nao_necessario')) al.push('Prestador sem orçamento');
      if (/APROVACAO/.test(nrm(b.pendencia)) && x.dias > 15) al.push('Aguardando aprovação há mais de 15 dias');
      const fora = b.mo.filter(m => naEquipe(m[0]) === 'NÃO').map(m => m[0]); if (fora.length) al.push('Executor fora do cadastro');
      // retrabalho: fechada da mesma loja e do mesmo serviço até 30 dias antes da abertura
      const ret = b.loja_cod && b.servico !== 'Outros' ? (fechPorLoja[b.loja_cod] || []).filter(f => f.servico === b.servico && f.os !== b.os).map(f => ({f, d: dias(dt(f.fechada_em), ab)})).filter(r => r.d != null && r.d >= 0 && r.d <= 30 && parecido(b.reclamacao, r.f.reclamacao) >= 0.25).sort((p, q) => p.d - q.d)[0] : null;
      if (ret) { al.push('Possível retrabalho'); retrabalho.push({aberta: b.os, aberta_em: String(b.aberta_em).slice(0, 10), loja: b.loja, servico: b.servico, fechada: ret.f.os, fechada_em: String(ret.f.fechada_em).slice(0, 10), dias: ret.d, texto: (b.reclamacao || '').slice(0, 140)}); }
      x.alertas = al; x.executores = [...new Set(b.mo.map(m => m[0]))];
      return x;
    });
    // duplicadas entre as abertas: mesma loja e serviço, reclamação parecida, abertas com até 20 dias de diferença
    const porLojaA = {}; L.forEach(x => x.loja_cod && (porLojaA[x.loja_cod] ||= []).push(x));
    Object.values(porLojaA).forEach(G => { for (let i = 0; i < G.length; i++) for (let j = i + 1; j < G.length; j++) { const a = G[i], b = G[j];
      if (a.servico !== b.servico) continue; const d = Math.abs(dias(dt(a.aberta_em), dt(b.aberta_em)) ?? 999);
      if (d <= 20 && parecido(a.reclamacao, b.reclamacao) >= 0.6) { duplicadas.push([a.os, b.os]); [a, b].forEach(x => x.alertas.includes('Possível duplicada') || x.alertas.push('Possível duplicada')); } } });

    // ----- equipe e agenda (OS fechadas + abertas com mão de obra) -----
    const todas = [...F, ...A.filter(o => o.mo.length)];
    const ex = {};
    todas.forEach(o => o.mo.forEach(([nome, , , h]) => { const e = ex[nome] ||= {nome, horas: 0, os: new Set(), lojas: new Set()}; e.horas += h; e.os.add(o.os); if (o.loja_cod) e.lojas.add(o.loja_cod); }));
    const executores = Object.values(ex).map(e => { const c = colab ? (colab.get(nrm(e.nome)) || [...colab.values()].find(v => nrm(v.nome).length > 6 && (nrm(v.nome).startsWith(nrm(e.nome)) || nrm(e.nome).startsWith(nrm(v.nome))))) : null;
      return {nome: e.nome, funcao: c ? c.cargo : '', matricula: c ? c.matricula : '', cadastro: naEquipe(e.nome), horas: r2(e.horas), os: e.os.size, lojas: e.lojas.size}; }).sort((a, b) => b.horas - a.horas);
    const agenda = {};
    todas.forEach(o => o.mo.forEach(([nome, ini, fim, h]) => { const i = dt(ini); let f = dt(fim);
      if (i && !f && h) f = new Date(+i + h * 36e5); if (i && f) (agenda[nome] ||= []).push({os: o.os, loja: o.loja_cod ? String(o.loja_cod - 900).padStart(2, '0') : (o.setor || '').slice(0, 20), cod: o.loja_cod, i, f, h}); }));
    const imposs = [], fer = [];
    Object.entries(agenda).forEach(([p, L2]) => { L2.sort((a, b) => a.i - b.i);
      for (let k = 1; k < L2.length; k++) { const a = L2[k - 1], b = L2[k];
        if (a.os !== b.os && a.cod && b.cod && a.cod !== b.cod && iso(a.i) === iso(b.i) && (b.i - a.f) / 36e5 < 0.25) imposs.push({pessoa: p, os_a: a.os, loja_a: a.loja, fim_a: brH(a.f), os_b: b.os, loja_b: b.loja, ini_b: brH(b.i), intervalo_h: r2((b.i - a.f) / 36e5), viagem_h: null}); }
      const vistos = new Set(); L2.forEach(a => { const n = feriado(a.i), k = a.os + '|' + iso(a.i); if (n && !vistos.has(k)) { vistos.add(k); fer.push({pessoa: p, os: a.os, loja: a.loja, data: br(a.i), feriado: n, horas: a.h}); } }); });
    imposs.sort((a, b) => a.intervalo_h - b.intervalo_h);

    // ----- prestadores -----
    const pr = {};
    const somaPr = (o, aberta) => { const vistos = new Set(); o.se.forEach(([nome, v]) => { if (!nome) return; const p = pr[nome] ||= {nome, fechadas: 0, abertas: 0, com_valor: 0, valor: 0, sem_orcamento: 0, nao_resolvido: 0, lojas: new Set()};
      if (!vistos.has(nome)) { vistos.add(nome); aberta ? p.abertas++ : p.fechadas++; if (!aberta && /RUIM|REGULAR/.test(nrm(o.avaliacao))) p.nao_resolvido++; if (o.loja_cod) p.lojas.add(o.loja_cod); }
      if (v > 0) { p.com_valor++; p.valor = r2(p.valor + v); } else p.sem_orcamento++; }); };
    F.forEach(o => somaPr(o, false)); A.forEach(o => somaPr(o, true));
    const prestadores = Object.values(pr).map(p => ({...p, lojas: [...p.lojas]})).sort((a, b) => (b.fechadas + b.abertas) - (a.fechadas + a.abertas));
    const nao_resolvidas = F.filter(o => /RUIM|REGULAR/.test(nrm(o.avaliacao))).map(o => ({avaliacao: o.avaliacao, os: o.os, fechada: String(o.fechada_em).slice(0, 10), loja: o.loja, servico: o.servico, prestador: o.prestador, texto: (o.observacao || o.reclamacao || '').slice(-180)}));

    // ----- resumo -----
    const cnt = f => L.reduce((m, x) => { const k = f(x); if (k) m[k] = (m[k] || 0) + 1; return m; }, {});
    const faixa = cnt(x => x.dias <= 15 ? '0–15 dias' : x.dias <= 30 ? '16–30 dias' : x.dias <= 60 ? '31–60 dias' : x.dias <= 90 ? '61–90 dias' : 'mais de 90 dias');
    const alertas = {}; L.forEach(x => x.alertas.forEach(a => alertas[a] = (alertas[a] || 0) + 1));
    const lojas = Object.entries(porLojaA).map(([cod, G]) => ({cod, loja: G[0].loja, cidade: (ref.cidade[cod] || {}).cidade || '', base: (ref.cidade[cod] || {}).base || '', os: G.length,
      mais60: G.filter(x => x.dias > 60).length, idade_media: r2(soma(G.map(x => x.dias)) / G.length), custo: r2(soma(G.map(x => x.custo_previsto))), alta: G.filter(x => x.prioridade === 'ALTA').length}))
      .sort((a, b) => b.os - a.os || b.alta - a.alta);
    const custo = {total: r2(soma(L.map(x => x.custo_previsto))), desloc: r2(soma(L.map(x => x.desloc))), material: r2(soma(L.map(x => x.material))), prestador: r2(soma(L.map(x => x.prestador_estimado))),
      estac: r2(soma(L.map(x => x.estac))), horas: r2(soma(L.map(x => x.horas_previstas))), sem_preco: L.filter(x => x.sem_preco).length, pernoite: ref.pernoite || [],
      sem_deslocamento: !Object.keys(ref.visita || {}).length};
    const resumo = {fonte: fontes.join(' + ') || 'Globalthings', total: L.length, status: cnt(x => x.status || 'Aberta'), idade_mediana: mediana(L.map(x => x.dias)) || 0, faixa,
      oficina: cnt(x => x.oficina), servico: cnt(x => x.servico), pendencia: Object.entries(cnt(x => x.pendencia)).sort((a, b) => b[1] - a[1]).slice(0, 12), alertas,
      sem_responsavel: L.filter(x => !x.responsavel).length, custo,
      precos_base: Object.entries(precos).map(([chave, v]) => ({chave, preco: v.preco, fonte: v.fonte})),
      cruzamento: [], prestadores, executores, base_tipo, fechadas, precos_mt: precos_mt.slice(0, 40), nao_resolvidas, imposs: imposs.slice(0, 200), feriado: fer.slice(0, 200),
      retrabalho, duplicadas, lojas, colaboradores: C ? C.length : 0};
    // fechadas guardadas enxutas (sem campos calculados)
    const Fg = F.map(({dprazo, h, mat, prest, ...o}) => { o.reclamacao = (o.reclamacao || '').slice(0, 160); o.observacao = (o.observacao || '').slice(0, 120); Object.keys(o).forEach(k => (o[k] === '' || (Array.isArray(o[k]) && !o[k].length) || o[k] === false) && delete o[k]); return o; });
    return {tipo: 'carteira_os', versao: VERSAO, snapshot: snap, resumo, os: L.sort((a, b) => (b.prioridade === 'ALTA') - (a.prioridade === 'ALTA') || b.dias - a.dias), fechadas: Fg,
      colaboradores: C, ref, gerado_em: new Date().toISOString()};
  }

  return {VERSAO, linhasPdf, tipoPdf, dataPdf, parseOS, parseColabPdf, lerPlanilha, montar, nrm, dt, iso, br, servico, famDe};
})();
if (typeof module !== 'undefined') module.exports = CarteiraOS;
