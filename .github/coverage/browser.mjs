import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {copyFileSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {chromium} from 'playwright';
import {files,compile} from './loader.mjs';

const [work,out]=process.argv.slice(2);
const stage=join(work,'browser');
mkdirSync(join(stage,'src'),{recursive:true});
for(const name of ['index.html','styles.css','favicon.svg','package.json','server.mjs'])copyFileSync(name,join(stage,name));
for(const [url,{name}] of files)if(name.startsWith('src/')){
 writeFileSync(join(stage,name.replace(/\.ts$/,'.js')),compile(url));
}
const child=spawn(process.execPath,['server.mjs'],{cwd:stage,env:{...process.env,HOST:'127.0.0.1',PORT:'0'},stdio:['ignore','pipe','inherit']});
let browser;
try{
 const [output]=await once(child.stdout,'data',{signal:AbortSignal.timeout(5000)});
 const base=/http:\/\/127\.0\.0\.1:\d+/.exec(String(output))?.[0];
 assert.ok(base);
 browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE||undefined,args:['--mute-audio']});
 const page=await browser.newPage({viewport:{width:1280,height:820},acceptDownloads:true});
 const errors=[];page.on('pageerror',err=>errors.push(err.message));
 await page.route('**/*',route=>route.request().url().startsWith(base+'/')?route.continue():route.abort());
 await page.goto(base+'/');
 const first=page.locator('.step[data-row="0"][data-step="0"]');
 const title=page.locator('#project-title'),play=page.locator('#play');
 assert.equal(await page.locator('.step').count(),64);
 const initial=await first.getAttribute('aria-pressed');
 await first.click();
 assert.notEqual(await first.getAttribute('aria-pressed'),initial);
 await title.fill('Browser rhythm');await title.press('Tab');
 await play.click();
 await page.waitForFunction(()=>document.querySelector('#play').getAttribute('aria-label')==='Stop',undefined,{timeout:8000});
 await page.waitForFunction(()=>document.querySelector('.step.playhead'),undefined,{timeout:8000});
 await play.click();
 assert.equal(await play.getAttribute('aria-label'),'Play');
 assert.equal(await page.locator('.step.playhead').count(),0);
 const download=async selector=>{
  const wait=page.waitForEvent('download');
  await page.locator(selector).click();const result=await wait;
  return {name:result.suggestedFilename(),bytes:readFileSync(await result.path())};
 };
 const project=await download('#save-project');
 assert.equal(project.name,'browser-rhythm.pulse.json');
 assert.equal(JSON.parse(project.bytes.toString('utf8')).title,'Browser rhythm');
 const wav=await download('#export-wav');
 assert.equal(wav.name,'browser-rhythm.wav');
 assert.equal(wav.bytes.toString('ascii',0,4),'RIFF');
 assert.equal(wav.bytes.toString('ascii',8,12),'WAVE');
 assert.equal(wav.bytes.readUInt32LE(24),44100);
 writeFileSync(join(out,'browser-playback.json'),JSON.stringify(await page.evaluate(()=>globalThis.__coverage__)));
 await page.reload();
 assert.equal(await title.inputValue(),'Browser rhythm');
 await page.evaluate(()=>localStorage.setItem('kata-pulse-foundry-v1','{malformed'));
 await page.reload();
 assert.match(await page.locator('#status').textContent(),/Could not restore the saved loop/);
 assert.notEqual(await title.inputValue(),'Browser rhythm');
 assert.deepEqual(errors,[]);
 writeFileSync(join(out,'browser-recovery.json'),JSON.stringify(await page.evaluate(()=>globalThis.__coverage__)));
}finally{
 if(browser)await browser.close();
 if(child.exitCode===null&&child.signalCode===null){const done=once(child,'exit');child.kill();await done;}
}
