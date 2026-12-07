/**
 * xp-evolution Code Mode: a deliberately restricted TypeScript/JavaScript interpreter.
 *
 * The generated program is untrusted. NEVER evaluate it with vm, eval, Function,
 * node:worker_threads or a Node subprocess that has access to Windows credentials.
 * This interpreter consumes an ESTree AST and exposes ONLY JSON data, explicit
 * tool callbacks and a few pure transforms. Node/OS/network APIs are absent.
 * Acorn is MIT; Node >=24 strips erasable TypeScript types before parsing.
 */
import { stripTypeScriptTypes } from 'node:module';
import { parse } from './vendor/acorn.mjs';

export const CODE_MODE_LIMITS = Object.freeze({ sourceBytes: 16384, resultBytes: 65536,
  operationSteps: 25000, calls: 32, loopIterations: 1000, depth: 60, timeoutMs: 30000 });
const fail = (code, message) => Object.assign(new Error(message), { code });
const forbidden = new Set(['__proto__', 'prototype', 'constructor', 'caller', 'callee', 'arguments',
  '__defineGetter__', '__defineSetter__', '__lookupGetter__', '__lookupSetter__']);
const safeName = key => typeof key === 'string' && !forbidden.has(key);
const own = (obj, key) => obj != null && Object.prototype.hasOwnProperty.call(obj, key);
function guardPayloadKeys(value, depth=0) {
  if(depth>40) throw fail('CODE_ARGUMENTS','Tool argument nesting exceeds the budget.');
  if(Array.isArray(value)){for(const v of value)guardPayloadKeys(v,depth+1);return;}
  if(value && typeof value==='object')for(const [key,v] of Object.entries(value)){
    if(!safeName(key))throw fail('CODE_ACCESS','Reserved object property in tool arguments.');
    guardPayloadKeys(v,depth+1);
  }
}
const boundedJson = (value, max) => {
  const text = JSON.stringify(value);
  if (!text || Buffer.byteLength(text, 'utf8') > max) throw fail('CODE_RESULT_LIMIT', 'Code Mode result exceeds the output budget. Select fewer fields.');
  return JSON.parse(text);
};

export function parseCodeMode(source) {
  if (typeof source !== 'string' || !source.trim() || Buffer.byteLength(source, 'utf8') > CODE_MODE_LIMITS.sourceBytes)
    throw fail('CODE_SOURCE_LIMIT', 'Supply 1–16384 bytes of TypeScript code.');
  if (/^\s*```/.test(source)) throw fail('CODE_SYNTAX', 'Provide TypeScript source, not a Markdown code fence.');
  let stripped;
  try { stripped = stripTypeScriptTypes('async function __lv_code__() {\n' + source + '\n}', { mode: 'strip' }); }
  catch (error) { throw fail('CODE_TYPESCRIPT', `Unsupported TypeScript syntax: ${error.message}`); }
  try { const parsed = parse(stripped, { ecmaVersion: 2022, sourceType: 'script' });
    return { body: parsed.body[0].body.body,sourceOffset:'async function __lv_code__() {\n'.length }; }
  catch (error) { throw fail('CODE_SYNTAX', `Invalid Code Mode program: ${error.message}`); }
}

function makeEnv(parent = null) { return { vars: Object.create(null), parent }; }
const lookup = (env, name) => {
  if(name==='undefined')return undefined;
  for (let scope = env; scope; scope = scope.parent) if (own(scope.vars, name)) return scope.vars[name];
  throw fail('CODE_NAME', `Unknown variable '${name}'. Code Mode has no Node.js globals.`);
};
const setVariable = (env, name, value, create) => {
  if (!/^[A-Za-z_$][\w$]*$/.test(name) || forbidden.has(name) || ['undefined','tools', 'console', 'process', 'require', 'globalThis', 'fetch', 'Function', 'eval'].includes(name))
    throw fail('CODE_NAME', `Identifier '${name}' cannot be assigned.`);
  if (create) { if (own(env.vars, name)) throw fail('CODE_NAME', `Duplicate variable '${name}'.`); env.vars[name] = value; return value; }
  for (let scope = env; scope; scope = scope.parent) if (own(scope.vars, name)) { scope.vars[name] = value; return value; }
  throw fail('CODE_NAME', `Assignment to undeclared variable '${name}'.`);
};
const bindPattern = (env, pattern, value) => {
  if (pattern.type === 'Identifier') return setVariable(env, pattern.name, value, true);
  if (pattern.type === 'ObjectPattern') {
    for (const p of pattern.properties) {
      if (p.type !== 'Property' || p.computed || p.method || p.kind !== 'init') throw fail('CODE_SYNTAX', 'Unsupported destructuring pattern.');
      const key = p.key.name ?? p.key.value;
      if (!safeName(key)) throw fail('CODE_SYNTAX', 'Unsafe destructuring property.');
      bindPattern(env, p.value, value?.[key]);
    }
    return value;
  }
  if (pattern.type === 'ArrayPattern') {
    if (!Array.isArray(value)) throw fail('CODE_TYPE', 'Array destructuring needs an array.');
    for (let i = 0; i < pattern.elements.length; i++) if (pattern.elements[i]) bindPattern(env, pattern.elements[i], value[i]);
    return value;
  }
  throw fail('CODE_SYNTAX', `Unsupported variable pattern ${pattern.type}.`);
};

export async function interpretCodeMode(source, { call, search, describe, action, signal, onLog = () => {}, limits = {} } = {}) {
  if (typeof call !== 'function') throw new Error('Code Mode requires an authorized tool dispatcher.');
  const cap = { ...CODE_MODE_LIMITS, ...limits };
  const tree = parseCodeMode(source), started = Date.now();
  let steps = 0, callCount = 0, iterations = 0, logBytes = 0,hostWaitMs=0;
  const calls = [];
  function tick(depth) {
    if (++steps > cap.operationSteps || depth > cap.depth) throw fail('CODE_BUDGET', 'Code Mode instruction or depth budget exceeded.');
    if (signal?.aborted) throw signal.reason ?? fail('CODE_ABORTED', 'Execution canceled.');
    if (Date.now() - started - hostWaitMs > cap.timeoutMs) throw fail('CODE_TIMEOUT', 'Code Mode execution exceeded its active interpreter deadline.');
  }
  const memberKey = async (node, env, depth) => node.computed ? await expression(node.property, env, depth + 1) : node.property.name;
  const shortCircuit=Symbol('optional-chain');
  const read = (object, key) => {
    if (!safeName(key) && typeof key !== 'number') throw fail('CODE_ACCESS', 'Prototype and constructor access is forbidden.');
    if (object == null) throw fail('CODE_ACCESS', 'Cannot read a property of null or undefined. Inspect the actual tool result fields; workspace.read returns result.contents.');
    if (Array.isArray(object) || typeof object === 'string') {
      if (key === 'length') return object.length;
      if (key === 'at') throw fail('CODE_ACCESS', 'Use .at(index) as a method call.');
      if (typeof key === 'number' || /^\d+$/.test(String(key))) return object[key];
      return undefined;
    }
    if (typeof object !== 'object') return undefined;
    return own(object, key) ? object[key] : undefined;
  };
  async function program(body, env, depth) {
    for (const item of body) {
      const r = await statement(item, env, depth + 1);
      if (r?.return === true) return r;
      if (r?.break === true || r?.continue === true) return r;
    }
    return null;
  }
  async function statement(node, env, depth) {
    tick(depth);
    switch (node.type) {
      case 'VariableDeclaration':
        for (const d of node.declarations) bindPattern(env, d.id, d.init ? await expression(d.init, env, depth + 1) : undefined);
        return null;
      case 'BlockStatement': return program(node.body, makeEnv(env), depth + 1);
      case 'ExpressionStatement': await expression(node.expression, env, depth + 1); return null;
      case 'ReturnStatement': return { return: true, value: node.argument ? await expression(node.argument, env, depth + 1) : null };
      case 'IfStatement': return await expression(node.test, env, depth + 1) ? statement(node.consequent, env, depth + 1) : node.alternate ? statement(node.alternate, env, depth + 1) : null;
      case 'ForOfStatement': {
        if (node.await || node.left.type !== 'VariableDeclaration' || node.left.declarations.length !== 1) throw fail('CODE_SYNTAX', 'Use for (const item of array).');
        const items = await expression(node.right, env, depth + 1);
        if (!Array.isArray(items) || items.length > cap.loopIterations) throw fail('CODE_BUDGET', 'For-of requires a bounded array.');
        for (const item of items) {
          if (++iterations > cap.loopIterations) throw fail('CODE_BUDGET', 'Code Mode loop budget exceeded.');
          const local = makeEnv(env); bindPattern(local, node.left.declarations[0].id, item);
          const result = await statement(node.body, local, depth + 1);
          if (result?.return) return result;
          if (result?.break) break;
          if (result?.continue) continue;
        }
        return null;
      }
      case 'BreakStatement': return { break: true };
      case 'ContinueStatement': return { continue: true };
      case 'EmptyStatement': return null;
      // No arbitrary functions, classes, imports, catch handlers, getters or eval.
      default: throw fail('CODE_SYNTAX', `Statement '${node.type}' is unavailable in safe Code Mode.`);
    }
  }
  async function callback(fn, value, index, array, env, depth) {
    if (fn?.type !== 'ArrowFunctionExpression' || fn.async || fn.generator || fn.params.length > 3)
      throw fail('CODE_SYNTAX', 'Array transforms require a synchronous arrow expression.');
    const local = makeEnv(env);
    for (const [i,p] of fn.params.entries()) bindPattern(local,p,[value,index,array][i]);
    if (fn.body.type === 'BlockStatement') return (await program(fn.body.body,local,depth+1))?.value;
    return expression(fn.body,local,depth+1);
  }
  async function specialCall(node, env, depth) {
    const callee = node.callee;
    if (callee.type === 'Identifier') {
      const arguments_ = await Promise.all(node.arguments.map(a => expression(a,env,depth+1)));
      if (callee.name === 'String') return String(arguments_[0]);
      if (callee.name === 'Number') return Number(arguments_[0]);
      if (callee.name === 'Boolean') return Boolean(arguments_[0]);
      throw fail('CODE_CALL', `Calling '${callee.name}' is not supported.`);
    }
    if (callee.type !== 'MemberExpression') throw fail('CODE_CALL', 'Only documented safe APIs may be called.');
    const key = await memberKey(callee,env,depth);
    if (typeof key !== 'string' || !safeName(key)) throw fail('CODE_CALL', 'Unsafe function name.');
    const base = callee.object;
    if (base.type === 'Identifier' && base.name === 'tools') {
      if(key==='action'){
        if(node.arguments.length!==1)throw fail('CODE_CALL','tools.action(index) requires one manifest index.');
        const index=await expression(node.arguments[0],env,depth+1);
        if(!Number.isInteger(index)||index<0||index>15)throw fail('CODE_CALL','Invalid manifest index.');
        return boundedJson(await action?.(index),32768);
      }
      if (key === 'call') {
        if (node.arguments.length !== 2) throw fail('CODE_CALL', 'tools.call(name,args) needs two arguments.');
        if (++callCount > cap.calls) throw fail('CODE_BUDGET', 'Code Mode tool-call budget exceeded.');
        const name = await expression(node.arguments[0], env, depth+1);
        const args = await expression(node.arguments[1], env, depth+1);
        if (typeof name !== 'string' || !args || Array.isArray(args) || typeof args !== 'object') throw fail('CODE_CALL', 'tools.call requires a tool name and JSON object arguments.');
        const cleanArgs = boundedJson(args, 32768);
        guardPayloadKeys(cleanArgs);
        const waitingSince=Date.now();let result;
        try{result=await call(name, cleanArgs, { ordinal: callCount, signal });}finally{hostWaitMs+=Math.max(0,Date.now()-waitingSince);}
        const safeResult = boundedJson(result, 262144);
        calls.push({ name, ordinal: callCount, success: safeResult?.success !== false });
        return safeResult;
      }
      if (key === 'search' || key === 'describe') {
        if (node.arguments.length !== 1) throw fail('CODE_CALL', `tools.${key} takes one argument.`);
        const arg = await expression(node.arguments[0], env, depth+1);
        if (typeof arg !== 'string') throw fail('CODE_CALL', `tools.${key} requires a string.`);
        return boundedJson(await (key === 'search' ? search?.(arg) : describe?.(arg)), 16384);
      }
      throw fail('CODE_CALL', `Unknown tools method '${key}'.`);
    }
    if (base.type === 'Identifier' && base.name === 'console' && key === 'log') {
      const values = await Promise.all(node.arguments.map(a => expression(a,env,depth+1)));
      const line = values.map(value => typeof value === 'string' ? value : JSON.stringify(value)).join(' ');
      // Diagnostic logging must not abort host work or discard its receipts.
      // Bound retained UI text rather than imposing an execution failure.
      const previousBytes=logBytes;logBytes += Buffer.byteLength(line);
      if(previousBytes<4096)onLog(Buffer.from(line).subarray(0,Math.min(1024,4096-previousBytes)).toString('utf8'));
      if(previousBytes<=4096&&logBytes>4096)onLog('[Additional console output omitted from the preview; execution continues. Return selected results for evidence.]');
      return undefined;
    }
    if (base.type === 'Identifier' && ['JSON','Object','Array','Math'].includes(base.name)) {
      const args = await Promise.all(node.arguments.map(a=>expression(a,env,depth+1)));
      if (base.name === 'JSON' && key === 'parse' && typeof args[0] === 'string') return boundedJson(JSON.parse(args[0]), 65536);
      if (base.name === 'JSON' && key === 'stringify') return JSON.stringify(args[0]);
      if (base.name === 'Object' && key === 'keys') return Object.keys(args[0] ?? {});
      if (base.name === 'Object' && key === 'entries') return Object.entries(args[0] ?? {});
      if (base.name === 'Object' && key === 'values') return Object.values(args[0] ?? {});
      if (base.name === 'Array' && key === 'isArray') return Array.isArray(args[0]);
      if (base.name === 'Math' && ['min','max','abs','floor','ceil','round'].includes(key)) return Math[key](...args);
      throw fail('CODE_CALL', `Method ${base.name}.${key} is unavailable.`);
    }
    const object = await expression(base,env,depth+1);
    if(object===shortCircuit||(object==null&&(callee.optional||node.optional)))return shortCircuit;
    if(object==null)throw fail('CODE_ACCESS','Cannot call a method on null or undefined. Inspect the actual tool result fields.');
    if (key === 'map' || key === 'filter' || key === 'find' || key === 'some' || key === 'every') {
      if (!Array.isArray(object) || node.arguments.length !== 1 || object.length > cap.loopIterations) throw fail('CODE_BUDGET', `Array.${key} needs a bounded array and one arrow.`);
      const output=[];
      for (let i=0;i<object.length;i++) {
        if (++iterations > cap.loopIterations) throw fail('CODE_BUDGET', 'Code Mode transform budget exceeded.');
        const result=await callback(node.arguments[0],object[i],i,object,env,depth+1);
        if (key==='map') output.push(result);
        if (key==='filter' && result) output.push(object[i]);
        if (key==='find' && result) return object[i];
        if (key==='some' && result) return true;
        if (key==='every' && !result) return false;
      }
      if (key==='find') return undefined;
      if (key==='some') return false;
      if (key==='every') return true;
      return output;
    }
    const args = await Promise.all(node.arguments.map(a=>expression(a,env,depth+1)));
    if(Array.isArray(object)&&key==='push'){
      if(object.length+args.length>cap.loopIterations)throw fail('CODE_BUDGET','Array.push exceeds the bounded array limit.');
      let next;
      try{next=boundedJson([...object,...args],cap.resultBytes);}catch{throw fail('CODE_RESULT_LIMIT','Array.push accepts only bounded, acyclic JSON data.');}
      object.splice(0,object.length,...next);return object.length;
    }
    if (Array.isArray(object) && key==='slice') return object.slice(...args);
    if (Array.isArray(object) && key==='at') return object.at(...args);
    if (Array.isArray(object) && key==='includes') return object.includes(...args);
    if (Array.isArray(object) && key==='join') return object.join(...args);
    if(typeof object==='string'&&['indexOf','lastIndexOf'].includes(key)){
      if(args.length<1||args.length>2||typeof args[0]!=='string'||args.length===2&&!Number.isSafeInteger(args[1]))throw fail('CODE_CALL',`String.${key} takes literal search text and an optional integer position.`);
      return String.prototype[key].apply(object,args);
    }
    if (typeof object==='string' && ['slice','includes','startsWith','endsWith','split','trim','toLowerCase','toUpperCase','replace'].includes(key)) {
      if (key==='replace' && (typeof args[0] !== 'string' || typeof args[1] !== 'string')) throw fail('CODE_CALL','String.replace accepts literal strings only.');
      return String.prototype[key].apply(object,args);
    }
    throw fail('CODE_CALL', `Method '.${key}()' is unavailable.`);
  }
  async function expression(node, env, depth) {
    tick(depth);
    switch (node.type) {
      case 'Literal': { if (node.regex || node.bigint) throw fail('CODE_TYPE','Regular expressions and bigint values are unavailable.'); return node.value; }
      case 'Identifier': return lookup(env,node.name);
      case 'ArrayExpression': {
        const items=[];
        for (const item of node.elements) {
          if (!item || item.type==='SpreadElement') throw fail('CODE_SYNTAX','Array spreads and holes are unavailable.');
          items.push(await expression(item,env,depth+1));
        }
        return items;
      }
      case 'ObjectExpression': {
        const result=Object.create(null);
        for (const item of node.properties) {
          if (item.type!=='Property' || item.method || item.kind!=='init') throw fail('CODE_SYNTAX','Only JSON-like object literals are allowed.');
          const key=item.computed?await expression(item.key,env,depth+1):item.key.name??item.key.value;
          if (!safeName(key)) throw fail('CODE_ACCESS','Unsafe object property.');
          result[key]=await expression(item.value,env,depth+1);
        }
        return result;
      }
      case 'MemberExpression': { const object=await expression(node.object,env,depth+1); if(object===shortCircuit||(object==null&&node.optional))return shortCircuit; const key=await memberKey(node,env,depth+1); return read(object,key); }
      case 'ChainExpression': {const value=await expression(node.expression,env,depth+1);return value===shortCircuit?undefined:value;}
      case 'AwaitExpression': return expression(node.argument,env,depth+1);
      case 'CallExpression': return specialCall(node,env,depth+1);
      case 'BinaryExpression': {
        const left=await expression(node.left,env,depth+1),right=await expression(node.right,env,depth+1);
        switch(node.operator){case '===':return left===right;case '!==':return left!==right;case '==':return left==right;case '!=':return left!=right;
          case '>':return left>right;case '>=':return left>=right;case '<':return left<right;case '<=':return left<=right;
          case '+':return left+right;case '-':return left-right;case '*':return left*right;case '/':return left/right;case '%':return left%right;
          default:throw fail('CODE_SYNTAX',`Binary operator '${node.operator}' unavailable.`);}
      }
      case 'LogicalExpression': {
        const left=await expression(node.left,env,depth+1);
        if(node.operator==='&&')return left?expression(node.right,env,depth+1):left;
        if(node.operator==='||')return left?left:expression(node.right,env,depth+1);
        if(node.operator==='??')return left==null?expression(node.right,env,depth+1):left;
        throw fail('CODE_SYNTAX','Unsupported logical expression.');
      }
      case 'ConditionalExpression': return await expression(node.test,env,depth+1)?expression(node.consequent,env,depth+1):expression(node.alternate,env,depth+1);
      case 'UnaryExpression': { const v=await expression(node.argument,env,depth+1);if(node.operator==='!')return !v;if(node.operator==='-')return -v;if(node.operator==='+')return +v;if(node.operator==='typeof')return typeof v;throw fail('CODE_SYNTAX','Unsupported unary expression.'); }
      case 'TemplateLiteral': { let out='';for(let i=0;i<node.quasis.length;i++){out+=node.quasis[i].value.cooked??'';if(i<node.expressions.length)out+=String(await expression(node.expressions[i],env,depth+1));}return out; }
      case 'AssignmentExpression': { if(node.operator!=='='||node.left.type!=='Identifier')throw fail('CODE_SYNTAX','Assign only to a declared variable; rebuild objects with literals or array.map instead of assigning properties.');return setVariable(env,node.left.name,await expression(node.right,env,depth+1),false); }
      case 'SequenceExpression': { let x;for(const e of node.expressions)x=await expression(e,env,depth+1);return x; }
      default: throw fail('CODE_SYNTAX', `Expression '${node.type}' is unavailable in safe Code Mode.`);
    }
  }
  const env=makeEnv();
  const body=tree.body;
  // Also accept Cloudflare-style `async () => { ... }` wrappers.
  const wrapped=body.length===1&&body[0].type==='ExpressionStatement'&&body[0].expression.type==='ArrowFunctionExpression'
    ? body[0].expression : null;
  if(wrapped && (wrapped.params.length!==0||wrapped.body.type!=='BlockStatement'))throw fail('CODE_SYNTAX','Code Mode function wrappers must take zero arguments.');
  const outcome=await program(wrapped?wrapped.body.body:body,env,0);
  const result=boundedJson(outcome?.return?outcome.value:null,cap.resultBytes);
  return { result, toolCalls:calls, steps, durationMs:Date.now()-started };
}
