import type { ReactNode } from "react";
import { PageIntro } from "./primitives";
export function LegalPage({
  eyebrow,
  title,
  intro,
  children,
}: {
  eyebrow: string;
  title: string;
  intro: string;
  children: ReactNode;
}) {
  return (
    <>
      <PageIntro eyebrow={eyebrow} title={title}>
        <p>{intro}</p>
      </PageIntro>
      <section className="section-space">
        <article className="site-container max-w-3xl space-y-5 leading-8 text-muted-foreground [&_a]:font-bold [&_a]:text-primary [&_a]:underline [&_h2]:pt-6 [&_h2]:text-2xl [&_h2]:font-extrabold [&_h2]:text-foreground">
          {children}
        </article>
      </section>
    </>
  );
}
