// Leitor do PDF "Despesas por Usuários" do VExpenses e auditoria automática do relatório.
// Roda no navegador (pdf.js) e no Node (testes). Nada sai do computador: o PDF é lido aqui e só o resultado vai para o Supabase.
(function (raiz) {
  'use strict';

  const num = s => Number(String(s).replace(/\./g, '').replace(',', '.')) || 0;
  const norm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();
  const iso = d => { const m = /^(\d\d)\/(\d\d)\/(\d{4})/.exec(d || ''); return m ? `${m[3]}-${m[2]}-${m[1]}` : null; };
  const titulo = s => String(s || '').toLowerCase().replace(/(^|\s)(\S)/g, (a, b, c) => b + c.toUpperCase()).replace(/\b(De|Da|Do|Dos|Das|E)\b/g, w => w.toLowerCase());
  const dias = (a, b) => (new Date(iso(b)) - new Date(iso(a))) / 864e5;
  const brl = v => Number(v || 0).toLocaleString('pt-BR', {style: 'currency', currency: 'BRL'});
  const ORDEM = {OK: 0, Baixo: 1, 'Médio': 2, Alto: 3};

  // ---------- 1. PDF -> linhas por página ----------
  // impressão digital da foto (dHash 64 bits): a mesma foto, mesmo em outro PDF, dá o mesmo código
  function dhash(im) {
    const W = im.width, H = im.height, d = im.data, c = im.kind === 2 ? 3 : im.kind === 3 ? 4 : 0;
    if (!d || !c || !W || !H) return '';
    const cinza = (cx, cy) => { let s = 0, n = 0;   // média de 4x4 pontos dentro da célula
      for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) {
        const x = Math.min(W - 1, Math.floor((cx + (a + .5) / 4) * W / 9)), y = Math.min(H - 1, Math.floor((cy + (b + .5) / 4) * H / 8)), i = (y * W + x) * c;
        s += d[i] * .299 + d[i + 1] * .587 + d[i + 2] * .114; n++; }
      return s / n; };
    let h = '', nib = 0, k = 0;
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { nib = nib * 2 + (cinza(x, y) > cinza(x + 1, y) ? 1 : 0); if (++k % 4 === 0) { h += nib.toString(16); nib = 0; } }
    return h;
  }
  const hamming = (a, b) => { if (!a || !b || a.length !== b.length) return 99; let n = 0; for (let i = 0; i < a.length; i++) { let x = parseInt(a[i], 16) ^ parseInt(b[i], 16); while (x) { n += x & 1; x >>= 1; } } return n; };
  const mult = (m, n) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];

  // ---------- 1. PDF -> linhas por página + fotos dos comprovantes ----------
  // As fotos são as imagens RGB sem transparência (JPEG do celular); molduras e fundos do layout têm transparência.
  // opts.aoFoto(foto, imagem) recebe os pixels de cada foto (para a tela gerar o JPEG e guardar).
  async function lerPaginas(pdfjs, dados, opts = {}) {
    const doc = await pdfjs.getDocument({data: dados, isEvalSupported: false, isOffscreenCanvasSupported: false}).promise;
    const O = pdfjs.OPS, IMG = new Set([O.paintImageXObject, O.paintJpegXObject, O.paintInlineImageXObject, O.paintImageXObjectRepeat].filter(Boolean));
    const paginas = [];
    for (let i = 1; i <= doc.numPages; i++) {
      const pg = await doc.getPage(i);
      const tc = await pg.getTextContent();
      const itens = tc.items.filter(t => t.str && t.str.trim()).map(t => ({s: t.str, x: t.transform[4], y: t.transform[5], w: t.width}));
      itens.sort((a, b) => b.y - a.y || a.x - b.x);
      const linhas = [];
      for (const t of itens) {
        const l = linhas.find(l => Math.abs(l.y - t.y) < 2.5);
        if (l) l.it.push(t); else linhas.push({y: t.y, it: [t]});
      }
      const ls = linhas.sort((a, b) => b.y - a.y).map(l => {
        l.it.sort((a, b) => a.x - b.x);
        let s = '', fim = null;
        for (const t of l.it) { if (fim !== null) s += (t.x - fim > 12 ? '  ' : (t.x - fim > 0.8 ? ' ' : '')); s += t.s; fim = t.x + t.w; }
        return {y: l.y, s: s.replace(/\s+$/, '')};
      });
      const cab = ls.map(l => { const m = /^\s*Despesa #(\d+)/.exec(l.s); return m ? {id: m[1], y: l.y} : null; }).filter(Boolean);
      const fotos = []; let imagens = 0;
      try {
        const ops = await pg.getOperatorList();
        let ctm = [1, 0, 0, 1, 0, 0]; const pilha = [];
        for (let k = 0; k < ops.fnArray.length; k++) {
          const fn = ops.fnArray[k], a = ops.argsArray[k];
          if (fn === O.save) pilha.push(ctm); else if (fn === O.restore) ctm = pilha.pop() || ctm; else if (fn === O.transform) ctm = mult(ctm, a);
          else if (IMG.has(fn)) {
            imagens++;
            let im = null; const nm = a && a[0];
            try { im = typeof nm === 'string' ? (pg.objs.has(nm) ? pg.objs.get(nm) : pg.commonObjs.has(nm) ? pg.commonObjs.get(nm) : null) : nm; } catch (e) {}
            if (!im || !(im.width >= 200 && im.height >= 200) || !(im.kind === 2 || (im.bitmap && !im.data))) continue;
            const f = {k: 'p' + i + '_' + fotos.length, pagina: i, y: ctm[5] + Math.max(0, ctm[3]), w: im.width, h: im.height, hash: dhash(im)};
            fotos.push(f);
            if (opts.aoFoto) await opts.aoFoto(f, im);
          }
        }
      } catch (e) {}
      paginas.push({n: i, linhas: ls.map(l => l.s), cab, fotos, imagens});
      pg.cleanup && pg.cleanup();
    }
    await doc.destroy();
    return paginas;
  }

  // ---------- 2. linhas -> relatório ----------
  function interpretar(paginas, nomeArquivo) {
    const todas = paginas.flatMap(p => p.linhas);
    const cab = todas.map(l => /^\s*#(\d{5,})\s*-\s*(.+?)(?:\s{2,}(\S.*?))?\s*$/.exec(l)).find(Boolean);
    if (!cab) throw new Error('não parece um PDF "Despesas por Usuários" do VExpenses (sem o número do relatório).');
    const r = {origem: 'pdf', fonte: 'VExpenses · ' + (nomeArquivo || 'PDF'), relatorio: cab[1], titulo: cab[2].trim(), situacao_origem: (cab[3] || '').trim(),
      emitido_em: '', solicitante: '', pagamento: {}, centro_custo: '', projeto: '', total_pdf: null, linha_tempo: [], tipos_pdf: [], despesas: []};
    const em = todas.map(l => /^\s*(\d\d\/\d\d\/\d{4} \d\d:\d\d:\d\d)\s*$/.exec(l)).find(Boolean); if (em) r.emitido_em = em[1];
    const ub = todas.find(l => /-\s*Banco:/i.test(l));
    if (ub) {
      r.solicitante = titulo(ub.split(/\s+-\s+Banco:/i)[0].trim());
      for (const [k, re] of [['banco', /Banco:\s*([^/]+)/i], ['agencia', /AG:\s*([^/]+)/i], ['conta', /CC:\s*([^/]+)/i], ['pix', /Pix:\s*([^/]+)/i], ['documento', /CPF\/CNPJ:\s*(\S+)/i]]) { const m = re.exec(ub); if (m) r.pagamento[k] = m[1].trim(); }
    }
    // total, projeto, linha do tempo e resumo por tipo
    let modo = '';
    for (let i = 0; i < todas.length; i++) {
      const l = todas[i].trim();
      if (/^Despesa #\d+/.test(l)) break;
      if (/^Total:/.test(l)) { const v = /BRL\s*([\d.]+,\d\d)/.exec(l) || /([\d.]+,\d\d)/.exec(l) || /([\d.]+,\d\d)/.exec(todas[i + 1] || '') || /([\d.]+,\d\d)/.exec(todas[i - 1] || ''); if (v && r.total_pdf == null) r.total_pdf = num(v[1]); continue; }
      if (/^Resumo por projeto/i.test(l)) { modo = 'proj'; continue; }
      if (/^Resumo por reembols/i.test(l)) { modo = ''; continue; }
      if (/^Linha do Tempo/i.test(l)) { modo = 'tempo'; continue; }
      if (/^Resumo Geral por tipo/i.test(l)) { modo = 'tipo'; continue; }
      if (modo === 'proj') { const m = /^(.+?)\s+BRL\s*([\d.]+,\d\d)$/.exec(l); if (m && !r.projeto) r.projeto = m[1].trim(); }
      if (modo === 'tempo') { const m = /^(Criado|Enviado|Aprovado|Reprovado|Reaberto|Pago|Cancelado|Devolvido|Recusado|Estornado|Editado|Integrado)\s+(\d\d\/\d\d\/\d{4} \d\d:\d\d:\d\d)\s+(.+?)(?:\s{2,}(.+))?$/.exec(l);
        if (m) r.linha_tempo.push({acao: m[1], data: m[2], usuario: titulo(m[3].trim()), comentario: (m[4] || '').trim()});
        else if (r.linha_tempo.length && l && !/^Ação\s/.test(l) && !/^Resumo/.test(l)) { const u = r.linha_tempo[r.linha_tempo.length - 1]; u.comentario = (u.comentario + ' ' + l).trim(); } }
      if (modo === 'tipo') { const m = /^(.+?)\s{2,}([\d.]+,\d\d)$/.exec(l); if (m && !/Tipo de Despesa/.test(m[1])) r.tipos_pdf.push({conta: m[1].trim(), valor: num(m[2])}); }
    }
    const cc = todas.find(l => /\(([^)]+)\)\s*-\s*Reembolso/i.test(l)); if (cc) r.centro_custo = /\(([^)]+)\)/.exec(cc)[1];
    // despesas, uma a uma
    let d = null, campo = '';
    const fecha = () => { if (d) { d.obs = d.obs.trim(); d.fornecedor = d.fornecedor.trim(); r.despesas.push(d); } d = null; campo = ''; };
    for (const p of paginas) {
      let teveNestaPagina = null;
      for (const raw of p.linhas) {
        const l = raw.trim();
        let m;
        if ((m = /^Despesa #(\d+)/.exec(l))) { fecha(); d = {id: m[1], data_doc: '', usuario: '', conta: '', valor: 0, centro: '', categoria: '', fornecedor: '', obs: '', fotos: 0, fotos_ref: [], fotos_hash: [], recibo_url: '', pagina: p.n}; teveNestaPagina = d; campo = 'cab'; continue; }
        if (!d) continue;
        if (campo === 'cab' && (m = /^(\d\d\/\d\d\/\d{4})\s*-\s*(.+)$/.exec(l))) { d.data_doc = m[1]; d.usuario = titulo(m[2]); continue; }
        if (campo === 'cab' && (m = /^(.+?)\s*-\s*BRL\s*([\d.]+,\d\d)\s*-\s*\((.*?)\)\s*-\s*(.*)$/.exec(l))) { d.conta = m[1].trim(); d.valor = num(m[2]); d.centro = m[3]; d.categoria = m[4].trim(); continue; }
        if ((m = /^Descrição:\s*(.*)$/.exec(l))) { d.fornecedor = m[1]; campo = 'desc'; continue; }
        if ((m = /^Observação:\s*(.*)$/.exec(l))) { d.obs = m[1]; campo = 'obs'; continue; }
        if (/^Clique aqui/i.test(l)) { campo = 'link'; continue; }
        if (/^https?:\/\//.test(l)) { if (!d.recibo_url) d.recibo_url = l.replace(/\s+/g, ''); campo = 'link'; continue; }
        if (campo === 'desc') d.fornecedor += ' ' + l;
        else if (campo === 'obs') d.obs += ' ' + l;
      }
      // PDF sem posição das fotos (formato antigo): conta as imagens da página
      if (!p.fotos) { const alvo = teveNestaPagina || d; if (alvo && p.imagens) alvo.fotos += p.imagens; }
    }
    fecha();
    // cada foto vai para a despesa cujo cabeçalho está acima dela (na mesma página ou na anterior)
    const porId = new Map(r.despesas.map(x => [x.id, x]));
    let atual = null;
    for (const p of paginas) {
      if (!p.fotos) continue;
      const ev = [...(p.cab || []).map(c => ({y: c.y + 0.5, c})), ...p.fotos.map(f => ({y: f.y, f}))].sort((a, b) => b.y - a.y);
      for (const e of ev) {
        if (e.c) atual = porId.get(e.c.id) || atual;
        else if (atual) { atual.fotos++; atual.fotos_ref.push(e.f.k); if (e.f.hash) atual.fotos_hash.push(e.f.hash); }
      }
    }
    if (!r.despesas.length) throw new Error('nenhuma "Despesa #" encontrada no PDF.');
    // período: datas plausíveis (até 60 dias antes da criação e não depois do último movimento); erros de digitação viram achado
    const ini = r.linha_tempo[0] && iso(r.linha_tempo[0].data), fim = r.linha_tempo.length ? iso(r.linha_tempo[r.linha_tempo.length - 1].data) : iso(r.emitido_em);
    const datas = r.despesas.map(x => iso(x.data_doc)).filter(Boolean).sort();
    const ok = datas.filter(x => (!fim || x <= fim) && (!ini || (new Date(ini) - new Date(x)) / 864e5 <= 60));
    const ds = ok.length ? ok : datas;
    r.periodo_ini = ds[0] || null; r.periodo_fim = ds[ds.length - 1] || null;
    return r;
  }

  // ---------- 3. auditoria automática ----------
  const PLACA = /\b([A-Z]{3})[\s-]?(\d[A-Z0-9]\d{2})\b/i;
  function lojaDe(t) {
    const m = /\blojas?\s*(?:n[ºo°.]?\s*)?(\d{1,3})\b\s*[-–:]?\s*([^,.;]*)/i.exec(t || '');
    if (m) return {num: Number(m[1]), nome: m[2].trim().replace(/\s+/g, ' ').slice(0, 40)};
    if (/escrit[oó]rio|\bcd\b|centro de distribui/i.test(t || '')) return {num: 0, nome: 'CD / escritório'};
    return null;
  }
  const osDe = t => [...String(t || '').matchAll(/\b(?:O\.?S\.?|ordem de servi[cç]o|chamado)\s*(?:n[ºo°.]?\s*)?#?\s*(\d{3,})/gi)].map(m => m[1]);

  function auditar(r, outros = []) {
    const D = r.despesas, flags = new Map();
    const marca = (d, risco, regra, texto, acao, reter) => { const f = flags.get(d.id) || []; f.push({risco, regra, texto, acao, reter: reter || ''}); flags.set(d.id, f); };
    const comb = /combust/i, serv = /prestad|servi[cç]os? (pj|pf)/i;
    for (const d of D) {
      const t = d.obs + ' ' + d.fornecedor;
      const lj = lojaDe(d.obs) || lojaDe(d.fornecedor);
      d.loja_num = lj ? lj.num : null; d.loja = lj ? (lj.num ? 'Loja ' + String(lj.num).padStart(2, '0') + (lj.nome ? ' – ' + lj.nome : '') : lj.nome) : '—';
      const pl = PLACA.exec(d.obs); d.placa = pl ? (pl[1] + pl[2]).toUpperCase() : '';
      d.os = Array.isArray(d.os) ? d.os : osDe(d.obs);
      d.comprovante = d.fotos ? d.fotos + (d.fotos > 1 ? ' fotos' : ' foto') + ' no PDF' : d.recibo_url ? 'recibo em PDF (link)' : 'sem comprovante';
      d.documento = d.comprovante; d.data_lanc = d.data_doc; d.cidade = ''; d.itens = d.obs || ''; d.hora_doc = ''; d.pagamento = ''; d.valor_cupom = null;
      if (!d.fotos && !d.recibo_url && d.valor > 0) marca(d, 'Alto', 'sem comprovante', 'Nenhum comprovante anexado à despesa.', 'Pedir o cupom/nota antes de pagar.', 'sem comprovante');
      if (d.valor === 0) marca(d, 'Médio', 'valor zerado', 'Lançada com valor R$ 0,00' + (d.fotos ? ' mas com comprovante anexado: o valor pode ter ficado de fora (ou entrou em outra despesa).' : '.'), 'Conferir o valor do cupom e corrigir ou excluir o lançamento.');
      if (serv.test(d.conta)) {
        if (/adiantamento/i.test(t)) marca(d, 'Alto', 'adiantamento', 'Adiantamento a prestador pago como reembolso: ainda não há serviço entregue nem nota.', 'Exigir contrato/pedido, NF do prestador e prestação de contas do material; pagar direto ao fornecedor pelo Contas a Pagar.', 'adiantamento sem prestação de contas');
        else if (d.valor >= 1000) marca(d, 'Alto', 'serviço alto', 'Serviço de terceiro de ' + brl(d.valor) + ' pago por reembolso, fora do fluxo de compras.', 'Exigir NF/RPA, orçamento aprovado e a OS do serviço; acima de R$ 1.000 deve ir para Contas a Pagar.', 'serviço sem NF/OS');
        else marca(d, 'Médio', 'serviço', 'Serviço de pessoa ' + (/pf/i.test(d.conta) ? 'física (exige RPA e INSS)' : 'jurídica') + ' pago por reembolso.', 'Anexar RPA/NF e a OS atendida.');
      }
      if (comb.test(d.conta)) {
        if (!d.placa) marca(d, 'Médio', 'combustível sem placa', 'Abastecimento sem placa e sem hodômetro: não dá para validar consumo.', 'Informar placa e km do hodômetro em todo abastecimento.');
      }
      if (/energia|celpe|neoenergia|cosern|internet|aluguel|condom[ií]nio|\bapt\b|apartamento|\bcompesa\b|caern/i.test(t) && !/mineral/i.test(t))
        marca(d, 'Médio', 'conta de imóvel', 'Conta de consumo/moradia (energia, internet, aluguel ou apartamento) paga por reembolso.', 'Confirmar contrato, quem mora/usa e a autorização; contas fixas devem ir para Contas a Pagar.');
      if (/hosped|hotel|pousada/i.test(t + ' ' + d.conta)) marca(d, lj ? 'Baixo' : 'Médio', 'hospedagem', 'Hospedagem' + (lj ? ' para atender a ' + d.loja + '.' : ' sem loja/OS informada.'), 'Conferir a OS da viagem, número de pessoas e diárias.');
      if (/aliment|refei|lanche/i.test(t + ' ' + d.conta)) marca(d, 'Baixo', 'alimentação', 'Alimentação: conferir política de diárias e se havia viagem/OS no dia.', 'Ligar à OS ou à viagem.');
      if (!lj && !/combust|estacion|taxi|uber/i.test(d.conta) && d.valor > 0) marca(d, 'Baixo', 'sem loja', 'Sem loja nem OS informada: não dá para ligar a despesa a um atendimento.', 'Informar a loja e o número da OS na observação.');
      const ultimo = r.linha_tempo.length ? r.linha_tempo[r.linha_tempo.length - 1].data : r.emitido_em;
      if (d.data_doc && ultimo && dias(ultimo, d.data_doc) > 0) marca(d, 'Médio', 'data impossível', 'Data do documento ' + d.data_doc + ' é posterior ao último movimento do relatório (' + ultimo.slice(0, 10) + '): data digitada errada.', 'Corrigir a data pela do cupom e conferir se o cupom é deste período.');
      else if (d.data_doc && r.linha_tempo[0] && dias(d.data_doc, r.linha_tempo[0].data) > 30) marca(d, 'Médio', 'antiga', 'Despesa de ' + d.data_doc + ', mais de 30 dias antes do envio do relatório.', 'Confirmar que não foi reembolsada antes.');
      if (d.data_doc && new Date(iso(d.data_doc) + 'T12:00').getDay() === 0 && !/combust|estacion/i.test(d.conta)) marca(d, 'Baixo', 'domingo', 'Despesa em domingo.', 'Confirmar o atendimento do dia (OS/escala).');
    }
    // duplicidade dentro do relatório
    const chave = d => norm(d.fornecedor) + '|' + d.valor.toFixed(2) + '|' + d.data_doc;
    const vistos = new Map();
    for (const d of D) { if (!d.valor) continue; const k = chave(d); if (vistos.has(k)) marca(d, 'Alto', 'duplicada', 'Mesmo fornecedor, valor e data da despesa #' + vistos.get(k) + ' deste relatório.', 'Conferir os dois comprovantes; se for o mesmo cupom, glosar um.', 'duplicada no relatório'); else vistos.set(k, d.id); }
    // duplicidade com outros relatórios já importados
    for (const o of outros) {
      if (String(o.relatorio) === String(r.relatorio)) continue;
      const ks = new Map((o.despesas || []).map(x => [norm(x.fornecedor) + '|' + Number(x.valor || 0).toFixed(2) + '|' + (x.data_doc || ''), x.id]));
      const ids = new Set((o.despesas || []).map(x => String(x.id)));
      for (const d of D) {
        if (ids.has(String(d.id))) marca(d, 'Alto', 'relançada', 'A despesa #' + d.id + ' já está no relatório #' + o.relatorio + '.', 'Glosar: a mesma despesa não pode ser paga duas vezes.', 'já paga no #' + o.relatorio);
        else if (d.valor && ks.has(chave(d))) marca(d, 'Alto', 'duplicada outro', 'Mesmo fornecedor, valor e data da despesa #' + ks.get(chave(d)) + ' do relatório #' + o.relatorio + '.', 'Conferir os comprovantes dos dois relatórios.', 'duplicada com #' + o.relatorio);
      }
    }
    // a mesma foto de comprovante em duas despesas (deste relatório ou de outro já importado)
    const fotosVistas = [];
    for (const d of D) for (const h of d.fotos_hash || []) {
      const igual = fotosVistas.find(v => v.d !== d && hamming(v.h, h) <= 2);
      if (igual && !(d.regras_foto || []).includes(igual.d.id)) { (d.regras_foto ||= []).push(igual.d.id); marca(d, 'Alto', 'foto repetida', 'A foto do comprovante é a mesma da despesa #' + igual.d.id + ' deste relatório.', 'Glosar: o mesmo cupom não pode justificar duas despesas.', 'mesma foto da #' + igual.d.id); }
      fotosVistas.push({d, h});
    }
    for (const o of outros) {
      if (String(o.relatorio) === String(r.relatorio)) continue;
      const hs = (o.despesas || []).flatMap(x => (x.fotos_hash || []).map(h => ({id: x.id, h})));
      if (!hs.length) continue;
      for (const d of D) {
        const igual = (d.fotos_hash || []).map(h => hs.find(v => hamming(v.h, h) <= 2)).find(Boolean);
        if (igual && String(igual.id) !== String(d.id)) marca(d, 'Alto', 'foto repetida', 'A foto do comprovante é a mesma da despesa #' + igual.id + ' do relatório #' + o.relatorio + '.', 'Glosar: o mesmo cupom não pode ser reembolsado duas vezes.', 'mesma foto do #' + o.relatorio);
      }
    }
    for (const d of D) delete d.regras_foto;
    // compras fracionadas: 3+ compras no mesmo fornecedor no mesmo dia
    const fr = {}; D.forEach(d => { if (d.valor && !/combust|estacion|taxi|uber/i.test(d.conta)) (fr[norm(d.fornecedor).slice(0, 18) + '|' + d.data_doc] ||= []).push(d); });
    Object.values(fr).filter(g => g.length >= 3).forEach(g => g.forEach(d => marca(d, 'Médio', 'fracionada', g.length + ' compras no mesmo fornecedor no dia ' + d.data_doc + ' (' + brl(g.reduce((s, x) => s + x.valor, 0)) + ' somadas).', 'Comprar de uma vez, com orçamento; conferir se não é o mesmo cupom dividido.')));
    // 2+ abastecimentos no mesmo dia
    const ab = {}; D.filter(d => comb.test(d.conta)).forEach(d => (ab[d.data_doc] ||= []).push(d));
    Object.values(ab).filter(g => g.length >= 2).forEach(g => g.forEach(d => marca(d, 'Médio', 'abastecimento repetido', g.length + ' abastecimentos no dia ' + d.data_doc + ' (' + brl(g.reduce((s, x) => s + x.valor, 0)) + ').', 'Informar veículo e trajeto de cada um.')));

    // consolida por despesa
    for (const d of D) {
      const f = (flags.get(d.id) || []).sort((a, b) => ORDEM[b.risco] - ORDEM[a.risco]);
      d.risco = f.length ? f[0].risco : 'OK'; d.regras = f.map(x => x.regra);
      d.achado = f.length ? f.map(x => x.texto).join(' ') : 'Sem apontamento na leitura automática.';
      d.acao = f.length ? [...new Set(f.map(x => x.acao))].join(' ') : 'Liberar.';
      d.reter = f.filter(x => x.reter).map(x => x.reter).join('; ');
      if (d.risco === 'OK') d.risco = 'Baixo';
    }
    // achados agrupados por regra
    const grupos = {};
    for (const d of D) for (const f of flags.get(d.id) || []) { const g = grupos[f.regra] ||= {risco: f.risco, regra: f.regra, ids: [], valor: 0, textos: new Set(), acao: f.acao}; g.ids.push('#' + d.id); g.valor += d.valor; g.textos.add(f.texto); if (ORDEM[f.risco] > ORDEM[g.risco]) g.risco = f.risco; }
    const TIT = {'sem comprovante': 'Despesas sem comprovante', 'valor zerado': 'Lançamentos com valor zerado', adiantamento: 'Adiantamento pago como reembolso', 'serviço alto': 'Serviço de terceiro acima de R$ 1.000 por reembolso',
      'serviço': 'Serviços de terceiros por reembolso', 'combustível sem placa': 'Abastecimentos sem placa/hodômetro', 'conta de imóvel': 'Contas de imóvel/consumo', hospedagem: 'Hospedagem', 'alimentação': 'Alimentação',
      'sem loja': 'Sem loja/OS informada', 'data impossível': 'Data do documento depois do envio', antiga: 'Despesas antigas', domingo: 'Despesas em domingo', duplicada: 'Duplicadas no relatório', 'duplicada outro': 'Duplicadas com outro relatório', 'relançada': 'Despesa já paga em outro relatório',
      fracionada: 'Compras fracionadas no mesmo dia', 'foto repetida': 'Mesma foto de comprovante em duas despesas', 'abastecimento repetido': 'Mais de um abastecimento no dia'};
    const achados = Object.values(grupos).map(g => ({risco: g.risco, titulo: TIT[g.regra] || g.regra, ref: g.ids.length + ' despesa(s): ' + g.ids.slice(0, 12).join(', ') + (g.ids.length > 12 ? '…' : ''), valor: Math.round(g.valor * 100) / 100,
      evidencia: [...g.textos].slice(0, 3).join(' ') + (g.textos.size > 3 ? ' …' : ''), acao: g.acao}));
    // relatório como um todo
    const soma = Math.round(D.reduce((s, d) => s + d.valor, 0) * 100) / 100;
    if (r.total_pdf != null && Math.abs(soma - r.total_pdf) > 0.05) achados.push({risco: 'Alto', titulo: 'Total do PDF não bate com a soma das despesas', ref: 'Relatório #' + r.relatorio, valor: Math.abs(soma - r.total_pdf), evidencia: 'Total impresso ' + brl(r.total_pdf) + ', soma das despesas lidas ' + brl(soma) + '.', acao: 'Conferir se alguma página ficou de fora do PDF.'});
    const sol = norm(r.solicitante);
    const apr = r.linha_tempo.filter(x => x.acao === 'Aprovado');
    if (apr.some(x => norm(x.usuario) === sol)) achados.push({risco: 'Alto', titulo: 'Solicitante aprovou o próprio relatório', ref: 'Linha do tempo', valor: 0, evidencia: 'Aprovado por ' + r.solicitante + '.', acao: 'Reaprovar com outro gestor.'});
    const rep = r.linha_tempo.filter(x => /Reprovado|Devolvido|Recusado/.test(x.acao));
    if (rep.length) achados.push({risco: 'Médio', titulo: 'Relatório já foi reprovado no VExpenses', ref: 'Linha do tempo', valor: 0, evidencia: rep.map(x => x.data.slice(0, 10) + ' · ' + x.usuario + (x.comentario ? ': “' + x.comentario + '”' : '')).join(' / '), acao: 'Conferir se o motivo da reprovação foi corrigido antes de pagar.'});
    achados.sort((a, b) => ORDEM[b.risco] - ORDEM[a.risco] || b.valor - a.valor);

    const retido = Math.round(D.filter(d => d.reter).reduce((s, d) => s + d.valor, 0) * 100) / 100;
    const total = r.total_pdf != null ? r.total_pdf : soma;
    const combD = D.filter(d => comb.test(d.conta));
    const contas = {}; D.forEach(d => contas[d.conta] = (contas[d.conta] || 0) + d.valor);
    const lojas = {}; D.forEach(d => { if (d.loja !== '—') { const l = lojas[d.loja_num ?? d.loja] ||= {loja: d.loja, num: d.loja_num, valor: 0, n: 0}; l.valor += d.valor; l.n++; } });
    const placas = new Set(D.map(d => d.placa).filter(Boolean));
    r.kpis = {total, soma, retido, liberavel: Math.round((total - retido) * 100) / 100, duplicados: D.filter(d => d.regras.some(x => /duplicada|relançada|foto repetida/.test(x))).length, fotos: D.reduce((s, d) => s + (d.fotos || 0), 0),
      sem_loja: D.filter(d => d.loja === '—').length, veiculos: placas.size, abastecimentos: combD.length, combustivel: Math.round(combD.reduce((s, d) => s + d.valor, 0) * 100) / 100,
      sem_comprovante: D.filter(d => d.regras.includes('sem comprovante')).length, hodometro: 0, comb_sem_comprovacao: 0};
    r.contas = Object.entries(contas).map(([conta, valor]) => ({conta, valor: Math.round(valor * 100) / 100})).sort((a, b) => b.valor - a.valor);
    r.lojas_atendidas = Object.values(lojas).sort((a, b) => b.valor - a.valor);
    r.achados = achados;
    const nAlto = achados.filter(a => a.risco === 'Alto').length;
    const aprov = apr.map(x => x.usuario).join(' e ');
    r.aprovacao = r.linha_tempo.map(x => x.acao + ' ' + x.data.slice(0, 16) + ' por ' + x.usuario).join(' · ');
    r.parecer = [
      `Relatório #${r.relatorio} de ${r.solicitante || 'solicitante não identificado'}: ${D.length} despesas de ${r.periodo_ini ? r.periodo_ini.split('-').reverse().join('/') : '?'} a ${r.periodo_fim ? r.periodo_fim.split('-').reverse().join('/') : '?'}, total de ${brl(total)} (situação no VExpenses: ${r.situacao_origem || '—'}${aprov ? ', aprovado por ' + aprov : ''}).`,
      retido ? `Reter ${brl(retido)} (${D.filter(d => d.reter).length} despesas) até comprovar: ${[...new Set(D.filter(d => d.reter).map(d => d.reter))].slice(0, 4).join('; ')}. O restante, ${brl(total - retido)}, pode ser liberado depois das correções indicadas.` : `Nenhuma despesa precisa ser retida pela leitura automática; ${brl(total)} liberáveis depois das correções indicadas.`,
      `${r.kpis.sem_loja} de ${D.length} despesas não dizem a loja nem a OS; ${combD.length} abastecimentos somam ${brl(r.kpis.combustivel)}${placas.size ? ' em ' + placas.size + ' placa(s) informada(s)' : ' sem nenhuma placa informada'}. ${nAlto ? nAlto + ' achado(s) de risco alto.' : 'Sem achado de risco alto.'}`,
      'Leitura automática do PDF do VExpenses: valores, datas, observações e fotos dos comprovantes (a mesma foto em duas despesas é apontada). Itens do cupom, OS escrita na foto e coerência com a manutenção vêm da leitura das fotos por IA, na tela de cada despesa.'
    ];
    return r;
  }

  const api = {lerPaginas, interpretar, auditar, lojaDe, osDe, norm, dhash, hamming,
    async lerPdf(pdfjs, dados, nome, outros, opts) { return auditar(interpretar(await lerPaginas(pdfjs, dados, opts), nome), outros); }};
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else raiz.LeitorVExpenses = api;
})(typeof window !== 'undefined' ? window : globalThis);
