import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
export function StatusPage({ code, title, copy }: { code: string; title: string; copy: string }) {
  return (
    <section className="site-container py-24 text-center">
      <p className="text-sm font-extrabold uppercase text-primary">{code}</p>
      <h1 className="mt-4 text-5xl font-extrabold">{title}</h1>
      <p className="mx-auto mt-5 max-w-xl text-lg leading-8 text-muted-foreground">{copy}</p>
      <Button asChild className="mt-8">
        <Link to="/">Back to home</Link>
      </Button>
    </section>
  );
}
