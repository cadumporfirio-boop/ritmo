import Ajv from 'ajv';
import schema from '../../contracts/history-import.schema.json' with {type:'json'};
import {uid,goal,startStructured,parseTraining,sessionExpansion,metricValid} from './training.ts';
import type {Metric,Workout,TrainingSession,TrainingLibrary,Step} from './training.ts';
type RecordRow={exercise:string;equipment:string;role:string;values:Partial<Record<Metric,number>>;note:string};
type Historical={date:string;title:string;sport:string;note:string;records:RecordRow[]};
const validate=new Ajv({strict:false,allErrors:true}).compile(schema);
export const historySchema=JSON.stringify(schema,null,2);
export const historyPrompt=['Converta meus arquivos antigos em histórico realizado do Ritmo, não em planejamento. Devolva apenas JSON válido conforme o contrato abaixo. Uma linha records por série realmente realizada; preserve ordem, datas e observações. Não invente datas, cargas, repetições, RIR ou outros valores. Omita métricas desconhecidas; não use zero para ausente. Não importe prescrições como resultados. Registre em warnings as linhas ambíguas ou omitidas e solicite esclarecimento antes de perder informações. Use YYYY-MM-DD, carga em kg, duração e descanso em segundos, distância em metros, pace em segundos/km. Converta apenas unidades explícitas; não some cargas por halter sem confirmação. Use custom se o tipo de série não for conhecido. Não inclua dados de terceiros.','CONTRATO JSON SCHEMA:',historySchema].join('\n\n');
export function parseHistory(text:string):{sessions:TrainingSession[];warnings:string[]} {
 if(new TextEncoder().encode(text).length>5000000)throw Error('Arquivo maior que 5 MB.');
 const clean=text.trim().replace(/^\uFEFF/,'');const fence=clean.match(/^\x60\x60\x60(?:json)?\s*([\s\S]*?)\s*\x60\x60\x60$/i);
 let raw:unknown;try{raw=JSON.parse(fence?fence[1]:clean);}catch{throw Error('JSON inválido.');}
 if(!validate(raw))throw Error('Histórico fora do contrato: '+(validate.errors?.[0]?.instancePath??'')+' '+(validate.errors?.[0]?.message??''));
 const data=raw as {sessions:Historical[];warnings:string[]};
 const sessions=data.sessions.map(source=>{
  const date=source.date+'T12:00:00.000Z';
  if(!Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==source.date)throw Error('Data inválida: '+source.date);
  if(source.date>new Date().toISOString().slice(0,10))throw Error('Histórico não pode conter datas futuras.');
  const steps:Step[]=[];
  for(const row of source.records){
   if(!row.exercise.trim())throw Error('Exercício sem nome.');
   const metrics=Object.keys(row.values) as Metric[];
   if(metrics.some(m=>!metricValid(m,row.values[m])))throw Error('Métrica inválida: '+row.exercise);
   const series={id:uid(),role:row.role,goals:metrics.map(m=>goal(m))};
   const last=steps.at(-1);
   if(last&&last.name===row.exercise&&last.equipment===row.equipment&&last.series!.length<30)last.series!.push(series);
   else steps.push({kind:'step',id:uid(),name:row.exercise,role:row.role,equipment:row.equipment,notes:'',goals:[],series:[series]});
  }
  const nodes:Workout['nodes']=[];for(let i=0;i<steps.length;i+=50)nodes.push({kind:'group',id:uid(),name:'Registros realizados',repeat:1,children:steps.slice(i,i+50)});
  const plan:Workout={kind:'workout',schemaVersion:2,id:uid(),revision:1,title:source.title,sport:source.sport,notes:'Histórico externo importado; não é prescrição.',nodes};
  const session=startStructured(plan);session.date=date;session.note=source.note;session.completed=true;
  session.entries.forEach((entry,i)=>{entry.values=source.records[i].values;entry.note=source.records[i].note;entry.done=true;});
  return parseTraining<TrainingSession>(session,'session');
 });
 return {sessions,warnings:data.warnings};
}
function fingerprint(session:TrainingSession):string{
 const normalize=(s:string)=>s.trim().toLocaleLowerCase('pt-BR').replace(/\s+/g,' ');
 return JSON.stringify([session.date.slice(0,10),session.plan.sport,sessionExpansion(session).flatMap((item,i)=>{const entry=session.entries[i];return entry.done&&!entry.skipped?[[normalize(item.step.name),normalize(item.step.equipment),Object.entries(entry.values).sort(([a],[b])=>a.localeCompare(b))]]:[];})]);
}
export function mergeHistory(library:TrainingLibrary,incoming:TrainingSession[]){
 const seen=new Set(library.sessions.map(fingerprint));const added:TrainingSession[]=[];let duplicates=0;
 for(const candidate of incoming){const session=parseTraining<TrainingSession>(candidate,'session');if(!session.completed)throw Error('Sessão não concluída.');const key=fingerprint(session);if(seen.has(key)){duplicates++;continue;}seen.add(key);added.push(session);}
 const merged=parseTraining<TrainingLibrary>({...library,sessions:[...library.sessions,...added]},'library');
 return {library:merged,added,duplicates};
}
