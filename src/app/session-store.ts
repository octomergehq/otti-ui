import { request, type ProductNode,type SessionSnapshot } from "@/api/client";
import { RuntimeClientError, runtimeJson } from "@ricsam/r5d-api/runtime";
export function mergeRuntimeNodes(previous: readonly ProductNode[], incoming: readonly ProductNode[], cursor: number, next: number) {
 const byRevision=new Map(previous.map(node=>[node.revision,node]));const byId=new Map(previous.map(node=>[node.nodeId,node]));
 for(const node of incoming){const revision=byRevision.get(node.revision),id=byId.get(node.nodeId);if((revision&&runtimeJson(revision)!==runtimeJson(node))||(id&&runtimeJson(id)!==runtimeJson(node)))throw new RuntimeClientError("contract");byRevision.set(node.revision,node);byId.set(node.nodeId,node);}
 let head=cursor;while(byRevision.has(head+1))head++;if(head!==next||next<cursor||byRevision.size!==head)throw new RuntimeClientError("contract");return [...byRevision.values()].sort((a,b)=>a.revision-b.revision);
}
export interface DurableInput {id:string;kind:"prompt"|"steer"|"stop";payload:{text?:string}}
export interface SessionView {nodes:ProductNode[];cursor:number;snapshot?:SessionSnapshot;error?:string;pending?:DurableInput;accepted?:DurableInput;draft:string}
const empty=():SessionView=>({nodes:[],cursor:0,draft:""});
/** Browser retries preserve the immutable input identity, including after a reload.
 * The runtime accepts inputs in its database independently of owning generation. */
export class ProductSessionStore {
  private view:SessionView=empty(); private listeners=new Set<()=>void>(); private epoch=0; private timer?:ReturnType<typeof setTimeout>; private storageKey=""; private id="";private userId="";
  constructor(private readonly call:typeof request=request,private readonly pollMs=700){}
  disconnect=()=>{this.epoch++;clearTimeout(this.timer);this.save();};
  getSnapshot=()=>this.view;
  subscribe=(listener:()=>void)=>{this.listeners.add(listener);return()=>{this.listeners.delete(listener);};};
  private set(patch:Partial<SessionView>){this.view={...this.view,...patch};for(const listener of this.listeners)listener();}
  select(userId:string,id:string){
    if(this.id===id&&this.storageKey.startsWith(userId+":"))return;
    this.epoch++;clearTimeout(this.timer);this.id=id;this.userId=userId;this.storageKey=userId+":"+id;
    let cached:{draft?:string;pending?:DurableInput}={};try{cached=JSON.parse(sessionStorage.getItem(this.storageKey)??"{}");}catch{}
    this.view={...empty(),draft:cached.draft??"",pending:cached.pending};this.set({});void this.poll(this.epoch);
  }
  private save(){try{sessionStorage.setItem(this.storageKey,JSON.stringify({draft:this.view.draft,pending:this.view.pending}));}catch{}}
  draft=(draft:string)=>{this.set({draft});this.save();};
  async send(kind:DurableInput["kind"]="prompt",text?:string){if(this.view.pending)return;const content=text??this.view.draft;if(kind!=="stop"&&!content.trim())return;this.set({pending:{id:crypto.randomUUID(),kind,payload:kind==="stop"?{}:{text:content}}});this.save();await this.retry();}
  async retry(){const pending=this.view.pending,epoch=this.epoch;if(!pending)return;try{const receipt=await this.call<DurableInput>(`/api/v1/sessions/${encodeURIComponent(this.id)}/inputs`,{method:"POST",body:JSON.stringify(pending)});if(receipt.id!==pending.id||receipt.kind!==pending.kind||runtimeJson(receipt.payload)!==runtimeJson(pending.payload))throw new Error("Input receipt does not match the pending request");if(epoch!==this.epoch)return;this.set({pending:undefined,accepted:pending,error:undefined,draft:this.view.draft===pending.payload.text?"":this.view.draft});this.save();}catch(error){if(epoch===this.epoch)this.set({error:(error as Error).message+". Retry uses the same input ID."});}}
  private async poll(epoch:number){try{
    const snapshot=await this.call<SessionSnapshot>(`/api/v1/sessions/${encodeURIComponent(this.id)}`);
    const page=await this.call<{nodes:ProductNode[];nextCursor:number}>(`/api/v1/sessions/${encodeURIComponent(this.id)}/nodes?after=${this.view.cursor}`);
    if(epoch!==this.epoch)return;
    if(snapshot.sessionId!==this.id||snapshot.userId!==this.userId||snapshot.revision<this.view.cursor)throw new Error("Conversation identity changed");
    const nodes=mergeRuntimeNodes(this.view.nodes,page.nodes,this.view.cursor,page.nextCursor),cursor=page.nextCursor;
    const accepted=this.view.accepted;
    this.set({snapshot,nodes,cursor,error:undefined,...(accepted&&nodes.some(node=>(node.payload as {id?:string;inputId?:string})?.id===accepted.id||(node.payload as {inputId?:string})?.inputId===accepted.id)?{accepted:undefined}:{})});
  }catch(error){if(epoch===this.epoch)this.set({error:`${(error as Error).message}. Reconnecting…`});}
    if(epoch===this.epoch)this.timer=setTimeout(()=>void this.poll(epoch),this.view.error?2500:this.view.snapshot&&this.view.cursor<this.view.snapshot.revision?25:this.pollMs);
  }
}
export const productSessionStore=new ProductSessionStore();
