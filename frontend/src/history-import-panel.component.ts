import {Component,signal,inject,computed} from '@angular/core';
import {FormsModule} from '@angular/forms';
import {historyPrompt,historySchema,parseHistory,mergeHistory} from './history-import';
import {sessionExpansion} from './training';
import {TrainingStore} from './training.store';

@Component({selector:'app-history-import-panel',standalone:true,imports:[FormsModule],template:`
 <section class="panel ai-exchange-section">
  <div class="section-top"><h2>Importar histórico externo</h2><button class="secondary" [attr.aria-expanded]="expanded()" aria-controls="history-ai-import" (click)="expanded.set(!expanded())">{{expanded()?'Fechar importação':'Importar dados com IA'}}</button></div>
  <p class="builder-help">Converta planilhas e anotações antigas com sua IA e acrescente os treinos ao histórico.</p>
 </section>
 @if(expanded()){
 <div id="history-ai-import">
 @if(message()){<div class="training-message" role="status">{{message()}}<button aria-label="Fechar mensagem da importação" (click)="message.set('')">×</button></div>}
 <section class="panel ai-exchange-section"><h2>1. Levar contrato à IA</h2><p>Envie o contrato e o pedido abaixo à sua IA junto com a planilha ou anotações antigas. Nada é enviado automaticamente.</p><label>Pedido completo<textarea readonly rows="6" [value]="historyPrompt"></textarea></label><div class="builder-actions"><button class="secondary" (click)="downloadHistory(historyPrompt,'ritmo-pedido-historico.txt','text/plain')">Baixar pedido</button><button class="secondary" (click)="downloadHistory(historySchema,'ritmo-contrato-historico.json','application/json')">Baixar contrato JSON</button></div></section>
 <section class="panel ai-exchange-section"><h2>2. Trazer histórico convertido</h2><label>JSON retornado pela IA<textarea rows="7" [ngModel]="historyText()" (ngModelChange)="historyText.set($event);historyPreview.set(null);historyConfirmed=false"></textarea></label><label>Ou selecione o arquivo JSON<input type="file" accept=".json,application/json" (change)="readHistory($event)"></label><button class="primary" (click)="reviewHistory()">Validar e revisar histórico</button>
 @if(historyPreview();as result){<div class="ai-reply-preview"><h3>{{result.sessions.length}} sessões no arquivo</h3><p>Novas: {{historyCounts()?.added?.length}} · Possíveis duplicadas (ignoradas): {{historyCounts()?.duplicates}}</p>@if(result.warnings.length){<h4>Avisos da conversão</h4>@for(warning of result.warnings;track $index){<p>{{warning}}</p>}}
 @for(session of result.sessions;track session.id){<details><summary>{{session.date.slice(0,10)}} · {{session.plan.title}} · {{session.entries.length}} registros</summary><p>{{session.note}}</p>@for(item of expandHistory(session);track item.key;let i=$index){<p>{{item.step.name}} · {{item.step.equipment}} · {{item.step.role}} · {{historyValues(session.entries[i].values)}} · {{session.entries[i].note}}</p>}</details>}
 <p>Confira as datas, valores, unidades, avisos e possíveis duplicidades. A importação acrescenta sessões e preserva fichas, sessão ativa e histórico existente.</p><button class="secondary" (click)="downloadHistory(training.exportRaw(),'ritmo-backup-antes-importacao.json','application/json')">Baixar backup da biblioteca</button><label class="checkbox-label"><input type="checkbox" [(ngModel)]="historyConfirmed">Revisei os registros e avisos e quero importar.</label><button class="primary" [disabled]="!historyConfirmed || !historyCounts()?.added?.length" (click)="commitHistory()">Confirmar importação</button></div>}
 </section>
 </div>
 }
`})
export class HistoryImportPanel {
 readonly training=inject(TrainingStore);
 readonly expanded=signal(false);
 readonly message=signal('');
 readonly historyText=signal('');readonly historyPreview=signal<ReturnType<typeof parseHistory>|null>(null);readonly historyPrompt=historyPrompt;readonly historySchema=historySchema;readonly expandHistory=sessionExpansion;historyConfirmed=false;
 readonly historyCounts=computed(()=>{const preview=this.historyPreview();if(!preview)return null;try{return mergeHistory(this.training.data(),preview.sessions);}catch{return null;}});
 historyValues(values:object){return Object.entries(values).map(([key,value])=>key+': '+value).join(' · ');}
 downloadHistory(value:string,name:string,type:string){const link=document.createElement('a');link.href=URL.createObjectURL(new Blob([value],{type}));link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(link.href),500);}
 reviewHistory(){this.historyConfirmed=false;this.historyPreview.set(null);try{const preview=parseHistory(this.historyText());mergeHistory(this.training.data(),preview.sessions);this.historyPreview.set(preview);this.message.set('Histórico válido. Confira todos os registros antes de importar.');}catch(error){this.fail(error);}}
 async readHistory(event:Event){const input=event.target as HTMLInputElement,file=input.files?.[0];if(!file)return;this.historyPreview.set(null);this.historyConfirmed=false;try{if(file.size>5000000)throw Error('Arquivo maior que 5 MB.');this.historyText.set(await file.text());this.reviewHistory();}catch(error){this.fail(error);}finally{input.value='';}}
 commitHistory(){const preview=this.historyPreview();if(!preview||!this.historyConfirmed)return;try{const result=this.training.importHistory(preview.sessions);this.historyPreview.set(null);this.historyConfirmed=false;this.historyText.set('');this.message.set(result.added+' sessões importadas; '+result.duplicates+' possíveis duplicadas ignoradas.');}catch(error){this.fail(error);}}
 fail(error:unknown){this.message.set(error instanceof Error?error.message:'Não foi possível concluir a operação.');}
}
