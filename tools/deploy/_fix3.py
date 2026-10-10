import pathlib

p = pathlib.Path('tools/deploy/verify_each.py')
lines = p.read_text(encoding='utf-8').splitlines(keepends=True)

# section_format currently sits AFTER the SECTIONS dict (line 579 onwards, 1-indexed). Cut it out and
# paste it before the dict, where the other section functions live.
start = 578          # 0-indexed line of the '# ---' comment above section_format
end = 634            # 0-indexed, exclusive: the line before 'def main'
block = lines[start:end]
rest = lines[:start] + lines[end:]

# Drop the bad dict entries, then add both new sections in the right place.
rest = [ln for ln in rest if ln.strip() not in ('"places": section_places,', '"format": section_format,')]
out = []
for ln in rest:
    out.append(ln)
    if ln.startswith('SECTIONS = {'):
        pass
# Insert the entries into the dict, after the 'home' line.
final = []
for ln in out:
    final.append(ln)
    if '"home": section_home,' in ln:
        final.append('    "places": section_places,\n')
        final.append('    "format": section_format,\n')

text = ''.join(final)
# Paste the relocated function body in just before the dict.
text = text.replace('SECTIONS = {', ''.join(block).rstrip() + '\n\n\nSECTIONS = {', 1)
p.write_text(text, encoding='utf-8')

import ast
ast.parse(text)
print('moved and syntax OK')
