const tenant = 'esposende';

export function competencia(value) {
  const date = String(value || '');
  if (/^\d{4}-(0[1-9]|1[0-2])$/.test(date)) return date;
  const part = date.match(/^(0?[1-9]|1[0-2])\/(\d{2}|\d{4})(?:-\d+)?$/);
  if (!part) return '';
  return (part[2].length === 2 ? '20' + part[2] : part[2]) + '-' + part[1].padStart(2,'0');
}

const latest = items => items.length ? [...items].sort().at(-1) : '';
const tiposEvidencia = [
  {tipo:'pagamento',source:'Retorno bancário por vínculo'},
  {tipo:'rubrica',source:'Memória de cálculo do DP por vínculo'},
  {tipo:'fgts',source:'FGTS rescisório por vínculo'}
];
const modulosComissao = [
  {id:'mei',source:'Comissões · Meias',view:'meias'},
  {id:'gren',source:'Comissões · Grendene',view:'grendene'},
  {id:'resc',source:'Fechamento de comissões',view:'fechamento'}
];
export function agruparCompetencias(folhas, ponto, crediario) {
  const months = new Map();
  function add(value, source, row) {
    const month = competencia(value);
    if (!month) return;
    if (!months.has(month)) months.set(month,{month,folha:[],ponto:[],crediario:[]});
    months.get(month)[source].push(row);
  }
  folhas.forEach(row => add(row.competencia,'folha',row));
  ponto.forEach(row => add(row.competencia,'ponto',row));
  crediario.filter(row => row.tipo === 'folha' && row.origem !== 'trct').forEach(row => {
    if (Array.isArray(row.competencias)) row.competencias.forEach(comp => add(comp,'crediario',row));
  });
  return [...months.values()].sort((a,b) => b.month.localeCompare(a.month));
}

async function read(query) {
  const {data,error} = await query;
  if (error) return {rows:[],status:['42P01','PGRST205'].includes(error.code) ? 'configurar' : 'indisponivel'};
  return {rows:data || [],status:data?.length ? 'disponivel' : 'sem-registro'};
}

export async function lerCobertura(sb) {
  if (!sb) throw new Error('Sessão do Portal indisponível.');
  const queries = [
    read(sb.from('rh_folhas_competencias').select('competencia,arquivo,enviado_em').eq('tenant_id',tenant).order('ordem',{ascending:false}).limit(144)),
    read(sb.from('rh_ponto_mensal').select('competencia,periodo_ini,periodo_fim,arquivo,enviado_em').eq('tenant_id',tenant).order('competencia',{ascending:false}).limit(144)),
    read(sb.from('cred_arquivos').select('tipo,origem,competencias,importado_em').in('tipo',['folha','compras','baixas','desligados']).order('id',{ascending:false}).limit(500)),
    read(sb.from('portal_sync').select('module_id,updated_at').eq('tenant_id',tenant).in('module_id',['mei','gren','resc']).limit(12)),
    read(sb.from('cmpaud_cargas').select('ativada_em').eq('status','ativa').order('ativada_em',{ascending:false}).limit(1)),
    ...tiposEvidencia.map(({tipo}) => read(sb.from('rh_rescisao_evidencias').select('registrado_em').eq('tipo',tipo).order('registrado_em',{ascending:false}).limit(1)))
  ];
  const [folha,ponto,crediario,campanhas,descontos,...evidencias] = await Promise.all(queries.map(query => query.catch(() => ({rows:[],status:'indisponivel'}))));
  return {
    meses:agruparCompetencias(folha.rows,ponto.rows,crediario.rows),
    fontes:[
      {source:'Folhas por competência',updated:latest(folha.rows.map(row => row.enviado_em).filter(Boolean)),status:folha.status,go:'pg-folhas'},
      {source:'Espelho de ponto · AbsisRH',updated:latest(ponto.rows.map(row => row.enviado_em).filter(Boolean)),status:ponto.status,view:'espelho'},
      {source:'Crediário · compras, baixas e folhas',updated:latest(crediario.rows.map(row => row.importado_em).filter(Boolean)),status:crediario.status,view:'crediario'},
      {source:'Descontos de funcionários',updated:descontos.rows[0]?.ativada_em,status:descontos.status,view:'descontos'},
      ...modulosComissao.map(({id,source,view}) => {
        const module = campanhas.rows.find(row => row.module_id === id);
        return {source,view,updated:module?.updated_at,status:module ? 'disponivel' : campanhas.status === 'disponivel' ? 'sem-registro' : campanhas.status};
      }),
      ...tiposEvidencia.map(({source},i) => ({
        source,updated:evidencias[i].rows[0]?.registrado_em,status:evidencias[i].status,go:'pg-rescisoes-auditoria'
      }))
    ],
    cobertura:{folha:folha.status,ponto:ponto.status,crediario:crediario.status}
  };
}
