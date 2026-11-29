#!/usr/bin/env python3
"""Consistent SQLite backup including WAL, with 3-day local retention."""
import json
import os
import re
import sqlite3
import stat
import subprocess
import tempfile
from datetime import datetime, timezone, timedelta
from pathlib import Path


def write_success_marker(root, record):
    """Publish a complete status record without damaging the previous one."""
    name = None
    try:
        with tempfile.NamedTemporaryFile(mode='w', encoding='utf-8', dir=root,
                                         prefix='.last-remote-success-', delete=False) as f:
            name = f.name
            json.dump(record, f)
            f.flush()
            os.fsync(f.fileno())
        os.replace(name, root / 'last-remote-success.json')
    finally:
        if name is not None:
            Path(name).unlink(missing_ok=True)

def write_public_status(root, record):
    """Publish non-sensitive counts in a root-owned, traversable directory."""
    root.mkdir(mode=0o755, parents=False, exist_ok=True)
    info = root.lstat()
    if not stat.S_ISDIR(info.st_mode) or info.st_uid != os.geteuid() or info.st_mode & 0o022:
        raise RuntimeError('Unsafe backup status directory')
    # systemd applies UMask=0077; the non-sensitive status directory must be
    # traversable by the service account while remaining owner-writable only.
    root.chmod(0o755)
    name = None
    try:
        with tempfile.NamedTemporaryFile(mode='w', encoding='utf-8', dir=root,
                                         prefix='.status-', delete=False) as f:
            name = f.name
            os.fchmod(f.fileno(), 0o644)
            json.dump(record, f)
            f.flush()
            os.fsync(f.fileno())
        os.replace(name, root / 'status.json')
    finally:
        if name is not None:
            Path(name).unlink(missing_ok=True)


def main(source=Path('/var/lib/seollem-ai-lounge/seollem.sqlite'),
         root=Path('/var/backups/seollem-ai-lounge'),
         envfile=Path('/etc/seollem-ai-lounge/storage.env'),
         runner=subprocess.run, status_root=None):
    source, root, envfile = Path(source), Path(root), Path(envfile)
    root.mkdir(mode=0o700, parents=True, exist_ok=True)
    if not source.is_file():
        raise FileNotFoundError('Backup source database is missing')
    target = root / ('seollem-' + datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%SZ') + '.sqlite')
    partial = target.with_suffix(target.suffix + '.partial')
    fd = os.open(partial, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    os.close(fd)
    try:
        with sqlite3.connect('file:' + str(source) + '?mode=ro', uri=True) as src, sqlite3.connect(partial) as dst:
            src.backup(dst)
            if dst.execute('pragma integrity_check').fetchone()[0] != 'ok':
                raise RuntimeError('Backup integrity check failed')
        # A hard link publishes only a complete file and never overwrites a
        # snapshot created in the same second by another backup process.
        os.link(partial, target)
    finally:
        partial.unlink(missing_ok=True)
    # A local snapshot alone is not a successful remote backup. Keep it for
    # recovery but let systemd report failure when remote setup is missing.
    if not envfile.is_file():
        raise RuntimeError('Remote backup configuration missing; local snapshot retained')
    script = Path(__file__).resolve().parents[2] / 'server/scripts/backup-store.cjs'
    result = runner([os.environ.get('AZIT_NODE_BIN', '/usr/bin/node'), str(script), 'upload', str(target)], check=True, capture_output=True, text=True)
    record = json.loads(result.stdout.strip().splitlines()[-1])
    # Do not report success or prune older local snapshots if an uploader
    # returns an incomplete or inconsistent result despite exiting cleanly.
    if (not isinstance(record, dict) or not isinstance(record.get('key'), str)
            or not record['key'].strip() or not record['key'].endswith('/manifest.azr')
            or type(record.get('bytes')) is not int or record['bytes'] != target.stat().st_size
            or type(record.get('parts')) is not int or record['parts'] < 1):
        raise RuntimeError('Invalid remote backup upload result; local snapshot retained')
    write_success_marker(root, {'at': datetime.now(timezone.utc).isoformat(), 'object': record['key'], 'bytes': record['bytes']})
    print('Encrypted R2 backup read-back verified')
    retained = record.get('retainedUnknown')
    if type(retained) is int and retained > 0:
        print('Backup retention review needed: {} unrecognized objects preserved'.format(retained))
    cutoff = datetime.now(timezone.utc) - timedelta(days=3)
    unknown_local = 0
    for item in root.glob('*.sqlite'):
        match = re.fullmatch(r'seollem-(\d{8}T\d{6}Z)\.sqlite', item.name)
        try:
            if not match or item.is_symlink() or not item.is_file():
                raise ValueError('unrecognized local backup')
            datetime.strptime(match.group(1), '%Y%m%dT%H%M%SZ')
        except ValueError:
            unknown_local += 1
            continue
        if datetime.fromtimestamp(item.stat().st_mtime, timezone.utc) < cutoff:
            item.unlink()
    if unknown_local:
        print('Backup retention review needed: {} unrecognized local files preserved'.format(unknown_local))
    if status_root is None and root == Path('/var/backups/seollem-ai-lounge'):
        status_root = Path('/var/backups/azit-backup-status')
    if status_root is not None:
        write_public_status(Path(status_root), {'at': datetime.now(timezone.utc).isoformat(),
                            'unrecognizedLocalFiles': unknown_local,
                            'unrecognizedRemoteObjects': retained if type(retained) is int and retained >= 0 else None})
    print('SQLite backup integrity verified')


if __name__ == '__main__':
    main()
