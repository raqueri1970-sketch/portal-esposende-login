export const fontes = {
  ponto:{path:'faltas-atrasos/mensal.html',version:'20261203-8',method:'pmMenu',selector:'#pmTabs',
    hide:'#pmTabs, #pmArq, [onclick*="pmMenu(\'arq\')"], [onclick*="pmDelete("]'},
  ocorrencias:{path:'faltas-atrasos/index.html',hide:'input[type=file], [data-fa-remove], [onclick*="faDel"], [onclick*="faRemove"]'},
  crediario:{path:'crediario/index.html',method:'irPara',selector:'#abas',
    hide:'[data-excluir],[data-datapag],[data-fechar],[data-reabrir],[data-tratar],[data-decidir],[data-decidirnd],[data-reverdec],[data-usar],[onclick*="informarTRCT"],input[type=file],#btnUpload,#btnImportar,[onclick*="abrirCentral"]'},
  descontos:{path:'descontos-funcionarios/index.html',version:'20261203-1',
    hide:'input[type=file], [onclick*="excluirCarga"], [onclick*="apagarCarga"], [onclick*="limparBase"]'},
  meias:{portal:'mei'},
  grendene:{portal:'gren'},
  fechamento:{portal:'resc'}
};

export const secoes = [
  {label:'Ponto e jornada',items:[
    {id:'ponto-resumo',title:'Resumo do ponto',source:'ponto',view:'geral'},
    {id:'espelho',title:'Espelho de ponto',source:'ponto',view:'pessoas'},
    {id:'faltas',title:'Faltas e atrasos',source:'ponto',view:'fa'},
    {id:'atestados',title:'Atestados',source:'ponto',view:'atest'},
    {id:'afastados',title:'Afastados',source:'ponto',view:'afast'},
    {id:'banco-horas',title:'Banco de horas',source:'ponto',view:'banco'},
    {id:'ponto-apontamentos',title:'Apontamentos de ponto',source:'ponto',view:'ap'},
    {id:'ponto-folha',title:'Ponto × folha',source:'ocorrencias'},
    {id:'ponto-diretoria',title:'Relatório da Diretoria · Ponto',source:'ponto',view:'dir'}
  ]},
  {label:'Descontos e comissões',items:[
    {id:'crediario',title:'Crediário em folha',source:'crediario',view:'painel'},
    {id:'crediario-ex',title:'Crediário · ex-funcionários',source:'crediario',view:'ex'},
    {id:'crediario-apontamentos',title:'Apontamentos do crediário',source:'crediario',view:'ap'},
    {id:'descontos',title:'Descontos de funcionários',source:'descontos'},
    {id:'meias',title:'Comissões · Meias',source:'meias'},
    {id:'grendene',title:'Comissões · Grendene',source:'grendene'},
    {id:'fechamento',title:'Fechamento de comissões',source:'fechamento'}
  ]}
];
export const telas = new Map(secoes.flatMap(section => section.items).map(item => [item.id,item]));
