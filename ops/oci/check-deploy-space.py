#!/usr/bin/env python3
"""Conservative, read-only capacity check before uploading a release."""
import os
import sys

GIB = 1024 ** 3
MIB = 1024 ** 2


def verify(incoming_bytes, incoming, releases):
    if type(incoming_bytes) is not int or incoming_bytes < 0:
        raise ValueError('Invalid release size')
    # Keep independent spare capacity for database snapshots and logs, plus
    # room for transferred code and dependency installation. This estimate is
    # not an OCI quota or billing check and cannot reserve filesystem space.
    spare = 2 * GIB
    reserve = incoming_bytes * 2 + 512 * MIB
    for name, stats in (('incoming', incoming), ('releases', releases)):
        free, total = stats
        if type(free) is not int or type(total) is not int or total <= 0 or free < 0 or free > total:
            raise ValueError('Invalid filesystem capacity')
        if free < spare + reserve:
            raise RuntimeError('Insufficient ' + name + ' filesystem space for safe deployment')
        # Avoid starting a release that would leave a shared volume at or
        # above the existing 90% critical threshold in the admin dashboard.
        # This is a conservative estimate, not a reservation or a billing cap.
        if (free - reserve) * 10 <= total:
            raise RuntimeError('Projected ' + name + ' filesystem usage reaches the 90% critical threshold')


def capacity(path):
    st = os.statvfs(path)
    return st.f_bavail * st.f_frsize, st.f_blocks * st.f_frsize


if __name__ == '__main__':
    try:
        if len(sys.argv) != 2:
            raise ValueError('Expected release size')
        release_path = '/opt/seollem-ai-lounge' if os.path.exists('/opt/seollem-ai-lounge') else '/opt'
        verify(int(sys.argv[1]), capacity('/tmp'), capacity(release_path))
        print('Deployment disk preflight passed')
    except (ValueError, RuntimeError, OSError) as error:
        print(str(error), file=sys.stderr)
        sys.exit(1)
