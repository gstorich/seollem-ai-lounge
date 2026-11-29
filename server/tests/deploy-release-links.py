import importlib.util
import os
import tempfile
from pathlib import Path

script = Path(__file__).resolve().parents[2] / 'ops/oci/check-release-links.py'
spec = importlib.util.spec_from_file_location('release_links', script)
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)
with tempfile.TemporaryDirectory(prefix='azit-release-link-test-') as temp:
    root = Path(temp)
    incoming = root / 'incoming'
    incoming.mkdir()
    file = incoming / 'asset'
    file.write_text('fixture')
    module.verify(incoming)
    os.link(file, root / 'old-release-asset')
    try:
        module.verify(incoming)
        raise AssertionError('hard-linked release must fail before ownership changes')
    except RuntimeError:
        pass
    assert (root / 'old-release-asset').read_text() == 'fixture'
    symlink = root / 'incoming-link'
    symlink.symlink_to(incoming, target_is_directory=True)
    try:
        module.verify(symlink)
        raise AssertionError('symlink release root must fail')
    except ValueError:
        pass
print('PASS deployment rejects shared file inodes before recursive metadata changes')
