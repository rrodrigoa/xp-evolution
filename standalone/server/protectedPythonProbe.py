"""Private probe protocol. Expected answers and assertions stay in the host verifier.

Run with Python isolated mode in a network-disabled, read-only container. Candidate
modules are appended after the standard library. This file is mounted read-only.
"""
import contextlib
import importlib
import io
import json
import math
import sys
import types
from unittest.mock import patch

sys.path.append('/candidate')
objects = {}
allowed = {'tetris.pieces', 'tetris.board', 'tetris.game', 'tetris.render', 'tetris.cli'}
readline = sys.stdin.buffer.readline
write = sys.stdout.write
flush = sys.stdout.flush
loads = json.loads
dumps = json.dumps


def decode(value):
    if isinstance(value, dict):
        if set(value) == {'$ref'}:
            return objects[value['$ref']]
        return {key: decode(item) for key, item in value.items()}
    if isinstance(value, list):
        return [decode(item) for item in value]
    return value


def encode(value, depth=0):
    if depth > 24:
        raise ValueError('Probe output nesting exceeded')
    if value is None or isinstance(value, (bool, str, int)):
        return value
    if isinstance(value, float) and math.isfinite(value):
        return value
    if isinstance(value, (list, tuple, set, frozenset)):
        if len(value) > 10000:
            raise ValueError('Probe collection exceeded')
        return [encode(item, depth + 1) for item in value]
    if isinstance(value, dict):
        return {str(key): encode(item, depth + 1) for key, item in value.items()}
    raise ValueError('Select concrete public fields instead of returning objects')


def part(value):
    if not isinstance(value, (str, int)) or isinstance(value, bool):
        raise ValueError('Invalid public member')
    if isinstance(value, str) and (not value or value.startswith('_') and value not in {'_draw_piece', '_spawn_next', '_draw', '_read_key_windows'} or '.' in value):
        raise ValueError('Only public member paths are supported')
    return value


def child(parent, key):
    key = part(key)
    return parent[key] if isinstance(parent, (list, tuple, dict)) else getattr(parent, key)


def resolve(request):
    if 'module' in request:
        if request['module'] not in allowed:
            raise ValueError('Module is outside the fixed candidate API')
        return importlib.import_module(request['module'])
    return objects[request['ref']]


def execute(request):
    op = request['op']
    if op == 'ping':
        return {'protocol': 1}
    if op == 'reset':
        objects.clear()
        return {'reset': True}
    if op == 'batch':
        commands = request['commands']
        if not isinstance(commands, list) or len(commands) > 256 or any(c.get('op') == 'batch' for c in commands):
            raise ValueError('Bounded non-nested batch required')
        return [execute(command) for command in commands]
    if op == 'windows_keys':
        values = request['hex']
        if not isinstance(values, list) or not 1 <= len(values) <= 4:
            raise ValueError('Bounded simulated key input required')
        keys = iter(bytes.fromhex(value) for value in values)
        fake = types.SimpleNamespace(kbhit=lambda: True, getch=lambda: next(keys))
        cli = importlib.import_module('tetris.cli')
        with patch.dict(sys.modules, {'msvcrt': fake}):
            return encode(cli._read_key_windows(0.1))
    if op == 'cli_loop':
        cli = importlib.import_module('tetris.cli')
        game, renderer = objects[request['game']], objects[request['renderer']]
        output = io.StringIO()
        clock = [0.0]
        events = request.get('events', [])
        if not isinstance(events, list) or len(events) > 20:
            raise ValueError('Bounded input events required')
        iterator = iter(events)
        def read(_timeout):
            if request.get('interrupt') is True:
                raise KeyboardInterrupt()
            event = next(iterator)
            clock[0] = event['time']
            return event['key']
        raised = None
        try:
            with patch.object(cli.time, 'time', lambda: clock[0]), patch.object(cli.time, 'monotonic', lambda: clock[0]), contextlib.redirect_stdout(output):
                cli.run_game(game, renderer, read, max_frames=10)
        except BaseException as error:
            raised = type(error).__name__
        return {'stdout': output.getvalue(), 'raised': raised}
    obj = resolve(request)
    path = request.get('path', [])
    if not isinstance(path, list) or len(path) > 20:
        raise ValueError('Bounded public path required')
    if op == 'new':
        name = part(request['name'])
        ref = request['ref']
        if not isinstance(ref, str) or not ref or len(ref) > 80 or ref in objects:
            raise ValueError('New unique object reference required')
        objects[ref] = getattr(obj, name)(*decode(request.get('args', [])), **decode(request.get('kwargs', {})))
        return {'created': ref}
    if op == 'set':
        if not path:
            raise ValueError('Public target required')
        for key in path[:-1]:
            obj = child(obj, key)
        key = part(path[-1])
        value = decode(request['value'])
        if isinstance(obj, (list, dict)):
            obj[key] = value
        else:
            setattr(obj, key, value)
        return {'updated': True}
    for key in path:
        obj = child(obj, key)
    if op == 'get' and 'saveAs' in request:
        objects[request['saveAs']] = obj
        return {'created': request['saveAs']}
    if op == 'get':
        return encode(obj)
    if op == 'call':
        result = obj(*decode(request.get('args', [])), **decode(request.get('kwargs', {})))
        if 'saveAs' in request:
            objects[request['saveAs']] = result
            return {'created': request['saveAs']}
        return encode(result)
    if op == 'capture':
        output = io.StringIO()
        with contextlib.redirect_stdout(output):
            result = obj(*decode(request.get('args', [])), **decode(request.get('kwargs', {})))
        return {'value': encode(result), 'stdout': output.getvalue()}
    raise ValueError('Unsupported probe operation')


while True:
    line = readline(131073)
    if not line:
        break
    if len(line) > 131072 or not line.endswith(b'\n'):
        raise ValueError('Bounded JSON request required')
    request = loads(line)
    try:
        result = {'id': request['id'], 'ok': True, 'result': execute(request)}
    except BaseException as error:
        result = {'id': request['id'], 'ok': False, 'error': {'type': type(error).__name__, 'message': str(error)[:2000]}}
    output = dumps(result, allow_nan=False, separators=(',', ':'))
    if len(output.encode('utf-8')) > 262144:
        output = dumps({'id': request['id'], 'ok': False, 'error': {'type': 'OutputLimit', 'message': 'Probe output exceeded'}})
    write(output + '\n')
    flush()
