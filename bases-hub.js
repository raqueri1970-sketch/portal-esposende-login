/* Bases únicas do Portal — BasesHub (10/12/2026, v20261210-1). "Carregou em um módulo, vale para todos."
   Problema: cada módulo guardava os arquivos de uso comum no seu próprio lugar. A FOLHA 11-2026 carregada no
   Faltas e Atrasos ficou só em rh_auditoria_faltas; a Central de Auditoria RH, o Relatório da Diretoria · Ponto
   (R$ estimado), as Rescisões e o Crediário continuaram sem a folha de novembro. O mesmo com a base de ATIVOS
   (Faltas × Crediário × Base Mãe) e com loja → regional (Descontos × Base Mãe, que o Faltas e o Comercial leem).
   Agora, todo módulo que recebe um desses arquivos chama BasesHub.publicar(file, {sb, origem}) e ele vai, de uma
   vez, para todos os lugares que usam aquele arquivo:
   • FOLHA MM-AAAA (aba Sheet1, uma linha por verba):
     1) rh_folhas_competencias — Central de Auditoria RH (folhas por competência, histórico, apontamentos),
        Relatório da Diretoria · Ponto / mês a mês (salário 2004 → R$), Rescisões e Central RH integrada.
        Mesmo formato do rh-folhas/folhas.js (CPF mascarado •••.•••.XXX-YY#código, JSON gzip+base64).
     2) cred_folha (rpc cred_importar) — Crediário: verba 1260 "Compra Loja" (o descontado). Mesmo hash e nome do
        card "3 · Folha de pagamento": o mesmo arquivo nunca entra duas vezes; competência que já tem folha no
        Crediário não é duplicada.
   • Funcionários ATIVOS (CPF, nome e cargo/situação/loja/admissão):
     1) portal_funcionarios — Base Mãe (só para quem tem acesso à Base Mãe; upsert por CPF, setor preservado).
     2) cred_funcionarios (rpc cred_importar 'cadastro') — Crediário (mesmo hash do card "2 · Funcionários").
   • Loja → regional (Filial/Loja + Regional, sem colunas de valor) e cadastro de lojas (código + nome, sem CPF):
     portal_lojas — Base Mãe, que o Faltas e Atrasos, o Comercial e o Remanejo leem.
   • Espelho de ponto (PDF do AbsisRH) já era único: rh_ponto_mensal (Faltas e Atrasos e Mês a mês gravam lá).
   Nada é gravado em silêncio: publicar() devolve o resumo por destino (✅ atualizado · ℹ️ já tinha/nada a mudar ·
   ⚠️ sem acesso/erro), que cada módulo mostra na tela. No fim avisa os outros módulos abertos
   (BroadcastChannel 'portal-bases' + localStorage 'portal-bases-atualizada'), que recarregam sozinhos.
   Funciona no navegador e no Node (o mesmo código fez a carga da FOLHA 11/2026 em 10/12/2026). */
(function(g){
  'use strict';
  if(g.BasesHub && g.BasesHub.VER) return;
  var VER = '20261210-1';

  // ---------- utilitários (iguais ao rh-folhas/folhas.js) ----------
  function norm(v){ return String(v==null?'':v).normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().trim(); }
  function nh(v){ return norm(v).replace(/[^a-z0-9]+/g,'_').replace(/^_|_$/g,''); }
  function txt(v){ if(v===null||v===undefined) return ''; if(typeof v==='number' && Number.isInteger(v)) return String(v); return String(v).trim(); }
  function num(v){ if(typeof v==='number') return v; var s=txt(v); if(!s) return 0; var x=Number(s.indexOf(',')>=0?s.replace(/\./g,'').replace(',','.'):s); return isFinite(x)?x:0; }
  function r2(x){ return Math.round(x*100)/100; }
  function dig(v){ return txt(v).replace(/\D/g,''); }
  function dataISO(v){
    if(v instanceof Date && !isNaN(v)) { var d=new Date(v.getTime()+12*3600e3); return d.toISOString().slice(0,10); }
    if(typeof v==='number' && v>20000 && v<80000){ return new Date(Date.UTC(1899,11,30)+v*864e5).toISOString().slice(0,10); }
    var s = txt(v); if(!s) return null;
    var m = s.match(/^(\d{2})\/(\d{2})\/(\d{4})/); if(m) return m[3]+'-'+m[2]+'-'+m[1];
    m = s.match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? m[0] : null;
  }
  function compKey(c){
    var m = String(c||'').match(/^(\d{1,2})\/(\d{2,4})(?:-(\d+))?/);
    if(!m) return 0;
    var a = +m[2]; if(a < 100) a += 2000;
    return a*1000 + (+m[1])*10 + (+(m[3]||1));
  }
  // '11/26-1' → '2026-11'
  function compYM(c){
    var m = String(c||'').match(/^(\d{1,2})\/(\d{2,4})(?:-(\d+))?/);
    if(!m) return '';
    var a = +m[2]; if(a < 100) a += 2000;
    return a + '-' + String(+m[1]).padStart(2,'0');
  }
  function compLabel(c){ var ym=compYM(c); return ym ? ym.slice(5)+'/'+ym.slice(0,4) : String(c||''); }
  function compDoNomeArquivo(nome){
    var m = String(nome).match(/(\d{1,2})[-_. ](20\d{2})/);
    return m ? String(m[1]).padStart(2,'0') + '/' + m[2].slice(2) + '-1' : '';
  }
  function faHash53(str){var h1=0xdeadbeef,h2=0x41c6ce57;for(var i=0;i<str.length;i++){var c=str.charCodeAt(i);h1=Math.imul(h1^c,2654435761);h2=Math.imul(h2^c,1597334677)}h1=Math.imul(h1^(h1>>>16),2246822507)^Math.imul(h2^(h2>>>13),3266489909);h2=Math.imul(h2^(h2>>>16),2246822507)^Math.imul(h1^(h1>>>13),3266489909);return (4294967296*(2097151&h2)+(h1>>>0)).toString(36)}
  function cpfMascarado(v){ var s=String(v||''); if(!s || s.indexOf('#')>=0) return s; var d=s.replace(/\D/g,''); if(!d) return ''; var c=d.padStart(11,'0').slice(-11); return '•••.•••.'+c.slice(6,9)+'-'+c.slice(9)+'#'+faHash53('esp:'+c); }
  function fmtR(v){ return 'R$ ' + (+v||0).toLocaleString('pt-BR',{minimumFractionDigits:2, maximumFractionDigits:2}); }
  function fmtN(v){ return (+v||0).toLocaleString('pt-BR'); }

  async function gzipB64(obj){
    if(typeof CompressionStream === 'undefined') throw new Error('Navegador sem suporte a CompressionStream — atualize o navegador.');
    var buf = new Uint8Array(await new Response(new Blob([JSON.stringify(obj)]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer());
    var s = ''; for(var i=0;i<buf.length;i+=0x8000) s += String.fromCharCode.apply(null, buf.subarray(i, i+0x8000));
    return btoa(s);
  }
  async function sha256(buf){
    var h = await crypto.subtle.digest('SHA-256', buf);
    return Array.prototype.map.call(new Uint8Array(h), function(b){ return b.toString(16).padStart(2,'0'); }).join('');
  }
  function ensureXLSX(){
    if(g.XLSX) return Promise.resolve(g.XLSX);
    if(typeof document === 'undefined') return Promise.reject(new Error('Leitor de Excel (XLSX) indisponível.'));
    return new Promise(function(res,rej){
      var s = document.createElement('script');
      s.src = 'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js';
      s.onload = function(){ res(g.XLSX); }; s.onerror = function(){ rej(new Error('Não foi possível carregar o leitor de Excel (verifique a internet).')); };
      document.head.appendChild(s);
    });
  }

  // ======================= FOLHA =======================
  var COLS = {comp:'mes_ano_folha', mat:'codigo', nome:'nome', cpf:'cpf', sit:'situacao_usual', cc:'ccusto', cct:'ccusto_titulo',
    cargo:'cargo_titulo', adm:'data_de_admissao', desl:'data_desligament', vcod:'verba_codigo', vtit:'verba_titulo', vtipo:'verba_tipo', vval:'verba_valor'};
  var FX = {nome:0,cpf:1,sit:2,cc:3,cct:4,cargo:5,adm:6,desl:7,b:8,ds:9,sal:10,rub:11};
  // verba do desconto do crediário na folha (igual ao card "3 · Folha de pagamento" do Crediário)
  function ehCompraLoja(cod, tit){ return cod === '1260' || /^compra\s*loja$/i.test(norm(tit)); }

  function abaDaFolha(XLSX, wb){
    var melhor = null;
    for(var i=0;i<wb.SheetNames.length;i++){
      var nome = wb.SheetNames[i], ws = wb.Sheets[nome];
      var rows = XLSX.utils.sheet_to_json(ws, {header:1, raw:true, defval:null, blankrows:false, sheetRows:1});
      var h = (rows[0]||[]).map(nh);
      if(!(h.indexOf('verba_codigo')>=0 && h.indexOf('codigo')>=0 && h.indexOf('verba_valor')>=0)) continue;
      if(nome.toLowerCase() === 'sheet1') return {nome:nome, k:i};
      var nn = nh(nome);
      if(nn.indexOf('liquido')>=0 || nn.indexOf('consig')>=0 || nn.indexOf('pix')>=0) continue;
      var ref = ws['!ref'] ? XLSX.utils.decode_range(ws['!ref']) : {e:{r:0}};
      if(!melhor || ref.e.r > melhor.r) melhor = {nome:nome, k:i, r:ref.e.r};
    }
    return melhor;
  }

  function lerFolha(XLSX, wb, aba, nomeArq){
    var rows = XLSX.utils.sheet_to_json(wb.Sheets[aba.nome], {header:1, raw:true, defval:null, blankrows:false});
    var h = (rows[0]||[]).map(nh), ix = {};
    Object.keys(COLS).forEach(function(k){ ix[k] = h.indexOf(COLS[k]); });
    var compArq = compDoNomeArquivo(nomeArq);
    var out = {}, gc = function(r,k){ return ix[k]>=0 ? r[ix[k]] : null; };
    for(var i=1;i<rows.length;i++){
      var r = rows[i]; if(!r) continue;
      var mat = txt(gc(r,'mat')); if(!mat) continue;
      var comp = txt(gc(r,'comp')) || compArq;
      if(!comp) throw new Error('Linha '+(i+1)+': competência vazia (coluna Mês_Ano Folha) e o nome do arquivo não tem MM-AAAA.');
      var C = out[comp] || (out[comp] = {comp:comp, arquivo:nomeArq, linhas:0, cat:{}, f:{}, cred:[]});
      C.linhas++;
      var cpfD = dig(gc(r,'cpf')), cpf = cpfD ? cpfD.padStart(11,'0') : '';
      var e = C.f[mat];
      if(!e){
        e = C.f[mat] = [txt(gc(r,'nome')), cpf, txt(gc(r,'sit')), (txt(gc(r,'cc'))||'—').padStart(4,'0'), txt(gc(r,'cct')),
          txt(gc(r,'cargo')), dataISO(gc(r,'adm')), dataISO(gc(r,'desl')), 0, 0, 0, {}];
      }
      var cod = txt(gc(r,'vcod')).padStart(4,'0'), v = num(gc(r,'vval')), tipo = txt(gc(r,'vtipo')), tit = txt(gc(r,'vtit'));
      if(cod === '2001') e[FX.b] += v;
      else if(cod === '2002') e[FX.ds] += v;
      else if(cod === '2004') e[FX.sal] = v;
      if(tipo === 'Provento' || tipo === 'Desconto'){
        if(v) e[FX.rub][cod] = r2((e[FX.rub][cod]||0) + v);
        C.cat[cod] = [tit, tipo];
      }
      if(tipo !== 'Provento' && tipo !== 'Base' && ehCompraLoja(cod, tit) && v){
        C.cred.push({cpf: cpf || null, matricula: mat, nome: txt(gc(r,'nome')) || null, competencia: compYM(comp), evento: tit || 'Compra Loja',
          valor: r2(Math.abs(v)), data_pagamento: null, documento: null, parcela: null, vencimento: null});
      }
    }
    var comps = Object.keys(out).map(function(k){ return out[k]; }).sort(function(a,b){ return compKey(a.comp)-compKey(b.comp); });
    comps.forEach(function(C){ Object.keys(C.f).forEach(function(m){ var e=C.f[m]; e[FX.b]=r2(e[FX.b]); e[FX.ds]=r2(e[FX.ds]); }); });
    return comps;
  }

  // ======================= ATIVOS / REGIONAIS / LOJAS =======================
  // cabeçalho reconhecido por padrões (mesmos usados no Crediário, no Faltas e Atrasos e na Base Mãe)
  var PAD = {
    cpf: /^cpf/, nome: /^nome$|^nome_func|^nome_colab|^funcionario$|^colaborador$/, mat: /^matr|^chapa|^registro$|^codigo$|^cod_func|^cod$/,
    cargo: /cargo|funcao/, sit: /situa|^status$/, adm: /admiss/, loja: /^loja|^filial|ccusto|c_custo|centro_de_custo|centro_custo|lotac|^estab_usual|^numero_loja|^cod_loja|^codigo_loja/,
    cidade: /^cidade|munic/, uf: /^uf$|^estado$/, regional: /regional/, saida: /deslig|demiss|^saida|rescis/,
    valor: /valor|receber|comiss|premio|pares|^qtd|quantid|venda|total|custo_?$|preco/
  };
  function colIdx(h){
    var ix = {};
    Object.keys(PAD).forEach(function(k){ ix[k] = -1; for(var i=0;i<h.length;i++){ if(h[i] && PAD[k].test(h[i])){ ix[k] = i; break; } } });
    // "nome" do funcionário: se não achou exato, aceita a 1ª coluna que começa com "nome" e não é de loja/regional
    if(ix.nome < 0) for(var j=0;j<h.length;j++){ if(/^nome/.test(h[j]) && !/loja|filial|regional|empresa/.test(h[j])){ ix.nome = j; break; } }
    return ix;
  }
  function tipoCadastro(h, ix){
    if(h.indexOf('verba_codigo') >= 0) return '';   // folha (a coluna VERBA da planilha Regional é verba de loja, não rubrica)
    var temValor = h.some(function(c){ return c && PAD.valor.test(c) && !/^cod/.test(c); });
    if(ix.cpf >= 0 && ix.nome >= 0 && ix.saida < 0 && (ix.cargo >= 0 || ix.sit >= 0 || ix.adm >= 0 || ix.loja >= 0)) return 'ativos';
    if(ix.regional >= 0 && ix.loja >= 0 && ix.cpf < 0 && !temValor) return 'regionais';
    if((ix.loja >= 0 || ix.mat >= 0) && ix.nome >= 0 && ix.cpf < 0 && ix.cargo < 0 && !temValor && (ix.cidade >= 0 || ix.uf >= 0)) return 'lojas';
    return '';
  }
  // código da loja: "0935", "Loja 935 - Natal", 935, "35" (→ 935 quando existir)
  function lojaNum(v){
    var s = txt(v); if(!s) return null;
    var m = s.match(/loja\s*(\d{2,4})/i) || s.match(/^\s*0*(\d{1,4})\b/);
    return m ? +m[1] : null;
  }
  function acharCabecalho(XLSX, ws){
    var rows = XLSX.utils.sheet_to_json(ws, {header:1, raw:true, defval:null, blankrows:false});
    for(var i=0;i<Math.min(rows.length,30);i++){
      var h = (rows[i]||[]).map(nh); if(h.filter(Boolean).length < 2) continue;
      var ix = colIdx(h), t = tipoCadastro(h, ix);
      if(t) return {tipo:t, rows:rows, index:i, h:h, ix:ix};
    }
    return null;
  }
  function lerCadastro(achado){
    var ix = achado.ix, out = [];
    for(var i=achado.index+1;i<achado.rows.length;i++){
      var r = achado.rows[i]; if(!r) continue;
      var g2 = function(k){ return ix[k] >= 0 ? r[ix[k]] : null; };
      if(achado.tipo === 'ativos'){
        var c = dig(g2('cpf')); if(c.length < 9 || c.length > 11) continue; c = c.padStart(11,'0');   // CPF numérico perde até 2 zeros à esquerda
        var nome = txt(g2('nome')); if(!nome) continue;
        out.push({cpf:c, matricula: txt(g2('mat')) || null, nome:nome, cargo: txt(g2('cargo')) || null, situacao: txt(g2('sit')) || null,
          admissao: dataISO(g2('adm')), loja: txt(g2('loja')) || null, lojaN: lojaNum(g2('loja')), cidade: txt(g2('cidade')) || null});
      } else if(achado.tipo === 'regionais'){
        var lj = lojaNum(g2('loja')), rg = txt(g2('regional')); if(lj == null || !rg) continue;
        out.push({loja:lj, regional:rg});
      } else {
        var lj2 = lojaNum(ix.loja >= 0 ? g2('loja') : g2('mat')); if(lj2 == null) continue;
        out.push({codigo:lj2, nome: txt(g2('nome')) || null, cidade: txt(g2('cidade')) || null, uf: txt(g2('uf')) || null});
      }
    }
    return out;
  }

  // lê o arquivo e diz o que ele é e o que cada destino precisa (não grava nada)
  async function ler(file, opts){
    opts = opts || {};
    var nomeArq = opts.nome || (file && file.name) || 'arquivo';
    if(/\.pdf$/i.test(nomeArq)) return {tipo:'', motivo:'PDF (espelho de ponto) já vai para o histórico único rh_ponto_mensal pelo próprio módulo'};
    var XLSX = await ensureXLSX();
    var buf = opts.buffer || await file.arrayBuffer();
    var hash = await sha256(buf);
    var wb = XLSX.read(buf, {type:'array', cellDates:true, dense:true});
    var base = {arquivo:nomeArq, hash:hash};
    var aba = abaDaFolha(XLSX, wb);
    if(aba){
      return Object.assign(base, {tipo:'folha', aba:aba.nome, competencias:lerFolha(XLSX, wb, aba, nomeArq),
        credHash: aba.k === 0 ? hash : hash + ':' + aba.nome, credNome: wb.SheetNames.length > 1 ? nomeArq + ' › ' + aba.nome : nomeArq});
    }
    for(var k=0;k<wb.SheetNames.length;k++){
      var achado = acharCabecalho(XLSX, wb.Sheets[wb.SheetNames[k]]);
      if(!achado) continue;
      var linhas = lerCadastro(achado);
      if(!linhas.length) continue;
      var bruto = achado.rows.slice(achado.index).map(function(r){ return (r||[]).map(function(v){
        if(v instanceof Date && !isNaN(v)){ var d = dataISO(v); return d.slice(8,10)+'/'+d.slice(5,7)+'/'+d.slice(0,4); }
        return v == null ? '' : v; }); });
      return Object.assign(base, {tipo:achado.tipo, aba:wb.SheetNames[k], linhas:linhas, bruto:bruto,
        credHash: k === 0 ? hash : hash + ':' + wb.SheetNames[k], credNome: wb.SheetNames.length > 1 ? nomeArq + ' › ' + wb.SheetNames[k] : nomeArq});
    }
    return Object.assign(base, {tipo:'', motivo:'não é folha, base de ativos, loja→regional nem cadastro de lojas'});
  }

  // ======================= GRAVAÇÃO =======================
  function erroTxt(e){
    var m = String(e && (e.message||e.msg||e.code) || e || '');
    if(/42501|permission|JWT|401|403|row-level|Sem permiss/i.test(m + ' ' + (e&&e.code||''))) return 'sem acesso a este módulo com o seu usuário';
    if(/Failed to fetch|NetworkError|network/i.test(m)) return 'sem conexão com a nuvem';
    return m || 'erro desconhecido';
  }
  async function linhaCentral(C){
    var f = {}, b = 0, ds = 0;
    Object.keys(C.f).forEach(function(m){ var x = C.f[m].slice(); x[FX.cpf] = cpfMascarado(x[FX.cpf]); f[m] = x; b += +x[FX.b]||0; ds += +x[FX.ds]||0; });
    return {tenant_id:'esposende', competencia:C.comp, ordem:compKey(C.comp), arquivo:C.arquivo, linhas:C.linhas,
      funcionarios:Object.keys(f).length, bruto:r2(b), descontos:r2(ds),
      dados_gz: await gzipB64({comp:C.comp, arquivo:C.arquivo, linhas:C.linhas, cat:C.cat, f:f})};
  }
  async function folhaCentral(sb, L, C){
    var row = await linhaCentral(C);
    var r = await sb.from('rh_folhas_competencias').upsert(row, {onConflict:'tenant_id,competencia'}).select('competencia').single();
    if(r.error) throw r.error;
    return {st:'ok', msg:fmtN(row.funcionarios)+' funcionários, bruto '+fmtR(row.bruto)};
  }
  async function credArquivos(sb, tipo){
    var q = await sb.from('cred_arquivos').select('id,nome,hash,competencias').eq('tipo', tipo);
    if(q.error) throw q.error;
    return q.data || [];
  }
  async function folhaCrediario(sb, L, C){
    var ym = compYM(C.comp);
    if(!C.cred.length) return {st:'nada', msg:'sem verba 1260 (Compra Loja) nesta folha'};
    // já existe este arquivo ou outra folha da mesma competência no Crediário → não duplica (os dois somariam)
    var ja = (await credArquivos(sb, 'folha')).filter(function(a){ return a.hash === L.credHash || (a.competencias||[]).indexOf(ym) >= 0; });
    if(ja.length) return {st:'ja', msg:'já tinha a folha de '+compLabel(C.comp)+' ('+ja.map(function(a){ return a.nome; }).join(', ')+')'};
    var total = r2(C.cred.reduce(function(t,l){ return t + l.valor; }, 0));
    var r = await sb.rpc('cred_importar', {p_arquivo: {tipo:'folha', origem:'', nome:L.credNome, hash:L.credHash, total:total, rodape:null,
      competencias:[ym], eventos:Array.from(new Set(C.cred.map(function(l){ return l.evento; })))}, p_linhas: C.cred});
    if(r.error) throw r.error;
    return {st:'ok', msg:fmtN(C.cred.length)+' desconto(s) de Compra Loja, total '+fmtR(total)};
  }

  // Base Mãe: lojas e regionais de referência
  async function refsBaseMae(sb){
    var p = await sb.rpc('portal_pode_base_mae');
    if(p.error) throw p.error;
    if(!p.data) { var e = new Error('sem permissão'); e.code = '42501'; throw e; }
    var l = await sb.from('portal_lojas').select('codigo,nome,cidade,uf,regional_id,ativo');
    var rg = await sb.from('portal_regionais').select('id,codigo,nome,gestor,ativo').order('id');
    if(l.error) throw l.error; if(rg.error) throw rg.error;
    return {lojas:l.data||[], regionais:rg.data||[]};
  }
  function resolverLoja(refs, n){
    if(n == null) return null;
    if(refs.lojas.some(function(x){ return +x.codigo === n; })) return n;
    if(n < 100 && refs.lojas.some(function(x){ return +x.codigo === 900+n; })) return 900+n;
    return null;
  }
  async function upsertPartes(sb, tabela, rows, conflito){
    for(var i=0;i<rows.length;i+=250){
      var r = await sb.from(tabela).upsert(rows.slice(i,i+250), {onConflict:conflito});
      if(r.error) throw r.error;
    }
  }
  async function registrarBM(sb, tipo, L, n, resumo){
    try{ await sb.from('portal_base_mae_importacoes').insert({tipo:tipo, arquivo_nome:L.arquivo, total_linhas:n, status:'aplicado', resumo:resumo}); }catch(e){}
  }
  async function ativosBaseMae(sb, L, origem){
    var refs = await refsBaseMae(sb), agora = new Date().toISOString(), semLoja = 0;
    var lojas = new Map(refs.lojas.map(function(x){ return [+x.codigo, x]; }));
    var rows = L.linhas.map(function(p){
      var lj = resolverLoja(refs, p.lojaN), sit = p.situacao, row = {cpf:p.cpf, nome:p.nome, fonte:'bases_hub:'+(origem||'portal'), fonte_atualizada_em:agora, atualizado_em:agora};
      if(p.cargo) row.cargo = p.cargo;
      if(sit){ row.situacao = sit; row.ativo = !/^(inativ|deslig|demitid)/.test(norm(sit)); } else row.ativo = true;
      if(lj != null){ row.loja_codigo = lj; if(lojas.get(lj).regional_id != null) row.regional_id = lojas.get(lj).regional_id; } else semLoja++;
      return row;
    });
    // linhas com colunas diferentes não podem ir no mesmo upsert (PostgREST usa a união das colunas): separa por formato
    var grupos = {};
    rows.forEach(function(r){ var k = Object.keys(r).sort().join(','); (grupos[k] = grupos[k] || []).push(r); });
    for(var k in grupos) await upsertPartes(sb, 'portal_funcionarios', grupos[k], 'cpf');
    await registrarBM(sb, 'funcionarios', L, rows.length, {origem:origem||'', via:'bases-hub', sem_loja:semLoja});
    return {st:'ok', msg:fmtN(rows.length)+' funcionários'+(semLoja ? ' ('+fmtN(semLoja)+' sem loja reconhecida: loja mantida)' : '')};
  }
  async function ativosCrediario(sb, L){
    var ja = (await credArquivos(sb, 'cadastro')).filter(function(a){ return a.hash === L.credHash; });
    if(ja.length) return {st:'ja', msg:'este arquivo já estava no Crediário ('+ja[0].nome+')'};
    var linhas = L.linhas.map(function(p){ return {cpf:p.cpf, matricula:p.matricula, nome:p.nome, loja:p.loja, cidade:p.cidade, funcao:p.cargo, admissao:p.admissao, situacao:p.situacao || 'Ativo'}; });
    var r = await sb.rpc('cred_importar', {p_arquivo:{tipo:'cadastro', origem:'', nome:L.credNome, hash:L.credHash}, p_linhas:linhas});
    if(r.error) throw r.error;
    return {st:'ok', msg:fmtN(linhas.length)+' funcionários'};
  }
  async function regionaisBaseMae(sb, L, origem){
    var refs = await refsBaseMae(sb), por = new Map();
    refs.regionais.forEach(function(x){ [x.codigo, x.nome, x.gestor].filter(Boolean).forEach(function(v){ var k = norm(v); if(!por.has(k)) por.set(k, x); }); });
    var lojas = new Map(refs.lojas.map(function(x){ return [+x.codigo, x]; }));
    var muda = [], iguais = 0, semLoja = [], semReg = [];
    L.linhas.forEach(function(x){
      if(x.loja === 10 || x.loja === 910) return;   // loja 10 = sem regional (regra da Base Mãe)
      var lj = resolverLoja(refs, x.loja); if(lj == null){ semLoja.push(x.loja); return; }
      var rg = por.get(norm(x.regional)); if(!rg){ semReg.push(x.regional); return; }
      var at = lojas.get(lj);
      if(+at.regional_id === +rg.id){ iguais++; return; }
      muda.push({codigo:lj, regional_id:rg.id, atualizado_em:new Date().toISOString()});
    });
    if(muda.length){ await upsertPartes(sb, 'portal_lojas', muda, 'codigo'); await registrarBM(sb, 'regionais', L, muda.length, {origem:origem||'', via:'bases-hub', iguais:iguais}); }
    var av = (semLoja.length ? ' · lojas fora da Base Mãe: '+Array.from(new Set(semLoja)).slice(0,8).join(', ') : '') + (semReg.length ? ' · regional não reconhecida: '+Array.from(new Set(semReg)).slice(0,5).join(', ') : '');
    return {st: muda.length ? 'ok' : 'ja', msg:(muda.length ? fmtN(muda.length)+' loja(s) mudaram de regional' : 'nada a mudar')+' · '+fmtN(iguais)+' já iguais'+av};
  }
  async function lojasBaseMae(sb, L, origem){
    var refs = await refsBaseMae(sb), lojas = new Map(refs.lojas.map(function(x){ return [+x.codigo, x]; }));
    var cods = L.linhas.map(function(x){ return x.codigo; });
    if(cods.length - new Set(cods).size > Math.max(2, cods.length*0.1)) return {st:'nada', msg:'a mesma loja aparece em várias linhas: não é o cadastro de lojas'};
    var rows = [], novas = 0;
    L.linhas.forEach(function(x){
      var at = lojas.get(x.codigo), row = {codigo:x.codigo, atualizado_em:new Date().toISOString()};
      if(x.nome) row.nome = x.nome; if(x.cidade) row.cidade = x.cidade; if(x.uf) row.uf = x.uf;
      if(!at){ novas++; row.ativo = true; row.nome = row.nome || ('Loja ' + x.codigo); }
      else if((!x.nome || x.nome === at.nome) && (!x.cidade || x.cidade === at.cidade) && (!x.uf || x.uf === at.uf)) return;
      rows.push(row);
    });
    if(!rows.length) return {st:'ja', msg:'nada a mudar'};
    var grupos = {};
    rows.forEach(function(r){ var k = Object.keys(r).sort().join(','); (grupos[k] = grupos[k] || []).push(r); });
    for(var k in grupos) await upsertPartes(sb, 'portal_lojas', grupos[k], 'codigo');
    await registrarBM(sb, 'lojas', L, rows.length, {origem:origem||'', via:'bases-hub', novas:novas});
    return {st:'ok', msg:fmtN(rows.length)+' loja(s) atualizada(s)'+(novas ? ', '+novas+' nova(s)' : '')};
  }

  async function gunzipB64(b64){
    var bin = atob(b64), u = new Uint8Array(bin.length);
    for(var i=0;i<bin.length;i++) u[i] = bin.charCodeAt(i);
    return JSON.parse(await new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream('gzip'))).text());
  }
  // última planilha de cada base (portal_bases_recentes): para módulos que guardam a base dentro da própria carga
  async function guardarRecente(sb, L, origem){
    var q = await sb.from('portal_bases_recentes').select('hash').eq('tipo', L.tipo);
    if(q.error) throw q.error;
    if(q.data && q.data[0] && q.data[0].hash === L.hash) return {st:'ja', msg:'já era a base mais recente'};
    var r = await sb.from('portal_bases_recentes').upsert({tipo:L.tipo, arquivo:L.arquivo, hash:L.hash, linhas:L.linhas.length, origem:origem||null,
      dados_gz: await gzipB64({aba:L.aba, linhas:L.bruto})}, {onConflict:'tipo'});
    if(r.error) throw r.error;
    return {st:'ok', msg:'vira a base mais recente para os outros módulos ('+fmtN(L.linhas.length)+' linhas)'};
  }
  // → {tipo, arquivo, origem, enviado_em, enviado_por_email, aba, linhas:[[cabeçalho],[...]]} ou null
  async function recente(sb, tipo){
    var r = await sb.from('portal_bases_recentes').select('tipo,arquivo,hash,linhas,origem,enviado_em,enviado_por_email,dados_gz').eq('tipo', tipo).maybeSingle();
    if(r.error) throw r.error;
    if(!r.data) return null;
    var d = await gunzipB64(r.data.dados_gz);
    return {tipo:tipo, arquivo:r.data.arquivo, hash:r.data.hash, origem:r.data.origem, enviado_em:r.data.enviado_em, enviado_por_email:r.data.enviado_por_email, aba:d.aba, linhas:d.linhas};
  }

  var DESTINOS = {
    folha: [{id:'central', nome:'Central RH · Ponto/Diretoria · Rescisões', fn:folhaCentral, porComp:true},
            {id:'crediario', nome:'Crediário', fn:folhaCrediario, porComp:true}],
    ativos: [{id:'basemae', nome:'Base Mãe (funcionários)', fn:ativosBaseMae},
             {id:'crediario', nome:'Crediário (cadastro)', fn:ativosCrediario},
             {id:'recentes', nome:'Base mais recente do Portal (Descontos de Funcionários)', fn:guardarRecente}],
    regionais: [{id:'basemae', nome:'Base Mãe (loja → regional: Faltas, Comercial, Remanejo)', fn:regionaisBaseMae},
                {id:'recentes', nome:'Base mais recente do Portal (Descontos de Funcionários)', fn:guardarRecente}],
    lojas: [{id:'basemae', nome:'Base Mãe (lojas)', fn:lojasBaseMae},
            {id:'recentes', nome:'Base mais recente do Portal', fn:guardarRecente}]
  };
  var NOME_TIPO = {folha:'Folha de pagamento', ativos:'Funcionários ativos', regionais:'Loja → regional', lojas:'Cadastro de lojas'};

  function avisar(tipo, info){
    var msg = {tipo:'bases-atualizadas', base:tipo, info:info||null, quando:new Date().toISOString(), ver:VER};
    try{ if(typeof BroadcastChannel !== 'undefined'){ var bc = new BroadcastChannel('portal-bases'); bc.postMessage(msg); bc.close(); } }catch(e){}
    try{ if(g.localStorage) g.localStorage.setItem('portal-bases-atualizada', JSON.stringify(msg)); }catch(e){}
  }
  // chamado pelos módulos que exibem essas bases: fn(msg) quando outro módulo publicar
  function aoAtualizar(fn){
    try{ if(typeof BroadcastChannel !== 'undefined'){ var bc = new BroadcastChannel('portal-bases'); bc.onmessage = function(ev){ if(ev && ev.data && ev.data.tipo === 'bases-atualizadas') fn(ev.data); }; } }catch(e){}
    try{ g.addEventListener && g.addEventListener('storage', function(ev){ if(ev.key === 'portal-bases-atualizada' && ev.newValue) try{ fn(JSON.parse(ev.newValue)); }catch(e){} }); }catch(e){}
  }

  /* publicar(file, {sb, origem:'faltas'|'crediario'|'rh'|'descontos'|..., pular:['central'|'crediario'|'basemae'], buffer, nome, lido})
     → {tipo, motivo?, destinos:[{id,nome,comp?,st:'ok'|'ja'|'nada'|'erro',msg}], resumo:'texto', html:'<div>…'} */
  async function publicar(file, opts){
    opts = opts || {};
    var sb = opts.sb || g.sb || g.faSb;
    if(!sb) throw new Error('Supabase indisponível');
    var pular = opts.pular || [];
    var L = opts.lido || await ler(file, opts);
    var res = {tipo:L.tipo, motivo:L.motivo, destinos:[], resumo:'', html:''};
    if(!L.tipo) return res;
    var lista = DESTINOS[L.tipo].filter(function(d){ return pular.indexOf(d.id) < 0; });
    var itens = L.tipo === 'folha' ? L.competencias : [null];
    for(var i=0;i<itens.length;i++){
      for(var j=0;j<lista.length;j++){
        var d = lista[j], x;
        try{ x = await d.fn(sb, L, itens[i] || opts.origem, opts.origem); }
        catch(e){ x = {st:'erro', msg:erroTxt(e)}; }
        x.id = d.id; x.nome = d.nome; if(itens[i]) x.comp = itens[i].comp;
        res.destinos.push(x);
      }
    }
    var ic = {ok:'✅', ja:'ℹ️', nada:'ℹ️', erro:'⚠️'};
    var linhas = res.destinos.map(function(x){ return ic[x.st] + ' ' + x.nome + (x.comp ? ' ' + compLabel(x.comp) : '') + ': ' + (x.st === 'ok' ? 'atualizado — ' : '') + x.msg; });
    var cab = NOME_TIPO[L.tipo] + ' (' + L.arquivo + ') — também enviado para os outros módulos:';
    res.resumo = cab + '\n' + linhas.join('\n');
    var esc = function(s){ return String(s).replace(/[&<>"]/g, function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]; }); };
    res.html = '<div class="bh-res"><b>🔗 ' + esc(cab) + '</b>' + linhas.map(function(l){ return '<div>' + esc(l) + '</div>'; }).join('') + '</div>';
    if(res.destinos.some(function(x){ return x.st === 'ok'; })) avisar(L.tipo, L.tipo === 'folha' ? L.competencias.map(function(C){ return C.comp; }) : null);
    return res;
  }

  // painel flutuante (canto inferior direito) com o resultado; some ao clicar no ✕. Não faz nada fora do navegador.
  function mostrar(res){
    if(!res || !res.html || typeof document === 'undefined' || !document.body) return;
    var id = 'bh-painel', el = document.getElementById(id);
    if(!document.getElementById('bh-css')){
      var st = document.createElement('style'); st.id = 'bh-css';
      st.textContent = '#bh-painel{position:fixed;right:16px;bottom:16px;z-index:99999;max-width:560px;max-height:60vh;overflow:auto;background:#0f1b2d;color:#e8eef8;border:1px solid #2f6fd6;border-radius:12px;box-shadow:0 10px 30px rgba(0,0,0,.45);padding:12px 36px 12px 14px;font:12.5px/1.5 system-ui,-apple-system,Segoe UI,sans-serif}'
        + '#bh-painel .bh-res{margin-top:8px}#bh-painel .bh-res:first-of-type{margin-top:0}#bh-painel .bh-res b{display:block;margin-bottom:4px;color:#9fc3ff}'
        + '#bh-painel .bh-x{position:absolute;top:6px;right:8px;background:none;border:0;color:#9fb0c7;font-size:16px;cursor:pointer}@media print{#bh-painel{display:none}}';
      document.head.appendChild(st);
    }
    if(!el){ el = document.createElement('div'); el.id = id; el.innerHTML = '<button class="bh-x" title="Fechar">✕</button>'; el.querySelector('.bh-x').onclick = function(){ el.remove(); }; document.body.appendChild(el); }
    el.insertAdjacentHTML('beforeend', res.html);
  }
  // atalho para os módulos: publica sem travar a tela e mostra o resultado
  function publicarEmSegundoPlano(file, opts){
    return publicar(file, opts).then(function(res){ if(res.tipo) mostrar(res); return res; })
      .catch(function(e){ console.warn('[Bases do Portal]', e); mostrar({html:'<div class="bh-res"><b>⚠️ ' + String(file && file.name || 'arquivo').replace(/[<>&]/g,'') + ': não consegui enviar para os outros módulos</b><div>' + erroTxt(e).replace(/[<>&]/g,'') + '</div></div>'}); return null; });
  }

  g.BasesHub = {VER:VER, ler:ler, publicar:publicar, publicarEmSegundoPlano:publicarEmSegundoPlano, mostrar:mostrar, recente:recente, aoAtualizar:aoAtualizar, avisar:avisar, compYM:compYM, compLabel:compLabel, _linhaCentral:linhaCentral};
  g.FolhaHub = g.BasesHub;
})(typeof window !== 'undefined' ? window : globalThis);
