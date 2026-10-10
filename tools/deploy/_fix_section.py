import pathlib
import re

p = pathlib.Path('tools/deploy/verify_each.py')
s = p.read_text(encoding='utf-8')

# The section landed INSIDE the SECTIONS dict, which broke the file. Lift it out and put it before
# the dict, next to the other section functions.
start = s.index('# ---------------------------------------------------------------------------------------------\n# The location format on a result card')
end = s.index('SECTIONS = {', start)
section = s[start:end].rstrip() + '\n'
s = s[:start] + s[end:]

# Restore the dict entry that the bad insertion displaced.
s = s.replace('    "home": section_home,\n', '    "home": section_home,\n    "places": section_places,\n    "format": section_format,\n', 1)

anchor = 'SECTIONS = {'
s = s.replace(anchor, section + '\n\n' + anchor, 1)
p.write_text(s, encoding='utf-8')
print('section relocated')
