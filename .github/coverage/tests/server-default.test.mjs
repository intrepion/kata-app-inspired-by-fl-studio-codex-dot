import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Server} from 'node:http';
import {once} from 'node:events';

test('preview has safe local defaults without reserving the real default port',async t=>{
 delete process.env.PORT;delete process.env.HOST;
 const listen=Server.prototype.listen;let requested;
 t.mock.method(Server.prototype,'listen',function(port,host,callback){
  requested=[port,host];return listen.call(this,0,host,callback);
 });
 const {server}=await import('../../../server.mjs');
 try{
  if(!server.listening)await once(server,'listening',{signal:AbortSignal.timeout(3000)});
  assert.deepEqual(requested,[4173,'127.0.0.1']);
  assert.equal(server.address().address,'127.0.0.1');
  const license=await fetch('http://127.0.0.1:'+server.address().port+'/LICENSE',{signal:AbortSignal.timeout(2000)});
  assert.equal(license.status,200);
  assert.equal(license.headers.get('content-type'),'application/octet-stream');
  assert.match(await license.text(),/MIT License/);
 }finally{await new Promise((resolve,reject)=>server.close(err=>err?reject(err):resolve()));}
});
