// Real Windows ConPTY acceptance. Run only after reviewing the generated source.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {windowsTerminalDrivers} from '../server/windowsTerminal.js';
import {boardRows as board,solidCells as solids} from './tetris-terminal-parser.mjs';
const root=path.resolve(fileURLToPath(new URL('../..',import.meta.url)));
assert.equal(process.platform,'win32','This test proves Windows keyboard/terminal behavior.');
const cwd=await fs.realpath(process.argv[2]??path.join(root,'deliverables/tetris'));
assert.ok(cwd.toLowerCase().startsWith((root+path.sep).toLowerCase()),'Candidate must be inside this checkout.');
const destination=path.join(root,'.integration/tetris-acceptance','terminal-'+path.basename(cwd)+'-'+Date.now());await fs.mkdir(destination,{recursive:true});
const {spawn,Terminal}=await windowsTerminalDrivers();
const terminal=new Terminal({cols:80,rows:30,scrollback:1000,allowProposedApi:true});
const env=Object.fromEntries(Object.entries(process.env).filter(([key])=>/^(path|pathext|systemroot|windir|temp|tmp)$/i.test(key)));
Object.assign(env,{PYTHONIOENCODING:'utf-8',PYTHONDONTWRITEBYTECODE:'1'});
const child=spawn('python.exe',['-B','-m','tetris'],{cwd,env,cols:80,rows:30,name:'xterm-256color',useConpty:true});
let output='',exited,done=false;const proof=[];
const exit=new Promise(resolve=>child.onExit(value=>{exited=value;resolve(value);}));
child.onData(data=>{output+=data;if(output.length>2*1024*1024){child.kill();return;}terminal.write(data);});
const deadline=setTimeout(()=>child.kill(),60000);
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function screen(){await new Promise(resolve=>terminal.write('',resolve));return Array.from({length:terminal.rows},(_,i)=>terminal.buffer.active.getLine(terminal.buffer.active.viewportY+i)?.translateToString(true)??'');}
async function until(check,label,ms=7000){const end=Date.now()+ms;while(Date.now()<end){const rows=await screen();const result=check(rows);if(result)return result;if(exited)throw new Error(label+': program exited '+JSON.stringify(exited)+'\n'+rows.join('\n'));await delay(50);}throw new Error('Timed out: '+label+'\n'+(await screen()).join('\n'));}
const rowMin=cells=>Math.min(...cells.map(p=>p.r)),colMean=cells=>cells.reduce((n,p)=>n+p.c,0)/cells.length;
const shape=cells=>{const top=rowMin(cells),left=Math.min(...cells.map(p=>p.c));return cells.map(p=>[p.r-top,p.c-left]).sort((a,b)=>a[0]-b[0]||a[1]-b[1]).map(p=>p.join(',')).join(';');};
const square='0,0;0,1;1,0;1,1';
const gameOver=rows=>rows.some(r=>/\bGAME OVER\b/.test(r));
async function rotations(select=solids){
  const before=shape(select(await screen()));child.write('x');
  await until(rows=>select(rows).length===4&&shape(select(rows))!==before,'clockwise key changes geometry');
  child.write('z');await until(rows=>select(rows).length===4&&shape(select(rows))===before,'counter-clockwise key restores geometry');proof.push('clockwise/counter-clockwise keyboard rotation');
}
async function capture(name){const rows=await screen();await fs.writeFile(path.join(destination,'terminal-'+name+'.txt'),rows.join('\n'));return rows;}
try{
  await until(rows=>rows.some(r=>/T E T R I S|Press any key|SCORE/i.test(r)),'title/start screen');
  child.write('\r');
  await until(rows=>board(rows).length===20&&solids(rows).length===4,'visible playable board');
  const initial=await capture('initial');let before=solids(initial);
  if(shape(before)!==square)await rotations();
  before=solids(await screen());
  child.write('\x1b[D');
  await until(rows=>solids(rows).length===4&&colMean(solids(rows))<colMean(before),'left arrow moves piece');proof.push('left arrow');
  before=solids(await screen());child.write('\x1b[C');
  await until(rows=>solids(rows).length===4&&colMean(solids(rows))>colMean(before),'right arrow moves piece');proof.push('right arrow');
  before=solids(await screen());child.write('\x1b[B');
  await until(rows=>solids(rows).length===4&&rowMin(solids(rows))>rowMin(before),'soft drop');proof.push('soft drop');
  before=solids(await screen());
  await until(rows=>solids(rows).length===4&&rowMin(solids(rows))>rowMin(before),'gravity advances without Enter',2500);proof.push('real-time gravity');
  child.write('p');await until(rows=>rows.some(r=>/PAUSED/.test(r)),'pause indicator');
  const paused=await capture('paused');await delay(1200);assert.deepEqual(board(await screen()),board(paused),'Paused board changed');proof.push('pause freezes board');
  child.write('p');await until(rows=>board(rows).length===20&&!rows.some(r=>/PAUSED/.test(r)),'resume');
  child.write(' ');await until(rows=>solids(rows).length>=8,'hard drop locks and spawns');await capture('hard-drop');proof.push('hard drop and spawn');
  if(!proof.some(p=>p.includes('keyboard rotation')))await rotations(rows=>solids(rows).filter(p=>p.r<6));
  // Stack into game over in one column; no complete ten-cell line can be formed.
  for(let i=0;i<25;i++){if(gameOver(await screen()))break;child.write(' ');await delay(100);}
  await until(gameOver,'game over',4000);await capture('game-over');proof.push('game over');
  child.write('r');await until(rows=>board(rows).length===20&&solids(rows).length===4&&!gameOver(rows),'restart resets board');
  const restarted=await capture('restarted');assert.ok(restarted.some(r=>/SCORE\s+0\b/.test(r)),'Restart score is not zero');proof.push('restart resets score/board');
  child.write('q');const result=await Promise.race([exit,delay(4000).then(()=>{throw new Error('Quit did not exit');})]);assert.equal(result.exitCode,0);
  if(output.includes('\x1b[?25l'))assert.ok(output.lastIndexOf('\x1b[?25h')>output.lastIndexOf('\x1b[?25l'),'Hidden cursor was not restored');
  proof.push('clean quit');done=true;
  await fs.writeFile(path.join(destination,'terminal-verification.json'),JSON.stringify({passed:true,proof,exitCode:result.exitCode},null,2));
  console.log(JSON.stringify({passed:true,proof,report:destination}));
}catch(error){await fs.writeFile(path.join(destination,'terminal-verification.json'),JSON.stringify({passed:false,proof,error:error.message},null,2));console.error(error.message);process.exitCode=1;}
finally{clearTimeout(deadline);if(!done&&!exited)try{child.write('q');await Promise.race([exit,delay(800)]);if(!exited)child.kill();}catch{}await fs.writeFile(path.join(destination,'terminal-output.ansi'),output);terminal.dispose();}
