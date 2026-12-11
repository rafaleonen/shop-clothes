import { ArrowRight } from "lucide-react";
import { useNavigate } from "react-router";
import heroImage from "../shared/assets/landing-hero.webp";
import { Button, ButtonIcon } from "../shared/ui";

const neonStreaks = [
  { color: "bg-accent", width: "w-225", top: "top-75" },
  { color: "bg-pink", width: "w-175", top: "top-140" },
  { color: "bg-cyan", width: "w-250", top: "top-175" },
];

export function Home() {
  const navigate = useNavigate();

  return (
    <section className="relative isolate h-205 overflow-hidden bg-bg">
      <img
        src={heroImage}
        alt=""
        width={2160}
        height={1230}
        fetchPriority="high"
        decoding="async"
        className="absolute inset-y-0 left-1/2 -z-10 h-full w-full max-w-360 -translate-x-1/2 object-cover mask-[linear-gradient(to_right,transparent,black_12%,black_88%,transparent)]"
      />
      {neonStreaks.map(({ color, width, top }) => (
        <span
          key={color}
          aria-hidden
          className={`absolute -left-25 -z-10 h-1.5 opacity-55 blur-2xl ${color} ${width} ${top}`}
        />
      ))}

      <div className="flex max-w-190 flex-col gap-7 px-20 pt-58">
        <p className="font-ui text-eyebrow text-accent uppercase">
          Nova coleção — Inverno 26
        </p>
        <h1 className="font-display text-display text-fg">
          Vista a noite.
          <br />
          Ande na frente.
        </h1>
        <p className="max-w-120 font-sans text-body-lg text-text-secondary">
          Camisetas, calças e tênis feitos para quem vive a cidade depois que as
          luzes acendem.
        </p>
        <div className="flex gap-4 pt-3">
          <Button onClick={() => navigate("/catalog")}>
            Comprar agora
            <ButtonIcon>
              <ArrowRight />
            </ButtonIcon>
          </Button>
          <Button variant="secondary" onClick={() => navigate("/catalog")}>
            Ver lookbook
          </Button>
        </div>
      </div>
    </section>
  );
}
