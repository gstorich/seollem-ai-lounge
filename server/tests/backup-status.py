import contextlib
import importlib.util
import io
import json
import os
import sqlite3
import subprocess
import tempfile
from unittest.mock import patch
from pathlib import Path

module_path = Path(__file__).resolve().parents[2] / 'ops/oci/backup.py'
spec = importlib.util.spec_from_file_location('azit_backup_test', module_path)
backup = importlib.util.module_from_spec(spec)
spec.loader.exec_module(backup)
with tempfile.TemporaryDirectory(prefix='azit-backup-test-') as d:
    root = Path(d)
    source = root / 'live.sqlite'
    with sqlite3.connect(source) as db:
        db.execute('create table sample(value text)')
        db.execute('insert into sample values (?)', ('test',))
    try:
        backup.main(root / 'missing.sqlite', root / 'missing-backup', root / 'missing.env')
        raise AssertionError('missing database must fail')
    except FileNotFoundError:
        pass
    try:
        backup.main(source, root / 'local-only', root / 'missing.env')
        raise AssertionError('missing remote configuration must fail')
    except RuntimeError as e:
        assert 'configuration missing' in str(e)
    local = list((root / 'local-only').glob('*.sqlite'))
    assert len(local) == 1
    with sqlite3.connect(local[0]) as db:
        assert db.execute('pragma integrity_check').fetchone()[0] == 'ok'
        assert db.execute('select value from sample').fetchone()[0] == 'test'
    damaged = root / 'damaged.sqlite'
    damaged.write_bytes(b'not a sqlite database')
    try:
        backup.main(damaged, root / 'broken', root / 'missing.env')
        raise AssertionError('invalid database must fail')
    except sqlite3.DatabaseError:
        pass
    assert not list((root / 'broken').glob('*.sqlite')), 'invalid backup must not look complete'
    assert not list((root / 'broken').glob('*.partial')), 'partial backup removed after an ordinary failure'
    def collision(partial, target):
        Path(target).write_bytes(b'existing backup')
        raise FileExistsError('existing backup')
    try:
        with patch.object(backup.os, 'link', collision):
            backup.main(source, root / 'collision', root / 'missing.env')
        raise AssertionError('existing target must not be overwritten')
    except FileExistsError:
        pass
    assert next((root / 'collision').glob('*.sqlite')).read_bytes() == b'existing backup'
    assert not list((root / 'collision').glob('*.partial'))
    envfile = root / 'storage.env'
    envfile.write_text('synthetic')
    def fail(*args, **kwargs):
        raise subprocess.CalledProcessError(1, args[0])
    try:
        backup.main(source, root / 'upload-failed', envfile, fail)
        raise AssertionError('failed upload must fail the job')
    except subprocess.CalledProcessError:
        pass
    assert len(list((root / 'upload-failed').glob('*.sqlite'))) == 1
    assert not (root / 'upload-failed/last-remote-success.json').exists()
    def success(*args, **kwargs):
        return subprocess.CompletedProcess(args[0], 0, stdout=json.dumps({'key': 'synthetic/manifest.azr', 'bytes': Path(args[0][-1]).stat().st_size, 'parts': 1}))
    for number, bad in enumerate(({'key': 'synthetic/manifest.azr', 'bytes': 0, 'parts': 1},
                                  {'key': '', 'bytes': source.stat().st_size, 'parts': 1},
                                  {'key': 'synthetic/manifest.azr', 'bytes': source.stat().st_size, 'parts': 0},
                                  {'key': 'synthetic/manifest.azr', 'bytes': True, 'parts': 1})):
        destination = root / ('invalid-result-' + str(number))
        try:
            backup.main(source, destination, envfile, lambda *a, **kw: subprocess.CompletedProcess(a[0], 0, stdout=json.dumps(bad)))
            raise AssertionError('invalid uploader result must fail')
        except RuntimeError as e:
            assert 'Invalid remote backup' in str(e)
        assert len(list(destination.glob('*.sqlite'))) == 1
        assert not (destination / 'last-remote-success.json').exists()
    with contextlib.redirect_stdout(io.StringIO()):
        backup.main(source, root / 'success', envfile, success)
    def unknown_objects(*args, **kwargs):
        result = success(*args, **kwargs)
        result.stdout = json.dumps({**json.loads(result.stdout), 'retainedUnknown': 2})
        return result
    output = io.StringIO()
    with contextlib.redirect_stdout(output):
        backup.main(source, root / 'review', envfile, unknown_objects)
    assert '2 unrecognized objects preserved' in output.getvalue()
    assert 'synthetic/manifest.azr' not in output.getvalue()
    review_local = root / 'local-review'
    review_local.mkdir()
    unusual = review_local / 'seollem-manual.sqlite'
    unusual.write_bytes(b'manual backup')
    other = review_local / 'manual.sqlite'
    other.write_bytes(b'other backup')
    for item in (unusual, other):
        os.utime(item, (1, 1))
    output = io.StringIO()
    with contextlib.redirect_stdout(output):
        backup.main(source, review_local, envfile, success)
    assert unusual.read_bytes() == b'manual backup'
    assert other.read_bytes() == b'other backup'
    assert '2 unrecognized local files preserved' in output.getvalue()
    assert 'seollem-manual' not in output.getvalue(), 'do not log backup filenames'
    status_dir = root / 'public-status'
    previous_umask = os.umask(0o077)
    try:
        with contextlib.redirect_stdout(io.StringIO()):
            backup.main(source, root / 'status-source', envfile, success, status_root=status_dir)
    finally:
        os.umask(previous_umask)
    public = json.loads((status_dir / 'status.json').read_text())
    assert public['unrecognizedLocalFiles'] == 0 and public['unrecognizedRemoteObjects'] is None
    assert set(public) == {'at', 'unrecognizedLocalFiles', 'unrecognizedRemoteObjects'}
    assert (status_dir / 'status.json').stat().st_mode & 0o777 == 0o644
    assert status_dir.stat().st_mode & 0o777 == 0o755
    unsafe = root / 'unsafe-status'
    unsafe.mkdir(mode=0o777)
    unsafe.chmod(0o777)
    try:
        backup.write_public_status(unsafe, {})
        raise AssertionError('writable status directory must be rejected')
    except RuntimeError as e:
        assert 'Unsafe backup status directory' in str(e)
    symlink = root / 'symlink-status'
    symlink.symlink_to(status_dir, target_is_directory=True)
    try:
        backup.write_public_status(symlink, {})
        raise AssertionError('symlink status directory must be rejected')
    except RuntimeError as e:
        assert 'Unsafe backup status directory' in str(e)
    chosen = []
    def chosen_node(*args, **kwargs):
        chosen.append(args[0][0])
        return success(*args, **kwargs)
    with patch.dict(backup.os.environ, {'AZIT_NODE_BIN': '/synthetic/node'}), contextlib.redirect_stdout(io.StringIO()):
        backup.main(source, root / 'custom-runtime', envfile, chosen_node)
    assert chosen == ['/synthetic/node'], 'backup must use its explicitly configured runtime'
    state = json.loads((root / 'success/last-remote-success.json').read_text())
    assert state['bytes'] == source.stat().st_size
    marker = root / 'success/last-remote-success.json'
    old = marker.read_bytes()
    try:
        with patch.object(backup.os, 'replace', side_effect=OSError('synthetic replace failure')):
            backup.write_success_marker(root / 'success', {'at': 'new', 'object': 'synthetic', 'bytes': 456})
        raise AssertionError('status publication failure must propagate')
    except OSError:
        pass
    assert marker.read_bytes() == old, 'failure must preserve the previous valid record'
    assert not list((root / 'success').glob('.last-remote-success-*')), 'temporary record must be cleaned up'
    backup.write_success_marker(root / 'success', {'at': 'new', 'object': 'synthetic', 'bytes': 456})
    assert json.loads(marker.read_text())['bytes'] == 456
print('PASS backup: missing source/config and failed upload fail honestly while valid local copies survive; verified upload records success')
