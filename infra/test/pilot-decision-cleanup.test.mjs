import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {removeTechnicalPilot} from '../tools/pilot-smoke.mjs';

const organization='smoke-a-1234abcd';
const tableName='sedepulso-development-pilot-PilotTable-123';
const code='pilot-'+createHash('sha256').update(JSON.stringify(['sedepulso-pilot-v1',organization,'north'])).digest('hex').slice(0,24);
const decision={classification:{S:'technical'},code:{S:code},status:{S:'confirmed'},revision:{N:'2'}};

test('cleanup discovers all seven keys and binds a technical decision deletion to its version',()=>{
  const reads=[],deleted=[];
  let removed=false;
  removeTechnicalPilot({organization,tableName,aws:args=>{
    const key=JSON.parse(args[args.indexOf('--key')+1]);
    if(args[1]==='get-item'){
      reads.push(key.sk.S);
      return key.sk.S==='PILOT#DECISION'&&!removed?{Item:decision}:{};
    }
    assert.equal(reads.length,7,'validate all known keys before deleting');
    assert.equal(key.sk.S,'PILOT#DECISION');
    const names=JSON.parse(args[args.indexOf('--expression-attribute-names')+1]);
    const values=JSON.parse(args[args.indexOf('--expression-attribute-values')+1]);
    assert.ok(Object.values(names).includes('revision'));
    assert.ok(Object.values(values).some(v=>v.N==='2'));
    assert.match(args[args.indexOf('--condition-expression')+1],/revision/);
    deleted.push(key.sk.S);removed=true;return {};
  }});
  assert.deepEqual(deleted,['PILOT#DECISION']);
  assert.equal(reads.length,8,'consistent read confirms removal');
});

test('cleanup refuses a real, mismatched or unversioned decision before any deletion',()=>{
  for(const item of [{...decision,classification:{S:'enrolled-real'}},{...decision,code:{S:'unrelated'}},{...decision,revision:{N:'0'}}]){
    assert.throws(()=>removeTechnicalPilot({organization,tableName,aws:args=>{
      assert.equal(args[1],'get-item','must validate before writes');
      const key=JSON.parse(args[args.indexOf('--key')+1]);
      return key.sk.S==='PILOT#DECISION'?{Item:item}:{};
    }}),/technical|decision/i);
  }
});
