import pathlib

p = pathlib.Path('tools/deploy/verify_each.py')
s = p.read_text(encoding='utf-8')

marker = '# ---------------------------------------------------------------------------------------------\n# The location format on a result card'
start = s.index(marker)
# The section runs until the SECTIONS dict that FOLLOWS it in the file.
end = s.index('SECTIONS = {', start)
section = s[start:end]
s = s[:start] + s[end:]

# Strip the stray entries the first attempt left behind, then re-add them cleanly.
s = s.replace('    "places": section_places,\n', '', 1)
s = s.replace('    "format": section_format,\n', '', 1)
s = s.replace('    "home": section_home,\n',
              '    "home": section_home,\n    "places": section_places,\n    "format": section_format,\n', 1)

# Put the section body just before the dict.
s = s.replace('SECTIONS = {', section.rstrip() + '\n\n\nSECTIONS = {', 1)
p.write_text(s, encoding='utf-8')
print('relocated')
