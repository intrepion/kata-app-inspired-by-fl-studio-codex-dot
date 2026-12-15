import test from 'node:test';
import assert from 'node:assert/strict';
import {createProject} from '../src/model.js';
import {synthesize,renderProject,encodeWav,SAMPLE_RATE,TAIL_SECONDS} from '../src/synth.js';
test('all four voices are finite, audible and repeatable at multiple sample rates',()=>{for(const rate of [8000,44100,48000])for(const key of ['kick','snare','hat','clap']){const a=synthesize(key,rate);assert.equal(a.length,Math.ceil(rate*(key==='kick'?.55:.3)));assert.ok(a.every(Number.isFinite));assert.ok(a.some(v=>Math.abs(v)>.01));assert.deepEqual(a,synthesize(key,rate));}});
test('voice waveforms are distinct',()=>{const a=['snare','hat','clap'].map(k=>synthesize(k,8000));assert.notDeepEqual(a[0],a[1]);assert.notDeepEqual(a[1],a[2]);});
test('render duration is one bar plus release tail with consistent stereo length',()=>{for(const bpm of [60,96,180]){const p=createProject();p.bpm=bpm;const r=renderProject(p,8000);assert.equal(r.duration,240/bpm+TAIL_SECONDS);assert.equal(r.left.length,Math.ceil(r.duration*8000));assert.equal(r.right.length,r.left.length);assert.equal(r.sampleRate,8000);assert.deepEqual(r.left,r.right);}assert.equal(SAMPLE_RATE,44100);});
test('blank, muted, zero-master and zero-level projects render silence',()=>{const projects=[createProject('blank'),createProject(),createProject(),createProject()];projects[1].mutes.fill(true);projects[2].master=0;projects[3].levels.fill(0);for(const p of projects)assert.ok(renderProject(p,8000).left.every(v=>v===0));});
test('renders deterministically without mutating project',()=>{const p=createProject();const saved=JSON.stringify(p);const a=renderProject(p,8000);assert.deepEqual(a,renderProject(p,8000));assert.equal(JSON.stringify(p),saved);});
test('dense full-volume mix is finite and does not clip',()=>{const p=createProject();p.steps.forEach(r=>r.fill(true));p.levels.fill(1);p.master=1;p.bpm=180;assert.ok(renderProject(p,8000).left.every(v=>Number.isFinite(v)&&v>=-1&&v<=1));});
test('last step renders into release tail',()=>{const p=createProject('blank');p.bpm=180;p.steps[0][15]=true;const r=renderProject(p,8000);assert.ok(r.left.slice(Math.ceil(240/180*8000)).some(v=>Math.abs(v)>1e-5));});
test('WAV uses valid little-endian stereo PCM headers and interleaving',()=>{const buffer=encodeWav({left:Float32Array.from([-2,-.5,0,.5,2]),right:Float32Array.from([2,.5,0,-.5,-2]),sampleRate:48000});const d=new DataView(buffer),text=(o,n)=>String.fromCharCode(...new Uint8Array(buffer,o,n));assert.equal(text(0,4),'RIFF');assert.equal(text(8,4),'WAVE');assert.equal(text(12,4),'fmt ');assert.equal(text(36,4),'data');assert.equal(d.getUint32(4,true),buffer.byteLength-8);assert.equal(d.getUint32(16,true),16);assert.equal(d.getUint16(20,true),1);assert.equal(d.getUint16(22,true),2);assert.equal(d.getUint32(24,true),48000);assert.equal(d.getUint32(28,true),192000);assert.equal(d.getUint16(32,true),4);assert.equal(d.getUint16(34,true),16);assert.equal(d.getUint32(40,true),20);assert.equal(buffer.byteLength,64);assert.deepEqual(Array.from({length:10},(_,i)=>d.getInt16(44+i*2,true)),[-32768,32767,-16384,16384,0,0,16384,-16384,32767,-32768]);});
test('encoded rendered WAV payload length matches duration',()=>{const r=renderProject(createProject(),8000);assert.equal(encodeWav(r).byteLength,44+r.left.length*4);});

test('default synthesis uses the shared WAV sample rate',()=>{
 const kick=synthesize('kick');
 assert.equal(kick.length,Math.ceil(44100*.55));
 assert.equal(kick,synthesize('kick',44100));
 assert.ok(kick.some(sample=>sample!==0));
});
