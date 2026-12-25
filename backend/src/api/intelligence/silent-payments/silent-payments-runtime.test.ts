jest.mock('../../../config', () => ({ __esModule: true, default: { MEMPOOL: { NETWORK: 'signet', CACHE_DIR: '/nonexistent' }, DATABASE: { ENABLED: true } } }));
jest.mock('../../../database', () => ({ __esModule: true, default: { query: jest.fn(), $atomicQuery: jest.fn() } }));
jest.mock('../../blocks', () => ({ __esModule: true, default: { setNewBlockCallback: jest.fn() } }));
jest.mock('../../bitcoin/bitcoin-api-factory', () => ({ __esModule: true, default: { $getBlockHash: jest.fn(), $getBlockHeightTip: jest.fn(), $getBlock: jest.fn(), $getTxsForBlock: jest.fn() } }));
jest.mock('../../bitcoin/bitcoin-client', () => {
  const core = { getBlockchainInfo: jest.fn(), getBlockHash: jest.fn(), getBlock: jest.fn() };
  // Both owned pools observe the same controlled chain. Keep the address
  // verifier on its real named-export boundary rather than bypassing it.
  return { __esModule: true, default: core, addressBitcoinClient: core };
});

import * as fs from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import config from '../../../config';
import DB from '../../../database';
import blocks from '../../blocks';
import bitcoinApi from '../../bitcoin/bitcoin-api-factory';
import bitcoinClient from '../../bitcoin/bitcoin-client';
import { CATCH_UP_PAUSE, CATCH_UP_PAUSE_FILE, SilentPaymentsService } from './silent-payments.service';
import { buildSilentPaymentBundle, buildSilentPaymentBundleInSteps } from './silent-payments-ingestion';
import routes from './silent-payments.routes';

const hash = (n: number) => n.toString(16).padStart(64, '0');
const sourceBlocks = new Map<number, any>();
const records = new Map<number, any>();
const makeBlock = (height: number, id = height) => ({ height, id: hash(id), previousblockhash: hash(height - 1), tx_count: 0, timestamp: 1700000000 + height });

beforeEach(() => {
  jest.clearAllMocks(); sourceBlocks.clear(); records.clear();
  for (const n of [11,12,13]) {sourceBlocks.set(n,makeBlock(n));}
  process.env.UNIVERSE_SIGNET_CHALLENGE='51';
  (bitcoinClient.getBlockchainInfo as jest.Mock).mockResolvedValue({chain:'signet',initialblockdownload:false,blocks:13,bestblockhash:hash(13),signet_challenge:'51'});
  (bitcoinClient.getBlockHash as jest.Mock).mockImplementation(/** @asyncUnsafe Jest awaits these promises and owns their failures. */ async n=>n===0?hash(0):sourceBlocks.get(n)?.id);
  (bitcoinApi.$getBlockHash as jest.Mock).mockImplementation(/** @asyncUnsafe Jest awaits these promises and owns their failures. */ async n=>n===0?hash(0):sourceBlocks.get(n)?.id);
  (bitcoinApi.$getBlockHeightTip as jest.Mock).mockResolvedValue(13);
  Object.assign(CATCH_UP_PAUSE, { min: 0, max: 0 });
  (bitcoinClient.getBlock as jest.Mock).mockImplementation(/** @asyncUnsafe Jest awaits these promises and owns their failures. */ async (id, verbosity)=>{const b=[...sourceBlocks.values()].find(one=>one.id===id);return b&&{hash:b.id,height:b.height,previousblockhash:b.previousblockhash,time:b.timestamp,nTx:0,confirmations:1,tx:verbosity===3?[]:undefined};});
  (bitcoinApi.$getBlock as jest.Mock).mockImplementation(/** @asyncUnsafe Jest awaits these promises and owns their failures. */ async id=>[...sourceBlocks.values()].find(b=>b.id===id));
  (bitcoinApi.$getTxsForBlock as jest.Mock).mockResolvedValue([]);
  (DB.query as jest.Mock).mockImplementation(/** @asyncUnsafe Jest awaits these promises and owns their failures. */ async (sql:string,params:any[]=[])=> {
    const rows=[...records.values()].sort((a,b)=>b.height-a.height);
    if (sql.startsWith('CREATE') || sql.includes('intelligence_silent_payment_support')) {return [[],[]];}
    if (sql.startsWith('DELETE')) { for(const n of records.keys()) {if(n>=params[2]) {records.delete(n);}} return [[],[]]; }
    if (sql.includes('COUNT(*)')) {return [[{blocks:records.size,candidates:0}],[]];}
    if (sql.includes('AND height = ?')) {return [[...rows.filter(r=>r.height===params[2])],[]];}
    if (sql.includes('LIMIT 1') && !sql.includes('LIMIT 10')) {return [rows.slice(0,1),[]];}
    return [rows,[]];
  });
  (DB.$atomicQuery as jest.Mock).mockImplementation(/** @asyncUnsafe Jest awaits these promises and owns their failures. */ async queries=> {
    const [chain,network,height,id,previous,bundleHash,manifest,bytes]=queries[1].params;
    const next=new Map(records);
    for(const n of next.keys()) {if(n>height) {next.delete(n);}}
    next.set(height,{height,manifest_json:manifest,bundle_json:bytes});
    records.clear();for(const [n,row] of next) {records.set(n,row);}
    return [];
  });
});

const originalChallenge=process.env.UNIVERSE_SIGNET_CHALLENGE;
afterAll(()=>{if(originalChallenge===undefined){delete process.env.UNIVERSE_SIGNET_CHALLENGE;}else{process.env.UNIVERSE_SIGNET_CHALLENGE=originalChallenge;}});

describe('durable shared-block consumer (controlled transactional storage)',()=>{
  it('rejects unverified synchronization, custom Signet identity and a forked shared checkpoint before storage reads',/** @asyncUnsafe Jest awaits these promises and owns their failures. */ async()=>{
    const service=new SilentPaymentsService();
    for(const info of [{chain:'signet'},{chain:'signet',initialblockdownload:true},{chain:'signet',initialblockdownload:false,blocks:13,bestblockhash:hash(13),signet_challenge:'52'}]){
      (bitcoinClient.getBlockchainInfo as jest.Mock).mockResolvedValue(info);
      await expect(service.getBlockManifest(12,'signet')).rejects.toThrow(/synchronization|verified stable/);
      expect(DB.query).not.toHaveBeenCalled();
    }
    (bitcoinClient.getBlockchainInfo as jest.Mock).mockResolvedValue({chain:'signet',initialblockdownload:false,blocks:13,bestblockhash:hash(13),signet_challenge:'51'});
    (bitcoinApi.$getBlockHash as jest.Mock).mockImplementation(/** @asyncUnsafe Jest awaits these promises and owns their failures. */ async n=>n===0?hash(0):hash(999));
    await expect(service.getBlockManifest(12,'signet')).rejects.toThrow('verified stable');
    expect(DB.query).not.toHaveBeenCalled();
    (bitcoinApi.$getBlockHash as jest.Mock).mockImplementation(/** @asyncUnsafe Jest awaits these promises and owns their failures. */ async n=>n===0?hash(0):sourceBlocks.get(n)?.id);
    expect(await service.getBlockManifest(12,'signet')).toBeNull();
  });
  it('registers one callback, replays idempotently, and reads the same persisted checkpoint after restart',/** @asyncUnsafe Jest awaits these promises and owns their failures. */ async()=>{
    const service=new SilentPaymentsService();service.start();service.start();
    expect(blocks.setNewBlockCallback).toHaveBeenCalledTimes(1);
    const callback=(blocks.setNewBlockCallback as jest.Mock).mock.calls[0][0];
    callback(sourceBlocks.get(12),[],[]);await (service as any).queue;
    const first=await service.getBlockManifest(12,'signet');
    callback(sourceBlocks.get(12),[],[]);await (service as any).queue;
    expect(records.size).toBe(1);expect(DB.$atomicQuery).toHaveBeenCalledTimes(1);
    const restarted=new SilentPaymentsService();
    expect(await restarted.getBlockManifest(12,'signet')).toEqual(first);
    expect((await restarted.getCoverageOverview('signet')).status).toBe('stale');
  });
  it('does not advance an interrupted transaction and succeeds on replay',/** @asyncUnsafe Jest awaits these promises and owns their failures. */ async()=>{
    const service=new SilentPaymentsService();
    (DB.$atomicQuery as jest.Mock).mockRejectedValueOnce(new Error('injected transaction interruption'));
    await expect(service.ingestBlock('signet',sourceBlocks.get(12),[])).rejects.toThrow('interruption');
    expect(records.size).toBe(0);
    await service.ingestBlock('signet',sourceBlocks.get(12),[]);
    expect((await service.getBlockManifest(12,'signet'))?.block_hash).toBe(hash(12));
  });
  it('preserves newer active checkpoints when an earlier shared block is replayed',/** @asyncUnsafe Jest awaits these promises and owns their failures. */ async()=>{
    const service=new SilentPaymentsService();
    await service.ingestBlock('signet',sourceBlocks.get(12),[]);
    await service.ingestBlock('signet',sourceBlocks.get(13),[]);
    await (service as any).reconcileAndIngest(sourceBlocks.get(12),[]);
    expect(records.size).toBe(2);
    expect((await service.getCoverageOverview('signet')).latest_indexed_height).toBe(13);
    expect(DB.$atomicQuery).toHaveBeenCalledTimes(2);
  });
  it('invalidates a displaced suffix, resumes from common ancestor and refuses displaced reads',/** @asyncUnsafe Jest awaits these promises and owns their failures. */ async()=>{
    const service=new SilentPaymentsService();
    await service.ingestBlock('signet',sourceBlocks.get(11),[]);
    await service.ingestBlock('signet',sourceBlocks.get(12),[]);
    const replacement=makeBlock(12,120);sourceBlocks.set(12,replacement);
    await expect(service.getBlockBundle(12,'signet')).rejects.toThrow('displaced');
    await (service as any).reconcileAndIngest(replacement,[]);
    expect(records.size).toBe(2);
    expect((await service.getBlockManifest(12,'signet'))?.block_hash).toBe(hash(120));
  });
  describe('catching up',()=>{
    const key='02'+'79be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798', keyHash='751e76e8199196d454941c45d1b3a323f1433bd6', taproot='5120'+'ab'.repeat(32);
    const coreBlock=(height:number,change:any={})=>({hash:hash(height),height,previousblockhash:hash(height-1),time:1700000000+height,nTx:2,confirmations:9,tx:[
      {txid:hash(500),vin:[{coinbase:'00',sequence:1}],vout:[{value:6.25,n:0,scriptPubKey:{hex:taproot}}]},
      {txid:hash(501),vin:[{txid:hash(400),vout:3,scriptSig:{hex:''},txinwitness:['30'+'44'.repeat(70),key],prevout:{value:0.5,scriptPubKey:{hex:'0014'+keyHash}}}],vout:[{value:0.29,n:0,scriptPubKey:{hex:taproot}}]},
    ],...change});
    const settle=/** @asyncUnsafe Jest awaits these promises and owns their failures. */ async(service:any)=>{await service.queue;};
    beforeEach(()=>{for(let n=10;n<=30;n++){sourceBlocks.set(n,makeBlock(n));} (bitcoinApi.$getBlockHeightTip as jest.Mock).mockResolvedValue(30);
      (bitcoinClient.getBlockchainInfo as jest.Mock).mockResolvedValue({chain:'signet',initialblockdownload:false,blocks:30,bestblockhash:hash(30),signet_challenge:'51'});
      (bitcoinClient.getBlock as jest.Mock).mockImplementation(/** @asyncUnsafe Jest awaits these promises and owns their failures. */ async id=>coreBlock(parseInt(id,16)));});
    const service=()=>{const one=new SilentPaymentsService();one.start();return {one,arrive:(blocks.setNewBlockCallback as jest.Mock).mock.calls.at(-1)[0]};};
    it('reads each missed block once, with what it spent, and nothing else about its transactions',/** @asyncUnsafe Jest awaits these promises and owns their failures. */ async()=>{
      const {one,arrive}=service(); await one.ingestBlock('signet',sourceBlocks.get(10),[]);
      arrive(sourceBlocks.get(14),[],[]); await settle(one);
      expect((bitcoinClient.getBlock as jest.Mock).mock.calls).toEqual([11,12,13].map(n=>[hash(n),3])); expect(bitcoinApi.$getTxsForBlock).not.toHaveBeenCalled(); expect(bitcoinApi.$getBlock).not.toHaveBeenCalled();
      expect([...records.keys()].sort()).toEqual([10,11,12,13,14]);
      expect((await one.getBlockBundle(12,'signet'))?.transactions).toEqual([{txid:hash(501),spent_outpoints:[{txid:hash(400),vout:3}],input_pubkeys:[key],candidate_outputs:[{vout:0,pubkey:'ab'.repeat(32),amount_sats:'29000000'}]}]);
    });
    it.each([['no spent outputs',{tx:[coreBlock(12).tx[0],{...coreBlock(12).tx[1],vin:[{...coreBlock(12).tx[1].vin[0],prevout:undefined}]}]}],['an inactive block',{confirmations:-1}],['another block',{hash:hash(99)}],['too few transactions',{nTx:3}],['another predecessor',{previousblockhash:hash(77)}]])('keeps the checkpoint when Core returns %s',/** @asyncUnsafe Jest awaits these promises and owns their failures. */ async(_name,change)=>{
      (bitcoinClient.getBlock as jest.Mock).mockImplementation(/** @asyncUnsafe Jest awaits these promises and owns their failures. */ async id=>coreBlock(parseInt(id,16),parseInt(id,16)===12?change:{}));
      const {one,arrive}=service(); await one.ingestBlock('signet',sourceBlocks.get(10),[]); arrive(sourceBlocks.get(14),[],[]); await settle(one);
      expect([...records.keys()].sort()).toEqual([10,11]); expect((await one.getCoverageOverview('signet'))).toMatchObject({status:'stale',latest_indexed_height:11,reason:expect.any(String)});
    });
    it('loses no finished block to a failure, and says nothing of it once it goes on',/** @asyncUnsafe Jest awaits these promises and owns their failures. */ async()=>{
      const {one,arrive}=service(); await one.ingestBlock('signet',sourceBlocks.get(10),[]); let failed=false;
      (bitcoinClient.getBlock as jest.Mock).mockImplementation(/** @asyncUnsafe Jest awaits these promises and owns their failures. */ async id=>{const n=parseInt(id,16);if(n===13&&!failed){failed=true;throw new Error('node away');}return coreBlock(n);});
      arrive(sourceBlocks.get(15),[],[]); await settle(one); expect([...records.keys()].sort()).toEqual([10,11,12]); expect((one as any).failure).toBeDefined();
      arrive(sourceBlocks.get(16),[],[]); await settle(one); expect([...records.keys()].sort()).toEqual([10,11,12,13,14,15,16]); expect((one as any).failure).toBeUndefined();
      expect((bitcoinClient.getBlock as jest.Mock).mock.calls.filter(([id])=>id===hash(11))).toHaveLength(1);
    });
    it('holds only the newest block while it catches up, and still misses none',/** @asyncUnsafe Jest awaits these promises and owns their failures. */ async()=>{
      const {one,arrive}=service(); await one.ingestBlock('signet',sourceBlocks.get(10),[]); let release!:()=>void; const slow=new Promise<void>(resolve=>{release=resolve;});
      (bitcoinClient.getBlock as jest.Mock).mockImplementation(/** @asyncUnsafe Jest awaits these promises and owns their failures. */ async id=>{await slow;return coreBlock(parseInt(id,16));});
      for(let n=12;n<=30;n++){arrive(sourceBlocks.get(n),[],[]);} expect((one as any).newest.block.height).toBe(30);
      release(); await settle(one); expect([...records.keys()].sort()).toEqual(Array.from({length:21},(_,i)=>10+i)); expect((one as any).newest).toBeNull();
      expect((await one.getCoverageOverview('signet')).status).toBe('current');
    });
    it('stops before the next old block while the pause file is there, and goes on without a restart',/** @asyncUnsafe Jest awaits these promises and owns their failures. */ async()=>{
      const directory=fs.mkdtempSync(join(tmpdir(),'sp-pause-')), pause=join(directory,CATCH_UP_PAUSE_FILE), before=config.MEMPOOL.CACHE_DIR; config.MEMPOOL.CACHE_DIR=directory;
      try {
        const {one,arrive}=service(); await one.ingestBlock('signet',sourceBlocks.get(10),[]);
        (bitcoinClient.getBlock as jest.Mock).mockImplementation(/** @asyncUnsafe Jest awaits these promises and owns their failures. */ async id=>{if(id===hash(12)){fs.writeFileSync(pause,'');} return coreBlock(parseInt(id,16));});
        arrive(sourceBlocks.get(15),[],[]); await settle(one); expect([...records.keys()].sort()).toEqual([10,11,12]);
        expect(await one.getCoverageOverview('signet')).toMatchObject({status:'stale',latest_indexed_height:12,reason:expect.stringContaining('paused by the operator')});
        fs.unlinkSync(pause); (bitcoinClient.getBlock as jest.Mock).mockImplementation(/** @asyncUnsafe Jest awaits these promises and owns their failures. */ async id=>coreBlock(parseInt(id,16)));
        arrive(sourceBlocks.get(16),[],[]); await settle(one); expect([...records.keys()].sort()).toEqual([10,11,12,13,14,15,16]);
        // A backend that keeps up needs no old block, so the switch does not touch it.
        fs.writeFileSync(pause,''); arrive(sourceBlocks.get(17),[],[]); await settle(one); expect(records.has(17)).toBe(true);
      } finally { config.MEMPOOL.CACHE_DIR=before; fs.rmSync(directory,{recursive:true,force:true}); }
    });
    it('rests longer the slower a block was, and not before the newest block',/** @asyncUnsafe Jest awaits these promises and owns their failures. */ async()=>{
      Object.assign(CATCH_UP_PAUSE,{min:5,max:200}); const {one,arrive}=service(); await one.ingestBlock('signet',sourceBlocks.get(10),[]); const at:number[]=[];
      (bitcoinClient.getBlock as jest.Mock).mockImplementation(/** @asyncUnsafe Jest awaits these promises and owns their failures. */ async id=>{at.push(Date.now()); if(at.length===1){await new Promise(resolve=>setTimeout(resolve,40));} return coreBlock(parseInt(id,16));});
      arrive(sourceBlocks.get(13),[],[]); await settle(one); expect(at).toHaveLength(2); expect(at[1]-at[0]).toBeGreaterThanOrEqual(40+4*39);
    });
    it('builds the same bytes in steps, and lets others work in between',/** @asyncUnsafe Jest awaits these promises and owns their failures. */ async()=>{
      const txs=Array.from({length:3000},(_,n)=>({txid:hash(n+1),vin:[{is_coinbase:false,txid:hash(400),vout:n,scriptsig:'',witness:['30'+'44'.repeat(70),key],prevout:{scriptpubkey:'0014'+keyHash}}],vout:[{scriptpubkey:taproot,value:n}]})) as any;
      const block={...makeBlock(12),tx_count:3000} as any; let turns=0,done=false; const others=()=>{turns++;if(!done){setImmediate(others);}}; setImmediate(others);
      const stepped=await buildSilentPaymentBundleInSteps('signet',block,txs); done=true; expect(turns).toBeGreaterThan(5);
      expect(stepped).toEqual(buildSilentPaymentBundle('signet',block,txs)); expect(stepped.manifest.candidate_output_count).toBe(3000);
    });
  });
  it('distinguishes unavailable network, missing height, no persisted coverage and source disagreement',/** @asyncUnsafe Jest awaits these promises and owns their failures. */ async()=>{
    const service=new SilentPaymentsService();
    expect(await service.getBlockManifest(12,'signet')).toBeNull();
    expect(await service.getCoverageOverview('signet')).toMatchObject({status:'empty',latest_indexed_height:null,total_indexed_blocks:0,total_sp_outputs_detected:null});
    await expect(service.getBlockManifest(12,'mainnet')).rejects.toThrow('No first-party');
    (bitcoinClient.getBlockchainInfo as jest.Mock).mockResolvedValue({chain:'main'});
    expect(await service.getCoverageOverview('signet')).toMatchObject({status:'unavailable',total_indexed_blocks:null});
  });
  it('detects corrupted stored bytes rather than serving an apparently valid manifest',/** @asyncUnsafe Jest awaits these promises and owns their failures. */ async()=>{
    const service=new SilentPaymentsService();await service.ingestBlock('signet',sourceBlocks.get(12),[]);
    records.get(12).bundle_json+=' ';
    await expect(service.getBlockManifest(12,'signet')).rejects.toThrow('integrity');
  });
  it('requires explicit capability booleans and complete public support evidence',/** @asyncUnsafe Jest awaits these promises and owns their failures. */ async()=>{
    const service=new SilentPaymentsService();await service.getSupportRegistry();
    const claim={wallet_id:'controlled-fixture',name:'Controlled test fixture',verified_version:'1.0.0',updated_at:'2026-09-05T00:00:00Z',status:'documented',evidence_url:'https://example.org/evidence',send_supported:false,receive_supported:false,bip352_compliance:false,bip375_send_psbt:false,bip376_spend_psbt:false};
    for (const invalid of [{...claim,send_supported:'true'},{...claim,name:''},{...claim,evidence_url:'https://'}]) {
      (DB.query as jest.Mock).mockResolvedValueOnce([[{claim_json:JSON.stringify(invalid)}],[]]);
      await expect(service.getSupportRegistry()).rejects.toThrow('support evidence');
    }
    (DB.query as jest.Mock).mockResolvedValueOnce([[{claim_json:JSON.stringify(claim)}],[]]);
    expect(await service.getSupportRegistry()).toEqual([claim]);
  });
});

describe('actual registered route handlers (without a server)',()=>{
  const handlers = new Map<string, any>();
  const invoke=/** @asyncUnsafe Jest awaits these promises and owns their failures. */ async(path:string,body:any,query:any={chain:'bitcoin',network:'signet'},params:any={})=>{
    const res:any={status:jest.fn().mockReturnThis(),json:jest.fn().mockReturnThis(),set:jest.fn().mockReturnThis(),type:jest.fn().mockReturnThis(),send:jest.fn().mockReturnThis()};
    await handlers.get(path)({body,query,params},res);return res;
  };
  beforeEach(()=>{
    const app:any={get:(path,handler)=>{handlers.set(path,handler);return app;},post:(path,handler)=>{handlers.set(path,handler);return app;}};
    routes.initRoutes(app);
  });
  it('rejects original malformed counterexamples through registered POST handlers',/** @asyncUnsafe Jest awaits these promises and owns their failures. */ async()=>{
    for(const psbt of ['cHNidFg=','cHNidP8=',null]) {
      const response=await invoke('/api/v1/intelligence/payments/silent/validate-psbt',{psbt});
      expect(response.status).toHaveBeenCalledWith(400);expect(response.json).toHaveBeenCalledWith(expect.objectContaining({valid:false,bip375_present:false}));
    }
    const response=await invoke('/api/v1/intelligence/payments/silent/validate-address',{address:'sp1q'+'!'.repeat(113)});
    expect(response.status).toHaveBeenCalledWith(400);
  });
  it('decodes BIP321 input through the original registered address handler',/** @asyncUnsafe Jest awaits these promises and owns their failures. */ async()=>{
    const address='sp1qqgste7k9hx0qftg6qmwlkqtwuy6cycyavzmzj85c6qdfhjdpdjtdgqjuexzk6murw56suy3e0rd2cgqvycxttddwsvgxe2usfpxumr70xc9pkqwv';
    const response=await invoke('/api/v1/intelligence/payments/silent/validate-address',{address:`bitcoin:?sp=${address}`},{chain:'bitcoin',network:'mainnet'});
    expect(response.status).toHaveBeenCalledWith(200);
    expect(response.json).toHaveBeenCalledWith(expect.objectContaining({valid:true,input_format:'bip321',network:'mainnet'}));
  });
  it('rejects partial context and loosely parsed heights',/** @asyncUnsafe Jest awaits these promises and owns their failures. */ async()=>{
    const partial=await invoke('/api/v1/intelligence/payments/silent/validate-psbt',{}, {network:'signet'});
    expect(partial.status).toHaveBeenCalledWith(400);
    for(const height of ['12x','-1','1.5','4294967296']) {
      const response=await invoke('/api/v1/intelligence/payments/silent/blocks/:height/manifest',{},undefined,{height});
      expect(response.status).toHaveBeenCalledWith(400);
    }
  });
});
