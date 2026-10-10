import pathlib

p = pathlib.Path('src/components/site/primitives.tsx')
s = p.read_text(encoding='utf-8', newline='')

old = '''      <h3 className="mt-2 text-lg font-extrabold leading-snug sm:text-xl">{company.name}</h3>
      {showZip && <p className="mt-2 text-sm text-muted-foreground">ZIP {company.zip}</p>}
      {company.yards.length > 0 && (
        <div className="mt-4 flex flex-1 flex-wrap gap-2">
          {company.yards.map((y) => (
            <span key={y} className="rounded-sm bg-secondary px-2.5 py-1 text-xs font-bold">
              {y} yd
            </span>
          ))}
        </div>
      )}
'''
assert old in s, 'card body not found'

new = '''      {/* The name IS the link to the company's own page -- that is where a visitor expects a heading
          to take them, so the whole title is the target rather than a separate "details" control. */}
      <h3 className="mt-2 text-lg font-extrabold leading-snug sm:text-xl">
        <Link
          to="/companies/$slug"
          params={{ slug: company.slug }}
          className="rounded-sm underline-offset-4 hover:text-primary hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          {company.name}
        </Link>
      </h3>
      {showZip && <p className="mt-2 text-sm text-muted-foreground">ZIP {company.zip}</p>}
      {company.yards.length > 0 && (
        <div className="mt-4 flex flex-1 flex-wrap gap-2">
          {/* These read as buttons and now behave like them: choosing a size carries it into the
              quote request, instead of being a label that looks interactive but is not. */}
          {company.yards.map((y) => (
            <Link
              key={y}
              to="/quote"
              search={{ company: company.slug, size: y }}
              className="cursor-pointer rounded-sm border border-transparent bg-secondary px-2.5 py-1 text-xs font-bold transition-colors hover:border-primary hover:bg-brand-soft hover:text-primary"
              aria-label={`Request a ${y} yard dumpster from ${company.name}`}
            >
              {y} yd
            </Link>
          ))}
        </div>
      )}
'''
s = s.replace(old, new, 1)
p.write_text(s, encoding='utf-8', newline='')
print('card name is now a link; size chips are links too')
