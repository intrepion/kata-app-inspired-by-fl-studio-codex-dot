import test from 'node:test';
import assert from 'node:assert/strict';
import {resolveObjectURL} from 'node:buffer';

test('sequencer edits, keyboard focus, and undo/redo persist the right loop', async t => {
  const nodes = [];
  const byId = new Map();
  let focused;
  const downloads=[];
  const timeouts=[];
  const realTimeout=globalThis.setTimeout;
  globalThis.setTimeout=(cb, ms, ...args)=>{
    const timer=realTimeout(cb,ms,...args);
    if(ms===30000){timer.unref();timeouts.push(timer);}
    return timer;
  };
  class Element {
    handlers = new Map();
    attrs = new Map();
    classes = new Set();
    dataset = {};
    children = [];
    value = '';
    open = false;
    files = [];
    showModal() { this.open = true; }
    async close(value) { this.open = false; this.returnValue = value; return this.emit('close'); }
    style = { setProperty() {} };
    set innerHTML(html) {
      this.html = html;
      if (this === byId.get('#mini-grid')) this.children = Array.from(html.matchAll(/<i><\/i>/g), () => new Element('i'));
    }
    get innerHTML() { return this.html; }
    classList = {toggle: (key, state) => state ? this.classes.add(key) : this.classes.delete(key)};
    constructor(tag = 'div') { this.tag = tag; nodes.push(this); }
    addEventListener(type, cb) { this.handlers.set(type, cb); }
    async emit(type, values = {}) {
      return this.handlers.get(type)?.({ target: this, preventDefault() {}, ...values });
    }
    click() {
      if(this.tag==='a') downloads.push({name:this.download,data:resolveObjectURL(this.href),url:this.href});
      return this.emit('click');
    }
    remove() {}
    append(el) { this.children.push(el); }
    focus() { focused = this; }
    setAttribute(name, value) { this.attrs.set(name, value); }
    matches(sel) {
      if(sel==='input,select,textarea,[contenteditable]') return ['input','select','textarea'].includes(this.tag);
      return sel === 'button' ? this.tag === 'button' : sel === '.step' ? (this.className ?? '').split(' ').includes('step') : false;
    }
    closest(sel) { return this.matches(sel) ? this : null; }
    hasAttribute(name) { return this.attrs.has(name); }
  }
  const get = id => { if (!byId.has(id)) byId.set(id, new Element()); return byId.get(id); };
  const queryAll = sel => {
    if (sel === '.step') return nodes.filter(n => n.matches(sel));
    if (sel === '#mini-grid i') return get('#mini-grid').children;
    if (sel === '[data-mute]' || sel === '[data-level]') return nodes.filter(n => n.hasAttribute(sel.slice(1, -1)));
    if (sel === '.drum-row') return nodes.filter(n => n.className === 'drum-row');
    return [];
  };
  const dom = new Element();
  dom.body = new Element();
  dom.createElement = tag => new Element(tag);
  dom.querySelectorAll = queryAll;
  dom.querySelector = sel => {
    if(sel==='dialog[open]') return [...byId.values()].find(el=>el.open) ?? null;
    const m = /^\.step\[data-row="(\d+)"\]\[data-step="(\d+)"\]$/.exec(sel);
    return m ? queryAll('.step').find(b => b.dataset.row === m[1] && b.dataset.step === m[2]) : get(sel);
  };
  const backing = new Map();
  let storageBlocked=false;
  // Node's built-in localStorage can be a getter. Set a configurable test-only boundary.
  for (const [key, value] of Object.entries({
    document: dom,
    window: new Element(),
    cancelAnimationFrame: () => {},
    localStorage: { getItem: key => backing.get(key) ?? null, setItem: (key,v) => { if(storageBlocked) throw new Error('Quota denied'); backing.set(key,v); } },
  })) Object.defineProperty(globalThis,key,{value,configurable:true});
  const {createProject} = await import('../../../src/model.js');
  const storage = 'kata-pulse-foundry-v1';
  const initial = createProject('blank');
  backing.set(storage,JSON.stringify(initial));
  const saved = () => JSON.parse(backing.get(storage));
  const mute=new Element('button');
  mute.dataset.mute='0';
  mute.setAttribute('data-mute','0');
  const voiceLevel=new Element('input');
  voiceLevel.dataset.level='0';
  voiceLevel.setAttribute('data-level','0');
  await import('../../../src/app.js');
  const grid = get('#drum-grid');
  const first = dom.querySelector('.step[data-row="0"][data-step="0"]');
  assert.equal(queryAll('.step').length, 64);
  assert.equal(first.attrs.get('aria-pressed'), 'false');
  assert.equal(get('#undo').disabled,true);
  assert.equal(get('#redo').disabled,true);
  await get('#undo').click();await get('#redo').click();
  await grid.emit('click',{target:new Element('div')});
  await grid.emit('keydown',{target:new Element('div'),key:'ArrowLeft'});
  await grid.emit('keydown',{target:first,key:'Tab'});
  assert.equal(focused,undefined);
  await grid.emit('click',{target:first});
  assert.equal(saved().steps[0][0],true);
  assert.equal(first.attrs.get('aria-pressed'),'true');
  await grid.emit('keydown',{target:first,key:'ArrowLeft'});
  assert.deepEqual(focused.dataset,{row:'0',step:'15'});
  await grid.emit('keydown',{target:focused,key:'ArrowUp'});
  assert.deepEqual(focused.dataset,{row:'3',step:'15'});
  await grid.emit('keydown',{target:focused,key:'Home'});
  assert.deepEqual(focused.dataset,{row:'3',step:'0'});
  await grid.emit('keydown',{target:focused,key:'End'});
  await grid.emit('keydown',{target:focused,key:'ArrowRight'});
  await grid.emit('keydown',{target:focused,key:'ArrowDown'});
  assert.equal(focused,first);
  await get('#undo').click();
  assert.deepEqual(saved().steps,initial.steps);
  await get('#redo').click();
  assert.equal(saved().steps[0][0],true);
  get('#bpm').value = '200';
  await get('#bpm').emit('change');
  assert.equal(saved().bpm,initial.bpm);
  get('#bpm').value = '145.4';
  await get('#bpm').emit('change');
  assert.equal(saved().bpm,145);
  get('#master').value = '22';
  await get('#master').emit('input');
  await get('#master').emit('change');
  await get('#master').emit('change'); // no new input since the committed edit
  assert.equal(saved().master,0.22);
  await get('#undo').click();
  assert.equal(saved().master,initial.master);

  // Rejecting a destructive dialog keeps the current loop; confirming
  // clears it, and undo restores the exact previous step matrix.
  const dialog = get('#confirm-dialog');
  let pending = get('#clear-pattern').click();
  assert.ok(dialog.open);
  await get('#clear-pattern').click();
  await dom.emit('keydown',{target:first,ctrlKey:true,key:'z'});
  assert.equal(saved().steps[0][0],true);
  await dialog.close('cancel');
  await pending;
  assert.equal(saved().steps[0][0],true);
  pending = get('#clear-pattern').click();
  await dialog.close('confirm');
  await pending;
  assert.ok(saved().steps.flat().every(v => !v));
  await get('#undo').click();
  assert.equal(saved().steps[0][0],true);

  const input = get('#project-file');
  input.files = [new File(['{bad_json'], 'broken.pulse.json')];
  await input.emit('change');
  assert.match(get('#status').textContent, /not valid JSON/);
  assert.equal(saved().steps[0][0],true);
  input.files = [new File([' '.repeat(100001)], 'too-big.pulse.json')];
  await input.emit('change');
  assert.match(get('#status').textContent, /smaller than 100 KB/);
  const next = {...createProject('blank'),title:'Imported rhythm',bpm:153};
  input.files = [new File([JSON.stringify(next)], 'valid.pulse.json')];
  pending = input.emit('change');
  for (let i=0; i<10 && !dialog.open; i++) await new Promise(resolve=>setImmediate(resolve));
  assert.ok(dialog.open);
  await dialog.close('confirm');
  await pending;
  assert.deepEqual(saved(),next);
  input.files=[new File([JSON.stringify(initial)],'original.pulse.json')];
  pending=input.emit('change');
  for(let i=0;i<10&&!dialog.open;i++)await new Promise(resolve=>setImmediate(resolve));
  assert.ok(dialog.open);await dialog.close('cancel');await pending;
  assert.deepEqual(saved(),next);
  await get('#undo').click();
  assert.equal(saved().steps[0][0],true);
  await get('#help').click();
  await get('#help').click();
  assert.ok(get('#guide-dialog').open);

  await grid.emit('click',{target:mute});
  assert.equal(saved().mutes[0],true);
  assert.match(mute.attrs.get('aria-label'),/^Unmute /);
  assert.equal(get('#mini-grid').children[0].style.opacity,'.3');
  const audition=new Element('button');
  audition.dataset.audition='0';
  audition.setAttribute('data-audition','0');
  await grid.emit('click',{target:audition});
  assert.match(get('#status').textContent,/is muted/);
  await grid.emit('click',{target:mute});
  assert.equal(saved().mutes[0],false);
  assert.match(mute.attrs.get('aria-label'),/^Mute /);
  assert.equal(get('#mini-grid').children[0].style.opacity,'1');

  const previousLevel = saved().levels[0];
  voiceLevel.value = '32';
  await voiceLevel.emit('input');
  voiceLevel.value = '41';
  await voiceLevel.emit('input');
  await voiceLevel.emit('change');
  assert.equal(saved().levels[0],.41);
  await get('#undo').click();
  assert.equal(saved().levels[0],previousLevel,'a slider drag is a single undo step');

  await get('#guide-dialog').close('cancel');
  const target = new Element('div');
  let handled = false;
  await dom.emit('keydown',{target,code:'Space',repeat:true,preventDefault(){handled=true;}});
  assert.equal(handled,true,'holding Space does not scroll');
  await get('#play').click();
  assert.match(get('#status').textContent,/Web Audio is not supported/);
  assert.equal(get('#play').attrs.get('aria-label'),'Play');

  let releaseResume,context,nextFrame;
  const scheduled=[];
  class FakeAudioContext {
    constructor(){context=this;}
    currentTime=0;sampleRate=8000;state='suspended';destination={};
    resume(){
      if(this.state==='running')return Promise.resolve();
      return new Promise(resolve=>{releaseResume=()=>{this.state='running';resolve();};});
    }
    createGain(){return {connect(){},gain:{setTargetAtTime(){}}};}
    createWaveShaper(){return {connect(){}};}
    createBuffer(){return {copyToChannel(){}};}
    createBufferSource(){return {connect(){},disconnect(){},start(time){scheduled.push(time);},stop(){}};}
  }
  window.AudioContext=FakeAudioContext;
  Object.defineProperty(globalThis,'requestAnimationFrame',{value:cb=>{nextFrame=cb;return 1;},configurable:true});
  t.mock.method(globalThis,'setInterval',()=>1);
  t.mock.method(globalThis,'clearInterval',()=>{});
  dom.hidden=false;await dom.emit('visibilitychange');
  pending=get('#play').click();
  dom.hidden=true;await dom.emit('visibilitychange');
  assert.match(get('#status').textContent,/background/);
  releaseResume();await pending;
  assert.equal(get('#play').attrs.get('aria-label'),'Play');
  assert.deepEqual(scheduled,[],'a hidden tab never starts deferred audio');
  dom.hidden=false;await dom.emit('visibilitychange');
  await dom.emit('keydown',{target,code:'Space',repeat:false});
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(get('#play').attrs.get('aria-label'),'Stop');
  assert.ok(scheduled.length>0);
  context.currentTime=.05;nextFrame();
  assert.ok(first.classes.has('playhead'));
  await get('#play').click();
  assert.equal(get('#play').attrs.get('aria-label'),'Play');
  assert.equal(first.classes.has('playhead'),false);
  await get('#play').click();
  dom.hidden=true;await dom.emit('visibilitychange');
  assert.equal(get('#play').attrs.get('aria-label'),'Play');
  assert.match(get('#status').textContent,/background/);
  await dom.emit('visibilitychange'); // already stopped
  dom.hidden=false;
  await grid.emit('click',{target:audition});
  assert.match(get('#status').textContent,/preview/);

  const current = saved();
  get('#project-title').value = '   ';
  await get('#project-title').emit('change');
  assert.equal(saved().title,current.title);
  get('#project-title').value = '  New loop  ';
  await get('#project-title').emit('change');
  assert.equal(saved().title,'New loop');
  await dom.emit('keydown',{target,ctrlKey:true,key:'z'});
  assert.equal(saved().title,current.title);
  await dom.emit('keydown',{target,metaKey:true,key:'z',shiftKey:true});
  assert.equal(saved().title,'New loop');
  await dom.emit('keydown',{target:new Element('input'),ctrlKey:true,key:'z'});
  assert.equal(saved().title,'New loop');

  storageBlocked=true;
  await grid.emit('click',{target:first});
  assert.match(get('#save-state').textContent,/Save unavailable/);
  assert.match(get('#status').textContent,/cannot save locally/);
  assert.equal(first.attrs.get('aria-pressed'),'false');
  assert.equal(saved().steps[0][0],true);
  storageBlocked=false;
  await get('#undo').click();
  assert.equal(first.attrs.get('aria-pressed'),'true');

  input.files=[];
  await input.emit('change');
  get('#mobile-presets').value='not-a-preset';
  await get('#mobile-presets').emit('change');
  assert.equal(dialog.open,false);
  const old=saved();
  get('#mobile-presets').value='house';
  await get('#mobile-presets').emit('change');
  assert.equal(dialog.open,true);
  await dialog.close('cancel');
  assert.deepEqual(saved(),old);
  get('#mobile-presets').value='house';
  await get('#mobile-presets').emit('change');
  await dialog.close('confirm');
  assert.deepEqual(saved(),createProject('house'));
  await get('#undo').click();
  assert.deepEqual(saved(),old);

  try {
    const title=get('#project-title');
    for(let i=0;i<81;i++){title.value='Revision '+i;await title.emit('change');}
    for(let i=0;i<80;i++)await get('#undo').click();
    assert.equal(saved().title,'Revision 0');
    assert.equal(get('#undo').disabled,true);
    title.value='🎵';await title.emit('change');
    await get('#save-project').click();
    assert.equal(downloads[0].name,'pulse-foundry-loop.pulse.json');
    assert.deepEqual(JSON.parse(await downloads[0].data.text()),saved());
    const exportButton=get('#export-wav');
    const exporting=exportButton.click();
    await exportButton.click(); // Duplicate while rendering must be ignored.
    await exporting;
    assert.equal(downloads.length,2);
    const wav=Buffer.from(await downloads[1].data.arrayBuffer());
    assert.match(downloads[1].name,/\.wav$/);
    assert.equal(wav.toString('ascii',0,4),'RIFF');
    assert.equal(wav.toString('ascii',8,12),'WAVE');
    assert.equal(wav.readUInt32LE(24),44100);
    assert.equal(exportButton.disabled,false);
  } finally {
    for(const timer of timeouts) clearTimeout(timer);
    for(const d of downloads) URL.revokeObjectURL(d.url);
    globalThis.setTimeout=realTimeout;
  }
});
