import importlib.util
from pathlib import Path

path = Path(__file__).resolve().parents[2] / 'ops/oci/check-deploy-space.py'
spec = importlib.util.spec_from_file_location('deploy_space', path)
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)
GIB = module.GIB
module.verify(100 * module.MIB, (20 * GIB, 100 * GIB), (20 * GIB, 100 * GIB))
for incoming, tmp, release in [(-1, (20 * GIB, 100 * GIB), (20 * GIB, 100 * GIB)),
                                (100 * module.MIB, (2 * GIB, 100 * GIB), (20 * GIB, 100 * GIB)),
                                (100 * module.MIB, (20 * GIB, 100 * GIB), (2 * GIB, 100 * GIB)),
                                (100 * module.MIB, (10 * GIB, 100 * GIB), (20 * GIB, 100 * GIB)),
                                (100 * module.MIB, (20 * GIB, 100 * GIB), (10 * GIB, 100 * GIB)),
                                (0, (0, 0), (20 * GIB, 100 * GIB))]:
    try:
        module.verify(incoming, tmp, release)
        raise AssertionError('unsafe or invalid capacity must fail')
    except (RuntimeError, ValueError):
        pass
print('PASS deployment capacity preflight rejects unsafe or unknown capacity')
