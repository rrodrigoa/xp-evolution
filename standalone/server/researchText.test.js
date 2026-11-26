import test from 'node:test';import assert from 'node:assert/strict';
import {researchText} from './researchText.js';
const page='<html><head><title>Site</title><script>ignored()</script></head><nav>Thousands of menu items</nav><main><h1>Game</h1><p>Introduction</p><h2 id="Gameplay">Gameplay</h2><p>Seven &amp; four &#x2588; cells.</p><style>ignored</style><aside>Advertisement</aside></main><footer>Footer</footer></html>';
test('HTML research prefers article content and strips navigation, executable text and formatting noise',()=>{
  const r=researchText(page,'https://example.org/game');
  assert.equal(r.selection,'main');assert.equal(r.text,'Game Introduction Gameplay Seven & four █ cells.');assert.equal(r.truncated,false);
});
test('a requested fragment selects the actual anchor instead of refetching the same opening text',()=>{
  const r=researchText(page,'https://example.org/game#Gameplay');
  assert.equal(r.fragmentFound,true);assert.equal(r.selection,'fragment');assert.match(r.text,/^Gameplay Seven/);assert.doesNotMatch(r.text,/Introduction|Footer/);
});
test('missing or metacharacter fragments have explicit fallback; text limits stay bounded',()=>{
  const r=researchText(page,'https://example.org/game#.*',10);assert.equal(r.fragmentFound,false);assert.equal(r.selection,'main');assert.equal(r.text.length,10);assert.equal(r.truncated,true);
  assert.equal(researchText('<main>&#0;&#xD800;&#x110000;Safe</main>','https://example.org').text,'Safe');
});
