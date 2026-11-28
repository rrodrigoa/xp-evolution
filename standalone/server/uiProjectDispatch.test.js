import test from 'node:test';
import {verifyUiProjectDispatch} from '../tests/ui-project-dispatch.mjs';
test('actual UI HTTP/SSE dispatcher waits for the matching visible project and does not consume an unrelated tab',()=>verifyUiProjectDispatch());
