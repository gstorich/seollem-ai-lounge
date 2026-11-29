#!/usr/bin/env python3
"""Reject hard-linked incoming files before recursive ownership changes.

The deploy script changes every file's owner and permissions. Those metadata
changes also affect any other release sharing the inode. This check does not
make a hard-link-based deployment safe against concurrent filesystem changes.
"""
import os
import stat
import sys
from pathlib import Path


def verify(root):
    root = Path(root)
    if root.is_symlink() or not root.is_dir():
        raise ValueError('Invalid incoming release directory')
    def fail(error):
        raise error
    for directory, dirs, files in os.walk(root, followlinks=False, onerror=fail):
        for name in dirs + files:
            entry = os.path.join(directory, name)
            info = os.lstat(entry)
            if stat.S_ISREG(info.st_mode) and info.st_nlink > 1:
                raise RuntimeError('Incoming release contains hard-linked files')


if __name__ == '__main__':
    try:
        if len(sys.argv) != 2:
            raise ValueError('Expected incoming release directory')
        verify(sys.argv[1])
        print('Incoming release ownership preflight passed')
    except (ValueError, RuntimeError, OSError) as error:
        print(str(error), file=sys.stderr)
        sys.exit(1)
