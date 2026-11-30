/* Obras & Reformas — Pagamentos dentro do módulo do Portal (2026-10-11, rev. 3: quadro com altura automática;
   2026-10-14: sem a aba Financeiro — o fluxo é direto despesa → pagamento).
   Mantém apenas o Contas a pagar do bloco PAGAMENTOS.
   Remove definitivamente a antiga aba Contas a Pagar, logo abaixo de Prestações de contas.
*/
(function(){
  if(window.__obrasPagamentos)return;window.__obrasPagamentos=true;
  var BASE=(function(){try{return new URL('obras/',document.currentScript.src).href}catch(e){return 'https://raqueri1970-sketch.github.io/portal-esposende-login/obras/'}})();
  var V='20261130-foto-recibo';
  var ABAS=[
    {id:'cap',icone:'📊',rotulo:'Visão geral',titulo:'Despesas e pagamentos · visão geral',url:'obras-contas-pagar/'},
    {id:'pag',icone:'💳',rotulo:'Pagamentos (Presidente)',titulo:'Pagamentos · Presidente',url:'obras-presidente/'},
    {id:'rel',icone:'📑',rotulo:'Relatórios e PDF',titulo:'Relatórios e PDF',url:'obras-relatorios/'}
  ];
  function docs(w,lista,prof){if(prof>4)return lista;try{var d=w.document;if(d)lista.push(d)}catch(e){return lista}for(var i=0;i<w.frames.length;i++){try{docs(w.frames[i],lista,prof+1)}catch(e){}}return lista}
  function ehModuloObras(d){var nav=d.getElementById('nav'),side=d.getElementById('side');return !!(nav&&side&&d.getElementById('t-geral')&&/Obras\s*&\s*Reformas/.test((side.querySelector('.brand')||side).textContent||''))}
  function normaliza(s){return String(s||'').replace(/\s+/g,' ').trim().toLowerCase()}
  function removerContaAntiga(nav){
    [].forEach.call(nav.querySelectorAll('.tab:not([data-obras-pag])'),function(t){
      var tx=normaliza(t.textContent);
      if(tx==='contas a pagar'||tx.indexOf('contas a pagar')===0){try{t.remove()}catch(e){t.style.display='none'}}
    });
  }
  function instalar(d){
    if(d.__obrasPagamentos)return;d.__obrasPagamentos=true;
    var nav=d.getElementById('nav'),main=d.getElementById('main'),ttl=d.getElementById('ttl');
    removerContaAntiga(nav);
    var tools=main&&main.querySelector('.tools'),sub=main&&main.querySelector('.top .sub');
    var css=d.createElement('style');css.textContent='#nav [data-obras-pag]{text-decoration:none;cursor:pointer}#nav .tab-sep{margin:10px 6px 6px;padding-top:10px;border-top:1px solid rgba(148,163,184,.18);font-size:11px;letter-spacing:.08em;text-transform:uppercase;opacity:.65}#t-obras-pag{margin-top:6px}#t-obras-pag iframe{width:100%;height:640px;min-height:420px;border:0;border-radius:14px;background:#070b16;display:block;overflow:hidden}html,body{overflow-x:hidden}';d.head.appendChild(css);
    var sep=d.createElement('div');sep.className='tab-sep';sep.textContent='Pagamentos';nav.appendChild(sep);
    var sec=d.createElement('section');sec.id='t-obras-pag';sec.hidden=true;sec.innerHTML='<iframe title="Obras & Reformas - pagamentos" allow="clipboard-write"></iframe>';main.appendChild(sec);
    var ifr=sec.querySelector('iframe'),atual=null,tituloOriginal=null,ro=null;
    ifr.setAttribute('scrolling','no');
    function ajustar(){try{var dd=ifr.contentDocument;if(!dd||!dd.body)return;var h=Math.ceil(dd.body.scrollHeight)+4;if(h>0&&Math.abs(h-ifr.offsetHeight)>2)ifr.style.height=h+'px'}catch(e){}}
    ifr.addEventListener('load',function(){try{if(ro)ro.disconnect();var dd=ifr.contentDocument;ro=new (ifr.contentWindow.ResizeObserver||ResizeObserver)(ajustar);ro.observe(dd.body);ro.observe(dd.documentElement);ajustar();setTimeout(ajustar,400);setTimeout(ajustar,1500)}catch(e){}});
    function abrir(aba,link){if(tituloOriginal===null&&ttl)tituloOriginal=ttl.textContent;[].forEach.call(main.querySelectorAll(':scope > section'),function(s){if(s!==sec)s.hidden=true});[].forEach.call(nav.querySelectorAll('.tab'),function(t){t.classList.remove('on')});link.classList.add('on');sec.hidden=false;if(tools)tools.style.display='none';if(sub)sub.style.display='none';if(ttl)ttl.textContent=aba.titulo;if(atual!==aba.id){ifr.src=BASE+aba.url+'?v='+V;atual=aba.id}}
    function fechar(){if(sec.hidden)return;sec.hidden=true;[].forEach.call(nav.querySelectorAll('[data-obras-pag]'),function(t){t.classList.remove('on')});if(tools)tools.style.display='';if(sub)sub.style.display=''}
    ABAS.forEach(function(aba){var a=d.createElement('a');a.className='tab';a.href='#';a.setAttribute('data-obras-pag',aba.id);a.textContent=aba.icone+' '+aba.rotulo;a.addEventListener('click',function(ev){ev.preventDefault();ev.stopPropagation();ev.stopImmediatePropagation();abrir(aba,a)},true);nav.appendChild(a)});
    nav.addEventListener('click',function(ev){var t=ev.target.closest&&ev.target.closest('.tab');if(t&&!t.hasAttribute('data-obras-pag'))fechar()},true);
    new MutationObserver(function(){removerContaAntiga(nav)}).observe(nav,{childList:true,subtree:true});
  }
  /* Comprovante em PDF (14/10/2026): o módulo Obras abre o PDF num <iframe> com o link do Supabase, e o Chrome bloqueia
     o leitor de PDF dentro do Portal (quadro isolado / CSP sandbox do Storage) — aparecia "Esta página foi bloqueada".
     Aqui o PDF é baixado e desenhado página a página (pdf.js), sem quadro. Vale para qualquer tela do Portal. */
  // 17/10/2026: jsDelivr (pdfjs-dist) traz as fontes padrão e os cmaps — sem eles, PDF de banco/PicPay sem fonte embutida aparecia com □□□
  var PDFJS='https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/';
  var _pdf=null;
  function pdfjs(){if(!_pdf)_pdf=new Promise(function(ok,erro){if(window.pdfjsLib)return ok(window.pdfjsLib);var sc=document.createElement('script');sc.src=PDFJS+'build/pdf.min.js';
    sc.onload=function(){window.pdfjsLib.GlobalWorkerOptions.workerSrc=PDFJS+'build/pdf.worker.min.js';ok(window.pdfjsLib)};sc.onerror=function(){_pdf=null;erro(new Error('pdf.js nao carregou'))};document.head.appendChild(sc)});return _pdf}
  async function abrirPdf(buf){
    var lib=await pdfjs();
    return lib.getDocument({data:new Uint8Array(buf),cMapUrl:PDFJS+'cmaps/',cMapPacked:true,
      standardFontDataUrl:PDFJS+'standard_fonts/',disableFontFace:true,isEvalSupported:false}).promise;
  }
  function apararMargens(canvas){
    var w=canvas.width,h=canvas.height,pixels=canvas.getContext('2d').getImageData(0,0,w,h).data;
    var x0=w,y0=h,x1=0,y1=0;
    for(var y=0;y<h;y+=2)for(var x=0;x<w;x+=2){
      var i=(y*w+x)*4;
      if(Math.min(pixels[i],pixels[i+1],pixels[i+2])<235){x0=Math.min(x0,x);y0=Math.min(y0,y);x1=Math.max(x1,x);y1=Math.max(y1,y)}
    }
    if(x1<=x0||y1<=y0)return canvas;
    x0=Math.max(0,x0-12);y0=Math.max(0,y0-12);x1=Math.min(w,x1+14);y1=Math.min(h,y1+14);
    var corte=document.createElement('canvas');corte.width=x1-x0;corte.height=y1-y0;
    corte.getContext('2d').drawImage(canvas,x0,y0,corte.width,corte.height,0,0,corte.width,corte.height);return corte;
  }
  async function imagemDaPagina(d,pdf,n,larg,aparar){
    var pg=await pdf.getPage(n),v0=pg.getViewport({scale:1}),vp=pg.getViewport({scale:larg/v0.width*2});
    var canvas=document.createElement('canvas');canvas.width=vp.width;canvas.height=vp.height;
    var ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
    await pg.render({canvasContext:ctx,viewport:vp}).promise;
    var im=d.createElement('img');im.src=(aparar?apararMargens(canvas):canvas).toDataURL('image/png');im.alt='Página '+n;return im;
  }
  function ehPdfStorage(src){return /\/storage\/v1\/object\//.test(src||'')&&/\.pdf(\?|$)/i.test(String(src).split('?')[0]+'?')}
  async function trocarIframePdf(ifr){
    if(ifr.__pdfTrocado)return;ifr.__pdfTrocado=true;
    var d=ifr.ownerDocument,src=ifr.getAttribute('src'),box=d.createElement('div');
    box.setAttribute('style','width:100%;max-height:80vh;overflow:auto;background:#e5e7eb;border-radius:10px;padding:8px;box-sizing:border-box;text-align:center;color:#111;font:14px sans-serif');
    box.textContent='Abrindo o PDF…';ifr.replaceWith(box);
    try{
      var r=await fetch(src);if(!r.ok)throw new Error('HTTP '+r.status);
      // 17/10/2026: o PDF é aberto dentro do quadro do módulo, mas o pdf.js roda na página de fora — as fontes que ele registra
      // não valem no quadro e o texto saía □□□. Agora: letras desenhadas como traço (disableFontFace), página desenhada num
      // canvas da página de fora e entregue ao quadro como imagem.
      var buf=await r.arrayBuffer(),doc=await abrirPdf(buf.slice(0));
      box.textContent='';var larg=Math.max(320,Math.min(900,(box.clientWidth||800)-16));
      for(var n=1;n<=Math.min(doc.numPages,30);n++){
        var im=await imagemDaPagina(d,doc,n,larg);
        im.setAttribute('style','display:block;width:100%;margin:0 auto 8px;background:#fff;border-radius:6px');box.appendChild(im)}
      await doc.destroy();
      var url=URL.createObjectURL(new Blob([buf],{type:'application/pdf'})),a=d.createElement('a');
      a.href=url;a.download=(src.split('?')[0].split('/').pop()||'comprovante.pdf');a.textContent='Baixar o PDF';
      a.setAttribute('style','display:inline-block;margin:6px auto;padding:9px 16px;border-radius:10px;background:#2563eb;color:#fff;text-decoration:none;font-weight:600');box.appendChild(a);
    }catch(e){box.innerHTML='';var a2=d.createElement('a');a2.href=src;a2.target='_blank';a2.rel='noopener';a2.textContent='Não foi possível mostrar aqui ('+(e.message||e)+') — abrir o PDF em outra aba';box.appendChild(a2)}
  }
  function vigiarPdf(d){
    if(d.__vigiaPdf||!d.body)return;d.__vigiaPdf=true;
    var ver=function(){[].forEach.call(d.querySelectorAll('iframe[src]'),function(f){if(ehPdfStorage(f.getAttribute('src')))trocarIframePdf(f)})};
    new MutationObserver(ver).observe(d.body,{childList:true,subtree:true});ver();
  }
  function paginaDoRecibo(r){
    var m=String(r.descricao||'').match(/\bPDF\s+p\.?\s*(\d+)\b/i);
    var n=Number(r.pagina_pdf||(r.ia_json&&r.ia_json.pagina));
    if(Number.isInteger(n)&&n>0)return n;
    return m&&Number(m[1])>0?Number(m[1]):null;
  }
  function visualizadorObras(d,sb,comparar){
    var label=comparar?'Comparação de comprovantes':'Foto do comprovante';
    var dialog=d.createElement('dialog');dialog.className=comparar?'obras-par':'obras-par obras-par-individual';
    dialog.setAttribute('aria-label',label);
    var titulo=d.createElement('header'),nome=d.createElement('h2'),fechar=d.createElement('button'),corpo=d.createElement('div');
    nome.textContent=label;fechar.className='btn';fechar.type='button';fechar.textContent='Fechar';
    fechar.onclick=function(){dialog.close()};titulo.append(nome,fechar);
    corpo.className='obras-par-grade';corpo.textContent=comparar?'Carregando comprovantes…':'Carregando comprovante…';dialog.append(titulo,corpo);
    var urls=[],arquivos=new Map(),pdfs=new Map(),encerrado=false;
    dialog.addEventListener('close',function(){
      encerrado=true;urls.forEach(function(url){URL.revokeObjectURL(url)});
      pdfs.forEach(function(p){p.then(function(pdf){return pdf.destroy()}).catch(function(){})});dialog.remove();
    },{once:true});
    d.body.appendChild(dialog);dialog.showModal();
    async function consultar(chave,campo){
      var cols='id,fornecedor,valor,descricao,data_despesa,status,dup_decisao,arquivo_path,arquivo_hash,pagina_pdf:ia_json->pagina,duplicado_de';
      var res=await sb.from('obras_comprovantes').select(cols).eq(campo||'id',chave).maybeSingle();
      if(res.error)throw res.error;return res.data;
    }
    async function mostrar(r,rotulo){
      var sec=d.createElement('section'),h=d.createElement('h3'),info=d.createElement('p'),visor=d.createElement('div');
      if(rotulo){h.textContent=rotulo;sec.appendChild(h)}
      visor.setAttribute('aria-live','polite');sec.append(info,visor);corpo.appendChild(sec);
      if(!r){info.textContent='Comprovante relacionado indisponível.';return}
      var n=paginaDoRecibo(r),dia=(r.data_despesa||'').slice(0,10).split('-').reverse().join('/');
      info.textContent=[brlTxt(Number(r.valor||0)),r.fornecedor,dia,n?'Página '+n:null].filter(Boolean).join(' · ');
      if(!r.arquivo_path){visor.textContent='Sem arquivo anexado.';return}
      visor.textContent='Abrindo comprovante…';
      try{
        var path=r.arquivo_path;
        if(!arquivos.has(path))arquivos.set(path,sb.storage.from('obras-comprovantes').download(path).then(function(res){
          if(res.error||!res.data)throw new Error('Arquivo indisponível');return res.data;
        }));
        var blob=await arquivos.get(path),imagem,nomeArquivo=path.split('/').pop();
        if(encerrado)return;
        if(/\.pdf$/i.test(path)||blob.type==='application/pdf'){
          if(!pdfs.has(path))pdfs.set(path,blob.arrayBuffer().then(abrirPdf));
          var pdf=await pdfs.get(path);
          if(encerrado)return;
          if(!n&&pdf.numPages>1){visor.textContent='Página do comprovante sem referência no PDF.';return}
          imagem=await imagemDaPagina(d,pdf,n||1,Math.min(780,(visor.clientWidth||500)*1.3),true);
          nomeArquivo='comprovante-pagina-'+(n||1)+'.png';
        }else{
          var url=URL.createObjectURL(blob);urls.push(url);
          imagem=d.createElement('img');imagem.src=url;imagem.alt=rotulo||'Foto do comprovante';
        }
        if(encerrado)return;
        var link=d.createElement('a');
        link.href=imagem.src;link.download=nomeArquivo;link.textContent='Baixar foto';link.className='obras-par-baixar';
        imagem.onerror=function(){
          if(encerrado)return;
          visor.textContent='Não foi possível mostrar a imagem.';link.remove();
        };
        visor.replaceChildren(imagem);sec.appendChild(link);
      }catch(e){if(!encerrado)visor.textContent='Não foi possível abrir este comprovante.'}
    }
    return {consulta:consultar,mostrar:mostrar,corpo:corpo,fechado:function(){return encerrado}};
  }
  async function abrirFotoObras(d,sb,r){
    var v=visualizadorObras(d,sb,false);
    try{
      var recibo=!r.arquivo_path||/\.pdf$/i.test(r.arquivo_path)?await v.consulta(r.id):r;
      if(v.fechado())return;
      if(!recibo){v.corpo.textContent='Comprovante indisponível.';return}
      v.corpo.textContent='';
      await v.mostrar(recibo);
    }catch(e){if(!v.fechado())v.corpo.textContent='Não foi possível consultar o comprovante.'}
  }
  async function abrirComparacaoObras(d,sb,id,relacionado){
    var v=visualizadorObras(d,sb,true);
    try{
      var atual=await v.consulta(id),outro=atual&&(atual.duplicado_de||relacionado);
      var original=outro?await v.consulta(outro):null;
      if(atual&&!original){
        var ref=String(atual.descricao||'').match(/^Duplicado de ([A-Za-z0-9]+#\d+|[0-9a-f-]{36})\s/i);
        if(ref)original=await v.consulta(ref[1],ref[1].includes('#')?'wa_msg_id':'id');
      }
      if(v.fechado())return;
      if(!atual){v.corpo.textContent='Comprovante indisponível.';return}
      v.corpo.textContent='';
      var rotulo=atual.dup_decisao==='reprovada'||atual.dup_decisao==='glosada'?'Duplicidade confirmada':atual.dup_decisao==='aprovada'?'Segundo comprovante':'Em conferência';
      if(original&&/^Foto reenviada|^PDF reenviado/.test(atual.descricao||'')&&atual.arquivo_hash&&atual.arquivo_hash===original.arquivo_hash){
        atual=Object.assign({},atual,{arquivo_path:original.arquivo_path||atual.arquivo_path,pagina_pdf:paginaDoRecibo(original)||paginaDoRecibo(atual)});
      }
      await Promise.all([v.mostrar(original,original&&original.status==='lancado'?'Comprovante lançado':'Comprovante relacionado'),v.mostrar(atual,rotulo)]);
    }catch(e){if(!v.fechado())v.corpo.textContent='Não foi possível consultar os comprovantes.'}
  }
  /* Totais em todo relatório (14/10/2026, pedido do Ricardo): os relatórios abertos em janela nova para imprimir/PDF
     (ex.: "Relatório de Despesas" do módulo Obras) ganham uma linha TOTAL com a quantidade e a soma de cada coluna de valor. */
  function numBR(t){t=String(t||'').replace(/\s+/g,' ').trim();var m=/^(-|−)?\s*(R\$)?\s*(\d{1,3}(\.\d{3})*|\d+),(\d{2})$/.exec(t);
    if(!m)return null;var v=Number(m[3].replace(/\./g,'')+'.'+m[5]);return m[1]?-v:v}
  function brlTxt(v){return v.toLocaleString('pt-BR',{style:'currency',currency:'BRL'})}
  function totalizarTabelas(doc){
    [].forEach.call(doc.querySelectorAll('table'),function(tb){
      if(tb.__totalizada)return;tb.__totalizada=true;
      var linhas=[].filter.call(tb.querySelectorAll('tbody tr, tr'),function(r){return r.closest('table')===tb&&!r.closest('thead')&&!r.closest('tfoot')&&r.querySelector('td')});
      if(linhas.length<1)return;
      if(tb.querySelector('tfoot')||/^\s*total/i.test((linhas[linhas.length-1].cells[0]||{}).textContent||''))return;
      var nCol=0;linhas.forEach(function(r){nCol=Math.max(nCol,r.cells.length)});
      var cab=tb.querySelector('thead tr')||tb.querySelector('tr');
      var somas=[],eh=[];
      for(var c=0;c<nCol;c++){var tot=0,ok=0,cheio=0;
        linhas.forEach(function(r){var cel=r.cells[c];if(!cel)return;var t=(cel.textContent||'').trim();if(!t)return;cheio++;var v=numBR(t);if(v!==null){ok++;tot+=v}});
        var h=cab&&cab.cells[c]?(cab.cells[c].textContent||''):'';
        eh[c]=ok>0&&ok>=cheio*0.6&&!/data|%|n[º°o]\b|qtd/i.test(h);somas[c]=tot}
      if(!eh.some(Boolean))return;
      var doc2=tb.ownerDocument,tf=doc2.createElement('tfoot'),tr=doc2.createElement('tr');
      var rot=eh.indexOf(false);
      for(var k=0;k<nCol;k++){var td=doc2.createElement('td');td.setAttribute('style','font-weight:800;border-top:2px solid #333;background:#eef1f6;color:#111;padding:6px;white-space:nowrap'+(eh[k]?';text-align:right':''));
        td.textContent=eh[k]?brlTxt(somas[k]):(k===rot?'TOTAL ('+linhas.length+')':'');tr.appendChild(td)}
      if(rot<0)tr.cells[0].textContent='TOTAL ('+linhas.length+'): '+brlTxt(somas[0]);
      tf.appendChild(tr);tb.appendChild(tf);
    });
  }
  // Quanto foi duplicado: soma o valor das linhas marcadas como duplicada (não entram no "Lançado", mas o valor aparece).
  function resumoDuplicidade(doc){
    if(!doc.body||doc.getElementById('resumo-dup'))return;var n=0,tot=0;
    [].forEach.call(doc.querySelectorAll('table'),function(tb){
      var cab=tb.querySelector('thead tr')||tb.querySelector('tr');if(!cab)return;
      var iv=-1;[].forEach.call(cab.cells,function(c,i){if(/^\s*valor\s*$/i.test(c.textContent||''))iv=i});if(iv<0)return;
      [].forEach.call(tb.querySelectorAll('tr'),function(r){if(r.closest('thead')||r.closest('tfoot')||!r.querySelector('td'))return;
        if(!/duplicad/i.test(r.textContent||''))return;var v=numBR((r.cells[iv]||{}).textContent);if(v!==null){n++;tot+=v}})});
    if(!n)return;
    var box=doc.createElement('div');box.id='resumo-dup';
    box.setAttribute('style','margin:10px 0;padding:10px 14px;border:2px solid #b91c1c;border-radius:10px;background:#fef2f2;color:#7f1d1d;font:600 14px Arial,sans-serif');
    box.textContent='Valor em duplicidade: '+brlTxt(tot)+' em '+n+' comprovante(s) — não somado no lançado.';
    var t=doc.querySelector('table');if(t&&t.parentNode)t.parentNode.insertBefore(box,t);else doc.body.insertBefore(box,doc.body.firstChild);
  }
  function vigiarRelatorios(d){
    var w=d.defaultView;if(!w||w.__totaisRel)return;w.__totaisRel=true;
    var orig=w.open;
    w.open=function(){var nw=orig.apply(w,arguments);
      try{if(nw&&nw.document){var dd=nw.document,fecha=dd.close.bind(dd);
        dd.close=function(){var r=fecha();try{totalizarTabelas(dd);resumoDuplicidade(dd)}catch(e){console.warn('[Portal] totais:',e)}return r}}}catch(e){}
      return nw};
  }
  /* Dashboard com TODOS os comprovantes (15/10/2026): o Supabase devolve no máximo 1000 linhas por consulta e o módulo
     pedia limit(10000) — o Dashboard mostrava "1000 comprovantes" e deixava de fora os mais antigos (total errado).
     Aqui a consulta de obras_comprovantes passa a buscar em páginas de 1000 (ordem estável por id) e o Dashboard recarrega. */
  function paginarComprovantes(d){
    if(d.__paginaObras||!d.body)return;d.__paginaObras=true;
    var sc=d.createElement('script');
    sc.textContent='('+function(){
      if(typeof sb==='undefined'||!sb||sb.__paginado)return;sb.__paginado=true;
      var orig=sb.from.bind(sb);
      sb.from=function(t){var qb=orig(t);if(t!=='obras_comprovantes')return qb;var sel=qb.select.bind(qb);
        qb.select=function(){var b=sel.apply(null,arguments);if(arguments[1]&&(arguments[1].head||arguments[1].count))return b;
          var lim=b.limit.bind(b);
          b.limit=function(n){if(!(n>1000))return lim.apply(null,arguments);
            b.order('id',{ascending:true});var thenOrig=b.then;
            b.then=function(ok,erro){return (async function(){var todos=[];
              for(var de=0;de<n;de+=1000){b.range(de,Math.min(de+999,n-1));var r=await thenOrig.call(b,function(x){return x});
                if(r.error)return r;todos=todos.concat(r.data||[]);if(!r.data||r.data.length<1000)break}
              return {data:todos,error:null,count:todos.length,status:200,statusText:'OK'}})().then(ok,erro)};
            return b};
          return b};
        return qb};
      if(typeof carregar==='function')try{carregar()}catch(e){}
    }.toString()+')();';
    d.body.appendChild(sc);
  }
  /* Dashboard e Auditoria do módulo Obras (17/10/2026, pedido do Ricardo): mesmos dados, apresentação mais clara.
     - Dashboard: "A pagar hoje" e "Caixa com os prestadores" (da conta corrente) no lugar do reembolso da capa antiga,
       % conferido, valor em R$ em cada indicador e despesas por semana (segunda a domingo).
     - Auditoria: resumo por gravidade, pontos do Agente Auditor do servidor (com a lista e a foto) e regras agrupadas. */
  function melhorarAbas(d){
    if(d.__melhorAbas||!d.body||!d.getElementById('t-geral'))return;
    try{if(typeof d.defaultView.renderGeral!=='function'||typeof d.defaultView.cardAuditoria!=='function')return}catch(e){return}
    d.__melhorAbas=true;
    var sc=d.createElement('script');
    sc.textContent='('+function(){
      if(window.__melhorAbas)return;window.__melhorAbas=true;
      var $=function(id){return document.getElementById(id)};
      var css=document.createElement('style');
      css.textContent='#kpis .kpis{grid-template-columns:repeat(auto-fit,minmax(150px,1fr))}.kpi small{display:block;font-size:13px;color:#cfd6ee;font-weight:600;margin-top:2px}.hero .hbar{height:7px;border-radius:5px;background:rgba(255,255,255,.12);overflow:hidden;margin:8px auto 2px;max-width:220px}.hero .hbar i{display:block;height:100%;background:#8cc8ff}'+
        '.aud2-res{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin:12px 0 4px}.aud2-res div{background:var(--surface);border:1px solid var(--border);border-radius:12px;padding:12px;text-align:center;cursor:pointer}.aud2-res div:hover{border-color:var(--neon)}'+
        '.aud2-res span{display:block;font-size:12.5px;text-transform:uppercase;letter-spacing:.04em;font-weight:700;color:#e6eaf8}.aud2-res b{display:block;font-size:26px;font-weight:800;line-height:1.2}.aud2-res small{display:block;font-size:13px;color:#cfd6ee}'+
        '.aud2-res .r b{color:#ff7b8d}.aud2-res .a b{color:#ffd166}.aud2-res .l b{color:#8cc8ff}.aud2-res .v b{color:#c4b5fd}.aud2-res .g b{color:#4dfc9a}'+
        '.aud2-t{display:flex;align-items:center;gap:10px;font-size:15px;text-transform:uppercase;letter-spacing:.05em;margin:18px 0 4px;font-weight:800}.aud2-t::after{content:"";flex:1;height:1px;background:var(--border)}.aud2-t small{text-transform:none;letter-spacing:0;font-weight:600;color:#cfd6ee;font-size:13.5px}'+
        '.aud-r .ib{background:none;border:1px solid var(--border);color:#cfd6ee;border-radius:999px;width:24px;height:24px;font-size:13px;cursor:pointer;margin-left:6px;font-family:inherit}.aud-r .ib:hover{border-color:var(--neon);color:#fff}'+
        '.aud-r small.ex{display:none}.aud-r.ver small.ex{display:block}'+
        '.aud2-lista{margin:0 0 6px 54px;border-left:2px solid var(--border);padding:4px 0 4px 12px}.aud2-it{display:grid;grid-template-columns:82px 1fr auto auto;gap:10px;align-items:center;padding:7px 4px;border-bottom:1px solid rgba(255,255,255,.07);font-size:14px}'+
        '.aud2-it .m{color:#cfd6ee;font-size:13px;display:block}.aud2-it .vl{font-weight:800;white-space:nowrap}.aud2-it button{background:#262a44;border:1px solid var(--border);color:#fff;border-radius:8px;padding:5px 10px;font-weight:700;cursor:pointer;font-family:inherit;font-size:13px}'+'.aud2-it .bts{display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end}.aud2-it button.revok{background:#15803d;border-color:#16a34a}.aud2-it button.revok:hover{background:#16a34a}.aud2-it button:disabled{opacity:.6;cursor:wait}'+
        '@media(max-width:600px){.aud2-lista{margin-left:6px}.aud2-it{grid-template-columns:1fr auto}.aud2-it .dt{display:none}}';
      document.head.appendChild(css);
      // conta corrente (saldos) e pontos do Agente Auditor do servidor: carregados à parte e guardados por 1 min
      // 21/10/2026 (pedido do Ricardo): o que já foi APROVADO sai do painel do Agente Auditor — despesa paga ou num pagamento
      // aprovado pelo Presidente, duplicidade aprovada, ou conferida por uma pessoa ("revisado"). O ponto continua no banco.
      var X={saldos:[],achados:[],aprovados:{},em:0,carregando:false};
      function carregarExtra(){
        if(X.carregando||Date.now()-X.em<60000||typeof sb==='undefined')return;X.carregando=true;
        Promise.all([sb.from('obras_saldo_prestador').select('prestador,em_aberto,adiantamento_disponivel,saldo_devedor,total_pago'),
          sb.from('obras_auditoria_achados').select('id,comprovante_id,relacionado_id,regra,nivel,mensagem,c:obras_comprovantes!obras_auditoria_achados_comprovante_id_fkey(situacao_pagamento,revisado,dup_decisao)').eq('resolvido',false).not('comprovante_id','is',null).limit(5000),
          sb.from('obras_pagamento_itens').select('comprovante_id,p:obras_pagamentos!inner(status)').in('p.status',['aprovado','pago','auditado']).limit(10000)])
        .then(function(r){
          var ap={};((r[2]&&r[2].data)||[]).forEach(function(i){if(i.comprovante_id)ap[i.comprovante_id]=1});
          ((r[1]&&r[1].data)||[]).forEach(function(a){var c=a.c||{};if(c.situacao_pagamento==='pago'||c.revisado||c.dup_decisao==='aprovada')ap[a.comprovante_id]=1});
          X.saldos=(r[0]&&r[0].data)||[];X.achados=(r[1]&&r[1].data)||[];X.aprovados=ap;X.em=Date.now();X.carregando=false;try{renderGeral()}catch(e){}})
        .catch(function(){X.carregando=false;X.em=Date.now()});
      }
      var SRV={duplicidade_autenticacao:['⛔','Pagamento repetido (mesma autenticação)'],duplicidade_valor_data_fornecedor:['⛔','Possível duplicidade (valor, data e fornecedor)'],
        arquivo_repetido:['🖼','Mesmo arquivo enviado de novo'],sem_comprovante:['📭','Sem documento'],leitura_baixa_confianca:['🔎','Leitura duvidosa da foto'],
        valor_atipico:['💰','Valor fora do padrão'],sem_obra:['🏗','Sem obra informada'],data_incoerente:['📅','Data incoerente'],
        pix_pessoa_fisica_material:['👤','Material pago por PIX a pessoa física'],fornecedor_varias_vezes_dia:['🔁','Mesmo fornecedor várias vezes no dia'],
        ia_suspeita:['🤖','IA viu sinal na foto'],desvio_finalidade_grave:['🚫','Desvio de finalidade'],desvio_finalidade:['🚫','Item de uso pessoal'],
        pix_para_o_proprio:['🪪','Pagou a si mesmo'],material_sem_nota:['📝','Material sem nota fiscal'],outra_cidade:['🗺','Despesa em outra cidade'],
        compra_domingo:['📆','Compra no domingo'],compra_madrugada:['🌙','Despesa de madrugada']};
      var iso=function(x){return x.getFullYear()+'-'+String(x.getMonth()+1).padStart(2,'0')+'-'+String(x.getDate()).padStart(2,'0')};
      var segunda=function(s){var x=new Date(s+'T12:00:00');x.setDate(x.getDate()-(x.getDay()+6)%7);return iso(x)};
      var mais=function(s,n){var x=new Date(s+'T12:00:00');x.setDate(x.getDate()+n);return iso(x)};
      var ddm=function(s){return s.slice(8,10)+'/'+s.slice(5,7)};
      var somaS=function(a,f){return a.reduce(function(t,x){return t+Number(x[f]||0)},0)};
      var irPag=function(){var a=document.querySelector('[data-obras-pag="pag"]');if(a)a.click()};
      var ABERTO={};

      cardAuditoria=function(){
        var ids={};C.forEach(function(r){ids[r.id]=r});
        var com=Object.keys(AUD).filter(function(id){return ids[id]});
        var gv=function(id){return Math.max.apply(null,(AUD[id]||[]).map(function(k){return (REGRAS[k]||{}).g||1}))};
        var gr=com.filter(function(id){return gv(id)>=3}),md=com.filter(function(id){return gv(id)===2}),lv=com.filter(function(id){return gv(id)<=1});
        var vl=function(l){return l.reduce(function(t,id){return t+(Number(ids[id].valor)||0)},0)};
        var ach=X.achados.filter(function(a){var r=ids[a.comprovante_id];return r&&!r.revisado&&!X.aprovados[a.comprovante_id]});
        var crit=ach.filter(function(a){return a.nivel==='critico'});
        var vivos=C.filter(function(r){return r.status!=='cancelado'}),conf=vivos.filter(function(r){return r.revisado}).length,pct=vivos.length?Math.round(conf/vivos.length*100):100;
        var porRegra={};ach.forEach(function(a){(porRegra[a.regra]=porRegra[a.regra]||[]).push(a)});
        var srv=Object.keys(porRegra).map(function(k){var l=porRegra[k];return {k:k,l:l,crit:l.some(function(a){return a.nivel==='critico'}),v:l.reduce(function(t,a){return t+(Number(ids[a.comprovante_id].valor)||0)},0)}})
          .sort(function(a,b){return (b.crit-a.crit)||(b.l.length-a.l.length)});
        var lin=Object.keys(REGRAS).map(function(k){var its=C.filter(function(r){return (AUD[r.id]||[]).indexOf(k)>=0});return {k:k,R:REGRAS[k],n:its.length,v:soma(its)}}).filter(function(x){return x.n});
        var dp=difPrest().filter(function(x){return x.dif!=null&&Math.abs(x.dif)>=0.01});
        var linha=function(x){return '<div class="aud-r '+(x.R.g>=3?'alta':x.R.g==2?'media':'baixa')+'" data-aud="'+x.k+'"><span class="ic">'+x.R.i+'</span><div class="tx"><b>'+x.R.t+' <em>'+x.n+'</em><button class="ib" data-ex title="O que fazer">?</button></b><small class="ex">'+x.R.e+'</small></div><span class="vv">'+brl(x.v)+'</span></div>'};
        var grupo=function(t,l){return l.length?'<div class="aud2-t">'+t+' <small>'+l.length+' tipo(s)</small></div>'+l.map(linha).join(''):''};
        var itens=function(x){return '<div class="aud2-lista" id="srv_'+x.k+'"'+(ABERTO[x.k]?'':' hidden')+'>'+x.l.slice(0,80).map(function(a){var r=ids[a.comprovante_id];
          var par=r.duplicado_de||(['duplicidade_autenticacao','duplicidade_valor_data_fornecedor','arquivo_repetido'].includes(a.regra)&&a.relacionado_id);
          var ver=par?'<button data-par="'+esc(r.id)+'" data-relacionado="'+esc(par)+'">Comparar comprovantes</button>':r.arquivo_path?'<button data-foto="'+r.id+'">ver foto</button>':'';
          return '<div class="aud2-it"><span class="dt">'+dbr(r.data_despesa)+'</span><span><b>'+esc(r.fornecedor||'—')+'</b> · '+esc(r.remetente||'')+'<span class="m">'+esc(String(a.mensagem||'').slice(0,220))+'</span></span><span class="vl">'+brl(r.valor)+'</span><span class="bts">'+ver+'<button class="revok" data-revok="'+a.id+'" title="Conferi: some desta tela">✔ Revisado</button></span></div>'}).join('')+
          (x.l.length>1?'<div class="aud2-it"><span></span><span></span><span></span><span class="bts"><button class="revok" data-revtodos="'+x.k+'">✔ Revisar todos ('+x.l.length+')</button></span></div>':'')+
          (x.l.length>80?'<div class="aud2-it"><span></span><span class="m">mostrando 80 de '+x.l.length+'</span></div>':'')+'</div>'};
        return '<div class="aud"><div class="aud-h"><div><h2>🛡 Auditoria de obra</h2><p>Comece pelos vermelhos. Toque numa linha para ver os comprovantes.</p></div></div>'+
          '<div class="aud2-res">'+
            '<div class="r" data-aud="*"><span>Graves</span><b>'+gr.length+'</b><small>'+brl(vl(gr))+'</small></div>'+
            '<div class="a" data-aud="*"><span>Atenção</span><b>'+md.length+'</b><small>'+brl(vl(md))+'</small></div>'+
            '<div class="l" data-aud="*"><span>Leves</span><b>'+lv.length+'</b><small>'+brl(vl(lv))+'</small></div>'+
            '<div class="v" data-irsrv="1"><span>Agente Auditor</span><b>'+ach.length+'</b><small>'+crit.length+' crítico(s)</small></div>'+
            '<div class="g" data-revisar="1"><span>Conferidos</span><b>'+pct+'%</b><small>'+(vivos.length-conf)+' a revisar</small></div></div>'+
          (dp.length?'<div class="aud2-t">Prestações de contas</div><div class="aud-r alta" data-tab="prest"><span class="ic">⚖</span><div class="tx"><b>Diferença entre declarado e comprovado <em>'+dp.length+'</em></b><small>'+dp.map(function(x){return esc(x.p.numero)+': '+(x.dif<0?'faltam ':'sobram ')+brl(Math.abs(x.dif))}).join(' · ')+'</small></div><span class="vv">'+brl(dp.reduce(function(s,x){return s+Math.abs(x.dif)},0))+'</span></div>':'')+
          '<div class="aud2-t" id="audSrv">🤖 Agente Auditor <small>'+(X.em?ach.length+' ponto(s) em aberto · já aprovados não aparecem':'carregando…')+'</small></div>'+
          (srv.length?srv.map(function(x){var s=SRV[x.k]||['•',x.k];return '<div class="aud-r '+(x.crit?'alta':'media')+'" data-srv="'+x.k+'"><span class="ic">'+s[0]+'</span><div class="tx"><b>'+s[1]+' <em>'+x.l.length+'</em></b><small>'+(x.crit?'crítico':'atenção')+' · toque para '+(ABERTO[x.k]?'fechar':'ver a lista')+'</small></div><span class="vv">'+brl(x.v)+'</span></div>'+itens(x)}).join(''):(X.em?'<div class="empty">Nenhum ponto em aberto do Agente Auditor.</div>':''))+
          grupo('⛔ Graves',lin.filter(function(x){return x.R.g>=3}))+grupo('⚠ Atenção',lin.filter(function(x){return x.R.g==2}))+grupo('ℹ Leves',lin.filter(function(x){return x.R.g<=1}))+
          (!lin.length&&!dp.length&&!srv.length&&X.em?'<div class="empty">Nenhum alerta nos comprovantes.</div>':'')+
          '<div class="aud-rev"><b>A revisar</b> = comprovante que ainda não foi conferido por uma pessoa. Abra o lançamento, compare com a foto e use <b>“Salvar e marcar revisado”</b>.</div></div>';
      };

      renderGeral=function(){
        auditar();carregarExtra();
        var lan=C.filter(conta),vivos=C.filter(function(r){return r.status!=='cancelado'}),rev=vivos.filter(function(r){return !r.revisado});
        var pct=vivos.length?Math.round((vivos.length-rev.length)/vivos.length*100):100;
        var dup=C.filter(function(r){return r.status==='duplicada'}),alertas=C.filter(function(r){return (AUD[r.id]||[]).length});
        var graves=C.filter(function(r){return (AUD[r.id]||[]).some(function(k){return REGRAS[k].g>=3})});
        var S=X.saldos,aPagar=somaS(S,'saldo_devedor'),caixa=S.reduce(function(t,s){return t+Number(s.adiantamento_disponivel||0)-Number(s.em_aberto||0)},0);
        var reg=function(k){return C.filter(function(r){return (AUD[r.id]||[]).indexOf(k)>=0})};
        var kp=function(cls,l,its,f,tab){return '<div class="kpi '+cls+'" '+(tab?'data-tab="'+tab+'"':'data-f="'+dd(f)+'"')+'><span>'+l+'</span><b>'+its.length+'</b><small>'+brl(soma(its))+'</small></div>'};
        $('kpis').innerHTML='<div class="heroes">'+
          hero('g','Despesas comprovadas',kbrl(soma(lan)),lan.length+' comprovantes lançados',{st:'lancado'})+
          '<div class="hero '+(aPagar>0.005?'w':'g')+'" data-pag="1"><div class="hl">Recarga a pagar</div><div class="hv">'+(X.em?brl(aPagar):'…')+'</div><div class="hn">para recompor o fundo de cada prestador · saldo com eles '+(X.em?brl(caixa):'…')+'</div></div>'+
          hero(graves.length?'b':'w','Alertas de auditoria',alertas.length,graves.length+' graves · '+brl(soma(graves))+' em risco',{tab:'aud'})+
          '<div class="hero n" data-f="'+dd({st:'revisar'})+'"><div class="hl">Conferidos por uma pessoa</div><div class="hv">'+pct+'%</div><div class="hbar"><i style="width:'+pct+'%"></i></div><div class="hn">'+rev.length+' a revisar de '+vivos.length+'</div></div>'+
          '</div><div class="kpis">'+
          '<div class="kpi" data-f="'+dd({})+'"><span>Comprovantes</span><b>'+C.length+'</b><small>'+kbrl(soma(C))+'</small></div>'+
          kp(dup.length?'b':'g','Duplicidades',dup,{aud:'duplicidade'})+kp('b','Itens pessoais',reg('pessoal'),{aud:'pessoal'})+
          kp('b','Verba trabalhista',reg('trabalhista'),{aud:'trabalhista'})+kp('w','Sem nota fiscal',reg('sem_fiscal'),{aud:'sem_fiscal'})+
          '<div class="kpi g" data-tab="prest"><span>Prestações</span><b>'+P.length+'</b><small>'+kbrl(P.reduce(function(s,p){return s+(Number(p.valor_declarado)||0)},0))+' declarado</small></div>'+
          '</div>';
        $('kpis').querySelectorAll('[data-f]').forEach(function(k){k.onclick=function(){aplicar(JSON.parse(k.dataset.f))}});
        $('kpis').querySelectorAll('[data-tab]').forEach(function(k){k.onclick=function(){aba(k.dataset.tab)}});
        $('kpis').querySelectorAll('[data-pag]').forEach(function(k){k.onclick=irPag});
        // Auditoria
        $('audit').innerHTML=cardAuditoria();
        var au=$('audit');
        au.querySelectorAll('[data-aud]').forEach(function(el){el.onclick=function(){aplicar({aud:el.dataset.aud})}});
        au.querySelectorAll('[data-tab]').forEach(function(el){el.onclick=function(){aba(el.dataset.tab)}});
        au.querySelectorAll('[data-ex]').forEach(function(el){el.onclick=function(ev){ev.stopPropagation();el.closest('.aud-r').classList.toggle('ver')}});
        au.querySelectorAll('[data-srv]').forEach(function(el){el.onclick=function(){var k=el.dataset.srv;ABERTO[k]=!ABERTO[k];var l=$('srv_'+k);if(l)l.hidden=!ABERTO[k]}});
        au.querySelectorAll('[data-foto]').forEach(function(el){el.onclick=function(ev){ev.stopPropagation();var r=C.find(function(x){return x.id===el.dataset.foto});if(r)verArquivo(r)}});
        au.querySelectorAll('[data-par]').forEach(function(el){el.onclick=function(ev){ev.stopPropagation();window.__obrasCompararComprovantes(sb,el.dataset.par,el.dataset.relacionado)}});
        // Revisado (25/10/2026, pedido do Ricardo): resolve o ponto do Agente Auditor e ele some desta tela (fica no banco,
        // com quem revisou e quando; o Auditor automático não reabre ponto resolvido).
        var revisar=async function(ids,btn){
          if(!ids.length)return;var t=btn.textContent;btn.disabled=true;btn.textContent='Salvando…';
          var r=await sb.rpc('obras_resolver_achados',{p_ids:ids,p_observacao:'Revisado na tela de Auditoria (conferido na foto)'});
          if(r.error){alert('Não salvou: '+r.error.message);btn.disabled=false;btn.textContent=t;return}
          X.achados=X.achados.filter(function(a){return ids.indexOf(a.id)<0});try{renderGeral()}catch(e){}
        };
        au.querySelectorAll('[data-revok]').forEach(function(el){el.onclick=function(ev){ev.stopPropagation();revisar([el.dataset.revok],el)}});
        au.querySelectorAll('[data-revtodos]').forEach(function(el){el.onclick=function(ev){ev.stopPropagation();
          var k=el.dataset.revtodos,ids=X.achados.filter(function(a){return a.regra===k}).map(function(a){return a.id}).filter(function(id){return !!au.querySelector('[data-revok="'+id+'"]')});
          if(!confirm('Marcar como revisados os '+ids.length+' pontos desta lista? Eles somem desta tela.'))return;revisar(ids,el)}});
        au.querySelectorAll('[data-irsrv]').forEach(function(el){el.onclick=function(){var t=$('audSrv');if(t)t.scrollIntoView({behavior:'smooth',block:'start'})}});
        au.querySelectorAll('[data-revisar]').forEach(function(el){el.onclick=function(){aplicar({st:'revisar'})}});
        var nA=$('navAud');if(nA)nA.innerHTML=alertas.length?'<em>'+alertas.length+'</em>':'';
        // Gráficos
        var ch=[];
        if(lan.length){
          var sem={};lan.forEach(function(r){if(!r.data_despesa)return;var s=segunda(r.data_despesa);sem[s]=(sem[s]||0)+(Number(r.valor)||0)});
          var ks=Object.keys(sem).sort().slice(-12);
          ch.push(cc('Despesas por semana · segunda a domingo',colsR(ks.map(function(s){return {l:ddm(s),v:sem[s],f:{st:'lancado',de:s,ate:mais(s,6)}}})),1));
          ch.push(cc('Por categoria',donutR(agrupa(lan,function(r){return r.categoria}).map(function(e){return {l:CATS[e[0]]||e[0],v:e[1],f:{st:'lancado',cat:e[0]}}}),'comprovado')));
          ch.push(cc('Por responsável',donutR(agrupa(lan,function(r){return r.remetente||'—'}).map(function(e){return {l:e[0],v:e[1],f:{st:'lancado',rem:e[0]}}}),'por pessoa')));
          ch.push(cc('Forma de pagamento',donutR(agrupa(lan,function(r){return r.forma_pagamento||'nao_informada'}).map(function(e){return {l:FP[e[0]]||'Não informada',v:e[1],f:{st:'lancado',fp:e[0]},c:{pix:COR.aqua,dinheiro:COR.warn,cartao_debito:COR.blue,cartao_credito:COR.violet,transferencia:COR.orange}[e[0]]||COR.gray}}),'pagamentos')));
          ch.push(cc('Tipo de comprovante',donutR(agrupa(lan,TDf).map(function(e){return {l:e[0],v:e[1],f:{st:'lancado',td:e[0]},c:{'Nota/cupom fiscal':COR.ok,'Só comprovante PIX':COR.aqua,'App de corrida / cartão':COR.blue,'Recibo (sem nota)':COR.warn,'Outros':COR.gray}[e[0]]}}),'documentos')));
          ch.push(cc('Por loja / obra',hbars(agrupa(lan,function(r){return r.loja||'Sem loja'}).slice(0,10).map(function(e){return {l:e[0],v:e[1],f:{st:'lancado',loja:e[0]}}}))));
          ch.push(cc('Maiores fornecedores',hbars(agrupa(lan,function(r){return r.fornecedor||'—'}).slice(0,10).map(function(e){return {l:e[0],v:e[1],f:{st:'lancado',forn:e[0]}}}),COR.violet)));
          ch.push(cc('Despesas por mês',colsR(agrupa(lan,function(r){return (r.data_despesa||'').substring(0,7)}).filter(function(e){return e[0]}).sort(function(a,b){return a[0]<b[0]?-1:1}).map(function(e){return {l:e[0].split('-').reverse().join('/'),v:e[1],f:{st:'lancado',mes:e[0]}}}))));
        }
        var dp=difPrest(),mx=Math.max.apply(null,[1].concat(dp.map(function(y){return Math.max(Number(y.p.valor_declarado)||0,y.cp)})));
        if(dp.length)ch.push(cc('Prestações — declarado × comprovado',dp.map(function(x){return '<div class="pb" data-prest="'+x.p.id+'"><span class="l">'+esc(x.p.numero)+'</span><div class="pbb"><i class="d" style="width:'+((Number(x.p.valor_declarado)||0)/mx*100)+'%"></i><i class="c" style="width:'+(x.cp/mx*100)+'%"></i></div><span class="v">'+(x.p.valor_declarado!=null?brl(x.p.valor_declarado):'sem capa')+'<small>'+(x.n?brl(x.cp)+(x.dif!=null&&Math.abs(x.dif)>=0.01?' <em class="'+(x.dif<0?'neg':'pos')+'">('+(x.dif<0?'−':'+')+brl(Math.abs(x.dif))+')</em>':' ✓'):'não lançada')+'</small></span></div>'}).join('')+'<p class="legp"><i class="d"></i> declarado na capa <i class="c"></i> comprovado pelas fotos</p>',1));
        $('charts').innerHTML=ch.join('');
        $('charts').querySelectorAll('[data-f]').forEach(function(b){b.onclick=function(){aplicar(JSON.parse(b.dataset.f))}});
        $('charts').querySelectorAll('[data-prest]').forEach(function(b){b.onclick=function(){aplicar({prest:b.dataset.prest})}});
      };
      if(C&&C.length)renderGeral();
    }.toString()+')();';
    d.body.appendChild(sc);
  }
  /* Buscador do Dashboard (16/10/2026, pedido do Ricardo): barra no topo do Dashboard do módulo Obras com busca por texto
     e por período (semana de segunda a domingo, mês, ou de/até). Os cards e gráficos passam a somar só o que está no filtro,
     e clicar num número abre os comprovantes já com o mesmo período/busca. */
  function buscadorDashboard(d){
    if(d.__buscaDash||!d.body||!d.getElementById('t-geral')||!d.getElementById('kpis'))return;
    try{if(typeof d.defaultView.renderGeral!=='function'||typeof d.defaultView.aplicar!=='function')return}catch(e){return}  // espera o script do módulo rodar
    d.__buscaDash=true;
    var sc=d.createElement('script');
    sc.textContent='('+function(){
      if(typeof renderGeral!=='function'||window.__buscaDash)return;window.__buscaDash=true;
      var $=function(id){return document.getElementById(id)};
      var PER={p:'tudo',sem:'',de:'',ate:'',q:''};
      var iso=function(x){return x.getFullYear()+'-'+String(x.getMonth()+1).padStart(2,'0')+'-'+String(x.getDate()).padStart(2,'0')};
      var hoje=function(){return iso(new Date())};
      var mais=function(s,n){var x=new Date(s+'T12:00:00');x.setDate(x.getDate()+n);return iso(x)};
      var segunda=function(s){var x=new Date((s||hoje())+'T12:00:00');x.setDate(x.getDate()-(x.getDay()+6)%7);return iso(x)};
      var br=function(s){return s?s.split('-').reverse().join('/'):''};
      function faixa(){
        var h=hoje(),sg=segunda(h);
        if(PER.p==='semana')return [sg,mais(sg,6)];
        if(PER.p==='passada')return [mais(sg,-7),mais(sg,-1)];
        if(PER.p==='sem'&&PER.sem)return [PER.sem,mais(PER.sem,6)];
        if(PER.p==='mes')return [h.slice(0,8)+'01',h];
        if(PER.p==='mesant'){var x=new Date(h.slice(0,8)+'01T12:00:00');x.setDate(0);var f=iso(x);return [f.slice(0,8)+'01',f]}
        if(PER.p==='per')return [PER.de||'',PER.ate||''];
        return ['',''];
      }
      /* Busca sem acento (03/11/2026, auditoria de combustível): "combustivel" não achava "Combustível" e o Dashboard
         mostrava 8 de 52 abastecimentos de outubro. Agora: ignora acento e maiúscula, cada palavra precisa aparecer
         (em qualquer ordem) e "combustível" também acha gasolina, etanol, álcool, diesel e abastecimento.
         Para esses sinônimos não vale o nome da categoria ("Transporte/combustível"), senão Uber e passagem entrariam. */
      var semAcento=function(s){return String(s==null?'':s).normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase()};
      var SINONIMOS=[{raiz:'combust',acha:['combust','gasolin','etanol','alcool','diesel','abastec']}];
      function termosBusca(q){
        return semAcento(q).split(/\s+/).filter(Boolean).map(function(w){
          var s=SINONIMOS.filter(function(x){return w.indexOf(x.raiz)===0||(w.length>=5&&x.raiz.indexOf(w)===0)})[0];
          return s?{lista:s.acha,semCategoria:true}:{lista:[w],semCategoria:false};
        });
      }
      function textoPassa(r,q){
        var ts=termosBusca(q);if(!ts.length)return true;
        var base=semAcento([r.fornecedor,r.loja,r.descricao,r.remetente,r.cnpj,r.legenda,r.autenticacao].join(' '));
        var cat=semAcento(typeof CATS!=='undefined'?CATS[r.categoria]:'');
        return ts.every(function(t){var txt=t.semCategoria?base:base+' '+cat;return t.lista.some(function(p){return txt.indexOf(p)>=0})});
      }
      window.__obrasTextoPassa=textoPassa;
      function passa(r){
        var fx=faixa(),dt=r.data_despesa||'';
        if(fx[0]&&dt<fx[0])return false;if(fx[1]&&(!dt||dt>fx[1]))return false;
        if(PER.q&&!textoPassa(r,PER.q))return false;
        return true;
      }
      // A lista de Comprovantes (aberta ao clicar num número) usa a mesma busca sem acento.
      if(typeof renderLista==='function'){
        var origLista=renderLista;
        renderLista=function(){
          var campo=$('q'),q=((typeof F!=='undefined'&&F&&F.q)||(campo&&campo.value)||'').trim();
          if(!q)return origLista.apply(this,arguments);
          var C0=C,fq=(typeof F!=='undefined'&&F)?F.q:undefined,vq=campo?campo.value:'';
          try{
            C=C0.filter(function(r){return textoPassa(r,q)});
            if(typeof F!=='undefined'&&F)F.q='';if(campo)campo.value='';
            return origLista.apply(this,arguments);
          }finally{C=C0;if(typeof F!=='undefined'&&F)F.q=fq;if(campo)campo.value=vq}
        };
      }
      var ativo=function(){var fx=faixa();return !!(fx[0]||fx[1]||PER.q)};
      var origRender=renderGeral,origAplicar=aplicar;
      renderGeral=function(){
        if(!ativo()){var r0=origRender.apply(this,arguments);resumo(C.length);return r0}
        var fx=faixa(),C0=C,P0=P,n=0,r1;
        try{
          C=C0.filter(passa);n=C.length;
          P=P0.filter(function(p){var a=p.periodo_inicio||'',b=p.periodo_fim||a;return !(fx[1]&&a&&a>fx[1])&&!(fx[0]&&b&&b<fx[0])});
          r1=origRender.apply(this,arguments);
        }finally{C=C0;P=P0}
        resumo(n);return r1;
      };
      aplicar=function(f){
        f=Object.assign({},f||{});var fx=faixa();
        if(fx[0]&&!f.de)f.de=fx[0];if(fx[1]&&!f.ate)f.ate=fx[1];if(PER.q&&!f.q)f.q=PER.q;
        return origAplicar(f);
      };
      function semanas(){
        var vis={},lista=[];(C||[]).forEach(function(r){if(r.data_despesa)vis[segunda(r.data_despesa)]=1});
        vis[segunda(hoje())]=1;Object.keys(vis).sort().reverse().slice(0,60).forEach(function(s){lista.push(s)});return lista;
      }
      function resumo(n){
        var el=$('buscaDashInfo');if(!el)return;var fx=faixa();
        el.textContent=ativo()?('Mostrando '+n+' de '+C.length+' comprovantes'+(fx[0]||fx[1]?' · '+(fx[0]?br(fx[0]):'início')+' a '+(fx[1]?br(fx[1]):'hoje'):'')+(PER.q?' · busca “'+PER.q+'”':'')):'Mostrando todos os '+C.length+' comprovantes';
        var sel=$('bdSem');if(sel){var atual=sel.value,ops=semanas();
          sel.innerHTML='<option value="">Escolha a semana…</option>'+ops.map(function(s){return '<option value="'+s+'">'+br(s)+' a '+br(mais(s,6))+'</option>'}).join('');
          sel.value=PER.sem||atual||''}
      }
      var css=document.createElement('style');
      css.textContent='#buscaDash{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:0 0 14px;padding:12px 14px;border:1px solid rgba(148,163,184,.22);border-radius:14px;background:rgba(15,23,42,.55)}#buscaDash input,#buscaDash select{background:#0b1222;color:#e2e8f0;border:1px solid rgba(148,163,184,.3);border-radius:10px;padding:8px 10px;font:inherit;font-size:14px}#buscaDash input[type=search]{flex:1 1 260px;min-width:180px}#buscaDash .bd-l{font-size:12px;opacity:.7}#buscaDash button{background:#1e293b;color:#e2e8f0;border:1px solid rgba(148,163,184,.3);border-radius:10px;padding:8px 12px;cursor:pointer;font:inherit;font-size:14px}#buscaDashInfo{flex-basis:100%;font-size:13px;color:#93c5fd}#buscaDash [hidden]{display:none!important}';
      document.head.appendChild(css);
      var box=document.createElement('div');box.id='buscaDash';
      box.innerHTML='<input type="search" id="bdQ" placeholder="🔎 Buscar no Dashboard: fornecedor, loja, descrição, responsável, CNPJ…">'+
        '<select id="bdP" title="Período"><option value="tudo">Todo o período</option><option value="semana">Esta semana (seg–dom)</option><option value="passada">Semana passada</option><option value="sem">Escolher semana…</option><option value="mes">Este mês</option><option value="mesant">Mês passado</option><option value="per">De / até…</option></select>'+
        '<select id="bdSem" hidden></select>'+
        '<span id="bdPer" hidden><span class="bd-l">de</span> <input type="date" id="bdDe"> <span class="bd-l">até</span> <input type="date" id="bdAte"></span>'+
        '<button type="button" id="bdLimpa">Limpar</button><div id="buscaDashInfo"></div>';
      var alvo=$('t-geral'),hint=alvo.querySelector('.hint');alvo.insertBefore(box,hint?hint.nextSibling:alvo.firstChild);
      var t=null;
      function aplicarBusca(){
        PER.p=$('bdP').value;PER.sem=$('bdSem').value;PER.de=$('bdDe').value;PER.ate=$('bdAte').value;PER.q=$('bdQ').value.trim();
        if(PER.p==='sem'&&!PER.sem){PER.sem=segunda(hoje())}
        $('bdSem').hidden=PER.p!=='sem';$('bdPer').hidden=PER.p!=='per';
        // CSV e Relatório/PDF seguem o mesmo período e busca
        try{var fx=faixa();F.de=fx[0];F.ate=fx[1];F.q=PER.q;$('fDe').value=fx[0];$('fAte').value=fx[1];$('q').value=PER.q;if(typeof renderLista==='function')renderLista()}catch(e){}
        renderGeral();
        try{if($('bdSem').value!==PER.sem)$('bdSem').value=PER.sem}catch(e){}
      }
      $('bdQ').addEventListener('input',function(){clearTimeout(t);t=setTimeout(aplicarBusca,250)});
      ['bdP','bdSem','bdDe','bdAte'].forEach(function(id){$(id).addEventListener('change',aplicarBusca)});
      $('bdLimpa').onclick=function(){$('bdQ').value='';$('bdP').value='tudo';$('bdSem').value='';$('bdDe').value='';$('bdAte').value='';aplicarBusca()};
      if(C&&C.length)renderGeral();else resumo(0);
    }.toString()+')();';
    d.body.appendChild(sc);
  }
  /* Status reversível e duplicidade só com o MESMO documento (19/10/2026, pedido do Ricardo).
     - Comprovante cancelado por engano: ao abrir, mostra o status atual, o botão "↩ Voltar para Lançado" e "Alterar status",
       pedindo o motivo. Toda troca fica em obras_status_historico (de → para, motivo, quem, quando — gravado por trigger) e o
       histórico aparece no próprio comprovante. O "Cancelar" e a troca pelo campo Status também pedem o motivo.
     - "Possível duplicidade" (Auditoria da tela): só quando é o mesmo documento — mesma autenticação/NSU/nº do documento, ou o
       mesmo favorecido com o mesmo valor, data e hora ATÉ OS SEGUNDOS. Mesmo valor e data com horário diferente, só até os
       minutos ou sem horário NÃO conta. A foto idêntica já chega como "Foto duplicada" pelo robô. */
  function revisaoObras(d){
    if(d.__revObras||!d.body)return;
    try{var w=d.defaultView;if(typeof w.abrir!=='function'||typeof w.mesmaDespesa!=='function'||typeof w.renderLista!=='function')return}catch(e){return}
    d.__revObras=true;
    w.__obrasCompararComprovantes=function(sb,id,relacionado){return abrirComparacaoObras(d,sb,id,relacionado)};
    w.__obrasFotoComprovante=function(sb,r){return abrirFotoObras(d,sb,r)};
    var sc=d.createElement('script');
    sc.textContent='('+function(){
      if(window.__revObras)return;window.__revObras=true;
      if(typeof verArquivo==='function'){
        var verArquivoOriginal=verArquivo;
        verArquivo=function(r){
          if(r&&r.id&&C.some(function(x){return x.id===r.id}))return window.__obrasFotoComprovante(sb,r);
          return verArquivoOriginal.apply(this,arguments);
        };
      }
      var hs=function(h){var m=String(h||'').match(/^\s*(\d{1,2}):(\d{2}):(\d{2})/);return m?(m[1].length<2?'0'+m[1]:m[1])+':'+m[2]+':'+m[3]:null};
      var aut=function(r){return String(r.autenticacao||'').replace(/\s+/g,'')};
      mesmaDespesa=function(a,b){
        if(aut(a).length>=6&&aut(a)===aut(b))return true;
        var ba=benefDe(a),bb=benefDe(b);if(ba&&bb&&ba!==bb)return false;
        var pa=pagadorDe(a),pb=pagadorDe(b);if(pa&&pb&&pa!==pb)return false;
        var fa=recebedor(a),fb=recebedor(b);if(!fa||!fb)return false;
        if(!(fa===fb||fa.indexOf(fb)>=0||fb.indexOf(fa)>=0||fa.split(' ')[0]===fb.split(' ')[0]))return false;
        var ha=hs(a.hora_documento);return !!ha&&ha===hs(b.hora_documento);
      };
      if(REGRAS&&REGRAS.duplicidade)REGRAS.duplicidade.e='Só é duplicidade quando é o MESMO documento: a mesma foto, o mesmo nº de autenticação/NSU/documento, ou o mesmo favorecido com o mesmo valor, a mesma data e a mesma hora ATÉ OS SEGUNDOS. Mesmo valor e data com horário diferente, só até os minutos ou sem horário NÃO é duplicidade. Compare as duas fotos. Se já houve dois pagamentos, registre um apontamento de auditoria.';
      var css=document.createElement('style');
      css.textContent='.revbox{margin:12px 0 4px;padding:12px 14px;border:1px solid #f59e0b;border-radius:12px;background:rgba(245,158,11,.08);display:flex;flex-wrap:wrap;gap:8px;align-items:center}.revbox b{flex-basis:100%;font-size:14px}.revbox select{background:#0b1222;color:#e2e8f0;border:1px solid rgba(148,163,184,.35);border-radius:10px;padding:8px 10px;font:inherit}.revhist{margin-top:10px;font-size:13px;color:#cfd6ee}.revhist div{padding:4px 0;border-top:1px solid rgba(255,255,255,.07)}';
      document.head.appendChild(css);
      var esc2=function(v){return String(v==null?'':v).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]})};
      function pedirMotivo(de,para){var m=prompt('Motivo da mudança de status: '+(STS[de]||de)+' → '+(STS[para]||para)+'\n(fica no histórico do comprovante)','');return m===null?null:m.trim()}
      async function mudarStatus(r,novo,btn){
        if(novo===r.status)return;var motivo=pedirMotivo(r.status,novo);if(motivo===null)return;
        var t=btn.textContent;btn.disabled=true;btn.textContent='Salvando…';
        var upd={status:novo,status_motivo:motivo||null,revisado:true,updated_at:new Date().toISOString()};
        var res=await sb.from('obras_comprovantes').update(upd).eq('id',r.id).select('id');
        if(res.error&&/FOTO_IGUAL/.test(res.error.message)){alert('Bloqueado: '+res.error.message.replace(/^FOTO_IGUAL:\s*/,''));btn.disabled=false;btn.textContent=t;return}
        if(res.error||!res.data||!res.data.length){alert('Não salvou: '+(res.error?res.error.message:'sem permissão')+'\n(Só administrador/controladoria/diretoria pode alterar.)');btn.disabled=false;btn.textContent=t;return}
        Object.assign(r,upd);renderGeral();renderLista();renderPrest();
      }
      async function historico(r,box){
        var res=await sb.from('obras_status_historico').select('status_de,status_para,motivo,alterado_por,alterado_em').eq('comprovante_id',r.id).order('alterado_em',{ascending:false}).limit(20);
        if(res.error){box.textContent='Histórico do status indisponível ('+res.error.message+')';return}
        var l=res.data||[];
        box.innerHTML='<b>Histórico do status</b>'+(l.length?l.map(function(h){return '<div>'+new Date(h.alterado_em).toLocaleString('pt-BR')+' · <b>'+esc2(STS[h.status_de]||h.status_de||'—')+' → '+esc2(STS[h.status_para]||h.status_para)+'</b> · '+esc2(h.alterado_por||'')+(h.motivo?' · motivo: “'+esc2(h.motivo)+'”':'')+'</div>'}).join(''):'<div>Nenhuma troca de status registrada (o registro começou em 19/10/2026).</div>');
      }
      // Foto igual já lançada (25/10/2026, caso Patricia R$ 60 do Jhony paga 2x): mostra o lançamento que já existe com a
      // MESMA foto e trava o "Voltar para Lançado". O banco também bloqueia (trigger obras_bloqueia_foto_igual_trg).
      // Vários recibos da mesma mensagem (#0, #1...) não contam como foto igual.
      var dtBR=function(v,hora){if(!v)return '—';var d=new Date(String(v).length<=10?v+'T12:00:00':v);return hora?d.toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'}):d.toLocaleDateString('pt-BR')};
      var brl2=function(v){return Number(v||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'})};
      var base=function(m,id){return String(m||id||'').split('#')[0]};
      async function fotoIgual(r,box){
        try{
          var eu=await sb.from('obras_comprovantes').select('arquivo_hash,wa_msg_id,wa_data').eq('id',r.id).maybeSingle();
          if(eu.error||!eu.data||!eu.data.arquivo_hash)return;
          var ig=await sb.from('obras_comprovantes').select('id,wa_msg_id').eq('arquivo_hash',eu.data.arquivo_hash).eq('status','lancado').neq('id',r.id);
          var ids=(ig.data||[]).filter(function(x){return base(x.wa_msg_id,x.id)!==base(eu.data.wa_msg_id,r.id)}).map(function(x){return x.id});
          if(!ids.length)return;
          var det=await sb.from('obras_despesas_pagamento').select('id,prestador,fornecedor,valor,data_despesa,hora_documento,wa_data,situacao,ultimo_pagamento_numero,pago_em,arquivo_path').in('id',ids);
          var l=det.data||[];if(!l.length)return;
          var bt=box.querySelector('[data-rev]');if(bt){bt.disabled=true;bt.textContent='↩ Voltar para Lançado — BLOQUEADO (foto igual já lançada)';bt.title='Já existe lançamento com a mesma foto'}
          var av=document.createElement('div');
          av.style.cssText='flex-basis:100%;margin-top:6px;padding:10px 12px;border:1px solid #ef4444;border-radius:10px;background:rgba(239,68,68,.10)';
          av.innerHTML='<div style="font-weight:700;color:#fca5a5;margin-bottom:6px">⛔ Já existe lançamento com a MESMA foto — não pode voltar para Lançado (pagaria duas vezes)</div>'+
            '<div style="font-size:13px;margin-bottom:6px">Esta foto foi enviada em <b>'+esc2(dtBR(eu.data.wa_data,true))+'</b>.</div>'+
            l.map(function(x){var pago=x.situacao==='pago'||x.ultimo_pagamento_numero;
              return '<div data-ig="'+esc2(x.id)+'" style="padding:8px 0;border-top:1px solid rgba(255,255,255,.1);font-size:13px;line-height:1.6">'+
                '<b>'+esc2(x.fornecedor||'Fornecedor não lido')+'</b> · <b>'+brl2(x.valor)+'</b> · '+esc2(x.prestador||'')+'<br>'+
                'Despesa de '+esc2(dtBR(x.data_despesa))+(x.hora_documento?' '+esc2(String(x.hora_documento).slice(0,8)):'')+' · enviada em <b>'+esc2(dtBR(x.wa_data,true))+'</b><br>'+
                (pago?'<span style="color:#86efac">JÁ PAGO'+(x.ultimo_pagamento_numero?' no pagamento nº '+esc2(x.ultimo_pagamento_numero):'')+(x.pago_em?' em '+esc2(dtBR(x.pago_em)):'')+'</span>':'<span style="color:#fcd34d">Lançado, ainda a pagar</span>')+
                '<div style="margin-top:6px;display:flex;gap:8px;flex-wrap:wrap">'+(x.arquivo_path?'<button class="btn" data-igfoto="'+esc2(x.id)+'">Ver a foto do lançamento</button>':'')+
                '<button class="btn" data-igabrir="'+esc2(x.id)+'">Abrir o lançamento</button></div></div>'}).join('')+
            '<div style="font-size:12px;color:#cbd5e1;margin-top:6px">Se este aqui é o certo, cancele o outro primeiro.</div>';
          box.appendChild(av);
          av.querySelectorAll('[data-igfoto]').forEach(function(b){b.onclick=function(ev){
            ev.stopPropagation();
            var original=l.find(function(x){return x.id===b.dataset.igfoto});
            if(original)window.__obrasFotoComprovante(sb,original);
          }});
          av.querySelectorAll('[data-igabrir]').forEach(function(b){b.onclick=function(ev){ev.stopPropagation();
            var el=document.querySelector('[data-id="'+b.getAttribute('data-igabrir')+'"]');
            if(!el){alert('O lançamento não está na lista atual (filtro). Procure por: '+(l[0].fornecedor||'')+' '+brl2(l[0].valor));return}
            if(!el.classList.contains('open'))abrir(el);el.scrollIntoView({behavior:'smooth',block:'start'})}});
        }catch(e){console.warn('foto igual',e)}
      }
      var origAbrir=abrir;
      abrir=function(row){
        origAbrir(row);
        if(!row.classList.contains('open'))return;
        var r=C.find(function(x){return x.id===row.dataset.id});if(!r)return;
        var rd=row.querySelector('.rd'),acts=rd.querySelector('.acts');if(!acts)return;
        // Cancelar com motivo
        var bc=rd.querySelector('[data-a="cancelar"]');
        if(bc)bc.onclick=function(ev){ev.stopPropagation();mudarStatus(r,'cancelado',bc)};
        // Troca pelo campo Status + "Salvar": pede o motivo e manda junto (campo escondido lido pelo Salvar original)
        var sel=rd.querySelector('select[data-c="status"]');
        if(sel){var hid=document.createElement('input');hid.type='hidden';hid.setAttribute('data-c','status_motivo');hid.value=r.status_motivo||'';sel.parentNode.appendChild(hid);
          sel.addEventListener('change',function(){if(sel.value===r.status){hid.value=r.status_motivo||'';return}var m=pedirMotivo(r.status,sel.value);if(m===null){sel.value=r.status;return}hid.value=m})}
        // Status diferente de Lançado: reverter ou alterar
        if(r.status!=='lancado'){
          var outros=Object.keys(STS).filter(function(k){return k!==r.status&&k!=='lancado'});
          var box=document.createElement('div');box.className='revbox';
          box.innerHTML='<b>Status atual: '+esc2(STS[r.status]||r.status)+(r.status==='cancelado'?' — NÃO soma no total.':'')+' Cancelado ou marcado por engano? Reverta aqui.</b>'+
            '<button class="btn pri" data-rev="lancado">↩ Voltar para Lançado (volta a somar)</button>'+
            (outros.length?'<select data-revsel>'+outros.map(function(k){return '<option value="'+k+'">'+esc2(STS[k])+'</option>'}).join('')+'</select><button class="btn" data-rev2>Alterar para este status</button>':'');
          acts.parentNode.insertBefore(box,acts);
          box.querySelector('[data-rev]').onclick=function(ev){ev.stopPropagation();mudarStatus(r,'lancado',ev.currentTarget)};
          var b2=box.querySelector('[data-rev2]');if(b2)b2.onclick=function(ev){ev.stopPropagation();mudarStatus(r,box.querySelector('[data-revsel]').value,b2)};
          box.onclick=function(ev){ev.stopPropagation()};
          fotoIgual(r,box);
        }
        var hb=document.createElement('div');hb.className='revhist';hb.textContent='Carregando histórico do status…';rd.appendChild(hb);historico(r,hb);
      };
      // Na própria lista (19/10/2026): cancelado ganha "↩ Reverter" sem abrir o comprovante, e a barra de cima ganha o atalho
      // "Ver cancelados (N)" para rever todos os cancelados de uma vez.
      var origLista=renderLista;
      renderLista=function(){
        var ret=origLista.apply(this,arguments);
        try{
          var porId=new Map(C.map(function(r){return [r.id,r]}));
          document.querySelectorAll('#list .row').forEach(function(row){
            var r=porId.get(row.dataset.id);if(!r)return;
            var duplicidade=r.status==='duplicada'||r.duplicado_de;
            if(!duplicidade&&r.status!=='cancelado')return;
            var f=row.querySelector('.rs .f');if(!f)return;
            var aps=f.querySelector('.aps');if(!aps){aps=document.createElement('div');aps.className='aps';f.appendChild(aps)}
            if(duplicidade&&!aps.querySelector('.obras-btn-par')){
              var par=document.createElement('button');par.type='button';par.className='apv obras-btn-par';par.textContent='Comparar comprovantes';
              par.onclick=function(ev){ev.preventDefault();ev.stopPropagation();window.__obrasCompararComprovantes(sb,r.id)};aps.appendChild(par);
              var status=Array.from(row.querySelectorAll('.rs span')).find(function(s){return s.children.length===0&&s.textContent.trim()==='Foto duplicada'});
              if(status)status.textContent=r.dup_decisao==='reprovada'||r.dup_decisao==='glosada'?'Duplicidade confirmada':'Duplicidade a conferir';
            }
            if(r.status!=='cancelado'||aps.querySelector('.revq'))return;
            var b=document.createElement('button');b.className='apv revq';b.title='Cancelado por engano? Volta a somar (pede o motivo)';b.textContent='↩ Reverter (voltar a Lançado)';
            b.onclick=function(ev){ev.stopPropagation();mudarStatus(r,'lancado',b)};aps.appendChild(b);
          });
          var bulk=document.getElementById('bulk');
          if(bulk&&!bulk.querySelector('.vercanc')){
            var n=C.filter(function(x){return x.status==='cancelado'}).length,noFiltro=typeof F==='object'&&F&&F.st==='cancelado';
            if(n||noFiltro){var vb=document.createElement('button');vb.className='btn vercanc';
              vb.textContent=noFiltro?'✕ Sair dos cancelados (ver todos)':'🚫 Ver cancelados ('+n+') — rever ou reverter';
              vb.onclick=function(){var f=Object.assign({},F);if(noFiltro)delete f.st;else f.st='cancelado';aplicar(f)};bulk.appendChild(vb)}
          }
        }catch(e){console.warn('[Portal] cancelados:',e)}
        return ret;
      };
      var css2=document.createElement('style');css2.textContent=`
        .apv.revq{background:#f59e0b;color:#111;border-color:#f59e0b;font-weight:700}#bulk .vercanc{margin-left:auto}
        .apv.obras-btn-par{background:#152b48;color:#bfdbfe;border-color:#375c86}
        .obras-par{width:min(1100px,calc(100% - 32px));max-height:calc(100vh - 32px);box-sizing:border-box;background:#131827;color:#e5edf9;border:1px solid #3b4964;border-radius:14px;padding:0;overflow:auto}
        .obras-par::backdrop{background:rgba(3,6,14,.77)}
        .obras-par header{position:sticky;top:0;z-index:1;display:flex;align-items:center;justify-content:space-between;gap:12px;padding:14px 18px;background:#131827;border-bottom:1px solid #3b4964}
        .obras-par h2,.obras-par h3{margin:0;color:inherit;font-size:1rem}
        .obras-par-grade{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;padding:16px}
        .obras-par.obras-par-individual{width:min(720px,calc(100% - 32px))}
        .obras-par-individual .obras-par-grade{grid-template-columns:minmax(0,1fr)}
        .obras-par-grade section{min-width:0;background:#1c2336;padding:12px;border:1px solid #3b4964;border-radius:10px}
        .obras-par-grade p{margin:5px 0 10px;color:#b9c9e2;font-size:.875rem}
        .obras-par-grade img{display:block;max-width:100%;height:auto;margin:auto;background:#fff;border-radius:4px}
        .obras-par-baixar{display:inline-block;margin-top:8px;color:#bfdbfe;font-size:.875rem}
        @media(max-width:620px){.obras-par-grade{grid-template-columns:minmax(0,1fr)}}`;
      document.head.appendChild(css2);
      if(C&&C.length){try{auditar();renderGeral();renderLista()}catch(e){}}
    }.toString()+')();';
    d.body.appendChild(sc);
  }
  function varrer(){docs(window,[],0).forEach(function(d){try{vigiarPdf(d);vigiarRelatorios(d);if(ehModuloObras(d)){paginarComprovantes(d);melhorarAbas(d);if(d.__melhorAbas)buscadorDashboard(d);revisaoObras(d)}if(!d.__obrasPagamentos&&ehModuloObras(d))instalar(d)}catch(e){console.warn('[Portal] Obras pagamentos:',e)}})}
  setInterval(varrer,1500);if(document.readyState!=='loading')varrer();else document.addEventListener('DOMContentLoaded',varrer);
})();
