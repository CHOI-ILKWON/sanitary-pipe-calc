// 2026-12-19 외부 검토 P-01~P-04 회귀 시험 — 실행: node --test tests/pipe-over-20261219.test.mjs
//   관경표·허용부하 초과 시 조용히 최대 관경을 내지 않고 over 플래그 + 「선정 불가(표 초과)」 표시
//   1-2 최대압 >= 550 · 2-1 소변기 세정밸브 접속 20A · 2-2 주방싱크 3 DFU · 2-3 FD(상시) 삭제·저장본 변환
//   2-4 건물 용도별 DFU (KDS 31 30 25:2026 표 4.1-2, 빈칸은 표 4.1-3)
//   U1 기구급수부하단위(매뉴얼 2022 표 9) → 동시사용 유량표(표 10) → 유속 2.5 / 급폐쇄 1.2 m/s · 허용마찰 (학회 2010 3.2)
import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
const src=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m=>m[1]).find(t=>t.includes('const FX_KEYS'));

function load(saved=null){
  const el=()=>({innerHTML:'',value:'',style:{},click(){},addEventListener(){},classList:{toggle(){},add(){},remove(){}},
    querySelectorAll:()=>[],appendChild(){},setAttribute(){}});
  const els={}, alerts=[];
  const ctx={console,Math,JSON,Date,setTimeout(){},clearTimeout(){},alert(m){alerts.push(m);},confirm:()=>true,
    URL:{createObjectURL(){return ''},revokeObjectURL(){}},Blob:function(){},
    localStorage:{getItem(){return saved},setItem(){},removeItem(){}},
    document:{getElementById:id=>els[id]||(els[id]=el()),querySelectorAll:()=>[],querySelector:()=>null,createElement:el,addEventListener(){},body:el()},
    navigator:{userAgent:''},location:{search:'',hash:''}};
  ctx.window=ctx; ctx.window.addEventListener=()=>{};
  vm.createContext(ctx);
  let initErr=null;
  try{ vm.runInContext(src,ctx); }catch(e){ initErr=e; }
  return {initErr,alerts,run:code=>{const v=vm.runInContext(`(()=>{${code}})()`,ctx);return v===undefined?undefined:JSON.parse(JSON.stringify(v));}};
}
// 화장실 하나: [[기구키, 개수, 연속사용 개수]...]
const ZONE=(name,floor,list,extra='')=>`{
  const z=newZone(${JSON.stringify(name)},${JSON.stringify(floor)}); let prev=z.pipe.rootId;
  for(const [k,q,c] of ${JSON.stringify(list)}){ const n=newPipeNode('fixture'); n.fxKey=k; n.qty=q; if(c){n.cont=true;n.contQty=c;}
    z.pipe.nodes[n.id]=n; z.pipe.nodes[prev].mainNext=n.id; prev=n.id; }
  ${extra}
  S.zones.push(z); }`;
const RESET=`S.zones=[]; S.cw={floors:[],risers:[],main:{riserIds:[],floorIds:[],zoneIds:[]}};
  S.dr={floors:[],risers:[],main:{riserIds:[],floorIds:[],zoneIds:[]}};
  S.supplyType='booster'; S.mainLocation='bottom'; S.cwSizeMode='wsfu'; S.bldgUse='general'; S.maxPressureKPa=0;
  S.pressure={supplyKPa:null,floorH:3,material:'stainless',mainLen:10,branchLen:8,zoneLen:3,minResidualKPa:55,fittingFactor:1.4,kPipe:3};`;


test('P-01 wsfuPipe — 모든 관경이 유속에서 탈락하면 over (끝값 150 은 계산 이음용)', ()=>{
  const app=load(); app.run(RESET);
  const big=app.run(`return wsfuPipeSel(20000)`);   // 20,000 L/min — 150A 에서도 유속 2.5 m/s 초과
  assert.deepEqual(big,{d:150,over:true});
  assert.equal(app.run(`return wsfuPipe(20000)`),150);
  const ok=app.run(`return wsfuPipeSel(100)`);
  assert.equal(ok.over,false); assert.ok(ok.d<150);
});

test('P-02 branchPipe — 3,900 DFU 초과면 over, 3,900 까지는 300A 정상', ()=>{
  const app=load(); app.run(RESET);
  assert.deepEqual(app.run(`return branchPipeSel(3900)`),{d:300,over:false});
  assert.deepEqual(app.run(`return branchPipeSel(3901)`),{d:300,over:true});
  assert.equal(app.run(`return branchPipe(3901)`),300);
});

test('P-03 stackPipe — 합계 또는 1개 분기층당 상한 초과면 over', ()=>{
  const app=load(); app.run(RESET);
  assert.deepEqual(app.run(`return stackPipeSel(6000,3,0)`),{d:300,over:false});
  assert.deepEqual(app.run(`return stackPipeSel(6001,3,0)`),{d:300,over:true});      // 분기층 3 이하 합계 6,000
  assert.deepEqual(app.run(`return stackPipeSel(8400,5,1500)`),{d:300,over:false});
  assert.deepEqual(app.run(`return stackPipeSel(8000,5,1501)`),{d:300,over:true});   // 층당 1,500 초과
  assert.deepEqual(app.run(`return stackPipeSel(500,5,100)`),{d:125,over:false});    // 100A 층당 90 초과 → 125A (기존 그대로)
});

test('P-04 mainDrainPipe — 그 구배 열 300A 상한 초과면 over', ()=>{
  const app=load(); app.run(RESET);
  assert.deepEqual(app.run(`return mainDrainPipeSel(4600,1)`),{d:300,over:false});  // 1/100
  assert.deepEqual(app.run(`return mainDrainPipeSel(4601,1)`),{d:300,over:true});
  assert.deepEqual(app.run(`return mainDrainPipeSel(6701,3)`),{d:300,over:true});   // 1/25 끝 6,700
});

test('화장실 오수 부하가 표를 넘으면 그 구간 over · MAIN 빨간 경고 · 화면·엑셀 출력 오류 없음', ()=>{
  const app=load();
  const r=app.run(RESET+ZONE('대형','1층',[['wc_v',1000]])+`
    const r=calcZone(S.zones[0]); renderResult(); renderTab(1);
    let csvErr=null; try{ exportCSV(); }catch(e){ csvErr=String(e); }
    return {over:r.over, sew:r.sewPipe, dfu:r.sewDFU, html:document.getElementById('resultPanel').innerHTML, csvErr,
      chip:chipsHTML(r), cell:psx(r,'sew')};`);
  assert.ok(r.dfu>3900); assert.equal(r.over.sew,true); assert.equal(r.sew,300);
  assert.match(r.chip,/선정 불가\(표 초과\)/); assert.match(r.cell,/선정 불가\(표 초과\) — 표 끝값 300A 은 선정값 아님/);
  assert.equal(r.csvErr,null);
  assert.match(r.html,/관경표 초과 구간이 있습니다/);
});

test('정상 부하 — over 없음, 경고 없음, 관경 표시는 전과 같음', ()=>{
  const app=load();
  const r=app.run(RESET+ZONE('1층 화장실','1층',[['wc_v',2],['ur_v',2],['bas_p',2],['sink',1]])+`
    const r=calcZone(S.zones[0]); renderResult();
    return {over:r.over, overAny:r.overAny, chip:chipsHTML(r), sew:r.sewPipe, html:document.getElementById('resultPanel').innerHTML};`);
  assert.deepEqual(r.over,{cw:false,hw:false,sew:false,wst:false}); assert.equal(r.overAny,false);
  assert.doesNotMatch(r.chip,/선정 불가/); assert.match(r.chip,new RegExp(r.sew+'A'));
  assert.doesNotMatch(r.html,/관경표 초과/);
});
