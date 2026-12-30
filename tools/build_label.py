"""Version labels for unpacked test builds. Never modify the source manifest."""
import re


def build_version_name(manifest, label=None):
    revision = manifest['version'].rsplit('.', 1)[-1]
    label = 'AB-' + revision if label is None else label
    if not re.fullmatch(r'[A-Z][A-Z0-9]{0,11}-' + re.escape(revision), label):
        raise ValueError('Expected a test label ending in -' + revision)
    return manifest['version_name'].split(' — ', 1)[0] + ' — ' + label
